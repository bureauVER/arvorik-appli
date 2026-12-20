/* Arvorik v0.6.0 – santé v6 – ORACLE des cas de la mission + surcouche des décisions de Kevin.
   L'oracle (donnees/cas_attendus.json, hors dépôt) dit ce que le PDF v6 attend pour les 10 cas : il n'est JAMAIS modifié.
   Quand Kevin décide autre chose que le PDF (ex. une dose fixe), la valeur attendue change par une SURCOUCHE, fichier de
   données hors dépôt : donnees/cas_decisions_kevin_<date>.json
     {"source": "…", "changements": [{"cas": "cas02", "chemin": "produits[produit_id=P-000].dose_valeur", "pdf": <valeur du PDF>,
       "kevin": <valeur décidée>, "decision": "<phrase de Kevin>", "source": "décision de Kevin du JJ/MM/AAAA (…)"}]}
   Garde-fous : chaque changement doit citer une décision de Kevin ; sa valeur « pdf » doit être EXACTEMENT celle de l'oracle
   (sinon erreur : la surcouche ne peut pas cacher un écart) ; tout ce que la surcouche ne nomme pas reste comparé au PDF.
   Aucune donnée de la ferme ici : seulement le mécanisme. Utilisé par les tests (node) ; même règle en Python dans
   tests/sante6_cas_playwright.py. */
'use strict';
const fs = require('fs');
const path = require('path');

function egal(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
/* « produits[produit_id=P-000].dose_valeur » → [{cle: 'produits', filtre: ['produit_id', 'P-000']}, {cle: 'dose_valeur'}] */
function decouper(chemin) {
  return String(chemin).split('.').map(function (seg) {
    const m = seg.match(/^([^\[\]]+)(?:\[([^=\]]+)=([^\]]*)\])?$/);
    if (!m) throw new Error('chemin illisible : ' + chemin);
    return {cle: m[1], filtre: m[2] !== undefined ? [m[2], m[3]] : null};
  });
}
function appliquerUn(cas, ch) {
  const segs = decouper(ch.chemin);
  let o = cas;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], dernier = i === segs.length - 1;
    if (o === null || typeof o !== 'object') return 'chemin absent de l\'oracle (' + s.cle + ')';
    if (s.filtre) {
      const l = Array.isArray(o[s.cle]) ? o[s.cle].filter(function (x) { return x && String(x[s.filtre[0]]) === s.filtre[1]; }) : [];
      if (l.length !== 1) return 'élément ' + s.cle + '[' + s.filtre.join('=') + '] : ' + l.length + ' trouvé(s) dans l\'oracle';
      o = l[0];
      if (dernier) return 'un changement vise une valeur, pas un élément entier';
    } else if (dernier) {
      if (!egal(o[s.cle], ch.pdf)) return 'la valeur « pdf » de la surcouche (' + JSON.stringify(ch.pdf) + ') n\'est pas celle de l\'oracle (' + JSON.stringify(o[s.cle] === undefined ? null : o[s.cle]) + ')';
      o[s.cle] = JSON.parse(JSON.stringify(ch.kevin === undefined ? null : ch.kevin));
    } else o = o[s.cle];
  }
  return '';
}
/* charge l'oracle et applique les surcouches → {oracle, pdf (copie intacte), changements: [..], erreurs: [..], fichiers: [..]} */
function charger(dir) {
  const fOracle = path.join(dir, 'donnees', 'cas_attendus.json');
  const pdf = JSON.parse(fs.readFileSync(fOracle, 'utf8')), oracle = JSON.parse(JSON.stringify(pdf));
  const R = {oracle: oracle, pdf: pdf, changements: [], erreurs: [], fichiers: []};
  const dd = path.join(dir, 'donnees');
  fs.readdirSync(dd).filter(function (f) { return /^cas_decisions_kevin_.*\.json$/.test(f); }).sort().forEach(function (f) {
    R.fichiers.push(f);
    let d; try { d = JSON.parse(fs.readFileSync(path.join(dd, f), 'utf8')); } catch (e) { R.erreurs.push(f + ' illisible : ' + e.message); return; }
    (d.changements || []).forEach(function (ch, i) {
      const quoi = f + ' n° ' + (i + 1) + ' (' + ch.cas + ' ' + ch.chemin + ')';
      if (!/d[ée]cision de Kevin|choix de Kevin|r[ée]ponse de Kevin/i.test(String(ch.source || ''))) { R.erreurs.push(quoi + ' : sans décision de Kevin citée'); return; }
      if (!ch.decision || String(ch.decision).trim().length < 8) { R.erreurs.push(quoi + ' : la phrase de la décision manque'); return; }
      if (egal(ch.pdf, ch.kevin)) { R.erreurs.push(quoi + ' : « pdf » et « kevin » sont identiques'); return; }
      const cas = (oracle.cas || []).filter(function (c) { return c.id === ch.cas; })[0];
      if (!cas) { R.erreurs.push(quoi + ' : cas inconnu'); return; }
      let e; try { e = appliquerUn(cas, ch); } catch (x) { e = x.message; }
      if (e) R.erreurs.push(quoi + ' : ' + e); else R.changements.push(ch);
    });
  });
  return R;
}
module.exports = {charger: charger, appliquerUn: appliquerUn, decouper: decouper};
