/* Refonte rations – évènements de l'auge (Auge.gs), test d'acceptation écrit à partir du CONTRAT du lot 1.
   VRAIS Api.gs, Refus.gs, Melangeuse.gs (et RationRef.gs, Aliments.gs, Moteur.gs s'ils sont là) sur un faux Google.
   Personnes, vaches (150) et ration (50 kg bruts) INVENTÉES. L'horloge est réglée par le test.
   Usage : node tests/auge_evenements_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const F = require('./faux_google');
const R = F.RACINE;
let n = 0, ko = 0, sautes = 0;
const ok = (c, m, recu) => { if (c) { n++; console.log('OK    ' + m); } else { ko++; console.log('ECHEC ' + m + (recu === undefined ? '' : '  [reçu : ' + JSON.stringify(recu) + ']')); } };
const saute = m => { sautes++; console.log('SAUTÉ ' + m); };
const partie = (nom, fn) => { console.log('--- ' + nom); try { fn(); } catch (e) { ok(false, nom + ' : le test s\'arrête ici : ' + String(e && e.message || e).slice(0, 300)); } };
const la = f => fs.existsSync(path.join(R, f));
const sans = v => String(v === undefined || v === null ? '' : v).replace(/^'/, '').replace(/\u2060/g, '');
const vide = v => v === '' || v === null || v === undefined;
const pres = (v, a) => !vide(v) && Math.abs(Number(sans(v).replace(',', '.')) - a) <= 0.06;

if (!la('apps-script/Auge.gs')) { console.log('ECHEC apps-script/Auge.gs absent : rien à essayer (fusionner r/P6-01)\nauge_evenements_gs_test : 0 OK, 1 échec(s)'); process.exit(1); }

/* ---------- la base ---------- */
const K = 'KEVINTEST00000000001', T = 'TOMTEST0000000000001', L = 'LEATEST0000000000001', C = 'CHLOETEST00000000001', NU = 'NINATEST000000000001';
const GENS = [[K, 'Kevin', 'kevin'], [T, 'Tom', 'salarie'], [L, 'Lea', 'salarie'], [C, 'Chloe', 'chauffeur'], [NU, 'Nina', 'nutritionniste']];
/* ration inventée de l'ancienne feuille : 1 + 30 + 15 + 4 = 50 kg bruts par vache */
const RATION = [['A901', 'Foin inventé', 0.8, 1], ['A902', 'Maïs inventé', 0.35, 30], ['A903', 'Herbe inventée', 0.3, 15], ['A904', 'Correcteur inventé', 0.9, 4]];
const SERVEUR = ['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'];
const EN_PLUS = ['apps-script/Moteur.gs', 'apps-script/Aliments.gs', 'apps-script/RationRef.gs'];

function base(o = {}) {
  const fichiers = (o.fichiers || SERVEUR.concat(EN_PLUS.filter(la))).concat('apps-script/Auge.gs');
  const g = F.creer().charger(fichiers);
  g.executer('var __Vraie = Date, __ici = 0; Date = class extends __Vraie { constructor(...a) { if (a.length) super(...a); else super(__ici); } static now() { return __ici; } };');
  g.heure = iso => g.executer('__ici = new __Vraie("' + iso + ':00").getTime()');
  g.ms = iso => new Date(iso + ':00').getTime();
  g.heure(o.maintenant || '2027-03-08T09:00');   // un lundi
  g.props.API_CLES = JSON.stringify(Object.fromEntries(GENS.map(([c, prenom, role]) => [c, { prenom, role, actif: true }])));
  g.personnes(GENS.map(([, prenom, role]) => ({ prenom, role })));
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  if (!o.sansFeuille) {
    const ss = g.G.SpreadsheetApp.create('Mélangeuse inventée');
    g.props.MEL_SHEET_ID = ss.getId();
    const rv = ss.insertSheet('Réglage vache');
    [['Vaches à la traite', o.vaches || 150], ['% retenu', 1], ['L\'auge sera vide vers', '09:00'], ['On distribue aujourd\'hui à', '10:00'], ['Et demain à', '10:00'], ['Heures à couvrir', 24]].forEach(r => rv.appendRow(r));
    const r1 = ss.insertSheet('Ration_100');
    r1.appendRow(['Aliment', '', '', '', '', '', '', '', '', '', '']);
    RATION.forEach(([code, nom, ms, brut]) => r1.appendRow([nom, ms, '', '', '', '', ms * brut, brut, '', '', code]));
    r1.appendRow(['TOTAL', '', '', '', '', '', '', '', '', '', '']);
  }
  let k = 0;
  g.lire = (cle, action, d = {}) => g.appel(cle, action, d);
  g.ecrire = (cle, action, d = {}) => g.appel(cle, action, { _ecriture: true, _id: action + '-' + (++k), ...d });
  g.rangs = (nom = 'Auge_evenements') => {
    const sh = g.feuilles[nom]; if (!sh) return [];
    return sh.d.slice(1).map(l => Object.fromEntries(sh.d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]])));
  };
  g.etat = (cle = K, jours = 60) => g.lire(cle, 'auge.etat', { jours });
  g.liste = (du, au) => JSON.parse(g.executer('JSON.stringify(augev_liste_("' + du + '", "' + au + '"))'));
  g.bornes = lundi => JSON.parse(g.executer('JSON.stringify(augev_bornes_("' + lundi + '"))'));
  return g;
}
/* kg d'un évènement rendu : poids confirmé, sinon le poids converti (contrat § c ; le nom du champ converti n'est pas figé) */
const kgDe = e => !e ? undefined : !vide(e.kg_confirme) ? e.kg_confirme : !vide(e.kg) ? e.kg : e.kg_convertis;
let num = 0;
const nid = () => 'Essai' + String(++num).padStart(5, '0');
const evt = (type, couloir, valeur, unite, plus) => ({ id: nid(), type, couloir, valeur, unite, motif: 'autre', chauffe: 'non', ...plus });
const nettoyage = plus => ({ id: nid(), heure: '07:30', jete: { nord: { valeur: 100, unite: 'kg' }, sud: { valeur: 2, unite: 'heure' } }, resteH: { nord: 3, sud: 1 }, ...plus });
/* écrit un évènement et rend { r, ligne (dans la base), e (dans auge.etat) } */
function poser(g, cle, d) {
  const r = g.ecrire(cle, 'auge.evenement', d);
  const ligne = g.rangs().filter(x => sans(x.id) === d.id)[0];
  const e = (r.evenements || []).filter(x => sans(x.id) === d.id)[0];
  return { r, ligne, e };
}

/* ---------- 1. unités, couloirs, types ---------- */
partie('les 4 unités, 1 ou 2 couloirs (150 vaches, 50 kg bruts)', () => {
  const g = base(), et = g.etat();
  ok(et.ok, 'auge.etat répond à Kevin', et.erreur);
  ok(et.tauxHeure && pres(et.tauxHeure.kg, 312.5) && Number(et.tauxHeure.vaches) === 150, '1 h de tout le troupeau = 312,5 kg pour 150 vaches', et.tauxHeure);
  ok(Array.isArray(et.evenements) && et.evenements.length === 0 && Array.isArray(et.conversions) && et.lundi && et.droits, 'etat vide : evenements, conversions, tauxHeure, lundi, droits', Object.keys(et));
  ok(et.droits && et.droits.passe === true && g.etat(T).droits.passe === false, 'date passée : droit pour Kevin, pas pour un salarié');

  let x = poser(g, T, evt('jete', 'sud', 2, 'heure', { heure: '08:00' }));
  ok(x.r.ok && x.ligne && pres(x.ligne.kg_convertis, 312.5) && pres(kgDe(x.e), 312.5), 'jeté 2 h au sud = 312,5 kg (un couloir = la moitié)', x.r.erreur || x.ligne);
  ok(x.ligne && sans(x.ligne.date) === '2027-03-08' && sans(x.ligne.heure) === '08:00' && x.ligne.heure_estimee === 'non' && x.ligne.auteur === 'Tom' && x.ligne.source === 'appli', 'la ligne : date, heure, heure donnée, auteur, source appli', x.ligne);
  ok(x.ligne && sans(x.ligne.code_lot) === 'VL_BREHAND' && x.ligne.type === 'jete' && x.ligne.couloir === 'sud' && x.ligne.unite === 'heure' && Number(x.ligne.valeur) === 2 && Number(x.ligne.vaches) === 150 && pres(x.ligne.kg_heure, 312.5) && !vide(x.ligne.saisi_le), 'la ligne : lot, type, couloir, valeur, unité, vaches, kg par heure', x.ligne);
  x = poser(g, T, evt('reste', 'tout', 2, 'heure'));
  ok(x.r.ok && x.ligne && pres(x.ligne.kg_convertis, 625), 'reste 2 h sur les 2 couloirs = 625 kg', x.r.erreur || (x.ligne && x.ligne.kg_convertis));
  ok(x.ligne && x.ligne.heure_estimee === 'oui' && sans(x.ligne.heure) === '09:00', 'sans heure donnée : heure du geste, marquée estimée', x.ligne);
  x = poser(g, C, evt('jete', 'nord', 1.5, 'm3'));
  ok(x.r.ok && x.ligne && pres(x.ligne.kg_convertis, 525) && pres(kgDe(x.e), 525), '1,5 m³ = 525 kg (un chauffeur peut saisir ; pas de moitié)', x.r.erreur || x.ligne);
  x = poser(g, T, evt('jete', 'sud', 100, 'kg'));
  ok(x.r.ok && x.ligne && pres(x.ligne.kg_convertis, 100), '100 kg au sud = 100 kg', x.r.erreur);
  const d = evt('jete', 'sud', 2, 'godet');
  x = poser(g, T, d);
  ok(x.r.ok && x.ligne && vide(x.ligne.kg_convertis) && x.e && vide(kgDe(x.e)), '2 godets jamais pesés : kg vides, jamais 0', x.r.erreur || [x.ligne && x.ligne.kg_convertis, x.e]);
  ['reste', 'jete', 'repousse', 'par_dessus'].forEach(t => {
    const y = poser(g, T, evt(t, 'nord', 1, 'heure'));
    ok(y.r.ok && y.ligne && y.ligne.type === t && pres(y.ligne.kg_convertis, 156.25), 'type « ' + t + ' » : 1 h au nord = 156,25 kg', y.r.erreur || y.ligne);
  });
  const y = poser(g, T, evt('jete', 'nord', 1, 'heure', { vaches: 200 }));
  ok(y.r.ok && y.ligne && Number(y.ligne.vaches) === 200 && pres(y.ligne.kg_convertis, 208.33), 'nombre de vaches donné (200) : c\'est lui qui compte', y.r.erreur || y.ligne);

  const avant = g.rangs().length;
  const mauvais = [['type inconnu', { type: 'toString' }], ['couloir inconnu', { couloir: 'est' }], ['unité inconnue', { unite: 'seau' }], ['valeur négative', { valeur: -1 }], ['valeur illisible', { valeur: 'beaucoup' }], ['id trop court', { id: 'ab' }]];
  mauvais.forEach(([nom, m]) => { const r = g.ecrire(T, 'auge.evenement', { ...evt('jete', 'sud', 1, 'kg'), ...m }); ok(!r.ok && g.rangs().length === avant, nom + ' : refusé, aucune ligne', r.erreur || g.rangs().length); });
  const r = g.ecrire(NU, 'auge.evenement', evt('jete', 'sud', 1, 'kg'));
  ok(!r.ok && g.rangs().length === avant, 'un nutritionniste ne saisit pas', r.erreur);
  /* avant le renvoi : un renvoi n'écrit rien, il n'a rien à raconter au journal */
  const j = g.journal().filter(l => l[2] === 'auge.evenement' && !/REFUS|pas refait/.test(l[3]));
  ok(j.length === avant && j.every(l => /→/.test(String(l[3]))), 'chaque écriture est au journal : « avant → après »', [j.length, avant, j.slice(0, 2).map(l => l[3])]);
  const r2 = g.ecrire(T, 'auge.evenement', { ...d, _id: 'renvoi', valeur: 9 });
  ok(r2.ok && g.rangs().filter(l => sans(l.id) === d.id).length === 1 && g.rangs().length === avant, 'même id une 2e fois : une seule ligne', r2.erreur || g.rangs().length);
});

partie('200 vaches', () => {
  const g = base({ vaches: 200 }), et = g.etat();
  ok(et.ok && pres(et.tauxHeure.kg, 416.67) && Number(et.tauxHeure.vaches) === 200, '1 h = 416,7 kg', et.erreur || et.tauxHeure);
  const x = poser(g, T, evt('reste', 'tout', 1, 'heure'));
  ok(x.ligne && pres(x.ligne.kg_convertis, 416.67), 'reste 1 h = 416,7 kg', x.r.erreur || x.ligne);
});

/* ---------- 2. nettoyage du lundi ---------- */
partie('nettoyage du lundi', () => {
  const g = base(), d = nettoyage(), r = g.ecrire(T, 'auge.nettoyage', d), l = g.rangs();
  ok(r.ok && l.length === 5, 'nettoyage : 5 lignes', r.erreur || l.length);
  const de = (t, c) => l.filter(x => x.type === t && x.couloir === c)[0] || {};
  ok(de('nettoyage', 'tout').type === 'nettoyage' && l.filter(x => x.type === 'jete').length === 2 && l.filter(x => x.type === 'reste').length === 2, '1 « nettoyage » (tout), 2 « jeté », 2 « reste »', l.map(x => x.type + '/' + x.couloir));
  ok(l.length === 5 && !vide(l[0].groupe) && new Set(l.map(x => x.groupe)).size === 1, 'même groupe pour les 5', l.map(x => x.groupe));
  ok(l.length === 5 && l.every(x => sans(x.date) === '2027-03-08' && sans(x.heure) === '07:30' && x.auteur === 'Tom'), 'date, heure et auteur sur les 5', l.map(x => [x.date, x.heure, x.auteur]));
  ok(pres(de('jete', 'nord').kg_convertis, 100) && pres(de('jete', 'sud').kg_convertis, 312.5), 'jeté : 100 kg au nord, 2 h au sud = 312,5 kg', [de('jete', 'nord').kg_convertis, de('jete', 'sud').kg_convertis]);
  ok(pres(de('reste', 'nord').kg_convertis, 468.75) && pres(de('reste', 'sud').kg_convertis, 156.25), 'reste 3 h nord et 1 h sud : 468,75 et 156,25 (total 625)', [de('reste', 'nord').kg_convertis, de('reste', 'sud').kg_convertis]);
  const rn = () => g.etat().evenements.filter(x => x.type === 'reste');
  ok(rn().length === 2 && pres(rn().reduce((s, x) => s + Number(kgDe(x)), 0), 625), 'sans poids confirmé : le reste fait 625 kg', rn());
  const r2 = g.ecrire(T, 'auge.nettoyage', { ...d, _id: 'renvoi' });
  ok(r2.ok && g.rangs().length === 5, 'même nettoyage renvoyé : toujours 5 lignes', r2.erreur || g.rangs().length);

  const h = base(); h.ecrire(C, 'auge.nettoyage', nettoyage({ resteConfirmeKg: 700 }));
  const m = h.rangs().filter(x => x.type === 'reste'), c = k => (m.filter(x => x.couloir === k)[0] || {}).kg_confirme;
  ok(pres(c('nord'), 525) && pres(c('sud'), 175), 'poids confirmé 700 : 525 au nord, 175 au sud', [c('nord'), c('sud')]);
  ok(pres(h.etat().evenements.filter(x => x.type === 'reste').reduce((s, x) => s + Number(kgDe(x)), 0), 700), 'le reste rendu fait 700 kg');

  const i = base(); i.ecrire(T, 'auge.nettoyage', nettoyage({ resteH: { nord: 0, sud: 2 }, resteConfirmeKg: 300 }));
  const s = i.rangs().filter(x => x.type === 'reste'), v = k => kgDe(s.filter(x => x.couloir === k)[0]);
  ok(pres(v('nord'), 0) && pres(v('sud'), 300), 'un seul couloir a du reste : tout le poids confirmé au sud', [v('nord'), v('sud')]);
});

/* ---------- 3. godet ---------- */
partie('godet pesé après coup, puis une 2e fois', () => {
  const g = base({ maintenant: '2027-04-05T09:00' });
  const jete = date => { const d = evt('jete', 'sud', date === '2027-03-08' ? 2 : 1, 'godet', { date, heure: '07:00' }); const r = g.ecrire(K, 'auge.evenement', d); ok(r.ok, 'jeté en godet daté du ' + date + ' (Kevin)', r.erreur); return d.id; };
  const a = jete('2027-03-08'), b = jete('2027-03-20'), c = jete('2027-04-02');
  const kg = id => kgDe(g.etat().evenements.filter(x => sans(x.id) === id)[0]);
  const stocke = id => (g.rangs().filter(x => sans(x.id) === id)[0] || {}).kg_convertis;
  ok(vide(kg(a)) && vide(kg(b)), 'avant la pesée : kg vides', [kg(a), kg(b)]);
  const conv = (kgParUnite, du) => ({ id: nid(), unite: 'godet', kgParUnite, du, methode: 'pesé' });
  let r = g.ecrire(T, 'auge.conversion', conv(180, '2027-03-15'));
  ok(!r.ok && g.rangs('Conversions').filter(x => x.unite === 'godet').length === 0, 'un salarié ne change pas le poids du godet', r.erreur);
  const c1 = conv(180, '2027-03-15'); r = g.ecrire(K, 'auge.conversion', c1);
  const gd = () => g.rangs('Conversions').filter(x => x.unite === 'godet');
  ok(r.ok && gd().length === 1 && Number(gd()[0].kg_par_unite) === 180 && sans(gd()[0].du) === '2027-03-15' && gd()[0].auteur === 'Kevin', 'godet = 180 kg au 15/03 : une ligne dans Conversions', r.erreur || gd());
  g.ecrire(K, 'auge.conversion', { ...c1, _id: 'renvoi' });
  ok(gd().length === 1, 'même pesée renvoyée : une seule ligne', gd().length);
  ok(pres(kg(a), 360), 'le jeté du 08/03 (2 godets) se remplit : 360 kg (premier poids connu)', kg(a));
  ok(pres(kg(b), 180), 'le jeté du 20/03 vaut 180', kg(b));
  const avant = [stocke(a), stocke(b)];
  r = g.ecrire(K, 'auge.conversion', conv(200, '2027-04-01'));
  ok(r.ok && gd().length === 2 && Number(gd()[0].kg_par_unite) === 180, '2e pesée : ligne ajoutée, l\'ancienne reste', r.erreur || gd());
  ok(pres(kg(a), 360) && pres(kg(b), 180), 'l\'ancienne période garde l\'ancien poids', [kg(a), kg(b)]);
  ok(pres(kg(c), 200), 'le jeté du 02/04, noté avant la 2e pesée, vaut 200', kg(c));
  ok(stocke(a) === avant[0] && stocke(b) === avant[1], 'les cases déjà écrites des anciens jetés ne bougent pas', [avant, stocke(a), stocke(b)]);
  const e = jete('2027-04-03');
  ok(pres(kg(e), 200), 'un jeté après la 2e pesée vaut 200', kg(e));
  const li = g.liste('2027-03-01', '2027-04-30'), de = id => kgDe(li.filter(x => sans(x.id) === id)[0]);
  ok(pres(de(a), 360) && pres(de(c), 200), 'augev_liste_ rend les mêmes kg', li.map(x => [x.date, kgDe(x)]));
  const li2 = g.liste('2027-03-15', '2027-03-31');
  ok(li2.length === 1 && sans(li2[0].id) === b, 'augev_liste_ respecte les dates', li2.map(x => x.date));
});

/* ---------- 4. dates passées, saisie en retard ---------- */
partie('dates passées', () => {
  const g = base({ maintenant: '2027-03-09T09:00' });
  [['un salarié', T], ['un chauffeur', C]].forEach(([qui, cle]) => {
    const r = g.ecrire(cle, 'auge.evenement', evt('jete', 'sud', 1, 'kg', { date: '2027-03-08', heure: '07:00' }));
    ok(!r.ok && g.rangs().length === 0, 'date d\'hier par ' + qui + ' : refusée', r.erreur || g.rangs().length);
    const r2 = g.ecrire(cle, 'auge.nettoyage', nettoyage({ date: '2027-03-08' }));
    ok(!r2.ok && g.rangs().length === 0, 'nettoyage d\'hier par ' + qui + ' : refusé', r2.erreur || g.rangs().length);
  });
  let x = poser(g, T, evt('jete', 'sud', 1, 'kg', { date: '2027-03-09', heure: '07:00' }));
  ok(x.r.ok && x.ligne && x.ligne.source === 'appli', 'la date du jour donnée par un salarié : acceptée', x.r.erreur);
  x = poser(g, K, evt('jete', 'sud', 1, 'kg', { date: '2027-03-08', heure: '07:00' }));
  ok(x.r.ok && x.ligne && sans(x.ligne.date) === '2027-03-08' && x.ligne.source === 'rattrapage' && x.ligne.auteur === 'Kevin', 'date passée par Kevin : source « rattrapage »', x.r.erreur || x.ligne);
  const s = x.ligne && x.ligne.saisi_le;
  { const y = poser(g, K, evt('jete', 'sud', 1, 'm3', { date: '2027-03-08' })), n = g.rangs().length;
    ok(y.r.ok && y.ligne && y.ligne.heure === '' && (y.r.evenements.find(e => e.id === y.ligne.id) || {}).heure === '', 'date passée sans heure : heure vide, pas l\'heure de la saisie', y.r.erreur || y.ligne);
    const z = g.ecrire(K, 'auge.nettoyage', nettoyage({ date: '2027-03-08', heure: '' })); ok(!z.ok && g.rangs().length === n, 'nettoyage passé sans heure : l\'heure est demandée', z.erreur); }
  ok(!vide(s) && (typeof s === 'object' ? s.getDate() === 9 : /2027-03-09|09\/03\/2027/.test(String(s))), 'saisi_le = le jour de la saisie, pas la date donnée', String(s));
  const r = g.ecrire(K, 'auge.nettoyage', nettoyage({ date: '2027-03-08' }));
  const l = g.rangs().filter(y => y.type === 'nettoyage');
  ok(r.ok && l.length === 1 && sans(l[0].date) === '2027-03-08' && l[0].source === 'rattrapage', 'nettoyage passé par Kevin : accepté', r.erreur || l);
});

partie('saisie arrivée en retard', () => {
  const g = base({ maintenant: '2027-03-08T10:00' });
  let x = poser(g, T, evt('jete', 'sud', 1, 'kg', { _cree: g.ms('2027-03-08T07:30'), _envoi: g.ms('2027-03-08T10:00') }));
  ok(x.r.ok && x.ligne && sans(x.ligne.heure) === '07:30' && sans(x.ligne.date) === '2027-03-08', 'geste 7 h 30, arrivé à 10 h : noté 7 h 30', x.r.erreur || x.ligne);
  { const n = g.rangs().length; for (const h of ['10:30', '23:30']) { const r = g.ecrire(T, 'auge.evenement', evt('jete', 'sud', 1, 'kg', { heure: h })); ok(!r.ok && g.rangs().length === n && /pas encore passée/.test(r.erreur), 'à 10 h, heure future ' + h + ' : refusée', r.erreur); }
    const y = poser(g, T, evt('jete', 'sud', 1, 'kg', { heure: '10:05' })); ok(y.r.ok, 'horloge du téléphone en avance de 5 minutes : accepté', y.r.erreur);
    const f = g.executer('augev_case_'), pieges = ['=1', ' +1', '\u00a0-1', '\u200b=1', '\ufeff@a', '\u2060\t=1'], nombre = t => /^[\s]*[+-]\d+$/.test(t);
    /* avec caseApi_ (Api.gs 0.6.7) : un nombre signé seul (« +1 ») reste un nombre, rien d'autre ; tout le reste a son apostrophe */
    ok(typeof g.executer('typeof caseApi_ === "function" ? caseApi_ : 0') === 'function' && [...pieges.filter(t => !nombre(t)), ' +1+1', '\u00a0-A1', '+1;2', '\u200c-1+2', '\u200f=1'].every(t => f(t) === "'" + t) && ['1/2', 'Tom', 3, ' +1', '\u00a0-1'].every(t => f(t) === t), 'texte qui commence comme une formule, même après un caractère invisible : protégé (un nombre signé reste un nombre)');
    g.executer('caseApi_ = undefined'); ok(pieges.every(t => f(t) === "'" + t) && ['1/2', 'Tom', 3].every(t => f(t) === t), 'pareil avec un Api.gs sans caseApi_ : tout est protégé'); }
  g.heure('2027-03-09T06:00');
  x = poser(g, T, evt('jete', 'sud', 1, 'kg', { _cree: g.ms('2027-03-08T18:15'), _envoi: g.ms('2027-03-09T06:00') }));
  ok(x.r.ok && x.ligne && sans(x.ligne.date) === '2027-03-08' && sans(x.ligne.heure) === '18:15', 'geste d\'hier 18 h 15, envoyé ce matin par un salarié : accepté, rangé à hier', x.r.erreur || x.ligne);
});

/* ---------- 5. annuler ---------- */
partie('annuler', () => {
  const g = base(), d = evt('jete', 'sud', 100, 'kg');
  g.ecrire(T, 'auge.evenement', d);
  g.ecrire(T, 'auge.evenement', evt('jete', 'nord', 50, 'kg'));
  const ligne = () => g.rangs().filter(x => sans(x.id) === d.id)[0];
  const contenu = () => { const o = { ...ligne() }; delete o.annule_le; delete o.annule_par; return JSON.stringify(o); };
  const avant = contenu();
  let r = g.ecrire(L, 'auge.annuler', { id: d.id });
  ok(!r.ok && vide(ligne().annule_le), 'un autre salarié n\'annule pas', r.erreur || ligne());
  r = g.ecrire(T, 'auge.annuler', { id: d.id });
  ok(r.ok && !vide(ligne().annule_le) && ligne().annule_par === 'Tom', 'l\'auteur annule le jour même : annule_le, annule_par', r.erreur || ligne());
  ok(g.rangs().length === 2 && contenu() === avant, 'la ligne reste, rien d\'autre ne change', g.rangs().length);
  ok(!g.etat().evenements.some(x => sans(x.id) === d.id), 'auge.etat ne la rend plus');
  const li = g.liste('2027-03-01', '2027-03-31');
  ok(li.length === 1 && pres(kgDe(li[0]), 50), 'augev_liste_ ne la compte plus', li);
  r = g.ecrire(K, 'auge.annuler', { id: 'Apersonne1' });
  ok(!r.ok && g.rangs().length === 2, 'numéro inconnu : refusé', r.erreur);

  const e = evt('jete', 'sud', 10, 'kg'); g.ecrire(T, 'auge.evenement', e);
  g.heure('2027-03-09T08:00');
  r = g.ecrire(T, 'auge.annuler', { id: e.id });
  const le = () => g.rangs().filter(x => sans(x.id) === e.id)[0];
  ok(!r.ok && vide(le().annule_le), 'le lendemain, l\'auteur ne peut plus', r.erreur || le());
  r = g.ecrire(K, 'auge.annuler', { id: e.id });
  ok(r.ok && le().annule_par === 'Kevin', 'Kevin peut toujours', r.erreur || le());
});

/* ---------- 6. bornes de la semaine ---------- */
/* une mélangeuse VL finie, comme le serveur la note dans « Chargements » */
function melangeuse(g, date, heure) {
  const ent = Array.from(g.executer('MEL_ENT_CHARG'));
  const sh = g.feuilles.Chargements || (() => { const s = g.G.SpreadsheetApp.getActive().insertSheet('Chargements'); s.appendRow(ent); return s; })();
  const o = { horodatage: "'" + date + ' ' + heure, date: "'" + date, heure: "'" + heure, type: 'fin', id_chargement: 'Mel' + date + heure + '#fin', tournee: 'VL 1', chauffeur: 'Chloe', code_lot: 'VL_BREHAND',
    pese_net_kg: 7500, debut: "'" + heure, fin_chargement: "'" + heure, fin_distribution: "'" + heure, debut_distribution: "'" + heure };
  sh.appendRow(sh.d[0].map(e => o[e] === undefined ? '' : o[e]));
}
/* « t » : le contrat ne fixe pas son format ; on accepte AAAA-MM-JJTHH:MM, AAAA-MM-JJ HH:MM ou des millisecondes */
const quand = t => {
  if (typeof t !== 'number') return String(t || '').replace(' ', 'T').slice(0, 16);
  const d = new Date(t), p = v => String(v).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
};
partie('augev_bornes_ et le lundi', () => {
  let g = base({ maintenant: '2027-03-08T12:00' }), b = g.bornes('2027-03-08');
  ok(b && b.source === '' && !b.t && b.demanderReste === true, 'sans rien : source vide, pas d\'heure, demander le reste', b);
  let l = g.etat().lundi;
  ok(l && l.date === '2027-03-08' && l.fait === false && l.demanderReste === true, 'etat : lundi pas fait', l);

  melangeuse(g, '2027-03-07', '06:00'); melangeuse(g, '2027-03-08', '08:40'); melangeuse(g, '2027-03-08', '11:10');
  b = g.bornes('2027-03-08');
  ok(b.source === 'melangeuse' && quand(b.t) === '2027-03-08T08:40' && b.demanderReste === true, 'sans nettoyage : 1re mélangeuse VL du lundi, demander le reste', b);

  const d = nettoyage(); g.ecrire(T, 'auge.nettoyage', d);
  b = g.bornes('2027-03-08');
  ok(b.source === 'nettoyage' && quand(b.t) === '2027-03-08T07:30' && b.demanderReste === false, 'avec nettoyage : c\'est lui la borne', b);
  l = g.etat().lundi;
  ok(l.fait === true && l.demanderReste === false, 'etat : lundi fait', l);
  ok(g.bornes('2027-03-15').source === '', 'le nettoyage ne sert pas pour le lundi suivant', g.bornes('2027-03-15'));

  const net = g.rangs().filter(x => x.type === 'nettoyage')[0];
  const r = g.ecrire(T, 'auge.annuler', { id: sans(net && net.id) });
  b = g.bornes('2027-03-08');
  ok(r.ok && b.source === 'melangeuse', 'nettoyage annulé : la borne redevient la mélangeuse', r.erreur || b);
  console.log('      (à noter, non figé par le contrat : ' + g.rangs().filter(x => !vide(x.annule_le)).length + ' ligne(s) sur 5 annulée(s) avec le nettoyage)');
});

partie('âge de la ration', () => {
  let g = base(), x = poser(g, T, evt('jete', 'sud', 10, 'kg'));
  ok(x.ligne && vide(x.ligne.age_ration_j), 'aucune distribution connue : âge vide', x.ligne && x.ligne.age_ration_j);
  g = base(); melangeuse(g, '2027-03-06', '10:00');
  x = poser(g, T, evt('jete', 'sud', 10, 'kg'));
  ok(x.ligne && !vide(x.ligne.age_ration_j) && Number(x.ligne.age_ration_j) === 2, 'distribuée le 06/03, jetée le 08/03 : 2 jours', x.ligne && x.ligne.age_ration_j);
});

/* ---------- 7. ration de référence ---------- */
partie('ration de référence absente', () => {
  const g = base({ fichiers: SERVEUR }), et = g.etat();
  ok(et.ok && pres(et.tauxHeure.kg, 312.5), 'sans RationRef.gs : l\'ancienne feuille, 312,5 kg par heure', et.erreur || et.tauxHeure);
  if (EN_PLUS.every(la)) { const h = base(); ok(pres(h.etat().tauxHeure.kg, 312.5), 'RationRef.gs là mais aucune version : ancienne feuille', h.etat().tauxHeure); }
});
partie('ration de référence présente', () => {
  const manque = EN_PLUS.filter(f => !la(f));
  if (manque.length) return saute('ration de référence : il manque ' + manque.join(', '));
  const g = base();
  /* 1 + 40 + 15 + 4 = 60 kg bruts : autre que la feuille (50) */
  const lignes = [['A901', 0.8, 0.8], ['A902', 14, 0.35], ['A903', 4.5, 0.3], ['A904', 3.6, 0.9]];
  lignes.forEach(([code, , ms], i) => {
    const r = g.ecrire(K, 'aliments.ecrire', { code, nom: RATION[i][1], nomCourt: code, categorie: 'fourrage', emplacement: 'essai', msDefaut: ms * 100, du: '2027-01-01', au: '', alias: '' });
    if (!r.ok) ok(false, 'aliments.ecrire ' + code, r.erreur);
  });
  const r = g.ecrire(K, 'rationref.enregistrer', { id: nid(), lot: 'VL_BREHAND', du: '2027-03-01', motif: 'essai', confirme: true,
    lignes: lignes.map(([code, v], i) => ({ code, aliment: RATION[i][1], ordre: i + 1, type_valeur: 'kg_ms_vache', valeur: v, ou: 'melangeuse' })) });
  ok(r.ok, 'ration inventée enregistrée (60 kg bruts)', r.erreur);
  const et = g.etat();
  ok(et.ok && pres(et.tauxHeure.kg, 375), 'avec la ration de référence : 375 kg par heure', et.erreur || et.tauxHeure);
  const x = poser(g, T, evt('jete', 'sud', 2, 'heure'));
  ok(x.ligne && pres(x.ligne.kg_convertis, 375) && pres(x.ligne.kg_heure, 375), 'jeté 2 h au sud = 375 kg', x.r.erreur || x.ligne);
});

partie('mélangeuse pas reliée', () => {
  const g = base({ sansFeuille: true }), x = poser(g, T, evt('jete', 'sud', 2, 'heure'));
  ok(!x.ligne || vide(x.ligne.kg_convertis), 'kg par heure inconnu : kg vides, jamais 0', x.ligne && x.ligne.kg_convertis);
  const y = poser(g, T, evt('jete', 'sud', 40, 'kg'));
  ok(y.r.ok && y.ligne && pres(y.ligne.kg_convertis, 40), 'une saisie en kg passe quand même', y.r.erreur);
});

/* ---------- 8. Api.gs de main (0.6.4) ---------- */
partie('avec l\'Api.gs de main', () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'api-main-'));
  try {
    const f = path.join(dossier, 'Api.gs');
    fs.writeFileSync(f, execFileSync('git', ['-C', R, 'show', 'main:apps-script/Api.gs'], { maxBuffer: 1 << 25, stdio: ['ignore', 'pipe', 'pipe'] }));
    const api = path.relative(R, f);
    const g = base({ fichiers: [api, ...SERVEUR.slice(1), ...EN_PLUS.filter(la)] }), et = g.etat();
    ok(et.ok && pres(et.tauxHeure.kg, 312.5), 'auge.etat répond : 312,5 kg par heure', et.erreur || et.tauxHeure);
    const x = poser(g, T, evt('jete', 'sud', 2, 'heure', { heure: '08:00' }));
    ok(x.r.ok && x.ligne && pres(x.ligne.kg_convertis, 312.5) && sans(x.ligne.date) === '2027-03-08', 'un évènement s\'écrit', x.r.erreur || x.ligne);
    const r = g.ecrire(T, 'auge.nettoyage', nettoyage({ resteConfirmeKg: 700 }));
    ok(r.ok && g.rangs().length === 6, 'un nettoyage s\'écrit (5 lignes)', r.erreur || g.rangs().length);
    const c = g.ecrire(K, 'auge.conversion', { id: nid(), unite: 'godet', kgParUnite: 180, du: '2027-03-01', methode: 'pesé' });
    ok(c.ok, 'le poids du godet s\'écrit', c.erreur);
    const a = g.ecrire(T, 'auge.annuler', { id: x.ligne && sans(x.ligne.id) });
    ok(a.ok, 'annuler marche', a.erreur);
  } finally { fs.rmSync(dossier, { recursive: true, force: true }); }
});

/* ---------- 9. cohabitation ---------- */
partie('un seul espace de noms', () => {
  const dir = path.join(R, 'apps-script'), ou = {};
  fs.readdirSync(dir).filter(f => f.endsWith('.gs')).forEach(f => {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of t.matchAll(/^(?:function\s+|var\s+|let\s+|const\s+)([A-Za-z_$][\w$]*)/gm)) (ou[m[1]] = ou[m[1]] || []).push(f);
  });
  const noms = Object.keys(ou).filter(k => ou[k].includes('Auge.gs'));
  const double = noms.filter(k => ou[k].length > 1).map(k => k + ' : ' + ou[k].join(' + '));
  ok(noms.length > 0 && double.length === 0, 'aucun nom de Auge.gs n\'écrase (ni n\'est écrasé par) un autre .gs', double);
  const fns = [...fs.readFileSync(path.join(dir, 'Auge.gs'), 'utf8').matchAll(/^function\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
  const hors = fns.filter(k => !/^(augev_|mod_auge_)/.test(k));
  ok(hors.length === 0, 'les fonctions de Auge.gs commencent par augev_ ou mod_auge_', hors);
  ['mod_auge_etat_', 'mod_auge_evenement_', 'mod_auge_nettoyage_', 'mod_auge_annuler_', 'mod_auge_conversion_', 'augev_liste_', 'augev_bornes_'].forEach(k => { if (!fns.includes(k)) ok(false, 'fonction du contrat absente : ' + k); });
});

partie('tests/auge_gs_test.js avec Auge.gs chargé en plus', () => {
  if (!la('tests/auge_gs_test.js')) return console.log('      (sans objet : pas d\'« Auge 6 h » dans cette version)');   // 0.6.4
  const code = 'const F = require(' + JSON.stringify(path.join(__dirname, 'faux_google')) + '), c = F.creer;'
    + 'F.creer = o => { const g = c(o), ch = g.charger; g.charger = function (l) { return ch.call(this, l.concat("apps-script/Auge.gs")); }; return g; };'
    + 'require(' + JSON.stringify(path.join(__dirname, 'auge_gs_test.js')) + ');';
  let s;
  try { s = execFileSync(process.execPath, ['-e', code], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { s = String(e.stdout) + String(e.stderr); }
  ok(/auge_gs_test : 24 OK, 0 échec/.test(s), '24 OK, 0 échec', s.trim().split('\n').slice(-3));
});

console.log(`auge_evenements_gs_test : ${n} OK, ${ko} échec(s)` + (sautes ? `, ${sautes} partie(s) sautée(s)` : ''));
process.exit(ko || sautes ? 1 : 0);
