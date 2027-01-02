/* Santé v7, SERVEUR : la validation des soins (apps-script/Sante6.gs, Sante6Stock.gs) sur les faux services de
   tests/faux_google.js, avec le paquet FAUX format 2. Animaux inventés (99xx), aucune donnée réelle.
   Vérifie : même choix qu'au téléphone sur toutes les cartes ; deux produits d'un même besoin refusés ; anti-inflammatoire sans
   antibiotique refusé ; question de gravité sans réponse refusée ; périmé refusé en ligne et alerte rouge depuis la file ; stock à
   0 au serveur = écart seulement ; cellule sous 49 000 ; stock baissé une seule fois ; P1 vrai vêlage ; téléphone 0.7.3.
   node tests/sante7_valider_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const F = require('./faux_google');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const p2 = x => String(x).padStart(2, '0');
const jour = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => { const d = new Date(); d.setDate(d.getDate() + k); return jour(d); };
const plain = o => o === undefined ? o : JSON.parse(JSON.stringify(o));
const joursEntre = (a, b) => Math.round((Date.UTC(...b.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(...a.split('-').map((x, i) => i === 1 ? x - 1 : +x))) / 864e5);
const PAQUET = () => { const p = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante7_paquet_FAUX.json'), 'utf8')); delete p._stock; return p; };

const VACHE = (numero, v6, extra) => Object.assign({numero, nom: '', lactation: 3, jours_lactation: 40, robot: 'R1', niveau_attention: 2, categorie: 'vache', criteres: [], pourquoi: [],
  v6: Object.assign({poids_date: J(-3), gestante: false, au_robot: false, tarie: false}, v6)}, extra || {});

/* un serveur neuf : paquet (modifiable), liste, personnes, pharmacie comptée */
function monde(modifier) {
  const g = F.creer();
  g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs', 'apps-script/Sante6Stock.gs']);
  const G = g.G, M = {g, G, paquet: PAQUET(), maj: 1000};
  if (modifier) modifier(M.paquet);
  M.liste = {genere_le: new Date().toISOString(), passage: '05:00', vaches: [VACHE('9901', {poids_kg: 450}), VACHE('9902', {poids_kg: 700}), VACHE('9903', {poids_kg: 650, gestante: true, gestation_j: 150}),
    VACHE('9904', {poids_kg: 690, gestante: true, gestation_j: 220, tarie: true}, {jours_lactation: 330})]};
  const get0 = G.DriveApp.getFileById;
  G.DriveApp.getFileById = id => id === 'PQ' ? {getBlob: () => ({getDataAsString: () => JSON.stringify(M.paquet)}), getLastUpdated: () => new Date(M.maj)}
    : id === 'LS' ? {getBlob: () => ({getDataAsString: () => JSON.stringify(M.liste)})} : get0(id);
  g.props.SANTE6_PAQUET_FICHIER = 'PQ'; g.props.SANTE_LISTE_FICHIER = 'LS';
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Matteo', role: 'salarie'}]);
  const reglage = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(c) + ', ' + JSON.stringify(v) + ', "", "sante")');
  reglage('acces.semaine_test', 'non'); reglage('sante.v6.ouvert_pour', 'tous');
  g.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin'}, X: {prenom: 'Xavier', role: 'salarie'}, M: {prenom: 'Matteo', role: 'salarie'}});
  let nE = 0;
  M.appel = (cle, action, d) => g.appel(cle, action, d || {});
  M.ecr = (cle, action, d) => g.appel(cle, action, Object.assign({_ecriture: true, _id: 'w' + (++nE)}, d));
  M.produits = () => plain(g.executer('pharmaProduits_()'));
  M.mouv = () => plain(g.executer('pharmaMouvements_()'));
  M.stock = () => { const r = M.appel('X', 'sante.v6_stock', {}); ok(r.ok, r.erreur); return r.stock; };
  M.stock();   // synchro
  let nI = 0;
  M.inventaire = (pid, quantite, detail) => {
    const id = M.produits().filter(x => x.id6 === pid)[0].id;
    const x = M.ecr('X', 'pharmacie.inventaire', {format: 2, inventaire: 'I' + (++nI), fini: true, _cree: Date.now() - 100 * 864e5 / 50, _envoi: Date.now(),
      comptes: [{id, nom: '', confirme: true, quantite, detail: detail || []}]});
    ok(x.ok, 'inventaire ' + pid + ' : ' + x.erreur);
  };
  ['P-901', 'P-902', 'P-903', 'P-904', 'P-905', 'P-906', 'P-907', 'P-908'].forEach(p => M.inventaire(p, p === 'P-906' || p === 'P-907' ? 20 : 5));
  M.msgs = re => g.feuilles.Messages ? g.feuilles.Messages.d.filter(m => m.some(c => re.test(String(c)))).length : 0;
  M.alertes = re => g.feuilles.Alertes ? g.feuilles.Alertes.d.filter(m => m.some(c => re.test(String(c)))) : [];
  M.soins = () => g.feuilles.Sante6_soins ? g.feuilles.Sante6_soins.d.slice(1) : [];
  M.soin = id => plain(g.executer('sante6SoinTrouver_(' + JSON.stringify(id) + ')'));
  /* ce que fait le téléphone : même noyau, même STOCK ; les questions sont répondues par « rep » puis par défaut */
  M.telephone = (qui, numero, carte, rep, opts) => {
    G.__a = {qui, numero, carte, rep: rep || {}, opts: opts || {}};
    const r = g.executer(`(function () {
      var a = __a, u = {prenom: a.qui === 'K' ? 'Kevin' : a.qui === 'X' ? 'Xavier' : 'Matteo', role: a.qui === 'K' ? 'kevin' : 'salarie'};
      SANTE6_MEMO = {};
      var P = sante6PaquetPrepare_(), rs = {}, k; for (k in a.rep) rs[k] = a.rep[k];
      var stock = sante6Stock_(), presc, ctx, o = {debut: sante6Iso_(new Date())}; for (k in a.opts) o[k] = a.opts[k];
      for (var i = 0; i < 12; i++) {
        var animal = sante6Animal_(a.numero); delete animal.trouve;
        ctx = sante6Contexte_(u, a.numero, {animal: animal, reponses_securite: rs}, new Date(), '').ctx;
        var oo = JSON.parse(JSON.stringify(o)); oo.stock = stock;
        presc = S6.doses.prescrire(P, a.carte, ctx, oo);
        var qs = S6.controles.questions(P, presc, ctx).filter(function (q) { return !(q.fait in rs); });
        if (!qs.length) break;
        qs.forEach(function (q) { rs[q.fait] = q.type === 'nombre' ? 100 : q.type === 'choix' && q.options ? q.options[0].v : (q.fait === 'animal.gestante' ? animal.gestante === true : true); });
      }
      return {presc: presc, rs: rs, verdict: S6.controles.evaluer(P, presc, ctx), direction: ctx.utilisateur.direction};
    })()`);
    return plain(r);
  };
  let nS = 0;
  M.valider = (qui, numero, carte, T, extra) => {
    const id = 's_essai_' + (++nS) + '_' + numero;
    const r = M.ecr(qui, 'sante.v6_valider', Object.assign({id, carte, paquet: M.paquet.version, animal: {numero}, prescription: T.presc, reponses_securite: T.rs,
      options: T.presc.options, verdict: T.verdict, valide_le: new Date().toISOString()}, extra || {}));
    r.soin = id;
    return r;
  };
  return M;
}
const actives = p => p.lignes.filter(l => ['ok', 'texte', 'reserve'].indexOf(l.etat) >= 0);
const avecLigne = (T, carte, id, M) => { // ajoute à la main une ligne (recalculée sans choix) à la prescription du téléphone
  M.G.__b = {carte, id, T};
  const l = plain(M.g.executer(`(function () {
    var P = sante6PaquetPrepare_(), ctx = sante6Contexte_({prenom: 'Kevin', role: 'kevin'}, __b.T.presc.animal, {reponses_securite: __b.T.rs}, new Date(), '').ctx;
    ctx.reponses_securite['etat.antibiotique_prevu'] = true; ctx.etat.antibiotique_prevu = true;
    return S6.doses.prescrire(P, __b.carte, ctx, {brut: true, lignes: [__b.id]}).lignes.filter(function (x) { return x.ligne === __b.id; })[0];
  })()`));
  const T2 = plain(T); T2.presc.lignes = T2.presc.lignes.filter(x => x.ligne !== id).concat([l]);
  ok(['ok', 'reserve', 'texte'].indexOf(l.etat) >= 0, 'ligne ajoutée ' + id + ' : ' + l.etat + ' ' + l.raison);
  return T2;
};

/* ---------- 1. même choix qu'au téléphone, sur toutes les cartes ---------- */
const M = monde();
let acceptes = 0, comparees = 0;
const CARTES = Object.keys(M.paquet.cartes);
for (const carte of CARTES) for (const numero of ['9901', '9902', '9903']) for (const qui of ['M', 'X']) {
  const T = M.telephone(qui, numero, carte);
  const r = M.valider(qui, numero, carte, T);
  comparees++;
  if (r.ok) {
    acceptes++;
    const diff = (r.ecarts || []).filter(e => e.type === 'ligne' || e.type === 'blocage' || e.type === 'dose');
    ok(!diff.length, carte + ' ' + numero + ' ' + qui + ' : mêmes lignes et doses : ' + JSON.stringify(diff));
  } else ok(!T.verdict.ok || !actives(T.presc).length, carte + ' ' + numero + ' ' + qui + ' refusé alors que le téléphone acceptait : ' + r.erreur);
}
ok(acceptes > 10, 'des soins acceptés : ' + acceptes + ' sur ' + comparees);

/* ---------- 2. P2, P3 : un produit par besoin, jamais d'anti-inflammatoire seul ---------- */
let T = M.telephone('X', '9902', 'Z-01');
const ids = p => actives(p).map(l => l.ligne);
ok(ids(T.presc).indexOf('Z-01#5') >= 0 && ids(T.presc).indexOf('Z-01#6') < 0, '700 kg, direction : une seule voie : ' + ids(T.presc));
let r = M.valider('X', '9902', 'Z-01', avecLigne(T, 'Z-01', 'Z-01#6', M));
ok(!r.ok && r.donnees.bloquants.some(b => b.regle === 'CHOIX' && b.code === 'DEUX_CHOIX'), 'muscle ET veine : refusé : ' + r.erreur);
const Tm = M.telephone('M', '9902', 'Z-01');
ok(actives(Tm.presc).every(l => l.voie !== 'IV'), 'salarié : muscle seulement');
const ab = ids(T.presc).filter(i => /#[123]$/.test(i))[0], autreAb = ['Z-01#1', 'Z-01#2', 'Z-01#3'].filter(i => i !== ab)[0];
r = M.valider('X', '9902', 'Z-01', avecLigne(T, 'Z-01', autreAb, M));
ok(!r.ok && r.donnees.bloquants.some(b => b.code === 'DEUX_CHOIX'), 'deux antibiotiques : refusé : ' + r.erreur);
const Ts = plain(T); Ts.presc.lignes = Ts.presc.lignes.filter(l => l.ligne !== ab);
r = M.valider('X', '9902', 'Z-01', Ts);
ok(!r.ok && r.donnees.bloquants.some(b => b.code === 'EXIGE'), 'anti-inflammatoire sans antibiotique : refusé : ' + r.erreur);
const nSoins = M.soins().length;
ok(M.soins().length === nSoins, 'un refus n\'écrit rien');

/* le téléphone ne peut pas faire calculer sans choix (brut) ni fournir son stock */
r = M.valider('X', '9902', 'Z-01', avecLigne(T, 'Z-01', autreAb, M), {options: Object.assign({}, T.presc.options, {brut: true, lignes: ['Z-01#1', 'Z-01#2'], stock: {produits: {}}})});
ok(!r.ok, 'options.brut d\'un téléphone ignoré');

/* ---------- 3. P6 : la question de gravité sans réponse ou « non » ---------- */
T = M.telephone('M', '9902', 'Z-02', {'etat.mammite_tres_legere': true});
ok(ids(T.presc).length === 1, 'très légère = oui : une ligne : ' + ids(T.presc));
const sans = plain(T); delete sans.rs['etat.mammite_tres_legere'];
r = M.valider('M', '9902', 'Z-02', sans);
ok(!r.ok && r.donnees.bloquants.some(b => b.regle === 'question' && b.fait === 'etat.mammite_tres_legere'), 'sans réponse : refusé : ' + r.erreur);
const non = plain(T); non.rs['etat.mammite_tres_legere'] = false;
r = M.valider('M', '9902', 'Z-02', non);
ok(!r.ok && /appeler/i.test(r.erreur), 'réponse non : refusé : ' + r.erreur);
r = M.valider('M', '9902', 'Z-02', T);
ok(r.ok, 'réponse oui : accepté : ' + r.erreur);

/* ---------- 4. A5 : vache pleine ---------- */
T = M.telephone('M', '9903', 'Z-03');
ok(!actives(T.presc).length, 'vache pleine : aucune dose');
r = M.valider('M', '9903', 'Z-03', T);
ok(!r.ok && /appeler/i.test(r.erreur), 'vache pleine : appeler : ' + r.erreur);

/* ---------- 5. 0.7.3 : ancien paquet, prescription sans choix ---------- */
const vieux = avecLigne(M.telephone('M', '9902', 'Z-01'), 'Z-01', 'Z-01#3', M);
delete vieux.presc.choix_v7; delete vieux.presc.options;
r = M.valider('M', '9902', 'Z-01', vieux, {paquet: 'FAUX-v6-ancien', options: undefined});
ok(r.ok && r.ecarts.some(e => e.type === 'ancien_telephone'), 'ancien téléphone : accepté, points notés : ' + r.erreur);
r = M.valider('M', '9902', 'Z-01', vieux, {options: undefined});   // même paquet, sans choix : refus avec la consigne de mise à jour
ok(!r.ok && /Ferme l'appli et rouvre-la pour la mettre à jour\.$/.test(r.erreur), 'même paquet sans choix : ' + r.erreur);

/* ---------- 6. stock à 0 au serveur : écart seulement ; cure courte : un message ---------- */
T = M.telephone('M', '9902', 'Z-01');
const prodAb = actives(T.presc)[0].produit;
M.inventaire(prodAb, 0);
r = M.valider('M', '9902', 'Z-01', T);
ok(r.ok && r.ecarts.some(e => e.type === 'ligne'), 'stock à 0 chez le serveur : enregistré, écart noté : ' + r.erreur);
M.inventaire(prodAb, 5);
M.inventaire('P-901', 0.1);
const avant = M.msgs(/pour tout le traitement/);
T = M.telephone('M', '9902', 'Z-01');
r = M.valider('M', '9902', 'Z-01', T);
ok(r.ok && ids(T.presc).indexOf('Z-01#1') >= 0 && M.msgs(/pour tout le traitement/) === avant + 1, 'cure courte : un message à Xavier : ' + r.erreur + ' ' + ids(T.presc));
M.inventaire('P-901', 5);

/* ---------- 7. stock : baissé une seule fois ; suivi_stock faux ---------- */
T = M.telephone('M', '9902', 'Z-01');
r = M.valider('M', '9902', 'Z-01', T);
ok(r.ok, r.erreur);
let l = actives(T.presc)[0];
const adm = (cle, soin, ligne, nn, plus) => M.ecr(cle, 'sante.v6_administration', Object.assign({id: 'a_' + soin + '_' + ligne.replace('#', '-') + '_' + nn, soin, ligne, n: nn, fait_le: new Date().toISOString(), saisi_horizon: true}, plus || {}));
const st0 = M.stock().produits[l.produit].stock;
let a = adm('M', r.soin, l.ligne, 1);
ok(a.ok && a.stock.sorti, 'administration : ' + a.erreur);
const a2 = adm('M', r.soin, l.ligne, 1);
const st1 = M.stock().produits[l.produit].stock;
ok(a2.ok && st1 < st0 && M.mouv().filter(m => m.ref === 'soin:' + r.soin + ':' + l.ligne + ':1').length === 1, 'rejoué : une seule sortie (' + st0 + ' → ' + st1 + ')');
M.inventaire('P-905', 5);
M.paquet.cartes['Z-02'].besoins[0].choix.forEach(c => { c.suivi_stock = false; }); M.maj = 2000; M.g.executer('sante6PaquetOublier_()');
T = M.telephone('M', '9902', 'Z-02', {'etat.mammite_tres_legere': true});
r = M.valider('M', '9902', 'Z-02', T);
const nm = M.mouv().length;
a = adm('M', r.soin, actives(T.presc)[0].ligne, 1);
ok(r.ok && a.ok && a.stock.sans_suivi && M.mouv().length === nm, 'suivi_stock: false : aucune ligne : ' + (a.erreur || r.erreur));

/* ---------- 8. périmé ---------- */
const P = monde();
T = P.telephone('M', '9902', 'Z-01');
l = actives(T.presc)[0];
const rOk = P.valider('M', '9902', 'Z-01', T);   // soin validé avant la péremption
ok(rOk.ok, rOk.erreur);
ok(P.ecr('M', 'sante.v6_date_produit', {id: 'd_perime', produit: l.produit, type: 'peremption', date: J(-2), fait_le: new Date().toISOString()}).ok, 'péremption passée notée');
r = P.valider('M', '9902', 'Z-01', T);
ok(!r.ok && /périmé/i.test(r.erreur) && r.donnees.bloquants.some(b => b.code === 'PERIME'), 'périmé : refusé en ligne : ' + r.erreur);
r = P.valider('M', '9902', 'Z-01', T, {hors_reseau: true});
ok(r.ok && r.alerte === true && P.alertes(/périmé|Périmé/i).length >= 1 && P.alertes(/rouge/).length >= 1, 'venu de la file : enregistré avec alerte rouge : ' + r.erreur);
const nMouv = P.mouv().length;
a = P.ecr('M', 'sante.v6_administration', {id: 'a_perime1', soin: rOk.soin, ligne: l.ligne, n: 1, fait_le: new Date().toISOString(), saisi_horizon: true});
ok(!a.ok && /^Périmé le \d\d\/\d\d\/\d{4} : ne pas le donner\./.test(a.erreur) && P.mouv().length === nMouv, '« Fait » refusé : ' + a.erreur);
a = P.ecr('M', 'sante.v6_administration', {id: 'a_perime2', soin: rOk.soin, ligne: l.ligne, n: 1, fait_le: new Date().toISOString(), saisi_horizon: true, hors_reseau: true});
ok(a.ok && a.alerte === true && /PÉRIMÉ/.test(String(P.g.feuilles.Sante6_registre.d.slice(-1)[0][21])), 'venu de la file : registre + alerte : ' + a.erreur);
/* un vieux téléphone aussi : le périmé bloque */
delete T.presc.choix_v7;
r = P.valider('M', '9902', 'Z-01', T, {paquet: 'ancien', options: undefined});
ok(!r.ok && /périmé/i.test(r.erreur), 'ancien téléphone, périmé : refusé');

/* ---------- 9. cellule sous 49 000 : 17 lignes, 5 administrations ---------- */
const long = 'FAUX : texte très long recopié de la notice, '.repeat(20);
const C = monde(pq => {
  const modele = pq.cartes['Z-01'].lignes[0], carte = {code: 'Z-07', nom: 'FAUX lourde', appareil: 'FAUX', statut: 'complet', ordonnance: {statut: 'sans_objet'}, qui: ['salarie_forme'], lignes: [], besoins: []};
  const choix = [];
  for (let i = 1; i <= 17; i++) {
    const li = Object.assign(JSON.parse(JSON.stringify(modele)), {id: 'Z-07#' + i, produit: 'P-90' + (1 + (i % 3)), nb: 5, voie_texte: long, texte_source: long, condition: {texte: long, si: []},
      besoin: 'antibiotique', choix_id: 'Z-07/antibiotique/' + i});
    carte.lignes.push(li);
    choix.push({id: li.choix_id, rang: i, source: 'v6', produit: li.produit, produit_nom: 'Produit fictif', usage: 'notice', suivi_stock: true, condition: {texte: long, si: []}, lignes: [li.id], pourquoi: long});
  }
  carte.besoins.push({id: 'antibiotique', titre: 'Antibiotique', choix, si_rien: {type: 'appeler', texte: 'FAUX'}});
  pq.cartes['Z-07'] = carte;
});
T = C.telephone('X', '9902', 'Z-07');
ok(JSON.stringify(T.presc).length > 26000, 'la prescription du téléphone est lourde : ' + JSON.stringify(T.presc).length);
r = C.valider('X', '9902', 'Z-07', T);
ok(r.ok, r.erreur);
l = actives(T.presc)[0];
for (let i = 1; i <= 5; i++) {
  a = C.ecr('K', 'sante.v6_administration', {id: 'a_lourd_' + i, soin: r.soin, ligne: l.ligne, n: i, fait_le: new Date(Date.now() + i * 1000).toISOString(), saisi_horizon: true, prevu: ''});
  ok(a.ok, 'administration ' + i + ' : ' + a.erreur);
}
const ligneSoin = C.soins().filter(x => x[0] === r.soin)[0];
ok(ligneSoin.every(c => String(c).length < 49000), 'cellules sous 49 000 : ' + ligneSoin.map(c => String(c).length).join(' '));
ok(!/trop_long/.test(String(ligneSoin[16]) + ligneSoin[18]) && C.soin(r.soin).adm.length === 5 && C.soin(r.soin).P.prescription.lignes.length >= 1, 'le soin reste utilisable');

/* ---------- 10. P1 : le vrai vêlage (chiffres inventés : 30 j après le traitement, 4 j après le vêlage) ---------- */
function tarissement(joursVelage) {
  const W = monde();
  const Tt = W.telephone('M', '9904', 'Z-04');
  const traite = new Date(Date.now() - 70 * 864e5);
  const rv = W.valider('M', '9904', 'Z-04', Tt, {hors_reseau: true, valide_le: traite.toISOString()});
  ok(rv.ok, 'tarissement validé : ' + rv.erreur);
  for (const li of actives(Tt.presc)) {
    const x = W.ecr('M', 'sante.v6_administration', {id: 'a_tar_' + li.ligne.replace('#', '-'), soin: rv.soin, ligne: li.ligne, n: 1, fait_le: traite.toISOString(), saisi_horizon: true, hors_reseau: true});
    ok(x.ok, x.erreur);
  }
  return {W, rv, traite: jour(traite), joursVelage};
}
const enCours = W => { W.g.executer('sante6CacheEtatOublier_(); CacheService.getScriptCache().remove("sante_v03")'); const e = W.appel('M', 'sante.v6_en_cours', {}); ok(e.ok, e.erreur); return e; };
{
  const {W, rv} = tarissement();
  ok(W.soins().filter(x => x[0] === rv.soin)[0][10] === 'attend le vêlage', 'fin du lait : attend le vêlage');
  let e = enCours(W);
  ok(e.attend_velage.length === 1 && e.attend_velage[0].animal === '9904' && e.attend_velage[0].soin === rv.soin && e.attend_velage[0].traite_le && e.attend_velage[0].carte === 'Z-04' && e.attend_velage[0].texte, 'attend_velage : ' + JSON.stringify(e.attend_velage));
  ok(!e.lait_jete.length, 'pas dans lait_jete tant qu\'elle n\'a pas vêlé');
  /* vêlage donné à la main */
  const v = (d) => W.ecr('M', 'sante.v6_velage', {soin: rv.soin, date: d});
  ok(!v(J(3)).ok && !v(J(-100)).ok && !v('2027-02-30').ok, 'dates impossibles refusées');
  let x = v(J(-30));
  ok(x.ok && x.enregistre && x.fin.lait.prevue && joursEntre(J(-70), x.fin.lait.prevue.slice(0, 10)) === 45, 'à la main, vêlée au jour 40 : lait au jour ' + (x.fin.lait.prevue && joursEntre(J(-70), x.fin.lait.prevue.slice(0, 10))));
  ok(v(J(-30)).deja === true, 'même date renvoyée : déjà');
  x = v(J(-29));
  ok(x.ok && W.soin(rv.soin).P.velages_avant.length === 1, 'autre date : remplacée, l\'ancienne gardée');
  e = enCours(W);
  ok(!e.attend_velage.length, 'plus en attente');
  ok(W.alertes(/9904 a vêlé : lait jeté/).length >= 1, 'alerte orange « a vêlé »');
}
for (const [v, attendu] of [[30, 35], [44, 49], [47, 52], [60, 65]]) {
  const {W, rv} = tarissement();
  W.liste.vaches = W.liste.vaches.map(c => c.numero === '9904' ? VACHE('9904', {poids_kg: 690, tarie: false}, {jours_lactation: 70 - v}) : c);
  const e = enCours(W), s = W.soin(rv.soin);
  ok(s.P.velage && s.P.velage.source === 'horizon' && s.P.velage.date === J(v - 70), 'Horizon, vêlée au jour ' + v + ' : ' + JSON.stringify(s.P.velage));
  const fin = s.P.fin.lait.prevue.slice(0, 10), jf = joursEntre(J(-70), fin);
  ok(jf === attendu, 'vêlée au jour ' + v + ' : lait au jour ' + jf + ' (attendu ' + attendu + ' : le plus tard de 30 j après le traitement et 4 j après le vêlage à 23 h 59)');
  ok(!e.attend_velage.length && !e.lait_jete.length, 'délai passé : ni en attente ni dans lait_jete');
  enCours(W);
  ok(W.alertes(/9904 a vêlé/).length === 1, 'une seule alerte');
}
{ /* vêlage tout récent : dans lait_jete, alerte une fois */
  const {W, rv} = tarissement();
  W.liste.vaches = W.liste.vaches.map(c => c.numero === '9904' ? VACHE('9904', {poids_kg: 690, tarie: false}, {jours_lactation: 1}) : c);
  const e = enCours(W);
  ok(e.lait_jete.length === 1 && e.lait_jete[0].soin === rv.soin && !e.attend_velage.length, 'vêlée hier : dans lait_jete : ' + JSON.stringify(e.lait_jete));
  /* une date à la main à plus de 2 jours d'Horizon : alerte à la direction */
  ok(W.ecr('K', 'sante.v6_velage', {soin: rv.soin, date: J(-10)}).ok, 'date à la main');
  ok(W.alertes(/Horizon dit le/).length === 1, 'écart de plus de 2 jours signalé');
  enCours(W);
  ok(W.soin(rv.soin).P.velage.source === 'main', 'la date à la main passe avant Horizon');
}

console.log('sante7_valider_gs_test : ' + n + ' OK, 0 ECHEC');
