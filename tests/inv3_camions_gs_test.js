/* Camion déjà compté ou pas (N1, N2, E3 du 3e contrôle des inventaires) : node tests/inv3_camions_gs_test.js
   Vrai Api.gs + Stocks.gs, faux Google, données inventées. « D » = défaut corrigé : rouge sur 3e9e896. Tous les tests tournent, même après un échec. */
'use strict';
const assert = require('assert'), F = require('./faux_google');
let bons = 0, rates = 0; const t = (nom, f) => { try { f(); bons++; console.log('ok -', nom); } catch (e) { rates++; process.exitCode = 1; console.log('ECHEC -', nom, ':', String(e.message).split('\n')[0]); } };
const L = 'LEATESTANCIENLIEN01', K = 'KEVINTESTANCIENLIEN1', J = '2026-03-04', J1 = '2026-03-05', J2 = '2026-03-06', plus = (j, n) => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/* silo 8 (9 500 kg, livré en 2 jours), 500 kg par jour depuis une semaine */
function monde(id = 'silo8', code = 'A027') {
  const g = F.creer(); g.charger(['apps-script/Api.gs', 'apps-script/Stocks.gs']); g.G.HORLOGE = {t: 0}; let n = 0; const fich = [];
  g.va = (j, h) => { g.G.HORLOGE.t = +new Date(j + 'T' + h + ':20'); }; g.va(J, '07:00');
  g.executer('Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(HORLOGE.t); } static now() { return HORLOGE.t; } };');
  g.props.API_CLES = JSON.stringify({[L]: {prenom: 'Léa', role: 'chauffeur', actif: true}, [K]: {prenom: 'Kevin', role: 'kevin', actif: true}}); g.personnes([{prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Kevin', role: 'kevin'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  g.executer('ongletApi_("Consommations_jour", ["date", "code_ferme", "kg_brut_charge", "id_chargement", "date_maj"])'); for (let k = -7; k < 0; k++) g.feuilles.Consommations_jour.d.push([plus(J, k), code, 500, 'C' + k, '']);
  g.G.stocksLivraisons_ = () => ({fichier: null, lignes: fich.map(x => ({...x})), erreur: ''});
  const env = (a, d, cle = L) => { const r = g.appel(cle, a, {_ecriture: true, _id: 'e' + (++n), _cree: g.G.HORLOGE.t, _envoi: g.G.HORLOGE.t, ...d}); assert(r.ok, r.erreur); return r; };
  g.env = env; g.s = r => { r = r || g.appel(L, 'stocks.etat', {}); assert(r.ok, r.erreur); const s = r.silos.find(x => x.id === id); s.al = r.alertes.filter(a => a.objet === id); s.cmd = s.al.some(a => a.type === 'commande'); s.q = (s.camions || []).filter(c => c.etat === 'doute'); return s; };
  g.compte = kg => g.s(env('stocks.inventaire', {inventaire: 'i', lignes: [{id, valeur: kg, unite: 'kg'}]}));
  g.bon = (kg, date, p = {}) => g.s(env('stocks.bon', {id, date, valeur: kg, unite: 'kg', kg, raison: 'x', ...p}));
  g.fichier = (kg, date, bon = '') => { fich.push({date, code, kg, bon}); return g.s(); };
  g.repond = (rep, k = g.s().q[0]) => g.s(env('stocks.camion', {id, cle: k.cle, reponse: rep, comptage: k.comptage}));
  return g;
}
const sur = (s, stock, bas, cmd, questions, m = '') => assert.deepStrictEqual([s.stockCalcule, s.stockBas, s.cmd, s.q.length], [stock, bas, cmd, questions], m);

t('N1 : 1 500 kg comptés, bon de 4 000 kg photographié après : 3 jours et l\'alerte « commander » restent D', () => {
  const g = monde(); g.va(J, '10:00'); let s = g.compte(1500); assert.deepStrictEqual([s.joursRestants, s.cmd], [3, true]);
  g.va(J, '15:00'); s = g.bon(4000, J); sur(s, 5500, 1500, true, 1); assert.strictEqual(s.joursRestants, 3); assert(/sans un camion/.test(s.al.find(a => a.type === 'commande').texte));
  assert(s.al.some(a => a.type === 'camion' && a.niveau === 'info' && /était-il déjà dans le silo/.test(a.texte)), 'alerte « à confirmer », visible de Kevin');
  g.va(J1, '07:00'); sur(g.s(), 5500, 1500, true, 1, 'le lendemain, toujours'); g.fichier(4000, J); sur(g.s(), 5500, 1500, true, 1, 'le fichier du soir ne fait pas taire la question');
});
t('N1 : « Oui » = 1 500 kg, « Non » = 5 500 kg et plus d\'alerte ; on peut changer d\'avis ; rien d\'effacé D', () => {
  const g = monde(); g.va(J, '10:00'); g.compte(1500); g.va(J, '15:00'); g.bon(4000, J); const k = g.s().q[0];
  g.va(J, '15:01'); let s = g.repond('oui'); sur(s, 1500, undefined, true, 0); assert.strictEqual(s.joursRestants, 3); assert(!s.aRecompter);
  g.va(J, '15:02'); s = g.repond('non', k); sur(s, 5500, undefined, false, 0); assert.strictEqual(s.joursRestants, 11); assert.strictEqual(s.camions[0].etat, 'non'); assert.strictEqual(g.feuilles.Stocks_camions.d.length, 3, 'deux réponses gardées');
  g.va(J, '22:00'); g.fichier(4000, J); sur(g.s(), 5500, undefined, false, 0, 'la réponse suit le camion quand il arrive dans le fichier');
});
t('deux réponses dans la même seconde (« C\'est l\'inverse ») : la dernière compte', () => { const g = monde(); g.va(J, '10:00'); g.compte(1500); g.va(J, '15:00'); g.bon(4000, J); const k = g.s().q[0]; g.repond('non', k); assert.strictEqual(g.repond('oui', k).stockCalcule, 1500); assert.strictEqual(g.repond('non', k).stockCalcule, 5500); });
t('N2 : bon photographié le lendemain, date laissée à aujourd\'hui : demandé, et l\'alerte ne compte pas le camion deux fois D', () => {
  const g = monde('kaolin', 'A135'); g.va(J, '14:00'); g.compte(7861); g.va(J1, '08:00'); let s = g.bon(3541, J1); sur(s, 11402, 7861, false, 1, 'chiffres du contrôleur');
  g.va(J1, '08:01'); s = g.repond('oui'); sur(s, 7861, undefined, false, 0);
  g.va(J2, '08:00'); g.fichier(3541, J1, ''); sur(g.s(), 7861, undefined, false, 0, 'fichier du soir, date du bon'); const h = monde('kaolin', 'A135'); h.va(J, '14:00'); h.compte(7861); h.va(J1, '08:00'); h.bon(3541, J1); h.va(J1, '22:00'); assert.strictEqual(h.fichier(3541, J).stockCalcule, 11402); assert.strictEqual(h.s().q.length, 1, 'fichier avec la vraie date : la question reste');
});
t('N2 : la personne change elle-même la date du bon : avant le comptage = pas ajouté, après = ajouté, aucune question', () => {
  const g = monde(); g.va(J1, '14:00'); g.compte(3000); g.va(J2, '08:00'); sur(g.bon(2000, J), 3000, undefined, false, 0);
  const h = monde(); h.va(J, '14:00'); h.compte(3000); h.va(J2, '08:00'); sur(h.bon(2000, J1), 5000, undefined, false, 0);
});
t('bon : la réponse donnée en photographiant suffit (un toucher, aucune question ensuite) ; pas de réponse = question sur la carte', () => {
  for (const [rep, stock] of [['oui', 1500], ['non', 5500]]) { const g = monde(); g.va(J, '10:00'); const c = g.compte(1500).dernierCompte; g.va(J, '15:00'); sur(g.bon(4000, J, {dejaCompte: {reponse: rep, comptage: c.date + ' ' + c.heure}}), stock, undefined, rep === 'oui', 0, rep); }
});
t('E3 : camion vidé, compté, fichier daté 1, 5 ou 25 jours après (bon ou facture) : plus jamais ajouté en silence D', () => {
  for (const n of [1, 5, 25]) { const g = monde('kaolin', 'A135'); g.va(J, '14:00'); g.compte(7000); g.va(plus(J, n), '22:00'); let s = g.fichier(5000, plus(J, n), '46310455'); sur(s, 12000, 7000, false, 1, n + ' j'); assert(s.al.some(a => a.type === 'camion')); g.va(plus(J, n), '22:01'); sur(g.repond('oui'), 7000, undefined, false, 0, n + ' j, répondu'); }
});
t('E3 : le même camion sur un bon photographié à l\'arrivée et dans le fichier avec une autre date : une seule fois, sans question D', () => {
  for (const [n, nBon, kgBon] of [[2, '', 5000], [12, '', 5000], [12, '0046310455', 5000], [40, '46310455', 5000]]) {
    const g = monde('kaolin', 'A135'); g.va(J, '09:00'); g.bon(kgBon, J, {nBon}); g.va(J, '14:00'); g.compte(7000); g.va(plus(J, n), '22:00'); const s = g.fichier(5000, plus(J, n), '46310455'); sur(s, 7000, undefined, false, 0, 'fichier ' + n + ' j après, bon « ' + nBon + ' »');
  }
  const h = monde('kaolin', 'A135'); h.va(J, '08:00'); h.compte(7000); h.va(J1, '09:00'); h.bon(5000, J1); h.va(plus(J, 13), '22:00'); assert.strictEqual(h.fichier(5000, plus(J, 13)).stockCalcule, 12000, 'arrivé après le comptage, facture 12 jours plus tard : 5 000 une fois, pas 10 000');
});
t('E3 : fichier daté AVANT le vrai camion : jamais ajouté, donc jamais de réserve en trop', () => { const g = monde(); g.va(J1, '10:00'); g.compte(1500); g.va(J2, '22:00'); const s = g.fichier(4000, J); assert.strictEqual(s.stockCalcule, 1500); assert(s.cmd); });
t('E3 : deux vrais camions du même poids ne sont pas confondus quand le numéro de bon est différent', () => {
  const g = monde('kaolin', 'A135'); g.va(J, '08:00'); g.compte(1000); g.va(J1, '09:00'); g.bon(3000, J1, {nBon: '46310455'}); g.va(plus(J, 9), '22:00'); assert.strictEqual(g.fichier(3000, plus(J, 9), '46319999').stockCalcule, 7000);
});
t('Kevin a vérifié le fichier (réglage) : un camion daté après le comptage est ajouté sans question', () => {
  const g = monde(); g.va(J, '10:00'); g.compte(1500); const R = g.appel(K, 'stocks.etat', {}).reglages; g.env('stocks.reglages', {reglages: {...R, fichier_date: 'camion'}}, K); g.va(J2, '22:00'); sur(g.fichier(4000, J1), 5500, undefined, false, 0);
  assert.strictEqual(g.appel(K, 'stocks.etat', {}).reglages.fichier_date, 'camion');
});
t('sorti plus que ce qui était compté : le camion est forcément venu après, l\'appli n\'insiste pas', () => {
  const g = monde(); g.va(J, '10:00'); g.compte(1500); g.va(J, '15:00'); g.bon(4000, J); for (let k = 1; k <= 4; k++) g.feuilles.Consommations_jour.d.push([plus(J, k), 'A027', 500, 'D' + k, '']);
  g.va(plus(J, 4), '20:00'); sur(g.s(), 3500, undefined, false, 0);
});
t('recompté : plus de question, plus de doute', () => { const g = monde(); g.va(J, '10:00'); g.compte(1500); g.va(J, '15:00'); g.bon(4000, J); g.va(J1, '07:00'); sur(g.compte(5500), 5500, undefined, false, 0); });
t('réponse : même envoi deux fois = une ligne ; réponse fausse, autre silo ou texte piégé = refusé ; droits', () => {
  const g = monde(); g.va(J, '10:00'); g.compte(1500); g.va(J, '15:00'); g.bon(4000, J); const k = g.s().q[0], d = {_ecriture: true, _id: 'Z', _cree: g.G.HORLOGE.t, id: 'silo8', cle: k.cle, reponse: 'oui', comptage: k.comptage};
  g.appel(L, 'stocks.camion', d); Object.keys(g.cache).filter(x => /^fait_/.test(x)).forEach(x => delete g.cache[x]); assert(g.appel(L, 'stocks.camion', d).ok); assert.strictEqual(g.feuilles.Stocks_camions.d.length, 2);
  for (const x of [{reponse: 'peut-être'}, {id: 'kaolin'}, {cle: '=IMPORTXML("x")'}, {comptage: 'hier'}, {cle: {a: 1}}]) assert(!g.appel(L, 'stocks.camion', {...d, _id: 'Z' + JSON.stringify(x), ...x}).ok, JSON.stringify(x));
  g.executer('ecrireDroitApi_("Léa", "stocks", false)'); assert(!g.appel(L, 'stocks.camion', {...d, _id: 'Y'}).ok);
});
t('300 histoires au hasard : jamais une réserve en trop sans question, et après la réponse le stock est vrai D', () => {
  let x = 77; const al = () => (x = (x * 48271) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(al() * (b - a + 1)); let doutes = 0;
  for (let k = 0; k < 300; k++) {
    const g = monde('kaolin', 'A135'), kg = ri(2000, 5000), base = ri(3000, 6000), avant = al() < .5, bonPris = al() < .6, dc = ri(0, 3), dm = ri(-1, 12), jc = plus(J, 3); let vrai = base + kg;
    const evs = []; const jcam = avant ? plus(jc, -ri(1, 3)) : plus(jc, ri(1, 3));
    evs.push([jc, '12:00', () => g.compte(avant ? vrai : base)]); if (bonPris) { const jb = plus(jcam, dc), propose = al() < .5; evs.push([jb, '09:00', () => g.bon(kg, propose ? jb : jcam)]); } evs.push([plus(jcam, Math.max(dm, 0)), '22:00', () => g.fichier(kg, plus(jcam, dm))]);
    evs.sort((a, b) => a[0] + a[1] < b[0] + b[1] ? -1 : 1).forEach(e => { g.va(e[0], e[1]); e[2](); });
    g.va(plus(J, 25), '08:00'); let s = g.s(), bas = s.stockBas === undefined ? s.stockCalcule : s.stockBas; assert(bas <= vrai, `cas ${k} : vrai ${vrai}, au plus bas ${bas}`); assert(s.stockCalcule <= vrai || s.q.length, `cas ${k} : ${s.stockCalcule} pour ${vrai}, sans question`);
    let q = 0; while ((s = g.s()).q.length && q++ < 3) { doutes++; g.va(plus(J, 25), '08:0' + q); g.repond(avant ? 'oui' : 'non'); }
    if (q) assert.strictEqual(s.stockCalcule, vrai, `cas ${k} : après la réponse`);
  }
  assert(doutes > 60, doutes + ' questions');
});
console.log(`\n${bons} tests OK, ${rates} échec(s)`);
