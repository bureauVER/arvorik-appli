#!/usr/bin/env node
/* Santé – LA SURCOUCHE datée des arbres (tâche 22). La surcouche est un fichier HORS du dépôt : des opérations sur les arbres et les
   règles P.reponses. Les fichiers d'origine ne sont jamais modifiés : retirer la surcouche = revenir en arrière.

     node outils/sante7_surcouche.js --arbres --base <paquet_base.json> --v7 <v7.json> --surcouche <s.json> --sortie <retouches_arbres.json>
     node outils/sante7_surcouche.js --reponses --paquet <paquet_v7.json> --surcouche <s.json> --sortie <paquet_v7_h.json>

   Opérations permises, rien d'autre : ajouter_case, changer_sortie, inserer_au_depart. Chacune porte « attendu » : si le texte réel
   ne commence pas comme prévu, l'outil s'arrête. Aucune carte, aucun produit, aucune règle ne change ; aucun nom de produit ni chiffre
   de dose dans un texte ajouté ; la sortie n'est jamais écrite dans un dépôt git. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
['paquet.js', 'moteur.js', 'horizon.js'].forEach(f => require(path.join(RACINE, 'sante6', f)));

const FORMAT = 'arvorik-sante7-surcouche-1';
const OPS = ['ajouter_case', 'changer_sortie', 'inserer_au_depart'];
const copie = o => JSON.parse(JSON.stringify(o));
const norm = s => S6.outils.norm(s).replace(/[’`]/g, '\'');
class Refus extends Error {}
const refus = m => { throw new Refus(m); };

const arbreDe = id => String(id).split('/')[0];
function caseDe(P, id) { const a = P.arbres[arbreDe(id)]; return (a && a.cases[id]) || null; }

function verifierAttendu(P, op, i) {
  const a = op.attendu || refus('opération ' + i + ' : « attendu » absent.');
  const c = caseDe(P, a.case) || refus('opération ' + i + ' : case attendue ' + a.case + ' absente.');
  if (!a.commence_par || !norm(c.texte).startsWith(norm(a.commence_par)))
    refus('opération ' + i + ' : le texte de ' + a.case + ' ne commence pas comme prévu (« ' + a.commence_par + ' »). Texte réel : « ' + String(c.texte).split('\n')[0] + ' ».');
}

/* applique les opérations sur les arbres de P (modifiés sur place) → journal */
function operer(P, surcouche) {
  const journal = [];
  (surcouche.operations || []).forEach((op, i) => {
    if (op.statut === 'a_verifier') refus('opération ' + i + ' : encore « à vérifier », rien n\'est assemblé.');
    if (OPS.indexOf(op.op) < 0) refus('opération ' + i + ' : « ' + op.op + ' » n\'est pas permise.');
    verifierAttendu(P, op, i);
    if (op.op === 'changer_sortie') {
      const c = caseDe(P, op.case) || refus('case ' + op.case + ' absente.');
      const s = (c.sorties || []).filter(x => x.r === op.r && x.vers === op.de);
      if (s.length !== 1) refus(op.case + ' : la sortie « ' + op.r + ' » vers ' + op.de + ' n\'existe pas.');
      if (!caseDe(P, op.vers) && !P.arbres[op.vers]) refus(op.case + ' : cible ' + op.vers + ' absente.');
      s[0].vers = op.vers;
      journal.push(op.case + ' : « ' + op.r + ' » va à ' + op.vers + ' (au lieu de ' + op.de + ')');
      return;
    }
    const id = op.op === 'ajouter_case' ? op.id : op.case.id;
    const aid = op.op === 'ajouter_case' ? arbreDe(id) : op.arbre;
    const ar = P.arbres[aid] || refus('arbre ' + aid + ' absent.');
    if (!id || arbreDe(id) !== aid) refus('identifiant de case faux : ' + id);
    if (ar.cases[id]) refus('la case ' + id + ' existe déjà.');
    const c = copie(op.case);
    if (!c.surcouche || !c.ajoutee) refus(id + ' : « ajoutee » et « surcouche » obligatoires.');
    c.id = id;
    ar.cases[id] = c;
    if (op.op === 'inserer_au_depart') {
      if (!(c.sorties || []).some(s => s.vers === ar.depart)) refus(id + ' : aucune réponse ne mène à l\'ancien départ ' + ar.depart + '.');
      ar.depart = id;
    }
    journal.push(id + ' : case ajoutée' + (op.op === 'inserer_au_depart' ? ' au départ de ' + aid : ''));
  });
  return journal;
}

/* aucun nom de produit, aucun chiffre de dose dans ce qui est ajouté */
const MOTS_COMMUNS = ['aimant', 'colostrum', 'rehydratant', 'prelevement', 'huile', 'pate', 'formol', 'cuivre', 'vaccin', 'talonnette', 'antibiotique', 'aucun', 'traitement'];
const DOSE = /\d\s*(ml|mg|mcg|µg|g|kg|ui|cc|cl|l|litres?|bolus|seringues?|comprimes?|injecteurs?|sachets?|piqures?|%)(?![a-z])/;
function textesAjoutes(surcouche) {
  const out = [];
  (surcouche.operations || []).forEach(op => { const c = op.case; if (c && typeof c === 'object') { out.push(c.texte); (c.sorties || []).forEach(s => out.push(s.r)); } });
  (function voir(o) {
    Object.keys(o || {}).forEach(k => { const v = o[k]; if (typeof v === 'string') { if (['raison', 'note', 'geste_texte', 'dit'].indexOf(k) >= 0 || (k === 'geste' && v.indexOf(' ') >= 0)) out.push(v); } else if (v && typeof v === 'object') voir(v); });
  })(surcouche.reponses);
  return out.filter(Boolean);
}
function controlerTextes(P, surcouche) {
  const noms = [];
  Object.values(P.produits || {}).forEach(p => [p.nom, p.code].concat(p.noms_horizon || []).forEach(n => {
    const k = norm(n || '');
    if (!k) return;
    noms.push(k);
    const m = k.split(/[^a-z0-9]+/)[0];
    if (m.length >= 5 && MOTS_COMMUNS.indexOf(m) < 0) noms.push(m);
  }));
  textesAjoutes(surcouche).forEach(t => {
    const x = ' ' + norm(t).replace(/[^a-z0-9%µ,.]+/g, ' ') + ' ';
    if (DOSE.test(x)) refus('chiffre de dose dans un texte ajouté : « ' + t + ' ».');
    const nom = noms.filter(n => n.length >= 4 && x.indexOf(' ' + n.replace(/[^a-z0-9%µ,.]+/g, ' ').trim() + ' ') >= 0)[0];
    if (nom) refus('nom de produit (« ' + nom + ' ») dans un texte ajouté : « ' + t + ' ».');
  });
}

/* toutes les cases et cartes citées par les règles existent */
function controlerReferences(P, rep) {
  const existe = v => !!(caseDe(P, v) || P.arbres[v]);
  ['fins', 'ne_sait_pas', 'pause'].forEach(nom => Object.keys(rep[nom] || {}).forEach(id => {
    if (!caseDe(P, id)) refus('reponses.' + nom + ' : case ' + id + ' absente.');
    const e = rep[nom][id];
    if (e.vers && !existe(e.vers)) refus('reponses.' + nom + ' ' + id + ' : cible ' + e.vers + ' absente.');
    if (e.vers === id) refus('reponses.' + nom + ' ' + id + ' : mène à elle-même.');
    if (e.reponse && ['APPELER', 'ATTENDRE'].indexOf(e.reponse) < 0) refus('reponses.' + nom + ' ' + id + ' : la surcouche ne peut ajouter que « appeler » ou « attendre ».');
    if (e.reponse && !e.raison) refus('reponses.' + nom + ' ' + id + ' : raison absente.');
    if (!e.vers && !e.reponse && !e.test && !e.note) refus('reponses.' + nom + ' ' + id + ' : entrée vide.');
  }));
  Object.keys(rep.cartes || {}).forEach(code => {
    if (!(P.cartes || {})[code]) refus('reponses.cartes : carte ' + code + ' absente.');
    const e = rep.cartes[code];
    if (['appeler', 'appeler_direct', 'appeler_puis', 'attendre'].indexOf(e.avant) < 0 || !e.raison) refus('reponses.cartes ' + code + ' : « avant » ou « raison » faux.');
  });
}

function intact(avant, apres) {
  ['cartes', 'produits', 'regles'].forEach(k => { if (JSON.stringify(avant[k]) !== JSON.stringify(apres[k])) refus('les « ' + k + ' » ont changé : refusé.'); });
}
function verifierArbres(P) {
  const E = S6.moteur.verifier(S6.paquet.completer(copie(P)));
  if (E.length) refus('arbres non conformes :\n- ' + E.slice(0, 20).join('\n- '));
}
function controlerPaquet(P) {
  [['preparé', S6.paquet.preparer(P, {})], ['salarié', S6.paquet.filtrer(P, 'salarie', {})]].forEach(([nom, x]) => {
    if (JSON.stringify(x.reponses) !== JSON.stringify(P.reponses)) refus('reponses perdues dans le paquet ' + nom + '.');
  });
}

function blocReponses(surcouche, P) {
  const r = copie(surcouche.reponses || {});
  return {version: surcouche.version, base: P.version, fins: r.fins || {}, ne_sait_pas: r.ne_sait_pas || {}, pause: r.pause || {}, cartes: r.cartes || {}};
}
function controlerFormat(s) { if (!s || s.format !== FORMAT) refus('surcouche : format inconnu.'); }

/* étapes 1 et 3 en mémoire (pour les essais) : le paquet reçu n'est pas modifié */
function appliquer(paquet, surcouche) {
  controlerFormat(surcouche);
  const P = copie(paquet);
  const journal = operer(P, surcouche);
  intact(paquet, P);
  controlerTextes(P, surcouche);
  verifierArbres(P);
  P.reponses = blocReponses(surcouche, paquet);
  controlerReferences(P, P.reponses);
  controlerPaquet(P);
  return {paquet: P, journal};
}

/* arbres entiers touchés, pris dans la v7 s'ils y sont, sinon dans la base */
function retouches(base, v7, surcouche) {
  controlerFormat(surcouche);
  if (surcouche.base && base.version && surcouche.base !== base.version) refus('la surcouche vise la base ' + surcouche.base + ', pas ' + base.version + '.');
  const P = assembler(base, v7);
  const avant = copie(P);
  const journal = operer(P, surcouche);
  intact(avant, P);
  controlerTextes(P, surcouche);
  verifierArbres(P);
  const arbres = {};
  (surcouche.operations || []).forEach(op => {
    const a = op.arbre || arbreDe(op.id || op.case);
    arbres[a] = P.arbres[a];
  });
  return {arbres, journal};
}
/* assemblage simple base + v7, pour les essais et la preuve des chemins seulement : le vrai paquet v7 vient de sante7_paquet.js */
function assembler(base, v7) {
  const P = copie(base);
  ['cartes', 'arbres', 'produits'].forEach(k => { Object.assign(P[k] = P[k] || {}, copie((v7 || {})[k] || {})); });
  ((v7 || {}).regles || []).forEach(r => { const i = (P.regles = P.regles || []).findIndex(x => x.id === r.id); if (i < 0) P.regles.push(copie(r)); else P.regles[i] = copie(r); });
  return S6.paquet.completer(P);
}

/* jamais d'écriture dans un dépôt git (public) */
function horsDepot(fichier) {
  let d = path.dirname(path.resolve(fichier));
  while (!fs.existsSync(d)) d = path.dirname(d);
  d = fs.realpathSync(d);
  for (;;) {
    if (fs.existsSync(path.join(d, '.git')) || d === fs.realpathSync(RACINE)) refus('la sortie serait dans le dépôt : ' + fichier);
    const p = path.dirname(d);
    if (p === d) return fichier;
    d = p;
  }
}

function principal(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--arbres' || argv[i] === '--reponses') o[argv[i].slice(2)] = true;
    else if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i];
  }
  const lire = k => JSON.parse(fs.readFileSync(o[k] || refus('--' + k + ' manque.'), 'utf8'));
  if (!o.sortie || (!o.arbres === !o.reponses)) { console.error('usage : --arbres --base --v7 --surcouche --sortie | --reponses --paquet --surcouche --sortie'); return 2; }
  horsDepot(o.sortie);
  const s = lire('surcouche');
  if (o.arbres) {
    const r = retouches(lire('base'), lire('v7'), s);
    fs.writeFileSync(o.sortie, JSON.stringify({arbres: r.arbres}, null, 1));
    r.journal.forEach(x => console.log('  ' + x));
    console.log('Écrit : ' + o.sortie + ' (' + Object.keys(r.arbres).join(', ') + ')');
    return 0;
  }
  const paquet = lire('paquet');
  controlerFormat(s);
  const P = copie(paquet);
  (s.operations || []).forEach(op => {
    const id = op.op === 'changer_sortie' ? op.case : op.id || op.case.id, c = caseDe(P, id);
    if (!c || (op.op === 'changer_sortie' && !(c.sorties || []).some(x => x.r === op.r && x.vers === op.vers)))
      refus('le paquet n\'a pas la retouche des arbres (' + id + ') : lancer --arbres puis sante7_paquet.js d\'abord.');
  });
  controlerTextes(P, s);
  P.reponses = blocReponses(s, paquet);
  controlerReferences(P, P.reponses);
  verifierArbres(P);
  intact(paquet, P);
  delete P.version;
  const h = crypto.createHash('sha256').update(JSON.stringify(P)).digest('hex').slice(0, 8);
  P.version = String(paquet.version || 'v7.0').split('-')[0] + '-' + String(s.version).split('.')[0] + '-' + h;
  controlerPaquet(P);
  fs.writeFileSync(o.sortie, JSON.stringify(P));
  console.log('Écrit : ' + o.sortie + ' (version ' + P.version + ')');
  return 0;
}

module.exports = {appliquer, retouches, assembler, horsDepot, principal, Refus};
if (require.main === module) {
  try { process.exit(principal(process.argv.slice(2))); } catch (e) { console.error('REFUSÉ : ' + e.message); process.exit(1); }
}
