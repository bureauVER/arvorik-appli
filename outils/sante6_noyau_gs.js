#!/usr/bin/env node
/* Arvorik v0.6.0 – santé v6 – fabrique apps-script/Sante6Noyau.gs à partir du noyau JS pur (sante6/*.js).
   Le serveur (Apps Script V8) refait les calculs de sécurité AVEC LE MÊME CODE que le téléphone : ce fichier recopie bout à bout,
   sans rien changer, contrat.js, moteur.js, horizon.js, doses.js, controles.js, choix.js et paquet.js (ses parties navigateur sont protégées
   par « typeof indexedDB » : elles ne font rien dans Apps Script). Aucune donnée de la ferme ici : seulement du code.

   Usage :
     node outils/sante6_noyau_gs.js              écrit apps-script/Sante6Noyau.gs (refuse s'il manque un fichier du noyau)
     node outils/sante6_noyau_gs.js --partiel    accepte qu'il en manque (pendant le chantier) : ils sont notés « MANQUANT »
     node outils/sante6_noyau_gs.js --verifier   n'écrit rien ; sort en erreur (code 1) si le fichier n'est pas à jour
     node outils/sante6_noyau_gs.js --sortie <f> écrit ailleurs (essais)
   Contrôles avant d'écrire : chaque fichier se compile ; pas d'« import » ni d'« export » ; pas de prix (« € ») ; pas
   d'identifiant de fichier Drive (lettres + chiffres, 25 caractères et plus) ; le fichier assemblé se charge dans un contexte
   vide (sans window, sans module) et y crée S6.C et les parties présentes.
   Sortie identique d'une fois à l'autre (pas de date) : le test vérifie qu'elle est à jour (tests/sante6_gs_test.js). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

const RACINE = path.join(__dirname, '..');
/* ordre de chargement = celui d'index.html (contrat d'abord) ; demo.js n'est PAS recopié (données inventées, inutiles au serveur) */
const ORDRE = [
  {fichier: 'contrat.js', partie: 'C'},
  {fichier: 'moteur.js', partie: 'moteur'},
  {fichier: 'horizon.js', partie: 'horizon'},
  {fichier: 'doses.js', partie: 'doses'},
  {fichier: 'controles.js', partie: 'controles'},
  {fichier: 'choix.js', partie: 'choix'},
  {fichier: 'paquet.js', partie: 'paquet'}
];
const SORTIE = path.join(RACINE, 'apps-script', 'Sante6Noyau.gs');

function empreinte(t) { return crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 16); }

/* contrôles d'un fichier source → [erreurs] */
function controler(nom, texte) {
  const err = [];
  try { new vm.Script(texte, {filename: nom}); } catch (e) { err.push(nom + ' : ne se compile pas (' + e.message + ')'); }
  texte.split('\n').forEach((l, i) => {
    if (/^\s*import\s[\s\S]*from\s|^\s*import\s*['"]|^\s*export\s/.test(l)) err.push(nom + ':' + (i + 1) + ' : « import » / « export » interdits (Apps Script n\'a pas de modules)');
  });
  if (/€/.test(texte)) err.push(nom + ' : contient « € » (aucun prix dans le code)');
  if (/\b(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{25,}\b/.test(texte)) err.push(nom + ' : ressemble à un identifiant de fichier Drive (25 caractères et plus)');
  return err;
}

/* assemble le texte de Sante6Noyau.gs → {texte, manquants, erreurs} */
function generer(opts) {
  opts = opts || {};
  const dir = opts.dossier || path.join(RACINE, 'sante6');
  const morceaux = [], manquants = [], erreurs = [], lignesTete = [];
  ORDRE.forEach(o => {
    const f = path.join(dir, o.fichier);
    if (!fs.existsSync(f)) { manquants.push(o.fichier); lignesTete.push('     sante6/' + o.fichier + '  MANQUANT (S6.' + o.partie + ' absent : le serveur le dit au lieu de deviner)'); return; }
    const t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
    erreurs.push(...controler('sante6/' + o.fichier, t));
    lignesTete.push('     sante6/' + o.fichier + '  sha256 ' + empreinte(t));
    morceaux.push('/* ======================= sante6/' + o.fichier + ' (recopié tel quel) ======================= */\n' + t.replace(/\s+$/, '') + '\n');
  });
  if (manquants.indexOf('contrat.js') >= 0) erreurs.push('sante6/contrat.js manque : impossible de fabriquer le noyau');
  const tete = '/* =====================================================================\n' +
    '   Sante6Noyau.gs – FICHIER GÉNÉRÉ par outils/sante6_noyau_gs.js : NE PAS MODIFIER À LA MAIN.\n' +
    '   Noyau de la santé v6 (v0.6.0), le même code que sur le téléphone : constantes (S6.C), moteur d\'arbre, Horizon,\n' +
    '   doses et délais, contrôles de sécurité S-01 à S-12, préparation et filtre du paquet. Le serveur (Sante6.gs) s\'en sert pour\n' +
    '   refaire le calcul avant d\'enregistrer un soin. Aucune donnée de la ferme ici (elles sont dans le paquet, dans Drive).\n' +
    '   Pour le mettre à jour après un changement de sante6/*.js : node outils/sante6_noyau_gs.js, puis recopier ce fichier dans\n' +
    '   l\'éditeur Apps Script (fichier « Sante6Noyau »).\n' +
    '   Sources :\n' + lignesTete.join('\n') + '\n' +
    '   ===================================================================== */\n';
  const texte = tete + morceaux.join('\n');
  /* le fichier assemblé se charge seul dans un contexte vide (comme Apps Script : pas de window, pas de module) */
  if (!erreurs.length) {
    try {
      const ctx = vm.createContext({console});
      vm.runInContext(texte, ctx, {filename: 'Sante6Noyau.gs'});
      const S6 = vm.runInContext('typeof S6 === "undefined" ? null : S6', ctx);
      if (!S6 || !S6.C || !S6.outils) erreurs.push('le noyau assemblé ne crée pas S6.C / S6.outils');
      ORDRE.slice(1).forEach(o => { if (manquants.indexOf(o.fichier) < 0 && !S6[o.partie]) erreurs.push('sante6/' + o.fichier + ' ne crée pas S6.' + o.partie); });
    } catch (e) { erreurs.push('le noyau assemblé ne se charge pas seul : ' + e.message); }
  }
  return {texte, manquants, erreurs};
}

function principal(argv) {
  const a = argv.slice(2), partiel = a.includes('--partiel'), verifier = a.includes('--verifier');
  const iS = a.indexOf('--sortie'), sortie = iS >= 0 && a[iS + 1] ? path.resolve(a[iS + 1]) : SORTIE;
  const r = generer();
  if (r.erreurs.length) { console.error('Noyau refusé :\n- ' + r.erreurs.join('\n- ')); return 2; }
  if (r.manquants.length && !partiel) { console.error('Fichiers du noyau manquants : ' + r.manquants.join(', ') + ' (ajouter --partiel pendant le chantier).'); return 2; }
  if (verifier) {
    const actuel = fs.existsSync(sortie) ? fs.readFileSync(sortie, 'utf8') : '';
    if (actuel !== r.texte) { console.error(path.relative(RACINE, sortie) + ' n\'est pas à jour : lancer « node outils/sante6_noyau_gs.js' + (r.manquants.length ? ' --partiel' : '') + ' ».'); return 1; }
    console.log(path.relative(RACINE, sortie) + ' est à jour' + (r.manquants.length ? ' (partiel : manquent ' + r.manquants.join(', ') + ')' : '') + '.');
    return 0;
  }
  fs.writeFileSync(sortie, r.texte);
  console.log('Écrit : ' + path.relative(RACINE, sortie) + ' (' + Math.round(r.texte.length / 1024) + ' ko)' + (r.manquants.length ? ' – PARTIEL, manquent : ' + r.manquants.join(', ') : ''));
  return 0;
}

module.exports = {generer, controler, ORDRE, SORTIE};
if (require.main === module) process.exit(principal(process.argv));
