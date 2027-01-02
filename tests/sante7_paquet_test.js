/* Santé v7 – outils/sante7_paquet.js : assemblage, marques, refus. Tout est INVENTÉ (produits, doses, délais) : la base est
   tests/donnees/sante6_paquet_FAUX.json, la « v7 » est fabriquée ici. Les fichiers sont écrits dans un dossier temporaire.
   Usage : node tests/sante7_paquet_test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const RACINE = path.join(__dirname, '..');
const OUTIL = path.join(RACINE, 'outils', 'sante7_paquet.js');
const T = require(OUTIL);
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
const copie = o => JSON.parse(JSON.stringify(o));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sante7_'));

/* ---------- la base FAUSSE ---------- */
const BASE = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8'));
BASE.version = 'FAUX-base-1';

/* ---------- la « v7 » FAUSSE ---------- */
const delai = (h, type, texte, depart) => Object.assign({h, type: type || 'notice', notice_h: h, minimum_h: h, texte: texte || 'FAUX ' + h + ' h'}, depart ? {depart} : {});
function ligne(code, n, besoin, ch, produit, nom, plus) {
  return Object.assign({id: code + '#' + n, besoin, choix_id: code + '/' + besoin + '/' + ch, produit, produit_nom: nom, choix: 1,
    condition: {texte: 'FAUX', si: []}, categorie: 'vache', voie: 'intramammaire', voies: ['intramammaire'], voies_salarie: ['intramammaire'], mode: 'par_quartier',
    dose_fixe: 1, unite: 'seringue', nb: 1, rythme_texte: 'FAUX 1 fois', delai: {lait: delai(48), viande: delai(240)}, qui: ['salarie_forme'], qui_texte: 'salarié formé',
    verifie_pdf: true, texte_source: 'FAUX texte inventé'}, plus || {});
}
const choix = (code, besoin, n, produit, nom, lignes, plus) => Object.assign({id: code + '/' + besoin + '/' + n, rang: n, rang_kevin: null, source: 'v6', produit, produit_nom: nom, usage: 'notice',
  suivi_stock: true, condition: {texte: 'FAUX', si: []}, lignes, appel_texte: null, pourquoi: 'FAUX', note_direction: 'FAUX note'}, plus || {});
const besoin = (id, titre, chx, plus) => Object.assign({id, titre, choix: chx, si_rien: {type: 'appeler', texte: 'FAUX : appeler.'}}, plus || {});
const carte = (code, besoins, lignes, plus) => Object.assign({code, nom: 'FAUX ' + code, appareil: 'FAUX', statut: 'complet', ordonnance: {statut: 'sans_objet', date: '', texte: ''},
  qui: ['salarie_forme'], qui_texte: 'salarié formé', consignes: [], texte: {}, controles: [], bandeaux: [], besoins, lignes, v7: {change: true}}, plus || {});

const DEUX = 'FAUX : 2 j après le vêlage si le tarissement est long ; sinon 20 j après le traitement';
const NOTE4 = 'FAUX : la notice dit : chacun des 4 quartiers.';
function v7Faux() {
  const x01 = copie(BASE.cartes['X-01']);
  x01.v7 = {change: true};
  x01.lignes[1].max_par_point_ml = 7;                                     // la v7 FAUSSE change la valeur visée par la règle QK-02
  x01.lignes.forEach(l => { delete l.variantes; });
  const cartes = {
    'X-01': x01,
    'M-05A': carte('M-05A', [
      besoin('antibiotique', 'FAUX antibiotique', [
        choix('M-05A', 'antibiotique', 1, 'P-801', 'FAUX Cepravin', ['M-05A#4']),
        choix('M-05A', 'antibiotique', 2, 'P-802', 'FAUX Autre', ['M-05A#1', 'M-05A#2'])])
    ], [
      ligne('M-05A', 1, 'antibiotique', 2, 'P-802', 'FAUX Autre', {texte_source: DEUX, delai: {lait: delai(48, 'notice', 'FAUX 2 j après le vêlage', 'velage'), viande: delai(240)}}),
      ligne('M-05A', 2, 'antibiotique', 2, 'P-802', 'FAUX Autre', {texte_source: DEUX, delai: {lait: delai(480, 'notice', 'FAUX 20 j après le traitement'), viande: delai(240)}}),
      ligne('M-05A', 4, 'antibiotique', 1, 'P-801', 'FAUX Cepravin', {mode: 'fixe', dose_fixe: 4, delai: {viande: delai(240),
        lait: Object.assign(delai(96, 'notice', 'FAUX', 'velage'), {et: [{depart: 'velage', h: 96}, {depart: 'derniere_administration', h: 720}], regle: 'la_plus_tardive'})}})
    ], {v7: {change: true, note_encyclopedie: NOTE4}}),
    'V-03': carte('V-03', [
      besoin('antibiotique', 'FAUX antibiotique (seulement si fièvre ou état général atteint)', [choix('V-03', 'antibiotique', 1, 'P-803', 'FAUX Trois', ['V-03#1'])]),
      besoin('anti_inflammatoire', 'FAUX anti-inflammatoire', [choix('V-03', 'anti_inflammatoire', 1, 'P-804', 'FAUX Quatre', ['V-03#2'], {condition: {texte: 'si fièvre', si: []}})], {exige: 'antibiotique', exige_texte: 'FAUX : appeler.'})
    ], [
      ligne('V-03', 1, 'antibiotique', 1, 'P-803', 'FAUX Trois', {voie: 'IM', voies: ['IM'], voies_salarie: ['IM'], mode: 'fixe', dose_fixe: 3, unite: 'mL'}),
      ligne('V-03', 2, 'anti_inflammatoire', 1, 'P-804', 'FAUX Quatre', {voie: 'SC', voies: ['SC'], voies_salarie: ['SC'], mode: 'fixe', dose_fixe: 5, unite: 'mL'})
    ])
  };
  /* tarissement : la phrase qui interdit est sur l'obturateur ; M-05B n'est visé par aucune règle avant l'ajout */
  const interdit = {condition: {texte: 'FAUX : jamais si mammite clinique en cours', si: []}};
  cartes['M-05A'].besoins.push(besoin('obturateur', 'FAUX obturateur', [choix('M-05A', 'obturateur', 1, 'P-805', 'FAUX Bouchon', ['M-05A#3'], interdit)]));
  cartes['M-05A'].lignes.push(ligne('M-05A', 3, 'obturateur', 1, 'P-805', 'FAUX Bouchon'));
  cartes['M-05B'] = carte('M-05B', [besoin('antibiotique', 'FAUX antibiotique', [choix('M-05B', 'antibiotique', 1, 'P-806', 'FAUX Six', ['M-05B#1'])]),
    besoin('obturateur', 'FAUX obturateur', [choix('M-05B', 'obturateur', 1, 'P-805', 'FAUX Bouchon', ['M-05B#3'], interdit)])], [
    ligne('M-05B', 1, 'antibiotique', 1, 'P-806', 'FAUX Six', {texte_source: DEUX, delai: {lait: delai(48, 'notice', 'FAUX 2 j après le vêlage', 'velage'), viande: delai(240)}}),
    ligne('M-05B', 3, 'obturateur', 1, 'P-805', 'FAUX Bouchon')], {v7: {change: true, note_encyclopedie: NOTE4}});
  /* M-05B#2 : l'autre des deux dates */
  cartes['M-05B'].besoins[0].choix[0].lignes.push('M-05B#2');
  cartes['M-05B'].lignes.push(ligne('M-05B', 2, 'antibiotique', 1, 'P-806', 'FAUX Six', {texte_source: DEUX, delai: {lait: delai(480, 'notice', 'FAUX 20 j après le traitement'), viande: delai(240)}}));
  const produits = {};
  [['P-805', 'FAUX Bouchon'], ['P-806', 'FAUX Six'], ['P-801', 'FAUX Cepravin'], ['P-802', 'FAUX Autre'], ['P-803', 'FAUX Trois'], ['P-804', 'FAUX Quatre']].forEach(([id, nom]) => {
    produits[id] = {id, code: '', nom, statut: id === 'P-801' ? 'a_finir' : 'garde', classes: [], remplace_par: null,
      conditionnement: {unite: 'seringue', contenance: 1, unite_contenance: 'seringue'}, ordonnance: {statut: id === 'P-801' ? 'declaree' : 'recue', texte: 'FAUX'}, noms_horizon: []};
  });
  return {format: 'arvorik-cartes-v7-1', version: 'v7.0-FAUX-2027-01-02', base_paquet: 'FAUX-base-1', cartes, produits,
    regles: [{id: 'N-01', texte: 'FAUX rappel', type: 'rappel', niveau: 'rappel', quand: {}, si: [], demander: [], message: 'FAUX', appel: null},
      {id: 'N-19', texte: 'FAUX : interdit avec une mammite.', type: 'interdit', niveau: 'bloquant', quand: {produits: ['P-801']}, message: 'FAUX : pas ce produit.', appel: 'formule',
        si: [{fait: 'etat.mammite_clinique', op: '=', valeur: true}], demander: [{fait: 'etat.mammite_clinique', question: 'FAUX mammite en cours ?', type: 'oui_non'}]}],
    arbres: {}, ordonnances_a_photographier: [], exceptions_s03: [], accords_a_demander: []};
}

let n = 0;
function ecrire(nom, o) { const f = path.join(TMP, (++n) + '_' + nom + '.json'); fs.writeFileSync(f, JSON.stringify(o)); return f; }
function lancer(args) { const r = cp.spawnSync(process.execPath, [OUTIL].concat(args), {encoding: 'utf8'}); return {code: r.status, texte: r.stdout + r.stderr}; }
/* fabrique avec les fichiers donnés → {code, texte, sortie, paquet, refuse, rapport} */
function fabriquer(opts) {
  opts = opts || {};
  const dir = fs.mkdtempSync(path.join(TMP, 'f_')), sortie = path.join(dir, 'paquet.json');
  const args = ['--base', ecrire('base', opts.base || BASE), '--v7', ecrire('v7', opts.v7 || v7Faux()), '--sortie', sortie];
  if (opts.retouches) args.push('--retouches', ecrire('retouches', opts.retouches));
  if (opts.reglages) args.push('--reglages', ecrire('reglages', opts.reglages));
  const r = lancer(args), refuse = path.join(dir, 'paquet.NON_CONFORME.json');
  const lu = fs.existsSync(sortie) ? sortie : fs.existsSync(refuse) ? refuse : null;
  const rapport = path.join(dir, 'controle_paquet_v7.md');
  return {code: r.code, texte: r.texte, sortie, refuse, existe: fs.existsSync(sortie), paquet: lu ? S6.paquet.completer(JSON.parse(fs.readFileSync(lu, 'utf8'))) : null,
    rapport: fs.existsSync(rapport) ? fs.readFileSync(rapport, 'utf8') : ''};
}
const refuse = (r, motif, m) => ok(r.code === 1 && !r.existe && fs.existsSync(r.refuse) && motif.test(r.rapport), m + (r.code === 1 && motif.test(r.rapport) ? '' : ' — ' + r.texte.slice(0, 900)));
const avec = fn => { const v = v7Faux(); fn(v); return fabriquer({v7: v}); };

/* ---------- assemblage et marques ---------- */
const bon = fabriquer({});
ok(bon.code === 0 && bon.existe, 'assemblage : paquet conforme écrit' + (bon.code ? ' — ' + bon.texte : ''));
const P = bon.paquet, L = {};
Object.values(P.cartes).forEach(c => c.lignes.forEach(l => { L[l.id] = l; }));
ok(P.format === 'arvorik-sante6-2' && /^v7\.0-2027-01-02-[0-9a-f]{8}-FAUX$/.test(P.version), 'format 2 et version liée au contenu : ' + P.version);
ok(P.cartes['X-02'] && P.cartes['M-05A'] && P.produits['P-801'] && P.regles.some(r => r.id === 'N-01') && Array.isArray(P.direction.v7.cas_ouverts) && Array.isArray(P.direction.annexe_e),
  'cartes, produits, règles et bloc direction : base gardée, v7 ajoutée');
ok(L['M-05A#1'].quartiers_tous === true && L['M-05A#2'].quartiers_tous === true && L['M-05A#4'].quartiers_tous === undefined, 'quartiers_tous posé sur les lignes par quartier seulement');
ok(['M-05A#1', 'M-05A#2'].every(id => { const d = L[id].delai.lait; return d.et_derive === true && d.regle === 'la_plus_tardive' && d.et[0].h === 48 && d.et[1].h === 480 && / ET .*la date la plus tardive$/.test(d.texte); }),
  'deux dates du lait posées sur les deux lignes (et_derive)');
ok(L['M-05A#1'].delai.lait.h === 48 && L['M-05A#2'].delai.lait.h === 480 && !L['M-05A#4'].delai.lait.et_derive, 'les heures d\'origine ne changent pas ; une ligne déjà « et » n\'est pas remarquée');
ok(P.cartes['V-03'].besoins[0].demande.fait === 'etat.v7_v_03_antibiotique' && P.cartes['V-03'].besoins[1].demande.question === 'Elle a de la fièvre ?', 'questions posées à partir des textes de la v7');
ok(/vêlée au jour 5 : lait au jour 20/.test(bon.rapport) && /vêlée au jour 30 : lait au jour 32/.test(bon.rapport), 'P1 essayé : la plus tardive des deux dates (rapport)');
ok(/7 lignes sur 7|lignes sur \d+ identiques à la v7/.test(bon.rapport) && /delai\.lait\.et_derive/.test(bon.rapport), 'rapport : compte des lignes identiques et liste des ajouts');
const qk = P.reglages.filter(q => q.id === 'QK-02')[0];
ok(qk.options.every(o => !o.effets.length) && /QK-02, option « A » : ligne X-01#2/.test(bon.rapport) && S6.paquet.preparer(P, {'sante.v6.qk02': 'A'}).cartes['X-01'].lignes[1].max_par_point_ml === 7,
  'effet d\'une règle en attente qui écraserait la v7 : retiré et signalé');

/* ---------- prudence de la direction : mammite en cours → aucun produit de tarissement ---------- */
{
  require(path.join(RACINE, 'sante6', 'doses.js')); require(path.join(RACINE, 'sante6', 'controles.js')); require(path.join(RACINE, 'sante6', 'choix.js')); require(path.join(RACINE, 'sante6', 'paquet.js'));
  const prep = S6.paquet.preparer(P, {});
  const ctx = mammite => ({maintenant: '2027-01-05T08:00:00+01:00', animal: {numero: '0000', categorie: 'vache', poids_kg: 700, poids_source: 'pese', gestante: true, gestation_j: 220},
    etat: mammite === undefined ? {} : {mammite_clinique: mammite}, en_cours: [], utilisateur: {prenom: 'Essai', role: 'salarie', direction: false}, reglages: {},
    reponses_securite: mammite === undefined ? {} : {'etat.mammite_clinique': mammite}});
  ['M-05A', 'M-05B'].forEach(code => {
    ok(S6.choix.choisir(prep, code, ctx(), null).questions.some(q => q.fait === 'etat.mammite_clinique'), code + ' : la question « mammite en cours ? » est posée');
    const oui = S6.choix.choisir(prep, code, ctx(true), null);
    ok(!oui.lignes.length && oui.besoins.every(b => b.etat !== 'retenu') && oui.besoins[0].etat === 'appeler' && /jamais si mammite clinique en cours/.test(oui.besoins[0].appel.texte),
      code + ' : mammite « oui » → aucun produit, « appeler » avec la phrase de la v7');
    ok(S6.choix.choisir(prep, code, ctx(false), null).lignes.length === 2, code + ' : mammite « non » → antibiotique et obturateur');
  });
  ok(/ajout de prudence de la direction, 02\/01\/2027/.test(bon.rapport) && /N-19/.test(bon.rapport), 'rapport : l\'écart voulu est noté');
  const p = JSON.parse(fs.readFileSync(bon.sortie, 'utf8'));
  p.regles.filter(r => r.id === 'N-19')[0].quand.produits = ['P-801'];
  const r = lancer(['--verifier', ecrire('sans_prudence', p), '--v7', ecrire('v7', v7Faux())]);
  ok(r.code === 1 && /N-19 : marque « quand » absente/.test(r.texte) && /M-05B, mammite en cours.*produit encore proposé/.test(r.texte), '--verifier refuse un paquet sans l\'ajout de prudence');
  refuse(avec(v => { v.regles = v.regles.filter(x => x.id !== 'N-19'); }), /Règle N-19 \(mammite en cours\) absente/, 'règle N-19 absente de la v7 : refusé');
}

/* ---------- --verifier : une valeur changée d'un chiffre ---------- */
const v7f = ecrire('v7', v7Faux());
ok(lancer(['--verifier', bon.sortie, '--v7', v7f]).code === 0, '--verifier accepte le paquet fabriqué');
[['dose_fixe', l => { l.dose_fixe = 6; }], ['delai.lait.h', l => { l.delai.lait.h = 49; }], ['voie', l => { l.voie = 'IM'; }]].forEach(([champ, changer]) => {
  const p = JSON.parse(fs.readFileSync(bon.sortie, 'utf8'));
  changer(p.cartes['V-03'].lignes[1]);
  const r = lancer(['--verifier', ecrire('change', p), '--v7', v7f]);
  ok(r.code === 1 && r.texte.indexOf('V-03#2') >= 0 && r.texte.indexOf('« ' + champ + ' »') >= 0, 'valeur changée (' + champ + ') : refusé, avec la ligne et le champ');
});
{
  const p = JSON.parse(fs.readFileSync(bon.sortie, 'utf8'));
  p.reglages.filter(q => q.id === 'QK-02')[0].options[0].effets.push({cible: 'ligne', id: 'X-01#2', champs: {max_par_point_ml: 5}});
  const r = lancer(['--verifier', ecrire('qk', p), '--v7', v7f]);
  ok(r.code === 1 && /changé par la v7/.test(r.texte), '--verifier refuse un effet QK qui vise une ligne changée');
}

/* ---------- refus ---------- */
{ const b = copie(BASE); b.version = 'FAUX-base-2'; refuse(fabriquer({base: b}), /écrite sur « FAUX-base-1 »/, 'base d\'une autre version : refusée'); }
refuse(avec(v => { v.cartes['M-05A'].lignes[0].texte_source = 'FAUX : rien'; v.cartes['M-05A'].lignes[1].texte_source = 'FAUX : rien'; }), /ne sont pas retrouvés dans le texte source/, 'texte-preuve des deux dates absent : refusé');
refuse(avec(v => { v.cartes['M-05A'].v7.note_encyclopedie = 'FAUX'; }), /chacun des 4 quartiers/, 'texte-preuve des 4 quartiers absent : refusé');
refuse(avec(v => { v.cartes['V-03'].besoins[0].titre = 'FAUX antibiotique'; }), /V-03\/antibiotique : texte/, 'texte-preuve d\'une question absent : refusé');
refuse(avec(v => { v.cartes['V-03'].lignes[0].delai.viande = Object.assign(delai(240), {h: 216}); }), /V-03#1 : délai viande de 216 h, sous la notice/, 'délai sous la notice : refusé');
refuse(avec(v => {
  v.exceptions_s03 = [1, 2, 3, 4].map(() => ({produit: 'P-803', cartes: ['V-03']}));
  v.cartes['V-03'].lignes[0].exception_s03 = 'FAUX';
}), /4 exceptions à la règle S-03/, '4e exception à S-03 : refusée');
refuse(avec(v => { v.cartes['V-03'].lignes[0].exception_s03 = 'FAUX'; }), /V-03#1 : exception à S-03 qui n'est pas dans la liste/, 'ligne marquée exception hors liste : refusée');
refuse(avec(v => { const l = v.cartes['V-03'].lignes[0]; l.voie = 'IV'; l.voies = ['IV']; l.voies_salarie = ['IV']; }), /V-03#1 : injection en veine ouverte au salarié/, 'veine ouverte au salarié : refusée');
refuse(avec(v => { v.cartes['V-03'].lignes[0].rythme_texte = 'FAUX 12 €'; }), /mot de prix/, 'prix : refusé');
refuse(avec(v => { v.cartes['V-03'].lignes[0].rythme_texte = 'FAUX, demander au D' + 'r Fictif'; }), /nom interdit/, 'nom de vétérinaire : refusé');

/* ---------- retouches ---------- */
{
  const id = Object.keys(BASE.arbres)[0], a = copie(BASE.arbres[id]);
  a.titre = 'FAUX retouché';
  const r = fabriquer({retouches: {arbres: {[id]: a}}});
  ok(r.code === 0 && r.paquet.arbres[id].titre === 'FAUX retouché', 'retouche d\'un arbre entier : acceptée' + (r.code ? ' — ' + r.texte : ''));
  refuse(fabriquer({retouches: {arbres: {[id]: a}, cartes: {}}}), /ne doit contenir que des arbres/, 'retouche qui contient une carte : refusée');
  const b = copie(a); b.cases[Object.keys(b.cases)[0]].cartes = ['ZZ-99'];
  refuse(fabriquer({retouches: {arbres: {[id]: b}}}), /cartes inexistantes/, 'retouche qui cite une carte inexistante : refusée');
}

/* ---------- sortie, usage, essai sans base ---------- */
{
  const base = ecrire('base', BASE), dedans = path.join(RACINE, 'tests', 'paquet_interdit.json');
  const r = lancer(['--base', base, '--v7', v7f, '--sortie', dedans]);
  ok(r.code === 2 && !fs.existsSync(dedans) && /dépôt/.test(r.texte), 'sortie dans le dépôt : refusée, rien écrit');
  ok(T.dansUnDepot(path.join(RACINE, 'nouveau', 'x.json')) && !T.dansUnDepot(path.join(TMP, 'x.json')), 'dépôt reconnu, dossier temporaire accepté');
  ok(lancer(['--v7', v7f]).code === 2, 'arguments manquants : code 2');
  ok(lancer(['--essai-sans-base', '--v7', v7f, '--sortie', path.join(TMP, 'sans_mot.json')]).code === 2, 'essai sans base : le mot ESSAI est obligatoire');
  const essai = path.join(TMP, 'essai', 'x.ESSAI.json');
  const e = lancer(['--essai-sans-base', '--v7', v7f, '--sortie', essai]);
  ok(e.code === 0 && JSON.parse(fs.readFileSync(essai, 'utf8')).version === 'ESSAI-sans-base', 'essai sans base : paquet ESSAI' + (e.code ? ' — ' + e.texte : ''));
  ok(lancer(['--verifier', essai, '--v7', v7f]).code === 1, '--verifier refuse toujours un paquet d\'essai');
}

/* ---------- le format 1 est contrôlé comme avant ---------- */
{
  const O6 = require(path.join(RACINE, 'outils', 'sante6_paquet.js'));
  const J = O6.nouveauJournal(), p1 = S6.paquet.completer(copie(BASE));
  O6.controler(p1, J, {reel: false, noms: ['Fictif']});
  const p = S6.paquet.completer(copie(BASE)); p.produits['P-901'].statut = 'a_finir';
  const J2 = O6.nouveauJournal(); O6.controler(p, J2, {reel: false, noms: []});
  ok(!J.erreurs.some(e => /format|statut/.test(e)) && J2.erreurs.some(e => /P-901 : statut « a_finir »/.test(e)), 'format 1 : « a_finir » reste refusé, pas de nouvelle erreur de format');
}

fs.rmSync(TMP, {recursive: true, force: true});
console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
