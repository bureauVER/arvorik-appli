/* v0.6.0 – Test du lot 7 « Santé du troupeau » et du socle de la santé v6.
   1. apps-script/Sante6Troupeau.gs avec les services Google imités (tests/faux_google.js) et le paquet inventé
      (tests/donnees/sante6_paquet_FAUX.json) : droits, seuils écrits seulement, donnée absente = « sans_donnee », 5 mammites en
      7 jours → rouge + fiche T-7.1, un seul message rouge par jour, seuils choisis par Kevin, suivi, Ma journée, veille.
   2. Socle : même version sur le téléphone (config.js, sw.js) et côté serveur (API_VERSION, S6.C), scripts sante6/*.js dans index.html et sw.js, modules
      dans config.js, lectures gardées, ouvertPour lu avant « Kevin voit tout » (téléphone et serveur), bloc v6 de la liste santé,
      réglages de la santé v6 (décisions de Kevin du 20/12).
   3. modules/troupeau.js (affichage sans navigateur) : seulement l'orange et le rouge, « Rien à signaler », bouton de la fiche.
   Avec ARVORIK_V6_DIR=<dossier hors dépôt> : déclencheurs réels (paquet construit, sinon declencheurs_T.json) : aucune alerte
   sans donnée, chaque déclencheur a son calcul, Kevin choisit « 5 en 7 jours » → rouge T-7.1. Sinon ces tests sont sautés.
   Usage : node tests/sante6_troupeau_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const F = require('./faux_google');
let nOk = 0, nKo = 0, nSkip = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const saute = m => { nSkip++; console.log('SAUTE ' + m); };
const RACINE = path.join(__dirname, '..');
const lireF = f => fs.readFileSync(path.join(RACINE, f), 'utf8');
const FAUX = JSON.parse(lireF('tests/donnees/sante6_paquet_FAUX.json'));
const p2 = n => String(n).padStart(2, '0');
const jourDe = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const ilYa = n => { const d = new Date(); d.setDate(d.getDate() - n); return jourDe(d); };
const AUJ = ilYa(0);

/* ---------- fabrique de serveur de test ---------- */
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001', E = 'ELISECLETEST000001';
function serveur(paquet) {
  const g = F.creer().charger(['apps-script/Api.gs', 'sante6/contrat.js', 'apps-script/Sante6Troupeau.gs']);
  g.props.API_CLES = JSON.stringify({
    KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true},
    ELISECLETEST000001: {prenom: 'Elise', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  /* sources imitées (les vrais lecteurs sont dans Sante.gs, Kpi.gs… : ici des données inventées) */
  g.executer('var PAQUET_TEST = ' + JSON.stringify(paquet) + '; function sante6Paquet_() { if (!PAQUET_TEST) throw new Error("pas de paquet"); return PAQUET_TEST; }'
    + ' var H_TEST = null, K_TEST = null, KM_TEST = null;'
    + ' function santeHorizonLignesOnglet_(j) { return H_TEST; } function kpiLireTable_() { return K_TEST; } function kpiLireMois_() { return KM_TEST; }');
  return g;
}
const regler = (g, cle, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(cle) + ', ' + JSON.stringify(v) + ', "", "test")');
const horizon = (g, l) => g.executer('H_TEST = ' + JSON.stringify(l === null ? null : l.map(([animal, j, maladie]) => ({animal, date: ilYa(j), maladie, produit: 'FAUX', dose: '', delai_lait: '', ref: animal + j}))));
const oublier = g => { delete g.cache.s6t_etat_v1; };
const alertesOnglet = g => (g.feuilles.Alertes ? g.feuilles.Alertes.d.slice(1) : []);
const messages = g => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []);
const CINQ = [['9901', 0, 'Mammite'], ['9902', 1, 'mammite clinique'], ['9903', 3, 'Mammite'], ['9904', 5, 'Mammite AVG'], ['9905', 6, 'Mammite']];

/* ========== 1. droits (temps 1, temps 2, retour arrière) ========== */
let g = serveur(FAUX), r;
horizon(g, []);
r = g.appel(E, 'troupeau.etat', {});
ok(!r.ok && /accès/.test(r.erreur || ''), 'temps 1 (Kevin ; Xavier) : un salarié n\'ouvre pas la santé du troupeau (' + (r.erreur || '') + ')');
r = g.appel(K, 'troupeau.etat', {});
ok(r.ok && Array.isArray(r.alertes) && r.direction === true, 'Kevin lit l\'état (direction)');
r = g.appel(X, 'troupeau.etat', {});
ok(r.ok && r.direction === true, 'Xavier (rôle salarié) lit l\'état, en direction (réglage sante.v6.direction)');
regler(g, 'sante.v6.ouvert_pour', 'tous');
r = g.appel(E, 'troupeau.etat', {});
ok(r.ok && r.direction === false && !('sans_seuil' in r) && !('sans_donnee' in r), 'temps 2 (tous) : Elise lit l\'état, sans la liste réservée à la direction');
regler(g, 'sante.v6.ouvert_pour', 'non');
r = g.appel(K, 'troupeau.etat', {});
ok(!r.ok, 'retour arrière (non) : fermé pour tout le monde, Kevin compris');
ok(g.executer('droitModuleApi_({prenom: "Kevin", role: "kevin"}, "troupeau")') === false, 'socle serveur : mod_troupeau_ouvert_ lu avant « Kevin voit tout »');
ok(g.executer('sante6TroupeauVeille_(null).ferme') === true, 'veille : rien n\'est calculé ni envoyé quand la v6 est fermée pour tous');
regler(g, 'sante.v6.ouvert_pour', '');

/* ========== 2. 5 mammites en 7 jours → rouge + fiche T-7.1 (cas de test de la mission) ==========
   Le paquet FAUX porte un seuil d'EXEMPLE (rouge 5 sur 7 jours) : ce n'est pas un seuil du PDF (« 5 cas en 7 jours » n'y est pas ;
   avec les vraies données, T-7.1/D2 reste « sans seuil » jusqu'au choix de Kevin : voir § 10). */
oublier(g);
horizon(g, CINQ.concat([['9901', 2, 'Mammite'], ['9906', 7, 'Mammite'], ['9907', 1, 'Boiterie']]));
let et = g.appel(K, 'troupeau.etat', {});
const m71 = (et.alertes || []).find(a => a.declencheur === 'T-7.1/d1');
ok(et.ok && m71 && m71.niveau === 'rouge' && m71.fiche === 'T-7.1' && m71.valeur === 5, '5 vaches en mammite en 7 jours → alerte ROUGE, fiche T-7.1 (valeur ' + (m71 && m71.valeur) + ')');
ok(m71 && /5 vache/.test(m71.detail) && /écrit/.test(m71.seuil) && /5 ou plus/.test(m71.seuil), 'l\'alerte dit pourquoi : le chiffre et le seuil du paquet (« ' + (m71 && m71.seuil) + ' »)');
ok(m71 && !/9906/.test(m71.detail) && !/9907/.test(m71.detail), 'fenêtre de 7 jours : la mammite d\'il y a 7 jours et la boiterie ne comptent pas ; même vache comptée une fois');
ok(m71 && m71.id === 'T-7.1/d1|' + AUJ && m71.fiche_titre && (et.fiches || []).some(f => f.id === 'T-7.1'), 'id de l\'alerte = déclencheur|jour ; fiche T-7.1 dans la liste des fiches');
ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(et.calcule_le) && /^\d{2}:\d{2}$/.test(et.passage), 'heure du calcul (AAAA-MM-JJTHH:MM:SS) et passage (HH:MM)');
ok(et.alertes.every(a => a.niveau === 'rouge' || a.niveau === 'orange'), 'l\'état ne contient que de l\'orange et du rouge');
ok(alertesOnglet(g).filter(l => l[6] === 'troupeau').length === 1 && /T-7\.1/.test(alertesOnglet(g)[0][4]) && alertesOnglet(g)[0][2] === 'rouge', 'rouge : une alerte du socle (alerteApi_) qui renvoie à la fiche T-7.1');
const nMsg = messages(g).length;
ok(nMsg >= 2 && messages(g).some(m => /URGENT : Santé du troupeau/.test(m[4])), 'rouge : message aux responsables et à Kevin (' + nMsg + ' messages)');
oublier(g); g.executer('sante6TroupeauCalculer_(new Date())'); g.executer('sante6TroupeauCalculer_(new Date())');
r = g.appel(K, 'troupeau.etat', {recalculer: true});
ok(alertesOnglet(g).filter(l => l[6] === 'troupeau').length === 1 && messages(g).length === nMsg, 'rouge = un seul message par jour (4 calculs, toujours ' + nMsg + ' messages)');
/* même si l'alerte du socle a été marquée « vue » : pas de 2e message le même jour */
g.executer('(function(){ SpreadsheetApp.getActive().getSheetByName("Alertes").d.forEach(function (l) { if (l[6] === "troupeau") l[7] = "vue"; }); })()');
oublier(g); g.executer('sante6TroupeauCalculer_(new Date())');
ok(messages(g).length === nMsg, 'rouge vu puis recalculé le même jour : toujours pas de 2e message');
ok((g.feuilles.Sante6_troupeau || {d: []}).d.length === 2, 'onglet Sante6_troupeau : une ligne par alerte et par jour (en-tête + 1)');
/* le lendemain (chiffre toujours mauvais) : le compteur repart */
g.props.S6T_ROUGES = JSON.stringify({jour: ilYa(1), ids: ['T-7.1/d1']});
oublier(g); g.executer('sante6TroupeauCalculer_(new Date())');
ok(JSON.parse(g.props.S6T_ROUGES).jour === AUJ && JSON.parse(g.props.S6T_ROUGES).ids.length === 1, 'nouveau jour : le compteur des rouges repart (un message par jour et par déclencheur)');

/* 4 mammites seulement : pas d'alerte ; donnée absente : « sans_donnee », jamais d'alerte */
horizon(g, CINQ.slice(0, 4));
oublier(g); et = g.appel(K, 'troupeau.etat', {});
ok(et.ok && !et.alertes.some(a => a.declencheur === 'T-7.1/d1'), '4 mammites en 7 jours : pas d\'alerte (rouge écrit à 5, pas d\'orange écrit)');
horizon(g, null);
oublier(g); et = g.appel(K, 'troupeau.etat', {});
ok(et.ok && et.alertes.length === 0 && et.sans_donnee.some(x => x.id === 'T-7.1/d1'), 'données absentes : aucune alerte, déclencheur listé « sans donnée » pour la direction');
ok(et.sans_seuil.some(x => x.id === 'T-7.1/d2') && !et.alertes.some(x => x.declencheur === 'T-7.1/d2'), 'déclencheur sans seuil écrit (T-7.1/d2) : jamais allumé, listé « sans seuil »');
ok(et.sans_seuil.some(x => x.id === 'T-1/d1'), 'T-1 du paquet FAUX sans critères « en alerte » : pas de calcul inventé (« sans seuil »)');

/* ========== 3. seuils choisis par Kevin (troupeau.seuils) ========== */
g.executer('K_TEST = {jours: {"' + ilYa(1) + '": {v: {vaches: 100, cellules: 260}}, "' + AUJ + '": {v: {vaches: 100}}}}');
oublier(g); et = g.appel(K, 'troupeau.etat', {});
ok(!et.alertes.some(a => a.declencheur === 'T-7.1/d2') && et.sans_seuil.some(x => x.id === 'T-7.1/d2'), 'cellules du tank connues mais aucun seuil : toujours rien (rien d\'inventé)');
regler(g, 'troupeau.seuils', JSON.stringify({'T-7.1/d2': {choix: 'a'}}));
oublier(g); et = g.appel(K, 'troupeau.etat', {});
ok(!et.alertes.some(a => a.declencheur === 'T-7.1/d2'), 'case cochée sans chiffre (option sans chiffre) : pas de seuil');
regler(g, 'troupeau.seuils', JSON.stringify({'T-7.1/d2': {orange: 250, rouge: null}}));
oublier(g); et = g.appel(K, 'troupeau.etat', {});
let c2 = et.alertes.find(a => a.declencheur === 'T-7.1/d2');
ok(c2 && c2.niveau === 'orange' && /Kevin/.test(c2.seuil), 'seuil choisi par Kevin (orange 250) : alerte orange « seuil choisi par Kevin »');
const P2 = JSON.parse(JSON.stringify(FAUX));
P2.direction.questions.push({id: 'SEUIL-T-7.1/d2', type: 'seuil_T', declencheur: 'T-7.1/d2', question: 'FAUX', options: [{code: '1', libelle: 'FAUX : rouge 250', orange: null, rouge: 250}]});
g.executer('PAQUET_TEST = ' + JSON.stringify(P2));
regler(g, 'troupeau.seuils', JSON.stringify({'T-7.1/d2': {choix: '1'}}));
oublier(g); et = g.appel(K, 'troupeau.etat', {});
c2 = et.alertes.find(a => a.declencheur === 'T-7.1/d2');
ok(c2 && c2.niveau === 'rouge', 'option cochée qui porte ses chiffres dans le paquet : seuil appliqué (rouge)');
regler(g, 'troupeau.seuils', '');
g.executer('PAQUET_TEST = ' + JSON.stringify(FAUX) + '; K_TEST = null;');

/* ========== 4. suivi de la fiche, Ma journée ========== */
regler(g, 'sante.v6.ouvert_pour', 'tous');
horizon(g, CINQ);
oublier(g); et = g.appel(E, 'troupeau.etat', {});
const idA = et.alertes[0].id;
r = g.appel(E, 'troupeau.suivi', {alerte: idA, fiche: 'T-7.1', session: {id: 'd_test1'}, fin: {type: 'fin'}, _ecriture: true});
ok(r.ok && r.enregistre, 'troupeau.suivi enregistré (écriture)');
et = g.appel(K, 'troupeau.etat', {});
ok(et.alertes[0].suivi && et.alertes[0].suivi.par === 'Elise' && /^\d{2}:\d{2}$/.test(et.alertes[0].suivi.a) && et.alertes[0].suivi.diagnostic === 'd_test1', 'fiche suivie : « par Elise à HH:MM », id du diagnostic gardé ; l\'alerte reste');
r = g.appel(E, 'troupeau.suivi', {fiche: 'T-1', _ecriture: true});
ok(r.ok && g.feuilles.Sante6_troupeau.d.some(l => l[5] === 'T-1' && /main/.test(l[3])), 'fiche ouverte à la main : notée aussi');
const alj = JSON.parse(g.executer('JSON.stringify(mod_troupeau_alertes_({prenom: "Elise", role: "salarie"}, {}))')).alertes;
ok(alj.some(a => a.niveau === 'rouge' && a.messageEnvoye === true && /fiche T-7\.1/.test(a.texte) && /^troupeau\?alerte=/.test(a.lien)), 'Ma journée : alerte rouge (message déjà parti), lien vers l\'écran');

/* ========== 5. veille (Rapports.gs) : ne recalcule que si les données changent ========== */
const v1 = g.executer('JSON.stringify(sante6TroupeauVeille_(null))');
const v2 = g.executer('JSON.stringify(sante6TroupeauVeille_({quand: "x", garde: true}))');
ok(/"passage"/.test(v1) && /garde/.test(v2), 'veille : calcule la 1re fois, puis rien tant que rien n\'a changé');
g.executer('SpreadsheetApp.getActive().insertSheet("Horizon_traitements").appendRow(["Ref"]);');
const v3 = g.executer('JSON.stringify(sante6TroupeauVeille_({quand: "x", garde: true}))');
ok(!/garde/.test(v3), 'veille : un onglet de données qui change → nouveau calcul');
ok(/e\.troupeau = sante6TroupeauVeille_\(e\.troupeau\)/.test(lireF('apps-script/Rapports.gs')), 'Rapports.gs › rapportsVeille appelle sante6TroupeauVeille_ (relevé de 10 min)');

/* ========== 6. pas de paquet ========== */
const g3 = serveur(null);
regler(g3, 'sante.v6.ouvert_pour', 'tous');
r = g3.appel(E, 'troupeau.etat', {});
ok(r.ok && /paquet/.test(r.erreur || '') && r.alertes.length === 0, 'paquet absent : état vide avec un message clair, aucune alerte');

/* ========== 7. socle ========== */
const conf = lireF('config.js'), sw = lireF('sw.js'), api = lireF('apps-script/Api.gs'), app = lireF('app.js'), html = lireF('index.html');
const vConf = (/version:\s*"([^"]+)"/.exec(conf) || [])[1], vSw = (/const VERSION = '([^']+)'/.exec(sw) || [])[1], vApi = (/var API_VERSION = "([^"]+)"/.exec(api) || [])[1];
const S6 = require(path.join(RACINE, 'sante6/contrat.js'));
/* v0.6.8 : le téléphone et le serveur (Api.gs) passent en 0.6.8. Le contrat santé commun (contrat.js = Sante6Noyau.gs) n'a pas changé : il reste
   en 0.6.1. Rien ne compare ces numéros pendant l'exécution (contrôle qualité du 25/12/2026) ; ce test fixe les trois valeurs attendues. */
ok(vConf === '0.6.8' && vSw === vConf, `même version sur le téléphone : config ${vConf}, sw ${vSw}`);
ok(vApi === '0.6.8', `version du serveur : API ${vApi}`);
ok(S6.C.VERSION_APPLI === '0.6.1', `contrat santé inchangé : ${S6.C.VERSION_APPLI}`);
const NOYAU = ['contrat', 'moteur', 'horizon', 'doses', 'controles', 'paquet', 'demo'];
const posH = NOYAU.map(n => html.indexOf('src="sante6/' + n + '.js"'));
ok(posH.every(p => p > 0) && posH.every((p, i) => !i || p > posH[i - 1]) && posH[0] > html.indexOf('src="arbres.js"'), 'index.html : sante6/*.js chargés après arbres.js, dans l\'ordre du contrat');
const base = (/const BASE = \[([\s\S]*?)\];/.exec(sw) || [])[1] || '';
ok(NOYAU.every(n => base.includes("'./sante6/" + n + ".js'")), 'sw.js : les 7 fichiers du noyau sont dans BASE (marche sans réseau)');
const mods = (/modules:\s*\[([^\]]*)\]/.exec(conf) || [])[1] || '';
ok(['"sante+css"', '"sante6+css"', '"troupeau+css"', '"sante_direction+css"'].every(m => mods.includes(m)) && mods.indexOf('"sante+css"') < mods.indexOf('"sante6+css"'), 'config.js : modules sante6, troupeau, sante_direction (+css), sante6 après sante (mis en cache par sw.js, un par un)');
['troupeau', 'sante_direction'].forEach(n => ok(fs.existsSync(path.join(RACINE, 'modules/' + n + '.js')) && fs.existsSync(path.join(RACINE, 'modules/' + n + '.css')), `modules/${n}.js et .css présents`));
const lg = (/const LECTURES_GARDEES = new Set\(\[([\s\S]*?)\]\);/.exec(app) || [])[1] || '';
ok(lg.includes("'sante.v6_en_cours'") && lg.includes("'troupeau.etat'") && !lg.includes('v6_paquet'), 'app.js : lectures gardées sante.v6_en_cours et troupeau.etat, jamais sante.v6_paquet');
const voitSrc = (/function voit\(nom[\s\S]*?\n}/.exec(app) || [''])[0];
ok(voitSrc.indexOf('ouvertPour') > 0 && voitSrc.indexOf('ouvertPour') < voitSrc.indexOf("u.role === 'kevin'"), 'app.js : voit() lit ouvertPour AVANT « Kevin voit tout »');
const droitSrc = (/function droitModuleApi_\(u, mod\)[\s\S]*?\n}/.exec(api) || [''])[0];
ok(droitSrc.indexOf('_ouvert_') > 0 && droitSrc.indexOf('_ouvert_') < droitSrc.indexOf('u.role === "kevin"'), 'Api.gs : droitModuleApi_ lit mod_<module>_ouvert_ AVANT « Kevin voit tout »');
ok(/var JR_MODULES_ALERTES = \[[^\]]*"troupeau"/.test(lireF('apps-script/Journee.gs')), 'Journee.gs : troupeau dans JR_MODULES_ALERTES (Ma journée)');
ok(/arvorik_s6_/.test((/function deconnecter[\s\S]*?\n}/.exec(app) || [''])[0]), 'app.js : déconnexion = diagnostics, soins gardés et paquet santé v6 effacés');
/* réglages de la santé v6 : décisions de Kevin du 20/12 (défauts du contrat), déclarés avec un titre dans le socle */
const R6 = S6.C.REGLAGES;
ok(R6['sante.v6.prerempli'] === 'sauter' && R6['sante.v6.alerte_stock_pour'] === 'Xavier' && R6['sante.v6.dose_reservee_visible'] === false && R6['sante.v6.ouvert_pour'] === 'Kevin ; Xavier',
  'défauts du contrat = décisions de Kevin : sauter, Xavier, non, Kevin ; Xavier');
const decl = (/const REGLAGES_SANTE6 = \[([\s\S]*?)\];/.exec(app) || [])[1] || '';
ok(['sante.v6.ouvert_pour', 'sante.v6.prerempli', 'sante.v6.dose_reservee_visible', 'sante.v6.alerte_stock_pour'].every(k => decl.includes("'" + k + "'")) && /declarerReglagesSante6\(\);/.test(app),
  'app.js : réglages santé v6 déclarés avec un titre (Administration › Réglages)');

/* refus avec détails (lot 5) : err.donnees arrive au téléphone ; écritures datées par le socle (_cree, _envoi) */
g.executer('function mod_essai_refus_(u, p) { var e = new Error("Pas ce traitement."); e.donnees = {bloquants: [{regle: "S-07"}]}; throw e; }');
r = g.appel(K, 'essai.refus', {});
ok(!r.ok && r.erreur === 'Pas ce traitement.' && r.donnees && r.donnees.bloquants[0].regle === 'S-07', 'Api.gs : un refus garde ses détails (donnees : blocages, écarts)');
ok(/_cree: donnees\._cree \|\| Date\.now\(\)/.test(app) && /if \(donnees\._ecriture\) b\._envoi = Date\.now\(\)/.test(app), 'app.js : chaque écriture porte _cree (heure du geste) et _envoi (heure d\'envoi)');

/* bloc v6 de la liste santé (santeApi_) */
const g4 = serveur(FAUX);
g4.drive.fichiers.LISTE_V6 = {getDataAsString: () => JSON.stringify({genere_le: AUJ + ' 05:30', passage: AUJ, vaches: [
  {numero: '9901', lactation: 2, jours_lactation: 12, criteres: [], v6: {poids_kg: '680', gestante: 'oui', gestation_j: 143, au_robot: true, lot: 'VL', quartiers: {AVG: {conductivite: 5.1, alerte: 'oui'}, XXX: {}},
    alertes_robot: ['conductivité AVG'], mammites_lactation: 1, inconnu: 'ignoré', inseminee: 'oui', date_insemination: '2026-11-28'}},
  {numero: '9902', lactation: 1, jours_lactation: 40, criteres: []},
  {numero: '9903', lactation: 3, jours_lactation: 90, criteres: [], v6: {inseminee: false}},
  {numero: '9904', lactation: 3, jours_lactation: 90, criteres: [], v6: {inseminee: 'peut-être', date_insemination: '28/11/2026'}},
  {numero: '9905', lactation: 3, jours_lactation: 90, criteres: [], v6: {date_insemination: '2026-13-40'}}]})};
g4.props.SANTE_LISTE_FICHIER = 'LISTE_V6';
g4.cache.sante_v03 = JSON.stringify({genere: 'ancien', vaches: [{numero: '1'}]});   // réponse gardée par l'ancienne version
const L = JSON.parse(g4.executer('JSON.stringify(santeApi_())'));
const v6 = L.vaches && L.vaches[0] && L.vaches[0].v6;
ok(L.format === 'v06' && L.vaches.length === 5, 'liste santé : la réponse gardée par l\'ancienne version (sans bloc v6) n\'est pas reprise');
ok(v6 && v6.poids_kg === 680 && v6.gestante === true && v6.gestation_j === 143 && v6.au_robot === true && v6.lot === 'VL' && v6.quartiers.AVG.conductivite === 5.1 && v6.quartiers.AVG.alerte === true && v6.quartiers.AVD === null && !('XXX' in v6.quartiers) && !('inconnu' in v6),
  'liste santé : bloc v6 recopié champ par champ (nombres, oui/non, quartiers connus seulement)');
ok(L.vaches[1].v6 === null && v6.tarie === null && v6.poids_date === null, 'liste santé : bloc absent ou champ absent → null (l\'appli pose la question)');
ok(v6.inseminee === true && v6.date_insemination === '2026-11-28', 'liste santé : inséminée (oui) et date d\'insémination recopiées');
ok(L.vaches[2].v6.inseminee === false && L.vaches[2].v6.date_insemination === null, 'liste santé : inséminée = non recopié ; date absente → null');
ok(L.vaches[3].v6.inseminee === null && L.vaches[3].v6.date_insemination === '2026-11-28', 'liste santé : réponse illisible → inconnu (null), jamais deviné ; date JJ/MM/AAAA → AAAA-MM-JJ');
ok(L.vaches[4].v6.inseminee === null && L.vaches[4].v6.date_insemination === null && L.vaches[1].v6 === null, 'liste santé : date impossible → null ; rien n\'est déduit (ni de la gestation, ni d\'ailleurs)');
ok(JSON.parse(g4.executer('JSON.stringify(santeApi_())')).vaches[0].v6.poids_kg === 680, 'liste santé : 2e lecture depuis le cache, bloc v6 compris');

/* ========== 8. module troupeau (affichage) ========== */
const ctxV = {console, document: {addEventListener() {}}, addEventListener() {}, setTimeout, Promise};
ctxV.window = ctxV; vm.createContext(ctxV);
vm.runInContext(lireF('modules/troupeau.js'), ctxV);
const M = ctxV.ARVORIK.modules.troupeau, T = M._test;
ok(M.groupe === 'sante' && M.roles.includes('salarie') && typeof M.ouvertPour === 'function' && typeof M.rendre === 'function', 'module troupeau : groupe Santé, salariés et Kevin, ouvertPour');
ok(M.ouvertPour({utilisateur: {prenom: 'Kevin', role: 'kevin'}}) === false, 'module troupeau : fermé quand le noyau santé v6 manque');
ctxV.ARVORIK.sante6 = {ouvertPour: c => c.utilisateur.prenom !== 'Elise'};
ok(M.ouvertPour({utilisateur: {prenom: 'Kevin', role: 'kevin'}}) === true && M.ouvertPour({utilisateur: {prenom: 'Elise', role: 'salarie'}}) === false, 'module troupeau : même règle d\'ouverture que l\'écran Santé (ARVORIK.sante6.ouvertPour)');
const etatDemo = M.demo.etat({}, {utilisateur: {prenom: 'Kevin', role: 'kevin'}});
etatDemo.alertes.push({id: 'x|j', niveau: 'jaune', titre: 'JAUNE CACHÉ', fiche: 'T-1'}, {id: 'y|j', niveau: null, titre: 'RIEN CACHÉ', fiche: 'T-1'});
const hv = T.vue(etatDemo, {});
ok(/Mammites cliniques \(exemple\)/.test(hv) && /Suivre la fiche T-7\.1/.test(hv) && /data-fiche="T-7\.1" data-alerte="T-7\.1\/d1\|/.test(hv), 'écran : alerte rouge avec UN bouton « Suivre la fiche T-7.1 » (fiche + alerte)');
ok(!/JAUNE CACHÉ|RIEN CACHÉ/.test(hv), 'écran : seulement l\'orange et le rouge');
const visible = hv.replace(/<[^>]*>/g, ' ');
ok(!/T-[\d.]+[a-z]?\/[dD]\d|\bnull\b|undefined|NaN|a_completer|sans_seuil|sans_donnee/.test(visible), 'écran : aucun mot de code ni id technique dans le texte affiché');
ok(!/Seuil écrit dans la fiche/.test(hv) && /Seuil de l'exemple|Seuil de l&#39;exemple/.test(hv), 'démo : les seuils inventés ne sont jamais présentés comme écrits dans la fiche');
ok(hv.indexOf('Mammites') > 0 && hv.indexOf('Mammites') < hv.indexOf('Lot en alerte'), 'écran : rouge d\'abord');
ok(/Toutes les fiches/.test(hv) && /Pour Kevin : sans seuil/.test(hv), 'écran : « Toutes les fiches » et, pour Kevin, les déclencheurs sans seuil / sans donnée (repliés)');
M._demo.calme = true;
const hc = T.vue(M.demo.etat({}, {utilisateur: {prenom: 'Elise', role: 'salarie'}}), {});
ok(/Rien à signaler<\/b> au passage de 13 h/.test(hc) && !/st-alerte/.test(hc) && !/Pour Kevin/.test(hc), 'écran : rien d\'orange ni de rouge → « Rien à signaler au passage de 13 h », rien d\'autre (salarié)');
M._demo.calme = false;
ok(T.heureTexte('05:00') === '5 h' && T.heureTexte('13:30') === '13 h 30', 'heures des passages en français (5 h, 13 h 30)');
const hp = T.vue({erreur: 'Le paquet santé v6 n\'est pas encore en place sur le serveur.', direction: false, alertes: [], fiches: []}, {});
ok(/Pas encore prêt/.test(hp) && /appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone/.test(hp.replace(/&#39;/g, "'")) && !/paquet/.test(hp), 'écran salarié sans paquet : « Pas encore prêt » + formule d\'appel exacte, sans détail technique');

/* ========== 9. règles du chantier ========== */
const lot = ['apps-script/Sante6Troupeau.gs', 'modules/troupeau.js', 'modules/troupeau.css'].map(lireF).join('\n');
ok(!/€|\bprix\b|\btarif|\bco[uû]ts?\b|\bHT\b/i.test(lot.replace(/aucun prix/gi, '')), 'aucun prix dans les fichiers du lot (seule la règle « aucun prix » est écrite)');
ok(!/\bDr\.? [A-Z]|docteur/i.test(lot), 'aucun vétérinaire nommé dans les fichiers du lot');
const noms = (process.env.ARVORIK_NOMS_INTERDITS || '').split(/[;,\n]/).map(s => s.trim()).filter(Boolean);
if (noms.length) ok(!noms.some(n => new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(lot)), 'aucun nom interdit (ARVORIK_NOMS_INTERDITS)');
const corps = lireF('apps-script/Sante6Troupeau.gs').replace(/\/\*[\s\S]*?\*\//g, '');
ok(!/s6tCompare_\([^)]*\d/.test(corps) && !/\b(orange|rouge)\s*[:=]\s*\d/.test(corps), 'aucun seuil écrit en dur dans Sante6Troupeau.gs');

/* ========== 9 bis. T-5/D2 (urée du tank), T-6/D2 (troubles en série), T-10a/D1 (compteur d'eau) ==========
   Seuils FAUX recopiés des choix de Kevin dans le paquet de test (jamais dans le code) : urée orange 50 / rouge 80 mg/L sur 7 jours ;
   troubles en série rouge à 3 fiches sur 21 jours. */
{
  const P11 = JSON.parse(JSON.stringify(FAUX));
  ['T-4a', 'T-5', 'T-6', 'T-8a', 'T-10a'].forEach(id => { P11.arbres[id] = {id, type: 'T', titre: 'FAUX ' + id, cases: {}}; });
  P11.declencheurs.push(
    {id: 'T-5/D2', fiche: 'T-5', titre: 'FAUX · Urée du tank qui varie', mesure: '', fenetre_j: 7, op: '>=', orange: 50, rouge: 80, unite: 'mg/L', passages: ['05:00'], texte_source: 'FAUX', page_pdf: 0, etat: 'actif'},
    {id: 'T-6/D2', fiche: 'T-6', titre: 'FAUX · Troubles en série', mesure: '', fenetre_j: 21, op: '>=', orange: null, rouge: 3, unite: '', passages: ['05:00'], texte_source: 'FAUX', page_pdf: 0, etat: 'actif'},
    {id: 'T-10a/D1', fiche: 'T-10a', titre: 'FAUX · Compteur d\'eau', mesure: '', fenetre_j: null, op: null, orange: null, rouge: null, unite: 'L', passages: ['05:00'], texte_source: 'FAUX', page_pdf: 0, etat: 'sans_seuil'});
  const g11 = serveur(P11);
  regler(g11, 'sante.v6.ouvert_pour', 'tous');
  horizon(g11, []);
  const urees = l => g11.executer('K_TEST = {jours: {' + l.map(([j, u]) => '"' + ilYa(j) + '": {v: {uree: ' + u + '}}').join(',') + '}}');
  const lire = () => { oublier(g11); return g11.appel(K, 'troupeau.etat', {}); };
  const alerte = (e, id) => (e.alertes || []).find(a => a.declencheur === id);
  /* T-5/D2 : écart plus haut − plus bas */
  urees([[0, 200], [3, 151]]);
  let e11 = lire(); let a = alerte(e11, 'T-5/D2');
  ok(!a && !e11.sans_donnee.some(x => x.id === 'T-5/D2'), 'urée : écart de 49 mg/L (juste sous 50) → pas d\'alerte');
  urees([[0, 200], [3, 150]]);
  e11 = lire(); a = alerte(e11, 'T-5/D2');
  ok(a && a.niveau === 'orange' && a.fiche === 'T-5' && /écart de 50 mg\/L/.test(a.detail) && /50/.test(a.seuil), 'urée : écart de 50 mg/L → orange, fiche T-5 (« ' + (a && a.detail) + ' »)');
  urees([[0, 200], [2, 121], [5, 160]]);
  e11 = lire(); a = alerte(e11, 'T-5/D2');
  ok(a && a.niveau === 'orange', 'urée : écart de 79 mg/L (plus haut − plus bas, pas dernier − premier) → orange');
  urees([[0, 200], [6, 120]]);
  e11 = lire(); a = alerte(e11, 'T-5/D2');
  ok(a && a.niveau === 'rouge' && a.valeur === 80, 'urée : écart de 80 mg/L → rouge (jour 7 de la fenêtre compris)');
  urees([[0, 200], [7, 100]]);
  e11 = lire();
  ok(!alerte(e11, 'T-5/D2') && e11.sans_donnee.some(x => x.id === 'T-5/D2'), 'urée : valeur vieille de 8 jours hors fenêtre → une seule valeur → sans donnée, jamais d\'alerte');
  urees([[0, 300]]);
  e11 = lire();
  ok(!alerte(e11, 'T-5/D2') && e11.sans_donnee.some(x => x.id === 'T-5/D2'), 'urée : moins de 2 valeurs sur 7 jours → sans donnée');
  g11.executer('K_TEST = {jours: {"' + ilYa(0) + '": {v: {tb: 40}}, "' + ilYa(2) + '": {v: {tb: 41}}}}');
  e11 = lire();
  ok(!alerte(e11, 'T-5/D2') && e11.sans_donnee.some(x => x.id === 'T-5/D2'), 'urée absente des KPI (Infolabo sans urée lue) : sans donnée, jamais d\'alerte');
  g11.executer('K_TEST = null;');
  e11 = lire();
  ok(!alerte(e11, 'T-5/D2') && e11.sans_donnee.some(x => x.id === 'T-5/D2'), 'KPI illisibles : sans donnée');
  regler(g11, 'troupeau.seuils', JSON.stringify({'T-5/D2': {orange: 30}}));
  urees([[0, 200], [1, 165]]);
  e11 = lire(); a = alerte(e11, 'T-5/D2');
  ok(a && a.niveau === 'orange' && /Kevin/.test(a.seuil), 'urée : Kevin peut changer le seuil (réglage troupeau.seuils)');
  regler(g11, 'troupeau.seuils', '');
  g11.executer('K_TEST = null;');

  /* T-6/D2 : 3 fiches orange ou plus sur 21 jours (historique de l'onglet Sante6_troupeau) */
  const gT = serveur(P11); regler(gT, 'sante.v6.ouvert_pour', 'tous'); horizon(gT, []);
  const lireT = () => { oublier(gT); return gT.appel(K, 'troupeau.etat', {}); };
  const hist = (j, decl, fiche, niveau) => gT.executer('s6tOnglet_().appendRow([new Date(), "\'' + ilYa(j) + '", "\'05:00", "' + decl + '|' + ilYa(j) + '", "' + decl + '", "' + fiche + '", "' + niveau + '", 1, "FAUX", "", "", ""])');
  e11 = lireT();
  ok(!alerte(e11, 'T-6/D2') && !e11.sans_donnee.some(x => x.id === 'T-6/D2'), 'troubles en série : pas d\'historique → pas d\'alerte, pas de « sans donnée » (zéro fiche)');
  hist(20, 'T-4a/D3', 'T-4a', 'orange'); hist(10, 'T-8a/D2', 'T-8a', 'orange');
  hist(9, 'T-8a/D2', 'T-8a', 'orange'); hist(8, 'T-8a/D3', 'T-8a', 'rouge');                     // même fiche, plusieurs jours : une seule fois
  e11 = lireT();
  ok(!alerte(e11, 'T-6/D2'), 'troubles en série : 2 fiches différentes sur 21 jours → pas d\'alerte (la même fiche plusieurs jours ne compte qu\'une fois)');
  hist(22, 'T-1/D1', 'T-1', 'orange');
  e11 = lireT();
  ok(!alerte(e11, 'T-6/D2'), 'troubles en série : une 3e fiche il y a 22 jours (hors des 21 jours) → pas d\'alerte');
  gT.executer('s6tOnglet_().appendRow([new Date(), "\'' + ilYa(3) + '", "\'05:00", "T-9a/D1|x", "T-9a/D1", "T-9a", "", 1, "FAUX", "Kevin", "", ""])');
  e11 = lireT();
  ok(!alerte(e11, 'T-6/D2'), 'troubles en série : une ligne sans niveau (fiche ouverte à la main) ne compte pas');
  hist(21, 'T-7.1/D2', 'T-7.1', 'orange');
  e11 = lireT(); a = alerte(e11, 'T-6/D2');
  ok(!a, 'troubles en série : une fiche d\'il y a 21 jours est hors de la fenêtre (jour courant + 20 jours avant) → toujours pas d\'alerte');
  hist(20, 'T-7.1/D2', 'T-7.1', 'orange');
  e11 = lireT(); a = alerte(e11, 'T-6/D2');
  ok(a && a.niveau === 'rouge' && a.fiche === 'T-6' && a.valeur === 3 && /T-4a, T-7\.1, T-8a/.test(a.detail) && /3/.test(a.seuil), '3 fiches (T-4a, T-7.1, T-8a) orange ou rouge en 21 jours → rouge T-6 (« ' + (a && a.detail) + ' »)');
  const nMsg6 = messages(gT).filter(m => /Troubles en série/.test(m[4])).length;
  ok(nMsg6 >= 2, 'troubles en série rouge : message aux responsables et à Kevin (' + nMsg6 + ')');
  e11 = lireT(); lireT(); gT.executer('sante6TroupeauCalculer_(new Date())');
  ok(messages(gT).filter(m => /Troubles en série/.test(m[4])).length === nMsg6 && gT.feuilles.Sante6_troupeau.d.filter(l => l[3] === 'T-6/D2|' + AUJ).length === 1, 'troubles en série : un seul message rouge et une seule ligne d\'historique le même jour (4 calculs)');
  /* sa propre alerte ne compte pas pour les jours suivants */
  const hCount = () => gT.feuilles.Sante6_troupeau.d.length;
  const avant = hCount(); lireT();
  ok(hCount() === avant, 'historique : pas de doublon à chaque calcul (une ligne par jour et par déclencheur)');
  /* alertes du jour comptées sans historique */
  const g12 = serveur(P11); regler(g12, 'sante.v6.ouvert_pour', 'tous'); horizon(g12, CINQ);
  const h12 = (j, decl, fiche) => g12.executer('s6tOnglet_().appendRow([new Date(), "\'' + ilYa(j) + '", "\'05:00", "' + decl + '|' + ilYa(j) + '", "' + decl + '", "' + fiche + '", "orange", 1, "FAUX", "", "", ""])');
  h12(5, 'T-4a/D3', 'T-4a'); h12(4, 'T-8a/D2', 'T-8a');
  oublier(g12); let e12 = g12.appel(K, 'troupeau.etat', {});
  ok(alerte(e12, 'T-7.1/d1') && alerte(e12, 'T-6/D2') && alerte(e12, 'T-6/D2').valeur === 3, 'troubles en série : l\'alerte du jour (mammites, T-7.1) + 2 fiches de l\'historique = 3 → rouge');
  const g13 = serveur(P11); regler(g13, 'sante.v6.ouvert_pour', 'tous'); horizon(g13, CINQ);
  oublier(g13); const e13 = g13.appel(K, 'troupeau.etat', {});
  ok(alerte(e13, 'T-7.1/d1') && !alerte(e13, 'T-6/D2'), 'troubles en série : onglet d\'historique pas encore créé → seulement les alertes du jour, jamais d\'alerte inventée');
  const g14 = serveur(P11); regler(g14, 'sante.v6.ouvert_pour', 'tous'); horizon(g14, []);
  oublier(g14); const e14 = g14.appel(K, 'troupeau.etat', {});
  ok(!alerte(e14, 'T-6/D2') && !(e14.sans_seuil || []).some(x => x.id === 'T-6/D2'), 'troubles en série : rien du tout → pas d\'alerte');

  /* T-10a/D1 : jamais d'alerte automatique, même avec un seuil de Kevin */
  regler(g11, 'troupeau.seuils', JSON.stringify({'T-10a/D1': {orange: 1, rouge: 2}}));
  e11 = lire();
  ok(!alerte(e11, 'T-10a/D1') && !e11.sans_seuil.some(x => x.id === 'T-10a/D1') && !e11.sans_donnee.some(x => x.id === 'T-10a/D1'), 'compteur d\'eau : manuel, jamais d\'alerte automatique (ni question de seuil), même si Kevin écrit un seuil');
  regler(g11, 'troupeau.seuils', '');
  ok(g11.executer('s6tEvaluer_(s6tDecl_({id: "T-10a/D1", fiche: "T-10a", orange: 1, rouge: 2, etat: "actif"}), s6tDonnees_(new Date(), null), {}, null).etat') === 'manuel', 'compteur d\'eau : état « manuel » même avec un seuil dans le paquet');
}

/* ========== 10. vraies données (hors dépôt) ========== */
const DIR = process.env.ARVORIK_V6_DIR;
if (!DIR || !fs.existsSync(path.join(DIR, 'donnees/declencheurs_T.json'))) saute('vraies données (ARVORIK_V6_DIR absent)');
else {
  const dec = JSON.parse(fs.readFileSync(path.join(DIR, 'donnees/declencheurs_T.json'), 'utf8'));
  let P = null, source = 'paquet construit';
  const fp = path.join(DIR, 'paquet/sante_v6_paquet.json');
  if (fs.existsSync(fp)) { try { P = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch (e) { P = null; } }
  if (!P || !(P.declencheurs || []).length) {
    /* paquet pas encore construit : mêmes déclencheurs que l'outil du lot 4 (outils/sante6_paquet.js › construireDeclencheurs) */
    source = 'declencheurs_T.json';
    const OPS = {'>': 1, '<': 1, '>=': 1, '<=': 1}, num = v => (typeof v === 'number' ? v : null), decl = [], arbres = {};
    dec.fiches.forEach(f => {
      arbres[f.id] = {id: f.id, type: 'T', titre: f.titre, cases: {}};
      f.declencheurs.forEach(d => {
        const def = d.reglage_defaut || {}, o = num(def.orange), rg = num(def.rouge), op = OPS[def.comparaison] ? def.comparaison : null;
        let e = 'actif';
        if (/rappel/i.test(String(d.seuil_orange || ''))) e = 'manuel'; else if (!d.seuil_ecrit) e = 'sans_seuil'; else if (!d.donnee_disponible) e = 'sans_donnee';
        else if (o === null && rg === null) e = 'manuel'; else if (!op) e = 'manuel';
        decl.push({id: d.id, fiche: f.id, titre: d.indicateur, mesure: d.id, fenetre_j: num(def.fenetre_j), op: op || (def.comparaison ? String(def.comparaison) : null),
          orange: d.seuil_ecrit ? o : null, rouge: d.seuil_ecrit ? rg : null, passages: d.passages, texte_source: d.texte_seuil_pdf || '', page_pdf: d.page_pdf, etat: e, unite: d.unite || '', parametres: def});
      });
    });
    P = {format: 'arvorik-sante6-1', version: 'reel-test', arbres, cartes: {}, produits: {}, declencheurs: decl, direction: {questions: []}};
  }
  const gR = serveur(P);
  regler(gR, 'sante.v6.ouvert_pour', 'tous');
  horizon(gR, []);
  let eR = gR.appel(K, 'troupeau.etat', {});
  const nD = P.declencheurs.length;
  const inconnus = P.declencheurs.filter(d => !gR.executer('(function(){ var d = s6tDecl_(' + JSON.stringify(d) + '), m = s6tParId_(d.id) || {}; return !!(S6T_MESURES[d.mesure] || S6T_MESURES[m.mesure]); })()')).map(d => d.id);
  ok(eR.ok && eR.alertes.length === 0, `vraies fiches (${nD} déclencheurs, ${source}), aucune donnée : aucune alerte inventée`);
  ok(inconnus.length === 0, 'chaque déclencheur réel a son calcul (registre S6T_MESURES)' + (inconnus.length ? ' – sans calcul : ' + inconnus.join(', ') : ''));
  ok(eR.sans_seuil.length > 0 && eR.sans_donnee.length > 0, `réel : ${eR.sans_seuil.length} sans seuil (questions à Kevin), ${eR.sans_donnee.length} sans donnée`);
  const avecJours = P.declencheurs.filter(d => gR.executer('sante6TroupeauBesoinJours_(' + JSON.stringify(d) + ')')).map(d => d.id).sort();
  ok(JSON.stringify(avecJours) === JSON.stringify(['T-1/D4', 'T-7.1/D2', 'T-8a/D2', 'T-8a/D3', 'T-9a/D1', 'T-9a/D5']), 'réel : « en combien de jours » demandé pour les 6 déclencheurs qui comptent des cas (' + avecJours.join(', ') + ')');
  /* « 5 cas en 7 jours » n'est pas écrit dans la v6 : sans choix de Kevin, 5 mammites en 7 jours n'allument PAS T-7.1/D2 */
  horizon(gR, CINQ);
  oublier(gR); eR = gR.appel(K, 'troupeau.etat', {});
  /* depuis le 20/12 (16 h), Kevin a choisi ce seuil : il est dans le paquet avec son origine. Sans cette origine, la règle d'avant reste. */
  const d72 = P.declencheurs.find(d => d.id === 'T-7.1/D2') || {};
  if (/Kevin/.test(String(d72.origine_seuil || '')) && d72.decision_kevin) {
    const aK = eR.alertes.find(a => a.declencheur === 'T-7.1/D2');
    ok(Number(d72.fenetre_j) > 0 && (d72.orange !== null || d72.rouge !== null), 'réel : T-7.1/D2 porte le choix de Kevin (seuils et nombre de jours) et son origine');
    ok(aK && aK.niveau === (5 >= Number(d72.rouge) ? 'rouge' : 'orange') && !eR.sans_seuil.some(x => x.id === 'T-7.1/D2'), 'réel : choix de Kevin dans le paquet + 5 mammites en 7 jours → alerte ' + (aK ? aK.niveau : 'absente') + ', plus dans la liste « sans seuil »');
    /* le même déclencheur SANS le choix de Kevin : toujours « sans seuil », jamais d'alerte (aucun seuil inventé par le code) */
    const sans = gR.executer('(function(){ var d = ' + JSON.stringify(Object.assign({}, d72, {orange: null, rouge: null, fenetre_j: null, etat: 'sans_seuil', origine_seuil: '', decision_kevin: ''})) + '; var x = s6tDecl_(d); return {orange: x.orange, rouge: x.rouge, etat: x.etat}; })()');
    ok(sans && (sans.orange === null || sans.orange === undefined) && (sans.rouge === null || sans.rouge === undefined), 'réel : sans le choix de Kevin, T-7.1/D2 n\'a aucun seuil (rien d\'inventé par le code)');
  } else
    ok(!eR.alertes.some(a => a.declencheur === 'T-7.1/D2') && eR.sans_seuil.some(x => x.id === 'T-7.1/D2'), 'réel : sans choix de Kevin, T-7.1/D2 reste « sans seuil » (liste à cocher), même avec 5 mammites en 7 jours');
  const b8 = P.declencheurs.find(d => d.id === 'T-8a/D1');
  ok(!b8 || Number(b8.page_pdf) === 108, 'réel : T-8a/D1, repère « 4 % ou plus de vaches boiteuses » page 108 (fiche T-7.4)');
  regler(gR, 'troupeau.seuils', JSON.stringify({'T-7.1/D2': {rouge: 5, jours: 7}}));
  horizon(gR, CINQ);
  oublier(gR); eR = gR.appel(K, 'troupeau.etat', {});
  const a5 = eR.alertes.find(a => a.declencheur === 'T-7.1/D2');
  ok(a5 && a5.niveau === 'rouge' && a5.fiche === 'T-7.1' && /Kevin/.test(a5.seuil), 'réel : seuil de Kevin « 5 en 7 jours » + 5 mammites → rouge, fiche T-7.1');
  gR.executer('K_TEST = {jours: {"' + AUJ + '": {v: {vaches: 80}}}}');
  horizon(gR, CINQ.map(c => [c[0], 0, c[2]]));                   // le même jour : toujours dans le mois en cours, quel que soit le jour du test
  oublier(gR); eR = gR.appel(K, 'troupeau.etat', {});
  const mm = eR.alertes.find(a => a.declencheur === 'T-7.1/D1');
  ok(mm && mm.niveau === 'rouge' && /plus de 5/.test(mm.seuil) && /écrit dans la fiche/.test(mm.seuil), 'réel : 5 mammites ce mois sur 80 vaches (6,3 %) → T-7.1/D1 rouge (seuil écrit « plus de 5 % ») même marqué « manuel » par l\'outil');
  regler(gR, 'troupeau.seuils', '');
  horizon(gR, [['9901', 0, 'Mammite'], ['9902', 1, 'Mammite']]);
  oublier(gR); eR = gR.appel(K, 'troupeau.etat', {});
  const mo = eR.alertes.find(a => a.declencheur === 'T-7.1/D1');
  ok(mo && mo.niveau === 'orange' && eR.alertes.filter(a => a.niveau === 'rouge').length === 0, 'réel : 2 mammites ce mois sur 80 vaches (2,5 %) → T-7.1/D1 orange (« entre 2 et 5 % »), aucun rouge');
  const b1 = eR.alertes.find(a => /^T-8a\/D1/.test(a.declencheur));
  ok(!b1, 'réel : pas de boiterie, pas d\'alerte T-8a');
  ok(!eR.alertes.some(a => /^T-(12|13|14|6|8c)\//.test(a.declencheur)), 'réel : les routines ne vont pas sur l\'écran (Ma journée seulement)');
}

console.log(`sante6_troupeau_gs_test : ${nOk} OK, ${nKo} ECHEC, ${nSkip} sauté`);
process.exit(nKo ? 1 : 0);
