/* Test v0.6.0 : le vétérinaire et sa clinique ne sont jamais nommés dans le dépôt (public).
   node tests/sante6_noms_test.js
   Cherche dans TOUS les fichiers texte du dépôt (sauf .git, __pycache__, node_modules) :
   - les noms interdits : liste intégrée (en fragments, pour que ce fichier ne se signale pas lui-même)
     + ceux de la variable ARVORIK_NOMS_INTERDITS (séparés par « ; » ou par un retour à la ligne, ou un fichier dont c'est le chemin) ;
   - la forme « Dr Nom » (docteur suivi d'un nom propre).
   Échoue (code 1) à la première liste de fichiers trouvés. Les deux fichiers de contrôle sont exclus. */
'use strict';
const fs = require('fs'), path = require('path');
const RACINE = path.join(__dirname, '..');
const NOMS = ['Si' + 'mon', 'Argu' + 'enon', 'Yan' + 'nick'];
let extra = process.env.ARVORIK_NOMS_INTERDITS || '';
try { if (extra && fs.existsSync(extra)) extra = fs.readFileSync(extra, 'utf8'); } catch (e) { /* valeur directe */ }
extra.split(/[;\n]/).map(s => s.trim()).filter(Boolean).forEach(n => NOMS.push(n));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const motNom = new RegExp('(^|[^A-Za-zÀ-ÿ])(' + NOMS.map(esc).join('|') + ')(?![A-Za-zÀ-ÿ])', 'i');
const motDr = /(^|[^A-Za-zÀ-ÿ])(Dr\.?|Docteur) [A-ZÉÈ][a-zéèëï]+/;
const EXCLUS = new Set(['tests/sante6_noms_test.js', 'tests/verif_depot_public.py']);
const SANS = new Set(['.git', '__pycache__', 'node_modules']);
const BIN = /\.(png|jpe?g|ico|webp|pdf|woff2?|gif|zip)$/i;

function parcourir(dir, sortie) {
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    if (SANS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) parcourir(p, sortie); else if (!BIN.test(e.name)) sortie.push(p);
  }
  return sortie;
}
const trouves = []; let nbFichiers = 0;
for (const f of parcourir(RACINE, [])) {
  const rel = path.relative(RACINE, f).split(path.sep).join('/');
  if (EXCLUS.has(rel)) continue;
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  nbFichiers++;
  t.split('\n').forEach((l, i) => { const m = motNom.exec(l) || motDr.exec(l); if (m) trouves.push(rel + ':' + (i + 1) + ' : ' + m[0].trim()); });
}
if (trouves.length) { console.error('Noms de vétérinaire ou de clinique trouvés (' + trouves.length + ') :\n' + trouves.join('\n')); process.exit(1); }
console.log('OK : aucun nom de vétérinaire ni de clinique dans ' + nbFichiers + ' fichiers (' + NOMS.length + ' noms cherchés + forme « Dr Nom »).');
