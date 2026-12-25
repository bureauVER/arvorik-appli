/* Santé 2, D : « Relancer la mise à jour » (serveur). Drive et appel web imités. node tests/sante2_maj_gs_test.js */
'use strict';
const {ok, bloc, fin, J, monde, vache, K, X, E} = require('./sante2_commun');
const JETON = 'jeton-de-test-secret-123', URL_OK = 'https://api.anthropic.com/v1/claude_code/routines/trig_test/fire';
function preparer(o = {}) {
  const g = monde('2026-12-22T14:05:00'), fichiers = {}, appels = [];
  const dossier = {getFilesByName: n => { let l = fichiers[n] !== undefined ? [n] : []; return {hasNext: () => l.length > 0, next: () => { l = []; return {setContent: s => { fichiers[n] = s; }, getBlob: () => ({getDataAsString: () => fichiers[n]})}; }}; },
    createFile: (n, s) => { fichiers[n] = s; return {}; }};
  g.G.DriveApp.getFolderById = id => { if (id !== 'DOSSIER') throw new Error('inconnu'); return dossier; };
  g.G.UrlFetchApp = {fetch: (u, p) => { appels.push({u, p}); if (o.reseau) throw new Error('panne ' + u + ' ' + p.headers.Authorization); return {getResponseCode: () => o.code || 200, getContentText: () => 'x ' + JETON}; }};
  if (o.dossier !== false) g.props.MAJ_DOSSIER = 'DOSSIER';
  if (o.url !== null) { g.props.MAJ_DECLENCHEUR_URL = o.url || URL_OK; g.props.MAJ_DECLENCHEUR_JETON = JETON; }
  g.liste([vache('9801')]);
  g.demander = (cle = K, d = {}) => g.ecrire(cle, 'sante.maj_demander', d);
  g.etat = () => g.appel(K, 'sante.maj_etat', {});
  g.pc = (statut, x = {}) => { fichiers['etat_maj.json'] = JSON.stringify(Object.assign({format: 'arvorik-etat-maj-1', id: g.etat().id, statut, quand: '2026-12-22T14:09:00+01:00', message: ''}, x)); };
  g.fichiers = fichiers; g.appels = appels;
  return g;
}
const partout = g => JSON.stringify([g.feuilles, g.cache, g.fichiers, g.journal()]);

bloc('déclencheur', () => {
  const g = preparer({url: null});
  let r; ok(() => { r = g.demander(); return r.ok && r.statut === 'deposee' && r.declencheur === 'non_regle' && r.par === 'Kevin' && /^maj_20261222_1405/.test(r.id); }, 'sans les propriétés : dépôt seul');
  ok(() => { const d = JSON.parse(g.fichiers['demande_maj.json']); return d.format === 'arvorik-demande-maj-1' && d.id === r.id && d.par === 'Kevin' && d.demande_le === '2026-12-22T14:05:00+01:00'; }, 'demande_maj.json écrite');
  ok(g.appels.length === 0, 'aucun appel web');
  const g2 = preparer();
  ok(() => g2.demander(X).declencheur === 'accepte' && g2.appels.length === 1, 'propriétés présentes : un seul appel, accepté');
  ok(() => { const a = g2.appels[0]; return a.u === URL_OK && a.p.headers.Authorization === 'Bearer ' + JETON && /Demande de mise à jour maj_/.test(JSON.parse(a.p.payload).text); }, 'POST avec le jeton et l\'identifiant de la demande');
  ok(() => g2.fichiers['demande_maj.json'] !== undefined, 'le dépôt est fait même quand l\'appel réussit');
  for (const [o, nom] of [[{code: 401}, '401'], [{code: 429}, '429'], [{reseau: true}, 'sans réseau']]) {
    const h = preparer(o); let x;
    ok(() => { x = h.demander(); return x.ok && x.declencheur === 'refuse' && x.statut === 'deposee' && h.appels.length === 1; }, nom + ' : « refusé », demande déposée quand même');
    ok(() => !(JSON.stringify(x) + partout(h)).includes(JETON), nom + ' : le jeton n\'est nulle part (réponse, feuilles, cache, journal, fichier)');
  }
  const g3 = preparer({url: 'https://ailleurs.invalid/x'});
  ok(() => g3.demander().declencheur === 'refuse' && g3.appels.length === 0, 'adresse hors api.anthropic.com : le jeton ne part pas');
  ok(() => !partout(g2).includes(JETON), 'jeton absent partout après un appel réussi');
});

bloc('verrou', () => {
  const g = preparer();
  let tenu = 0, aLAppel = null, deposeAvant = null, sousVerrou = null;
  g.G.LockService = {getScriptLock: () => ({tryLock: () => { tenu++; return true; }, releaseLock: () => { tenu--; }}), getUserLock: () => ({tryLock: () => true, releaseLock: () => {}})};
  const cree = g.G.DriveApp.getFolderById('DOSSIER').createFile;
  g.G.DriveApp.getFolderById('DOSSIER').createFile = (n, s) => { sousVerrou = tenu > 0; return cree(n, s); };
  g.G.UrlFetchApp.fetch = () => { aLAppel = tenu; deposeAvant = g.fichiers['demande_maj.json'] !== undefined && g.feuilles.Sante_maj.d.length === 2; return {getResponseCode: () => 200}; };
  const r = g.demander();
  ok(r.ok && r.declencheur === 'accepte', 'demande acceptée : ' + JSON.stringify(r).slice(0, 80));
  ok(sousVerrou === true && deposeAvant === true, 'la demande est déposée sous le verrou d\'écriture, avant l\'appel');
  ok(aLAppel === 0 && tenu === 0, 'l\'appel au déclencheur est fait verrou relâché (tenu : ' + aLAppel + ')');
});

bloc('droits, double appui, limite', () => {
  const g = preparer();
  ok(() => { const r = g.demander(E); return !r.ok && /Réservé/.test(r.erreur); } , 'un salarié est refusé');
  ok(() => !g.appel(E, 'sante.maj_etat', {}).ok, '… aussi pour l\'état');
  ok(() => g.etat().statut === 'aucune', 'aucune demande');
  const a = () => g.demander();
  let id; ok(() => { id = a().id; return !!id && a().id === id && g.appels.length === 1 && g.feuilles.Sante_maj.d.length === 2; }, 'double appui : la même demande, un seul appel');
  g.heure('2026-12-22T14:25:00');
  ok(() => a().id !== id && g.appels.length === 2, '20 min sans réponse : on peut redemander');
  g.heure('2026-12-22T14:45:00');
  ok(() => { const r = a(); return !r.ok && /2 demandes/.test(r.erreur); }, '3e demande dans l\'heure : refusée');
  g.heure('2026-12-22T15:20:00');
  ok(() => a().ok, 'une heure après : acceptée');
  ok(() => { const r = preparer().demander(K, {_cree: Date.now() - 3600000}); return !r.ok && /sans réseau/.test(r.erreur); }, 'saisie restée hors réseau : refusée');
  ok(() => { const r = preparer({dossier: false}).demander(); return !r.ok && /pas encore réglée/.test(r.erreur); }, 'dossier non réglé : le dire');
});

bloc('états vrais', () => {
  const g = preparer(); g.demander();
  g.heure('2026-12-22T14:19:00'); ok(() => g.etat().statut === 'deposee', '14 min : « déposée »');
  g.heure('2026-12-22T14:21:00'); ok(() => g.etat().statut === 'sans_reponse', '16 min : « sans réponse »');
  ok(() => { g.pc('prise_en_charge'); return g.etat().statut === 'prise_en_charge' && g.etat().quand === '2026-12-22T14:09:00+01:00'; }, 'le PC écrit « prise en charge »');
  ok(() => { g.pc('terminee'); return g.etat().statut === 'prise_en_charge' && /pas encore là/.test(g.etat().message); }, '« terminée » refusée tant que la liste est plus vieille que la demande');
  g.liste([vache('9801')], {genere_le: '2026-12-22T14:41:00'});
  ok(() => g.etat().statut === 'terminee', 'liste plus récente : « terminée »');
  ok(() => { g.pc('accord_expire'); return g.etat().statut === 'accord_expire'; }, 'accord expiré');
  ok(() => { g.pc('echec', {message: 'export absent '.repeat(40)}); return g.etat().statut === 'echec' && g.etat().message.length === 200; }, 'échec, message coupé à 200');
  ok(() => { g.pc('terminee', {id: 'maj_autre'}); return g.etat().statut === 'sans_reponse'; }, 'réponse d\'une autre demande : ignorée');
  ok(() => { g.fichiers['etat_maj.json'] = '{cassé'; return g.etat().statut === 'sans_reponse'; }, 'fichier illisible : pas d\'erreur');
});
fin('sante2_maj_gs_test');
