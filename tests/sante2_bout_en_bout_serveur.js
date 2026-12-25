/* Santé 2, bout en bout : le VRAI code serveur (tous les apps-script/*.gs) chargé dans Node sur les faux services Google,
   servi en HTTP au vrai téléphone (tests/sante2_bout_en_bout_playwright.py). Seuls Google (tests/faux_google.js), le Drive,
   l'horloge et l'API d'Anthropic (compréhension d'une note, déclencheur) sont imités : aucune réponse de l'appli n'est écrite ici.
     POST /exec    = doPost du serveur
     POST /ctl     = réglage du monde par le test (heure, scène, lecture d'un onglet)
   Données : vaches INVENTÉES (98xx). Avec ARVORIK_CAS_DIR (cas vérifiés, hors dépôt), les numéros et les chiffres des vrais cas.
   Avec ARVORIK_V6_DIR (hors dépôt), le paquet santé et ses compléments ; sinon le paquet FAUX, sans compléments.
   node tests/sante2_bout_en_bout_serveur.js   → écrit « PORT n » */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const F = require('./faux_google');

const g = F.creer(), G = g.G;
g.charger(fs.readdirSync(path.join(F.RACINE, 'apps-script')).filter(f => f.endsWith('.gs'))
  .sort((a, b) => (a === 'Api.gs' ? -1 : b === 'Api.gs' ? 1 : a < b ? -1 : 1)).map(f => 'apps-script/' + f));

/* horloge du serveur : réglée par la scène, puis elle avance */
g.executer(`(function () {
  var Vrai = Date; var decalage = 0;
  function Faux(...a) { if (!new.target) return String(new Faux()); return Reflect.construct(Vrai, a.length ? a : [Vrai.now() + decalage], new.target); }
  Faux.prototype = Vrai.prototype; Faux.parse = Vrai.parse; Faux.UTC = Vrai.UTC; Faux.now = function () { return Vrai.now() + decalage; };
  Date = Faux; reglerHorloge_ = function (t) { decalage = Vrai.parse(t) - Vrai.now(); };
})()`);
/* le cache imité n'expire pas : on le vide quand l'heure ou la liste change (un vrai cache aurait expiré) */
const viderCache = () => Object.keys(g.cache).forEach(k => { if (!/^fait_/.test(k)) delete g.cache[k]; });
const heure = h => { G.reglerHorloge_(h); viderCache(); };

/* ---------- Drive imité : fichiers par identifiant, dossier des demandes de mise à jour ---------- */
const depot = {};
const fichierDe = texte => ({getBlob: () => ({getDataAsString: () => texte()}), getLastUpdated: () => new Date(1000)});
const textes = {};
const getFileById0 = G.DriveApp.getFileById;
G.DriveApp.getFileById = id => (textes[id] !== undefined ? fichierDe(() => textes[id]) : getFileById0(id));
G.DriveApp.getFolderById = id => {
  if (id !== 'DOSSIER_MAJ') throw new Error('dossier inconnu');
  return {getFilesByName: n => { let l = depot[n] !== undefined ? [n] : []; return {hasNext: () => l.length > 0, next: () => { l = []; return {setContent: s => { depot[n] = s; }, getBlob: () => ({getDataAsString: () => depot[n]})}; }}; },
    createFile: (n, s) => { depot[n] = s; return {}; }};
};

/* ---------- API d'Anthropic imitée : la note est « comprise », le déclencheur répond ---------- */
const appelsWeb = [];
G.UrlFetchApp = {fetch: (url, o) => {
  appelsWeb.push({url});
  if (/\/v1\/messages$/.test(url)) {
    const corps = JSON.parse(o.payload), e = JSON.parse(corps.messages[0].content), texte = String((e.note || {}).texte || '');
    const r = {texte_propre: texte, categorie: 'deja_vue', date_depart: null, actions: []};
    return {getResponseCode: () => 200, getContentText: () => JSON.stringify({type: 'message', stop_reason: 'end_turn', content: [{type: 'text', text: JSON.stringify(r)}], usage: {input_tokens: 1, output_tokens: 1}})};
  }
  return {getResponseCode: () => 200, getContentText: () => '{}'};
}};

/* ---------- personnes, réglages, paquet ---------- */
const CLES = {Kevin: 'KEVINCLETEST000001', Xavier: 'XAVIERCLETEST00001', Elise: 'ELISECLETEST000001'};
heure('2026-12-21T06:00:00');
g.props.API_CLES = JSON.stringify({[CLES.Kevin]: {prenom: 'Kevin', role: 'kevin', actif: true}, [CLES.Xavier]: {prenom: 'Xavier', role: 'salarie', actif: true}, [CLES.Elise]: {prenom: 'Elise', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}]);
const reglage = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(c) + ', ' + JSON.stringify(v) + ', "", "test")');
reglage('acces.semaine_test', 'non');
reglage('sante.v6.ouvert_pour', 'tous');
const CLE = 'sk-ant-api03-FAUX' + 'x'.repeat(40) + '-test';   // fausse clé de test
g.props.ANTHROPIC_API_KEY = CLE;
g.props.MAJ_DOSSIER = 'DOSSIER_MAJ';
g.props.MAJ_DECLENCHEUR_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_test/fire';
g.props.MAJ_DECLENCHEUR_JETON = 'jeton-de-test-inutile';

const V6 = process.env.ARVORIK_V6_DIR || '';
const lireTexte = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const paquet = V6 && lireTexte(path.join(V6, 'paquet', 'sante_v6_paquet.json')), compl = V6 && lireTexte(path.join(V6, 'sante_v6_complements.json'));
textes.PAQUET = paquet || fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8');
g.props.SANTE6_PAQUET_FICHIER = 'PAQUET';
if (paquet && compl) { textes.COMPL = compl; g.props.SANTE6_COMPLEMENTS_FICHIER = 'COMPL'; }

/* ---------- données des scènes ---------- */
const DIR = process.env.ARVORIK_CAS_DIR || '';
const lire = f => (DIR ? JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) : null);
const reels = lire('cas_reels_verifie.json'), dec = lire('cas_decembre_verifie.json');
const liste22 = DIR ? lire('../sources/listes_sante/liste_20261222_0620.json') : null;
const cas = (l, debut) => l.find(c => c.id.startsWith(debut)).entree;
const NORM = {lait: 40, rumination: 500, ingestion: 300, temp_lait_max: 38.6};
/* une vache de la liste du PC (normales inventées) */
function vache(numero, o = {}) {
  return {numero, nom: '', lactation: o.lactation || 3, jours_lactation: o.jours === undefined ? 120 : o.jours, robot: '101', niveau_attention: o.niveau || 10, criteres: o.criteres || [], pourquoi: o.pourquoi || [],
    mesures: {dernieres_24h: Object.assign({lait: 40, rumination: 500, ingestion: 300, temp_lait_max: 38.6}, o.d || {})}, normale: Object.assign({}, NORM, o.n || {}),
    v6: Object.assign({quartiers: o.q || {AVG: {conductivite: 5}, AVD: {conductivite: 5}, ARG: {conductivite: 5}, ARD: {conductivite: 5}}}, o.v6 || {})};
}
const c1 = reels ? cas(reels, 'cas1-') : null, c2 = reels ? cas(reels, 'cas2a') : null, c3 = reels ? cas(reels, 'cas3a') : null;
const d1 = dec ? cas(dec, 'DEC-01') : null;
/* les 3 vaches du lot qui ont fini d'apprendre le plus récemment (numéros lus dans le cas, jamais écrits ici) */
const fins = c2 ? c2.fin_apprentissage : null;
const autres = fins ? Object.keys(fins).filter(n => fins[n]).sort((a, b) => fins[b].localeCompare(fins[a])).slice(0, 3) : ['9802', '9803', '9804'];
const N = {apprend: c1 ? c1.vache : '9801', pousse: autres[0], grave: autres[1], fini: autres[2], mamelle: c3 ? c3.vache : '9850', cellules: d1 ? d1.animal : '9860'};
const NOTE = c1 ? c1.note_kevin.texte_propre : 'Toutes ces vaches viennent de Plessala et ne connaissent pas le robot de traite. C\'est normal qu\'elles ne viennent pas au robot.';

/* les champs neufs du PC (ARCH § 2.1) ; o.apprend = elle apprend encore le robot */
const champs = (h, genere, o) => {
  const t = new Date(Date.parse(genere) - h * 3600000), p = x => String(x).padStart(2, '0');
  return Object.assign({heures_sans_robot: h, derniere_traite: t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()) + 'T' + p(t.getHours()) + ':' + p(t.getMinutes()),
    origine: 'plessala', groupe_robot: o.groupe || 'Traites matin/soir', apprend_robot: o.apprend === null ? null : !!o.apprend, apprentissage_fini_le: o.fini || null}, o.plus || {});
};
const vivant = (numero, h, genere, o = {}) => vache(numero, {jours: o.jours === undefined ? 40 : o.jours, lactation: o.lactation, v6: champs(h, genere, o), d: o.d, n: o.n, pourquoi: o.pourquoi});

/* scène 2 : le lendemain. « apprend » apprend toujours ; « grave » a un vrai signe (T° du lait 40,2, construit) ; « fini » a fini d'apprendre */
function scene2(genere) {
  let vaches, entete = {};
  const apprend = vivant(N.apprend, c1 ? c1.heures_sans_traite : 14.3, genere, {apprend: true, jours: 3, lactation: 3});
  if (liste22) {
    entete = Object.assign({}, liste22); vaches = liste22.vaches.map(v => Object.assign({}, v, {v6: Object.assign({}, v.v6)}));
    const i = vaches.findIndex(v => String(v.numero) === N.apprend);
    const v = vaches[i];
    v.v6 = Object.assign(v.v6, champs(c1.heures_sans_traite, genere, {apprend: true}), {derniere_traite: c1.derniere_traite_reussie});
    const m = vaches.find(x => String(x.numero) === N.mamelle);
    m.v6.derniere_traite = c3.derniere_traite_reussie; m.v6.heures_sans_robot = c3.heures_depuis_traite;
    vaches = vaches.filter(x => ![N.pousse, N.grave, N.fini, N.cellules].includes(String(x.numero)));
  } else {
    vaches = [apprend, vache(N.mamelle, {jours: 268, lactation: 2, criteres: ['Chute de lait', 'Indication Cellules'], q: {AVG: {conductivite: 63}, AVD: {conductivite: 64}, ARG: {conductivite: 73, alerte: true}, ARD: {conductivite: 64}},
      d: {lait: 24.9, temp_lait_max: 39.7}, n: {lait: 34.8}, v6: {heures_sans_robot: 8.65, derniere_traite: '2026-12-21T21:41', cellules: 733}})];
  }
  /* « apprend_robot » inconnu et groupe ordinaire : seule la règle validée la veille peut expliquer leur retard */
  vaches.push(vivant(N.pousse, 14, genere, {apprend: null, groupe: 'Primipares'}));
  vaches.push(vivant(N.grave, 13, genere, {apprend: null, groupe: 'Primipares', d: {temp_lait_max: 40.2}}));
  vaches.push(vivant(N.fini, 14, genere, {apprend: false, fini: c2 ? c2.fin_apprentissage[N.fini] : '2026-12-16', jours: 60}));
  /* cellules > 1 million sans autre signe */
  const cel = d1 ? Number((d1.motifs_horizon.find(m => m.motif === 'Indication Cellules') || {}).valeur) : 2150;
  vaches.push(vache(N.cellules, {jours: d1 ? d1.jours_lait : 176, lactation: 2, criteres: ['Indication Cellules'], v6: {cellules: cel, cellules_max_48h: cel, heures_sans_robot: 7}}));
  return Object.assign(entete, {genere_le: genere, passage: '5h', vaches});
}
/* scène 1 : le matin où Kevin explique. Mêmes mesures que le lendemain ; les 4 vaches « apprennent encore » (CONSTRUIT
   pour les trois autres) et sont en retard au robot */
function scene1(genere) {
  const s = scene2(genere), heures = {[N.apprend]: c1 ? c1.heures_sans_traite + 6 : 20, [N.pousse]: 14, [N.grave]: 15, [N.fini]: 16};
  s.vaches = s.vaches.filter(v => heures[v.numero] !== undefined || heures[String(v.numero)] !== undefined).map(v => {
    const x = Object.assign({}, v, {mesures: {dernieres_24h: Object.assign({}, v.mesures.dernieres_24h)}, v6: Object.assign({}, v.v6)});
    if (String(v.numero) === N.grave) x.mesures.dernieres_24h.temp_lait_max = 38.6;
    Object.assign(x.v6, champs(heures[String(v.numero)], genere, {apprend: true}));
    return x;
  });
  return s;
}
const SCENES = {'21': ['2026-12-21T06:44:00', () => scene1('2026-12-21T05:03:00')],
  '22': ['2026-12-22T06:25:00', () => scene2('2026-12-22T06:20:00')],
  '25': ['2026-12-25T06:25:00', () => scene2('2026-12-25T06:20:00')]};

function poserListe(nom) {
  const [h, f] = SCENES[nom];
  heure(h);
  textes.LISTE = JSON.stringify(f()); g.props.SANTE_LISTE_FICHIER = 'LISTE';
  viderCache();
}

const ctl = {
  infos: () => ({N, note: NOTE, cles: CLES, reel: !!DIR, paquet: !!paquet, complements: !!(paquet && compl)}),
  scene: d => { poserListe(d.nom); return {heure: SCENES[d.nom][0]}; },
  heure: d => { heure(d.heure); return {}; },
  onglet: d => ({lignes: JSON.parse(JSON.stringify((g.feuilles[d.nom] || {d: []}).d))}),
  web: () => ({appels: appelsWeb, demandes: depot}),
  api: d => g.appel(CLES[d.qui], d.action, d.donnees || {})
};

const srv = http.createServer((req, rep) => {
  const morceaux = [];
  req.on('data', m => morceaux.push(m));
  req.on('end', () => {
    let out;
    try {
      const corps = Buffer.concat(morceaux).toString('utf8');
      if (req.url === '/exec') out = G.doPost({postData: {contents: corps}}).s;
      else { const d = JSON.parse(corps); out = JSON.stringify(ctl[d.op](d)); }
    } catch (e) { rep.statusCode = 500; out = JSON.stringify({ok: false, erreur: 'PONT : ' + (e.stack || e.message)}); }
    rep.setHeader('content-type', 'application/json'); rep.end(out);
  });
});
srv.listen(0, '127.0.0.1', () => console.log('PORT ' + srv.address().port));
