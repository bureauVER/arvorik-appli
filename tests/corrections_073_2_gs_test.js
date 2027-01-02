/* v0.7.3, corrections F2 après relecture : B4 (lectures de propriétés, quota), G3 (envoi raté repris), D2 (prémix sans les box),
   R3 (ration illisible : pas de notification). VRAIS .gs sur le faux Google, ferme et chiffres INVENTÉS. Usage : node tests/corrections_073_2_gs_test.js */
'use strict';
const M = require('./serveur_073_monde');
const {monde, K, L, X, mel, LG, commander, a, iso, h} = M;
let nOk = 0, nKo = 0;
const ok = (c, m, recu) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && recu !== undefined ? ' · reçu : ' + JSON.stringify(recu).slice(0, 400) : '')); };
const partie = (titre, f) => { console.log('--- ' + titre); try { f(); } catch (e) { ok(false, titre + ' arrêtée : ' + String(e.stack || e).slice(0, 500)); } };
const C1 = LG(70, 2160, 826, 216, 19.1), C2 = LG(60, 1900, 700, 190, 17);
const purge = g => Object.keys(g.cache).forEach(k => { if (/^coderation_v/.test(k)) delete g.cache[k]; });

/* compte (et au besoin fait échouer) les lectures de propriétés */
function espion(g) {
  const vrai = g.G.PropertiesService.getScriptProperties(), e = {n: 0, par: {}, panne: null, ecrites: []};
  g.G.PropertiesService = {getScriptProperties: () => ({...vrai,
    getProperty: k => { e.n++; e.par[k] = (e.par[k] || 0) + 1; if (e.panne && e.panne.test(k)) throw new Error('Service invoked too many times for one day: properties.'); return vrai.getProperty(k); },
    setProperty: (k, v) => { e.ecrites.push(k); vrai.setProperty(k, v); }})};
  e.mesure = f => { e.n = 0; e.par = {}; const r = f(); return {r, n: e.n, par: e.par}; };
  return e;
}

partie('B4 : lectures de propriétés par appel', () => {
  const g = monde();
  /* tant que la ligne « À la fusion » n'est pas posée dans Melangeuse.gs (fichier d'un autre ordre), on la pose ici */
  if (String(g.executer('mel_reglage_')).indexOf('reglagesProprietesApi_') < 0) {
    console.log('VU    mel_reglage_ pas encore changé : le texte « À la fusion » est appliqué dans l\'essai');
    g.executer(`mel_reglage_ = function (cle, defaut) {
      if (typeof reglageApi_ === "function") { try { var r = reglageApi_(cle, defaut); if (r !== undefined && r !== null && r !== "") return r; } catch (e) {} }
      try { var m = typeof reglagesProprietesApi_ === "function" ? reglagesProprietesApi_() : JSON.parse(PropertiesService.getScriptProperties().getProperty("REGLAGES") || "{}"); if (m[cle] !== undefined) return m[cle]; } catch (e) {}
      return defaut; }`);
  }
  commander(g, [mel('A', 1, C1, {prepaKg: 480}), mel('B', 2, C2)]);
  const e = espion(g), code = g.code();
  purge(g); const recalc = e.mesure(() => g.pouls(code)), cache = e.mesure(() => g.pouls(code));
  purge(g); const plan = e.mesure(() => g.plan());
  const autre = e.mesure(() => g.pouls('ZZZZ'));
  purge(g); const seul = e.mesure(() => g.executer('coderation_()'));
  ok(seul.par.REGLAGES === 1, 'relevé automatique (sans appel) : REGLAGES lu une fois', seul.par);
  console.log(`VU    lectures : pouls recalculé ${recalc.n}, pouls en cache ${cache.n}, plan ${plan.n}, pouls différent ${autre.n}`);
  ok(recalc.n <= 3 && recalc.par.REGLAGES === 1, 'pouls recalculé : REGLAGES lu une fois, 3 lectures au plus', recalc.par);
  ok(cache.n <= 1, 'pouls en cache : 1 lecture au plus (la clé)', cache.par);
  ok(plan.n <= 3 && autre.n <= 3, 'plan et pouls différent : 3 lectures au plus', [plan.par, autre.par]);
  g.props.REGLAGES = JSON.stringify({'essai.x': 'avant'});
  const vu = g.executer(`(function(){ REQ_API = {details: [], u: {prenom: 'Kevin', role: 'kevin'}}; var a = reglagesProprietesApi_()['essai.x'];
    PropertiesService.getScriptProperties().setProperty('REGLAGES', '{"essai.x":"après"}'); var b = reglagesProprietesApi_()['essai.x'];
    reglageEcrireApi_('essai.y', 1); var c = reglagesProprietesApi_()['essai.x']; REQ_API = null; return [a, b, c].join(); })()`);
  ok(vu === 'avant,avant,après', 'gardé pendant l\'appel, oublié à toute écriture de réglage', vu);
});

partie('B4 : cache du code 60 s, effacé après une écriture', () => {
  const g = monde(), code = g.code();
  ok(g.executer('CODERATION_SECONDES') === 60, '60 s', g.executer('CODERATION_SECONDES'));
  const ancien = g.cache.coderation_v1;
  commander(g, [mel('A', 1, C1)]);
  g.cache.coderation_v1 = ancien;   // un calcul commencé avant l'écriture, rangé après
  ok(g.code() !== code, 'un code calculé avant l\'écriture n\'est pas resservi', [code, g.code()]);
});

partie('B4 : panne de lecture des propriétés', () => {
  const g = monde(), e = espion(g);
  const jeton = 'ap_' + 'a'.repeat(48);
  g.props.API_APPAREILS = JSON.stringify({[g.executer('hacherApi_')(jeton)]: {prenom: 'Léa', appareil: 'essai', cree: '2027-01-01', actif: true}});
  ok(g.appel(jeton, 'melangeuse.plan', {}).ok, 'le jeton d\'appareil marche');
  for (const [quoi, motif, cle] of [['clé (ancien lien)', /^API_CLES$/, L], ['liste des appareils', /^API_APPAREILS$/, jeton], ['tout', /./, jeton]]) {
    e.panne = motif; e.ecrites = [];
    for (const action of ['melangeuse.pouls', 'melangeuse.plan']) {
      const r = g.appel(cle, action, {});
      ok(!r.ok && r.erreur === 'Serveur occupé, une opération est en cours, réessaie.' && !r.reconnecter, `${quoi} illisible, ${action} : « Serveur occupé », pas « reconnecter »`, r);
    }
    ok(!e.ecrites.some(k => /^API_/.test(k)), 'aucune liste réécrite', e.ecrites);
  }
  e.panne = null;
  for (const cle of ['CLEINCONNUE000000000', 'ap_' + 'b'.repeat(48)]) { const r = g.appel(cle, 'melangeuse.plan', {}); ok(!r.ok && r.reconnecter === true, 'vraie clé inconnue : refusée comme avant', r); }
});

function abonner(g) {
  for (const [cle, n] of [[L, 'lea'], [X, 'xav']]) g.fait(cle, 'alertes.abonner', {endpoint: 'https://fcm.googleapis.com/fcm/send/' + n});
  g.fait(L, 'alertes.abonner', {endpoint: 'https://web.push.apple.com/' + 'autre', appareil: 'x'});
  g.seuls = 0; const vrai = g.G.UrlFetchApp;
  g.G.UrlFetchApp = {fetch: (u, o) => { g.seuls++; return vrai.fetch(u, o); }, fetchAll: l => { if (g.coupe && l.some(q => g.coupe.test(q.url))) throw new Error('délai dépassé'); return vrai.fetchAll(l); }};
  g.partis.length = 0;
}
const releve = g => g.executer('push_verifier_()');
const passe = s => { h.T0 += s * 1000; };

partie('G3 : fetchAll lève : jamais un par un, repris au relevé suivant', () => {
  const g = monde(); abonner(g);
  g.coupe = /./; passe(300);
  ok(commander(g, [mel('A', 1, C1)]).ok, 'la saisie réussit');
  ok(g.seuls === 0 && g.partis.length === 0, 'aucun envoi un par un', [g.seuls, g.partis.length]);
  g.coupe = /fcm/; passe(600); let r = releve(g);
  ok(r.envoyes === 1 && g.partis.length === 1 && /apple/.test(g.partis[0].url), 'relevé suivant : le service qui répond passe, l\'autre reste à reprendre', [r, g.partis.map(q => q.url)]);
  g.coupe = null; g.partis.length = 0; passe(600); r = releve(g);
  ok(r.envoyes === 2 && g.partis.every(q => /fcm/.test(q.url)), 'puis les 2 qui manquaient, eux seuls', [r, g.partis.map(q => q.url)]);
  g.partis.length = 0; passe(600); releve(g);
  ok(g.partis.length === 0, 'ensuite plus rien');
  g.coupe = /./; passe(600); commander(g, [mel('B', 1, C2)]); let essais = 0;
  g.G.UrlFetchApp.fetchAll = () => { essais++; throw new Error('délai dépassé'); };
  for (let i = 0; i < 10; i++) { passe(600); releve(g); }
  ok(essais === 2 * 3, 'toujours en panne : 3 reprises au plus par service', essais);
});

partie('D2 : prémix commandé sans les box, puis « maguelo »', () => {
  const g = monde();
  const cmd = (entree, tournee) => ({jours: 1, entree: {lots: entree.map(code => ({code}))}, tournee, lignes: []});
  const servi = lot => [{etape: 'distribuer', lot, kg: 500}];
  const alerte = c => (g.executer(`lots_commandeDuJour_(${JSON.stringify(c)}, "${iso()}")`) || {}).alerte || '';
  const sans = cmd(['GEN_HANGAR'], servi('GEN_HANGAR'));
  ok(alerte(sans) === '', 'box en prépa : rien à dire', alerte(sans));
  passe(60); g.fait(K, 'prepa.mode', {id: 'PASSEMAG001', box: '3', mode: 'maguelo', du: iso()});
  ok(alerte(sans) === 'Box 2 et 3 ne sont pas comptés dans ce prémix : Kevin doit le refaire.', 'passés en Maguelo avant le chargement : dit', alerte(sans));
  ok(alerte(cmd(['GEN_HANGAR', 'BOX2', 'BOX3'], servi('GEN_HANGAR'))) === '', 'box connus de la commande (rien à leur donner) : rien à dire');
  ok(alerte(cmd(['GEN_PLEMY'], servi('GEN_PLEMY'))) === '', 'Plémy : jamais concerné');
});

partie('R3 : une partie de la ration illisible', () => {
  const g = monde(); abonner(g); passe(300); releve(g);
  const etat = () => JSON.parse(g.props.PUSH_ETAT), avant = etat().decision, id = g.props.MEL_SHEET_ID;
  g.partis.length = 0; g.props.MEL_SHEET_ID = 'classeur-absent'; delete g.cache.mel_feuille_v059; purge(g); passe(600);
  const c = g.executer('coderation_()');
  ok(/^[A-Z2-9]{4}$/.test(c.code) && c.decision === '', 'un code quand même, pas de « decision »', c);
  releve(g);
  ok(g.partis.length === 0 && etat().decision === avant, 'pas de notification, « decision » gardée', [g.partis.length, etat().decision, avant]);
  g.props.MEL_SHEET_ID = id; delete g.cache.mel_feuille_v059; purge(g); passe(600); releve(g);
  ok(g.partis.length === 0 && etat().decision === avant, 'redevenue lisible et pareille : toujours rien', [g.partis.length, etat().decision]);
});

console.log(`corrections_073_2_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
