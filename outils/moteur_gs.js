#!/usr/bin/env node
/* Arvorik – refonte rations – fabrique le moteur unique (contrat du lot 1, b) : recopie bout à bout, sans rien changer,
   calculs/moteur/base.js, modes.js, recalcul.js, prepa.js… (liste ORDRE, chargement.js en dernier) dans calculs/moteur.js (téléphone et Node) ET
   apps-script/Moteur.gs (serveur : le même code, sans la fin « module / ARVORIK » ; les autres .gs lisent ARV_MOTEUR).
   Un « ; » seul est posé devant chaque morceau, pour qu'un morceau ne s'enchaîne pas au précédent.

   Usage :
     node outils/moteur_gs.js              écrit les deux fichiers (refuse s'il manque un morceau)
     node outils/moteur_gs.js --partiel    accepte qu'il en manque : ils sont notés « MANQUANT »
     node outils/moteur_gs.js --verifier   n'écrit rien ; code 1 si les fichiers ne sont pas à jour
   Contrôles avant d'écrire (ceux de sante6_noyau_gs.js) : chaque morceau se compile, pas d'« import » ni d'« export », pas de
   prix, pas d'identifiant Drive ; le fichier assemblé se charge dans un contexte vide et y crée ARV_MOTEUR. Code 2 si refusé.
   Sortie identique d'une fois à l'autre (pas de date). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const {controler} = require('./sante6_noyau_gs.js');

const RACINE = path.join(__dirname, '..');
const ORDRE = ['base.js', 'modes.js', 'recalcul.js', 'prepa.js', 'contraintes.js', 'partage.js', 'lots.js', 'demande.js', 'chargement.js'];
const SORTIES = {js: path.join(RACINE, 'calculs', 'moteur.js'), gs: path.join(RACINE, 'apps-script', 'Moteur.gs')};

const FIN_JS = '/* ======================= fin : Node et navigateur ======================= */\n' +
  ';(function (g) {\n' +
  '  \'use strict\';\n' +
  '  var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};\n' +
  '  if (typeof window !== \'undefined\') { var A = window.ARVORIK = window.ARVORIK || {}; (A.calculs = A.calculs || {}).moteur = M; }\n' +
  '  if (typeof module !== \'undefined\' && module.exports) module.exports = M;\n' +
  '})(typeof globalThis !== \'undefined\' ? globalThis : this);\n';

function empreinte(t) { return crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 16); }

/* → {js, gs, manquants, erreurs} */
function generer() {
  const morceaux = [], manquants = [], erreurs = [], lignesTete = [];
  ORDRE.forEach(nom => {
    const chemin = 'calculs/moteur/' + nom, f = path.join(RACINE, chemin);
    if (!fs.existsSync(f)) { manquants.push(nom); lignesTete.push('     ' + chemin + '  MANQUANT'); return; }
    const t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
    erreurs.push(...controler(chemin, t));
    lignesTete.push('     ' + chemin + '  sha256 ' + empreinte(t));
    morceaux.push('/* ======================= ' + chemin + ' (recopié tel quel) ======================= */\n;\n' + t.replace(/\s+$/, '') + '\n');
  });
  const tete = titre => '/* =====================================================================\n' +
    '   ' + titre + ' – FICHIER GÉNÉRÉ, ne pas modifier : fabriqué par outils/moteur_gs.js.\n' +
    '   Moteur unique des rations : le même code sur le téléphone et sur le serveur.\n' +
    '   Après un changement d\'un morceau : node outils/moteur_gs.js\n' +
    '   Sources :\n' + lignesTete.join('\n') + '\n' +
    '   ===================================================================== */\n';
  const js = tete('calculs/moteur.js') + morceaux.concat(FIN_JS).join('\n');
  const gs = tete('Moteur.gs') + morceaux.join('\n');
  if (!erreurs.length && morceaux.length) {
    [['calculs/moteur.js', js], ['Moteur.gs', gs]].forEach(([nom, texte]) => {
      try {
        const ctx = vm.createContext({console});
        vm.runInContext(texte, ctx, {filename: nom});
        if (!vm.runInContext('typeof ARV_MOTEUR === "object" && !!ARV_MOTEUR', ctx)) erreurs.push(nom + ' ne crée pas ARV_MOTEUR');
      } catch (e) { erreurs.push(nom + ' ne se charge pas seul : ' + e.message); }
    });
  }
  return {js, gs, manquants, erreurs};
}

function principal(argv) {
  const a = argv.slice(2), partiel = a.includes('--partiel'), verifier = a.includes('--verifier');
  const inconnues = a.filter(x => x !== '--partiel' && x !== '--verifier');
  if (inconnues.length) { console.error('Option inconnue : ' + inconnues.join(' ')); return 2; }
  const r = generer(), rel = f => path.relative(RACINE, f);
  if (r.erreurs.length) { console.error('Moteur refusé :\n- ' + r.erreurs.join('\n- ')); return 2; }
  if (r.manquants.length && !partiel) { console.error('Morceaux du moteur manquants : ' + r.manquants.join(', ') + ' (ajouter --partiel pendant le chantier).'); return 2; }
  const note = r.manquants.length ? ' – PARTIEL, manquent : ' + r.manquants.join(', ') : '';
  if (verifier) {
    const vieux = Object.keys(SORTIES).filter(k => !fs.existsSync(SORTIES[k]) || fs.readFileSync(SORTIES[k], 'utf8') !== r[k]);
    if (vieux.length) { console.error('Pas à jour : ' + vieux.map(k => rel(SORTIES[k])).join(', ') + ' – lancer « node outils/moteur_gs.js' + (r.manquants.length ? ' --partiel' : '') + ' ».'); return 1; }
    console.log('Le moteur est à jour' + note + '.');
    return 0;
  }
  Object.keys(SORTIES).forEach(k => { fs.mkdirSync(path.dirname(SORTIES[k]), {recursive: true}); fs.writeFileSync(SORTIES[k], r[k]); });
  console.log('Écrit : ' + rel(SORTIES.js) + ' et ' + rel(SORTIES.gs) + note);
  return 0;
}

module.exports = {generer, ORDRE, SORTIES};
if (require.main === module) process.exit(principal(process.argv));
