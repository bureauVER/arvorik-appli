/* Tests node (sans Google) du SERVEUR DES SOINS de la santé v6 : apps-script/Sante6.gs avec Api.gs, Sante.gs, Pharmacie.gs et le
   noyau généré apps-script/Sante6Noyau.gs, sur les faux services de tests/faux_google.js. Le paquet FAUX
   (tests/donnees/sante6_paquet_FAUX.json) est posé dans le faux Drive ; animaux inventés (99xx), aucune donnée de la ferme.
   Si le noyau généré n'a pas encore S6.controles (chantier), un bouchon générique conforme au contrat (D.6) le remplace.
   Vérifie (PLAN § E, lot 5) : salarié refusé en temps 1 ; paquet salarié sans bloc direction ; « inchangé » si même version ;
   cache en morceaux sans relecture de Drive ; validation rejouée = une seule ligne ; blocage serveur en ligne = refus avec le
   message ; hors réseau = enregistré + alerte rouge ; Sante_soins alimenté (un contrôle v0.5 marche sur un soin v6) ; registre :
   une ligne par administration ; fin recalculée à la dernière ; 1re administration refusée sans « saisi dans Horizon » au robot ;
   jamais d'injection en veine par un salarié (décision de Kevin du 20/12) ; trace « répondu par le robot » ; aucun prix, aucun nom ;
   Sante6Noyau.gs à jour.
   node tests/sante6_gs_test.js   (ARVORIK_NOMS_INTERDITS="nom1;nom2" pour chercher aussi les noms interdits) */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const F = require('./faux_google');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const RAC = F.RACINE;

/* ---------- 0. le noyau généré est à jour (outils/sante6_noyau_gs.js) ---------- */
const outil = require('../outils/sante6_noyau_gs.js');
const gen = outil.generer();
ok(!gen.erreurs.length, 'noyau : les fichiers sante6/*.js passent les contrôles de l\'outil : ' + gen.erreurs.join(' ; '));
const fichierNoyau = path.join(RAC, 'apps-script', 'Sante6Noyau.gs');
ok(fs.existsSync(fichierNoyau) && fs.readFileSync(fichierNoyau, 'utf8') === gen.texte,
  'apps-script/Sante6Noyau.gs à jour (sinon : node outils/sante6_noyau_gs.js' + (gen.manquants.length ? ' --partiel' : '') + ')');
if (gen.manquants.length) console.log('  (noyau partiel : manquent ' + gen.manquants.join(', ') + ')');

/* ---------- mise en place ---------- */
const g = F.creer();
g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs']);
const G = g.G;
let bouchon = false;
if (process.env.ARVORIK_S6_BOUCHON) delete G.S6.controles;   // pour vérifier le bouchon lui-même
if (!G.S6.controles) {   // chantier : S6.controles (lot 3) pas encore dans le noyau → bouchon générique conforme à D.6 / D.7
  bouchon = true;
  g.executer(`(function () {
    var O = S6.outils, H = 3600000;
    function actives(P) { return (P.lignes || []).filter(function (l) { return ['ok', 'texte', 'reserve'].indexOf(l.etat) >= 0; }); }
    function prod(paquet, id) { return (paquet.produits || {})[id] || {}; }
    function vise(r, l, paquet, P) {
      var q = r.quand || {}, cls = prod(paquet, l.produit).classes || [], listes = 0, oui = false;
      [['produits', [l.produit]], ['classes', cls], ['voies', [l.voie]], ['cartes', [P.carte]]].forEach(function (x) {
        var w = q[x[0]] || []; if (!w.length) return; listes++; if (x[1].some(function (v) { return w.indexOf(v) >= 0; })) oui = true; });
      return listes === 0 || oui;
    }
    function inconnus(ctx, si) { return (si || []).filter(function (f) { return O.condition(ctx, f) === null; }).map(function (f) { return f.fait; }); }
    function evaluer(paquet, P, ctx) {
      var v = {ok: true, bloquants: [], avertissements: [], rappels: [], ajuste: [], a_demander: []}, t = new Date(ctx.maintenant).getTime();
      var bloque = function (r, l, msg) { v.bloquants.push({regle: r.id, ligne: l ? l.ligne : '', produit: l ? l.produit : '', message: msg || r.message, texte_regle: r.texte, appel: r.appel || 'formule', levee: r.levee || null}); };
      var demande = function (f) { if (v.a_demander.indexOf(f) < 0) v.a_demander.push(f); };
      actives(P).forEach(function (l) { if (l.reserve && !(ctx.utilisateur || {}).direction) v.bloquants.push({regle: 'QUI', ligne: l.ligne, produit: l.produit, message: 'Geste réservé.', texte_regle: '', appel: 'formule', levee: 'direction'}); });
      (paquet.regles || []).forEach(function (r) {
        if (r.type === 'rappel' || r.niveau === 'rappel') { v.rappels.push({regle: r.id, message: r.message}); return; }
        if (r.type === 'calcul') return;
        actives(P).filter(function (l) { return vise(r, l, paquet, P); }).forEach(function (l) {
          if (r.type === 'ordonnance') { var st = (prod(paquet, l.produit).ordonnance || {}).statut; if (['recue', 'protocole_de_soins'].indexOf(st) < 0) bloque(r, l); return; }
          if (r.type === 'association') {
            var avec = r.avec || {}, cl = avec.classes || [], fen = (avec.fenetre_h || 24) * H;
            var autre = actives(P).some(function (x) { return x !== l && (prod(paquet, x.produit).classes || []).some(function (c) { return cl.indexOf(c) >= 0; }); })
              || (ctx.en_cours || []).some(function (e) { return (e.classes || []).some(function (c) { return cl.indexOf(c) >= 0; }) && Math.abs(t - new Date(e.quand).getTime()) <= fen; });
            if (autre) bloque(r, l); return;
          }
          if (r.type === 'plafond') {
            var robot = O.fait(ctx, 'animal.propylene_robot'); if (robot === null) { demande('animal.propylene_robot'); return; }
            var max = r.plafond.max_ml_jour - (robot === true ? r.plafond.max_ml_jour - r.plafond.si_robot_ml : 0);
            if ((l.dose_ml || l.quantite || 0) > max) { bloque(r, l); v.ajuste.push({ligne: l.ligne, dose_ml: max, raison: r.id}); } return;
          }
          var c = O.conditions(ctx, r.si || []);
          if (c === null) { inconnus(ctx, r.si).forEach(demande); return; }
          if (c === true) bloque(r, l);
        });
      });
      v.ok = !v.bloquants.length && !v.a_demander.length;
      return v;
    }
    function questions(paquet, P, ctx) { return evaluer(paquet, P, ctx).a_demander.map(function (f) { return {fait: f, question: f, type: 'oui_non', regle: ''}; }); }
    S6.controles = {evaluer: evaluer, questions: questions};
  })();`);
}
console.log('  contrôles de sécurité : ' + (bouchon ? 'BOUCHON (S6.controles absent du noyau)' : 'S6.controles du noyau (lot 3)'));

const p2 = x => String(x).padStart(2, '0');
const jour = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => { const d = new Date(); d.setDate(d.getDate() + k); return jour(d); };
const isoLocal = d => { d = d || new Date(); const o = -d.getTimezoneOffset(), a = Math.abs(o); return jour(d) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + (o < 0 ? '-' : '+') + p2(Math.floor(a / 60)) + ':' + p2(a % 60); };
const plain = o => JSON.parse(JSON.stringify(o));
const REPONSES = []; // toutes les réponses de l'API (contrôle « aucun prix, aucun nom » à la fin)
const appel = (cle, action, d) => { const x = g.appel(cle, action, d || {}); REPONSES.push(x); return x; };
const ecr = (cle, action, d) => appel(cle, action, Object.assign({_ecriture: true, _id: 'w' + Math.random().toString(36).slice(2)}, d));
const reglage = (cle, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(cle) + ', ' + JSON.stringify(v) + ', "", "sante")');

g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Matteo', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}]);
reglage('acces.semaine_test', 'non');
g.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin'}, X: {prenom: 'Xavier', role: 'salarie'}, M: {prenom: 'Matteo', role: 'salarie'}, E: {prenom: 'Elise', role: 'salarie'}});

/* faux Drive : le paquet FAUX (lectures comptées, date de modification réglable) et la liste santé du passage */
const PAQUET_FAUX = fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8');
const D = {paquet: PAQUET_FAUX, maj: 1000, lectures: 0, majLues: 0, liste: ''};
const vache = (numero, v6, extra) => Object.assign({numero, nom: '', lactation: 3, jours_lactation: 40, robot: 'R1', niveau_attention: 2, categorie: 'vache', criteres: [], pourquoi: [], v6}, extra || {});
D.liste = JSON.stringify({genere_le: new Date().toISOString(), passage: '05:00', vaches: [
  vache('9901', {poids_kg: 700, poids_date: J(-3), gestante: false, au_robot: true, tarie: false}),
  vache('9902', {poids_kg: 650, poids_date: J(-3), gestante: true, gestation_j: 150, au_robot: true}),
  vache('9903', {poids_kg: 720, poids_date: J(-3), gestante: false, au_robot: false}),
  vache('9904', {poids_kg: 680, poids_date: J(-3), gestante: false, au_robot: true}),
  vache('9905', {poids_kg: 690, poids_date: J(-3), gestante: false, au_robot: false})
]});
const getFileById0 = G.DriveApp.getFileById;
G.DriveApp.getFileById = id => {
  if (id === 'PAQUET_FAUX_ID') return {getBlob: () => { D.lectures++; return {getDataAsString: () => D.paquet}; }, getLastUpdated: () => { D.majLues++; return new Date(D.maj); }};
  if (id === 'LISTE_FAUX_ID') return {getBlob: () => ({getDataAsString: () => D.liste})};
  return getFileById0(id);
};
g.props.SANTE_LISTE_FICHIER = 'LISTE_FAUX_ID';
/* export Horizon déjà relu : 9903 a reçu hier le Produit D (anti-inflammatoire de démo), heure inconnue */
g.executer('santeOnglet_(SANTE_ONGLET_HORIZON, SANTE_ENTETES_HORIZON)');
g.feuilles.Horizon_traitements.appendRow(['hz1', "'" + J(-1), '', "'9903", 'Boiterie', 'Produit D (démo)', '10 mL', '', 'export.csv', new Date()]);

/* ---------- 1. droits : mise en ligne en deux temps ---------- */
let x = appel('M', 'sante.v6_paquet', {});
ok(!x.ok && /pas encore ouverte/.test(x.erreur), 'temps 1 : un salarié est refusé (' + x.erreur + ')');
x = appel('K', 'sante.v6_paquet', {});
ok(!x.ok && /SANTE6_PAQUET_FICHIER/.test(x.erreur) && /appeler Kevin ou Xavier/.test(x.erreur), 'paquet pas déposé : message clair avec la consigne d\'appel');
g.props.SANTE6_PAQUET_FICHIER = 'PAQUET_FAUX_ID';
ok(!appel('M', 'sante.v6_animal', {numero: '9901'}).ok && !ecr('M', 'sante.v6_valider', {id: 's_refus_t1'}).ok, 'temps 1 : toutes les actions v6 refusées au salarié');
ok(G.mod_sante_v6_alertes_({prenom: 'Matteo', role: 'salarie'}, {}).alertes.length === 0, 'temps 1 : alertes v6 vides pour un salarié (Ma journée)');
reglage('sante.v6.ouvert_pour', 'non');
ok(!appel('K', 'sante.v6_paquet', {}).ok, '« non » : retour arrière, Kevin compris');
reglage('sante.v6.ouvert_pour', '');

/* ---------- 2. paquet : rôle, « inchangé », cache en morceaux ---------- */
const pk = appel('K', 'sante.v6_paquet', {});
ok(pk.ok && pk.role === 'direction' && pk.paquet && pk.paquet.direction && pk.paquet_version && pk.version === G.API_VERSION, 'Kevin : paquet complet (bloc direction), paquet_version à part de la version de l\'API');
ok(D.lectures === 1, 'paquet lu une fois dans Drive');
const vk = pk.paquet_version;
for (let i = 0; i < 10; i++) x = appel('K', 'sante.v6_paquet', {version: vk});
ok(x.ok && x.inchange === true && !x.paquet && x.paquet_version === vk && JSON.stringify(x).length < 500, 'même version : {inchange} (moins de 0,5 ko)');
const px = appel('X', 'sante.v6_paquet', {});
ok(px.ok && px.role === 'direction' && px.paquet.direction, 'Xavier (réglage sante.v6.direction par défaut) : direction');
ok(D.lectures === 1, '12 appels : toujours une seule lecture de Drive (cache)');
reglage('sante.v6.ouvert_pour', 'tous');
const pm = appel('M', 'sante.v6_paquet', {});
ok(pm.ok && pm.role === 'salarie' && pm.paquet && !pm.paquet.direction && pm.paquet_version !== vk, '« tous » : Matteo reçoit le paquet salarié, SANS bloc direction, version à lui');
const texteM = JSON.stringify(pm.paquet);
ok(!/"(decision|en_attente|fournisseur|bandeaux|conso)"\s*:/.test(texteM), 'paquet salarié : ni decision, ni en_attente, ni fournisseur, ni bandeaux');
const l021 = ((pm.paquet.cartes['X-02'] || {}).lignes || []).find(l => l.id === 'X-02#1');
ok(l021 && l021.ml_par_kg == null && !/0,1 mL|70 mL/.test(JSON.stringify(l021)), 'ligne réservée à la direction : produit sans dose pour le salarié');
const l031 = ((pm.paquet.cartes['X-03'] || {}).lignes || []).find(l => l.id === 'X-03#1');
ok(l031 && l031.a_completer === true, 'ligne à compléter : servie « à compléter »');
ok(appel('M', 'sante.v6_paquet', {version: pm.paquet_version}).inchange && !appel('M', 'sante.v6_paquet', {version: vk}).inchange, 'salarié : « inchangé » seulement avec SA version');
/* un changement de règle en attente (QK) change la version servie : les téléphones reçoivent le paquet refait */
reglage('sante.v6.qk02', 'A');
const pk2 = appel('K', 'sante.v6_paquet', {version: vk});
ok(pk2.ok && !pk2.inchange && pk2.paquet_version !== vk && pk2.paquet.cartes['X-01'].lignes.find(l => l.id === 'X-01#2').max_par_point_ml === 5, 'règle QK changée : nouvelle version, effet appliqué');
reglage('sante.v6.qk02', '');
ok(appel('K', 'sante.v6_paquet', {version: vk}).inchange, 'règle remise : la version d\'avant revient');
ok(D.lectures === 1, 'changement de réglage : pas de relecture de Drive');
/* 10 minutes plus tard, fichier inchangé : seule sa date est relue ; fichier remplacé : relu une fois */
const vieillir = () => { const m = JSON.parse(g.cache.s6_p_meta); m.vu -= 11 * 60000; g.cache.s6_p_meta = JSON.stringify(m); };
vieillir(); const ml0 = D.majLues;
ok(appel('K', 'sante.v6_paquet', {version: vk}).inchange && D.lectures === 1 && D.majLues === ml0 + 1, '10 min après : date du fichier relue, contenu pas relu');
/* morceaux : chaque valeur du cache tient sous 100 ko (octets), le texte recollé est identique */
g.executer('S6.C.CACHE_MORCEAU = 4000');
D.maj = 2000; vieillir();
const pk3 = appel('K', 'sante.v6_paquet', {});
ok(pk3.ok && D.lectures === 2 && pk3.paquet_version !== vk && /@2000#/.test(pk3.paquet_version), 'fichier remplacé (date changée) : relu une fois, nouvelle version');
const nMorceaux = Number(g.cache[Object.keys(g.cache).find(k => /_complet_n$/.test(k) && /@2000/.test(k))]);
ok(nMorceaux > 1, 'paquet en ' + nMorceaux + ' morceaux');
ok(Object.values(g.cache).every(v => Buffer.byteLength(String(v), 'utf8') <= 100 * 1024), 'aucune valeur du cache au-dessus de 100 ko');
ok(Object.keys(g.cache).filter(k => /^s6_p_/.test(k) && !/_n$|meta/.test(k)).every(k => /^[\x00-\x7f]*$/.test(g.cache[k])), 'morceaux en ASCII pur (1 caractère = 1 octet)');
ok(JSON.stringify(appel('K', 'sante.v6_paquet', {}).paquet) === JSON.stringify(pk3.paquet) && D.lectures === 2, 'texte recollé depuis les morceaux = le même paquet, sans Drive');
g.executer('S6.C.CACHE_MORCEAU = 90000');
const filtrer0 = G.S6.paquet.filtrer;
G.S6.paquet.filtrer = undefined; g.executer('CacheService.getScriptCache().remove("s6_p_meta")'); Object.keys(g.cache).filter(k => /^s6_p_/.test(k)).forEach(k => delete g.cache[k]);
x = appel('M', 'sante.v6_paquet', {});
ok(!x.ok && /filtrer/.test(x.erreur), 'noyau sans filtre : RIEN n\'est envoyé au salarié');
G.S6.paquet.filtrer = filtrer0;

/* ---------- 3. l'animal ---------- */
const a1 = appel('K', 'sante.v6_animal', {numero: '9901'});
ok(a1.ok && a1.trouve && a1.animal.poids_kg === 700 && a1.animal.gestante === false && a1.animal.au_robot === true && a1.animal.categorie === 'vache', 'animal : poids, gestation, robot lus dans le bloc v6 de la liste');
const a3 = appel('K', 'sante.v6_animal', {numero: '9903'});
const hz = a3.en_cours.find(e => e.source === 'horizon');
ok(hz && hz.produit === 'P-904' && hz.classes.includes('ains') && hz.quand_approx, 'traitement Horizon d\'hier reconnu (produit du paquet, classe anti-inflammatoire, heure inconnue → fin de journée)');
ok(appel('K', 'sante.v6_animal', {numero: '9999'}).trouve === false, 'animal inconnu : trouve = false (l\'appli pose les questions)');

/* ---------- 4. le téléphone : prescription et contrôles faits avec le même noyau ---------- */
const PAQ = {};
const paquetTel = cle => { if (!PAQ[cle]) { const r = appel(cle, 'sante.v6_paquet', {}); PAQ[cle] = G.S6.paquet.preparer(r.paquet, {}); } return PAQ[cle]; };
const DEFAUTS = {'etat.couchee': false, 'animal.propylene_robot': false, 'etat.ains_aujourdhui': false, 'etat.corticoide_aujourdhui': false, 'etat.sur_sternum': true, 'etat.avale': true,
  'etat.deshydrate': false, 'etat.faible': false, 'etat.a_jeun': false, 'etat.choc': false, 'etat.diarrhee_depuis_h': 10};
function fiche(cle, numero, carte, o) {
  o = o || {};
  const u = {K: ['Kevin', 'kevin', true], X: ['Xavier', 'salarie', true], M: ['Matteo', 'salarie', false]}[cle];
  const P = paquetTel(cle), an = plain(appel(cle, 'sante.v6_animal', {numero}));
  const animal = Object.assign({}, an.animal, o.animal || {}), quand = o.valide_le || new Date();
  const ctx = {animal, etat: {}, en_cours: o.en_cours || an.en_cours, maintenant: isoLocal(quand), utilisateur: {prenom: u[0], role: u[1], direction: u[2], forme: {injection: true, intramammaire: true, voie_orale: true}},
    reglages: {}, reponses_securite: Object.assign({}, o.reponses || {})};
  const presc = plain(G.S6.doses.prescrire(P, carte, ctx, Object.assign({debut: isoLocal(quand), quartiers: ['AVG']}, o.options || {})));
  let v;
  for (let i = 0; i < 6; i++) {
    v = plain(G.S6.controles.evaluer(P, presc, ctx));
    const f = (v.a_demander || []).map(x => typeof x === 'string' ? x : x.fait).filter(k => !(k in ctx.reponses_securite));
    if (!f.length) break;
    f.forEach(k => { if (!(k in DEFAUTS)) throw new Error('question de sécurité sans réponse prévue dans le test : ' + k); ctx.reponses_securite[k] = DEFAUTS[k]; });
  }
  return {id: o.id || 's_' + Math.random().toString(36).slice(2, 10), diagnostic: o.diagnostic || 'd_test', animal, carte, paquet: P.version, prescription: presc, verdict: v,
    reponses_securite: ctx.reponses_securite, valide_le: isoLocal(quand), valide_par: u[0], appel: null, hors_reseau: !!o.hors_reseau, fuseau_min: 60};
}
const lignes = nom => (g.feuilles[nom] ? g.feuilles[nom].d.length - 1 : 0);

/* ---------- 5. validation : Kevin, mammite simple, vache au robot ---------- */
const f1 = fiche('K', '9901', 'X-01');
ok(f1.verdict.ok, 'téléphone : X-01 sans blocage pour 9901 (' + JSON.stringify(f1.verdict.bloquants) + JSON.stringify(f1.verdict.a_demander) + ')');
const v1 = ecr('K', 'sante.v6_valider', f1);
ok(v1.ok && v1.enregistre && v1.id === f1.id && !v1.bloquants.length && v1.controles.length === 1 && v1.controles[0].j === 2 && v1.controles[0].date === J(2), 'soin validé : enregistré, contrôle J2 de la carte');
ok(v1.fin && v1.fin.lait && v1.fin.lait.prevue && v1.fin.lait.h === 192 && v1.fin.viande.h === 360, 'fin du lait (192 h) et de la viande (360 h) calculées');
ok(!v1.ecarts.some(e => e.type === 'dose' || e.type === 'delai' || e.type === 'ligne'), 'mêmes doses et délais au serveur qu\'au téléphone : ' + JSON.stringify(v1.ecarts));
ok(lignes('Sante6_soins') === 1, 'Sante6_soins : une ligne');
const v1b = ecr('K', 'sante.v6_valider', f1);
ok(v1b.ok && v1b.deja && v1b.id === f1.id && lignes('Sante6_soins') === 1, 'validation rejouée (même id) : une seule ligne');
const ent = nom => g.feuilles[nom].d[0].join(' | ');
ok(ent('Sante6_soins') === 'Id soin | Créé le | Prénom | Animal | Catégorie | Carte | Id diagnostic | Poids kg | Source du poids | Statut | Fin lait | Fin viande | Délais définitifs | Paquet | Hors réseau | Écarts serveur | Prescription (JSON) | Sécurité (JSON) | Administrations (JSON)', 'en-têtes de Sante6_soins (contrat D.11)');
/* le soin v6 est aussi dans Sante_soins : un contrôle v0.5 (mieux / pareil / pire) marche dessus */
const v05 = g.feuilles.Sante_soins.d.find(r => r[0] === f1.id);
ok(v05 && v05[10] === 'X-01' && /Produit A/.test(v05[13]) && /J2/.test(v05[16]), 'Sante_soins (v0.5) : fiche = code de la carte, produit, contrôle J2');
x = ecr('X', 'sante.controle', {soin: f1.id, j: 2, etat: 'mieux'});
ok(x.ok && x.statut === 'guéri', 'contrôle v0.5 « mieux » au J2 sur le soin v6 : guéri');
ok(appel('X', 'sante.a_revoir', {}).recents.some(s => s.id === f1.id && s.fiche === 'X-01'), 'le soin v6 est dans « À revoir » (v0.5)');

/* ---------- 6. administrations : S-11, registre, stock, fin recalculée à la dernière ---------- */
G.pharmaV6Synchroniser_();   // la pharmacie prend la liste des produits du paquet
const adm = (cle, d) => ecr(cle, 'sante.v6_administration', Object.assign({id: 'a_' + Math.random().toString(36).slice(2, 10), soin: f1.id, fait_le: isoLocal(), unite: 'seringue', marque: true}, d));
x = adm('K', {ligne: 'X-01#1', n: 1, quantite: 1, saisi_horizon: false});
ok(!x.ok && /Horizon/.test(x.erreur) && lignes('Sante6_registre') === 0, 'vache au robot : 1re administration refusée sans « saisi dans Horizon »');
const ida = 'a_premiere';
x = adm('K', {id: ida, ligne: 'X-01#1', n: 1, quantite: 1, saisi_horizon: true, quartiers: ['AVG']});
ok(x.ok && x.enregistre && x.reste === 3 && lignes('Sante6_registre') === 1, '1re administration notée : registre 1 ligne, reste 3');
const fin1 = x.fin.lait.prevue;
ok(adm('K', {id: ida, ligne: 'X-01#1', n: 1, quantite: 1, saisi_horizon: true}).deja && lignes('Sante6_registre') === 1, 'administration rejouée (même id) : une seule ligne de registre');
x = adm('K', {ligne: 'X-01#1', n: 1, quantite: 1, saisi_horizon: true});
ok(!x.ok && /Déjà notée/.test(x.erreur), 'même injection notée deux fois en ligne : refusée');
ok(g.feuilles.Sante_soins.d.find(r => r[0] === f1.id)[17] === 'oui', 'Sante_soins : « saisi dans Horizon » mis à oui');
x = adm('K', {ligne: 'X-01#2', n: 1, quantite: 17.5, unite: 'mL', saisi_horizon: true});
ok(x.ok && x.stock && x.stock.ref === 'soin:' + f1.id + ':X-01#2:1' && x.stock.sorti, 'Produit B 17,5 mL : sorti du stock (réf soin:<id>:<ligne>:<n>)');
const mv = g.feuilles.Pharmacie_mouvements.d.filter(r => String(r[7]).indexOf('soin:' + f1.id) === 0);
ok(mv.some(r => r[7] === 'soin:' + f1.id + ':X-01#2:1' && r[4] === 'sortie' && Math.abs(Number(r[5]) - 0.175) < 1e-9), 'pharmacie : 0,175 flacon de 100 mL sorti (la pharmacie convertit)');
ok(mv.some(r => r[7] === 'soin:' + f1.id + ':X-01#1:1' && r[4] === 'sortie' && Math.abs(Number(r[5]) - 0.05) < 1e-9), 'pharmacie : 1 seringue = 0,05 boîte de 20');
x = adm('K', {ligne: 'X-01#1', n: 2, quantite: 1, saisi_horizon: true, fait_le: isoLocal(new Date(Date.now() - 2 * 3600000)), _cree: Date.now(), _envoi: Date.now()});
ok(x.ok && !x.hors_reseau && x.reste === 1 && !x.definitifs, 'n° 2 noté (heure du geste choisie, envoyé tout de suite : en ligne)');
const t3 = new Date(); t3.setSeconds(0, 0);
x = adm('K', {ligne: 'X-01#1', n: 3, quantite: 1, saisi_horizon: true, fait_le: isoLocal(t3)});
const attendu = G.S6.doses.finInstant(t3, 192).getTime();
ok(x.ok && x.reste === 0 && x.definitifs && new Date(x.fin.lait.prevue).getTime() === attendu, 'dernière administration : fin du lait = dernière + 192 h, à l\'heure pleine suivante');
ok(fin1 !== x.fin.lait.prevue, 'la fin a été recalculée à la dernière administration (prévue ' + fin1 + ' → ' + x.fin.lait.prevue + ')');
ok(lignes('Sante6_registre') === 4, 'registre : une ligne par administration (4)');
const regK = g.feuilles.Sante6_registre.d;
ok(regK[0].join(' | ') === 'Horodatage | Date | Heure | Animal | Catégorie | Carte | Motif | Produit (id) | Médicament | Quantité | Unité | Voie | Quartier ou patte | Ordonnance | Fin lait | Fin viande | Fait par | Saisi dans Horizon | Animal marqué | Id soin | N° | Remarque', 'en-têtes du registre (contrat D.11)');
ok(regK.slice(1).every(r => r[16] === 'Kevin' && r[19] === f1.id) && regK[1][12] === 'AVG' && regK[1][13] === 'FAUX' && regK[2][11] === 'SC', 'registre : fait par, id du soin, quartier, ordonnance du produit, voie');
const s1 = g.feuilles.Sante6_soins.d.find(r => r[0] === f1.id);
ok(s1[9] === 'fini' && s1[12] === 'oui', 'Sante6_soins : statut fini, délais définitifs');
ok(/\d{2}\/\d{2}\/\d{4}/.test(g.feuilles.Sante_soins.d.find(r => r[0] === f1.id)[15]), 'Sante_soins : délai lait définitif recopié');

/* ---------- 7. blocage trouvé par le serveur : en ligne = refus ; hors réseau = enregistré + alerte rouge ---------- */
/* le téléphone croit 9902 vide (paquet ou liste périmés) ; Horizon dit pleine : Produit C interdit chez la vache pleine */
const f2 = fiche('X', '9902', 'X-02', {animal: {gestante: false, gestation_j: null, inseminee: null}, reponses: {'animal.gestante': false}});
ok(f2.verdict.ok && f2.prescription.lignes.find(l => l.ligne === 'X-02#1').etat !== 'hors_condition', 'téléphone (périmé) : rien ne bloque, Produit C retenu');
const nSoins = lignes('Sante6_soins');
x = ecr('X', 'sante.v6_valider', f2);
ok(!x.ok && /Pas ce traitement/.test(x.erreur) && /pleine/.test(x.erreur) && /Appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone/.test(x.erreur), 'en ligne : REFUSÉ, pourquoi + consigne d\'appel exacte (' + x.erreur + ')');
ok(lignes('Sante6_soins') === nSoins, 'refus : rien n\'est écrit');
if (/err\.donnees/.test(fs.readFileSync(path.join(RAC, 'apps-script', 'Api.gs'), 'utf8'))) ok(x.donnees && x.donnees.refuse && x.donnees.bloquants.some(b => b.regle === 'S-07' && b.ligne === 'X-02#1'), 'refus : le détail des blocages arrive aussi (donnees.bloquants)');
ok(ecr('X', 'sante.v6_valider', f2).ok === false, 'le même soin revalidé : refusé de nouveau (le refus n\'est pas gardé comme « fait »)');
const nAl = lignes('Alertes'), nMsg = lignes('Messages');
const f3 = fiche('X', '9902', 'X-02', {animal: {gestante: false, gestation_j: null, inseminee: null}, reponses: {'animal.gestante': false}, valide_le: new Date(Date.now() - 30 * 60000)});
x = ecr('X', 'sante.v6_valider', f3);
ok(x.ok && x.enregistre && x.hors_reseau && x.bloquants.length && x.alerte, 'arrivée par la file (validée il y a 30 min) : enregistrée, blocage noté, alerte');
const al = g.feuilles.Alertes.d.slice(nAl + 1).find(r => /s6_bloque_/.test(r[0]));
ok(al && al[2] === 'rouge' && /kevin/i.test(al[3]) && /Xavier/.test(al[3]) && /hors réseau/.test(al[4]), 'alerte ROUGE à Kevin et Xavier');
ok(g.feuilles.Messages.d.slice(nMsg + 1).filter(r => /URGENT/.test(r[4])).length >= 2, 'rouge : un message à chacun');
ok(/réponse « animal.gestante = false » contredite/.test(g.feuilles.Sante6_soins.d.find(r => r[0] === f3.id)[15]), 'écart noté : la réponse du téléphone contredit Horizon, le serveur garde Horizon');
ok(ecr('X', 'sante.v6_valider', Object.assign({}, f3, {hors_reseau: true})).deja && lignes('Sante6_soins') === nSoins + 1, 'renvoi de la file : toujours une seule ligne');

/* ---------- 8. salarié (v6 ouverte à tous) : traitement en cours connu du serveur seulement, gestes réservés, S-11 hors réseau ---------- */
const f4 = fiche('M', '9903', 'X-01', {en_cours: [], reponses: {'etat.ains_aujourdhui': false}});
x = ecr('M', 'sante.v6_valider', f4);
ok(!x.ok && /anti-inflammatoire/.test(x.erreur), '9903 a reçu un anti-inflammatoire hier (export Horizon) : le serveur refuse un 2e (' + (x.erreur || 'accepté') + ')');
const f5 = fiche('M', '9904', 'X-01');
const v5 = ecr('M', 'sante.v6_valider', f5);
ok(v5.ok && v5.enregistre, 'Matteo : X-01 validé pour 9904');
x = ecr('M', 'sante.v6_administration', {id: 'a_m1', soin: f5.id, ligne: 'X-01#1', n: 1, quantite: 1, unite: 'seringue', fait_le: isoLocal(new Date(Date.now() - 20 * 60000)), saisi_horizon: false});
ok(x.ok && x.hors_reseau && x.alerte, 'hors réseau, 1re administration SANS saisie Horizon : notée (le geste est fait) + alerte');
ok(g.feuilles.Alertes.d.some(r => r[0] === 's6_adm_a_m1' && r[2] === 'rouge' && /SANS saisie dans Horizon/.test(r[4])), 'alerte rouge « vérifier que le robot sépare le lait »');
ok(/SANS saisie/.test(g.feuilles.Sante6_registre.d.slice(-1)[0][21]), 'registre : la remarque le dit');
/* geste réservé : Kevin valide X-02 pour 9903 (vide), Matteo ne peut pas faire la ligne réservée */
const f6 = fiche('K', '9903', 'X-02');
const v6 = ecr('K', 'sante.v6_valider', f6);
ok(v6.ok && v6.enregistre, 'Kevin : X-02 validé pour 9903');
x = ecr('M', 'sante.v6_administration', {id: 'a_m2', soin: f6.id, ligne: 'X-02#1', n: 1, fait_le: isoLocal(), saisi_horizon: true});
ok(!x.ok && /réservé/.test(x.erreur) && /Appeler Kevin ou Xavier/.test(x.erreur), 'salarié : geste réservé refusé, avec la consigne d\'appel');
let ec = appel('M', 'sante.v6_en_cours', {});
const itM = ec.a_faire.find(i => i.soin === f6.id && i.ligne === 'X-02#1');
ok(itM && itM.reserve && itM.quantite === null && /réservé/.test(itM.dose_texte) && !/72/.test(itM.dose_texte), 'à continuer (salarié) : la ligne réservée sans dose');
const itK = appel('K', 'sante.v6_en_cours', {}).a_faire.find(i => i.soin === f6.id && i.ligne === 'X-02#1');
ok(itK && itK.dose_texte === '72 mL' && itK.quantite === 72 && /3 piqûres/.test(itK.points_texte), 'à continuer (Kevin) : dose, piqûres (« 3 piqûres de 24 mL », mots de Kevin du 20/12)');
ok(ec.a_faire.every(i => i.soin && i.animal && i.ligne && i.n && i.prevu && 'en_retard' in i && 'carte_nom' in i && Array.isArray(i.voies)), 'forme des administrations prévues');
ok(ec.lait_jete.some(l => l.soin === f5.id && l.fin && l.fin_texte), 'lait jeté : 9904 jusqu\'à la fin prévue');

/* ---------- 9. arrêt d'un traitement ---------- */
ok(!ecr('E', 'sante.v6_arreter', {soin: f5.id, raison: 'test'}).ok, 'Elise ne peut pas arrêter le soin de Matteo');
x = ecr('K', 'sante.v6_arreter', {soin: f5.id, raison: 'guérie (test)'});
ok(x.ok && x.enregistre && x.fin.lait.definitive, 'arrêt : délais définitifs depuis la dernière administration faite');
ok(!appel('M', 'sante.v6_en_cours', {}).a_faire.some(i => i.soin === f5.id), 'arrêt : plus rien à continuer');
x = ecr('M', 'sante.v6_administration', {id: 'a_m3', soin: f5.id, ligne: 'X-01#1', n: 2, quantite: 1, fait_le: isoLocal(), saisi_horizon: true});
ok(!x.ok && /arrêté/.test(x.erreur), 'administration après l\'arrêt : refusée en ligne');

/* ---------- 10. décision de Kevin : jamais d'injection en veine par un salarié ---------- */
const PQ = JSON.parse(PAQUET_FAUX);
const lb = PQ.cartes['X-01'].lignes.find(l => l.id === 'X-01#2');
lb.voie = 'autre'; lb.voie_texte = 'IV ou SC'; lb.voies = ['IV', 'SC']; lb.voies_salarie = ['SC'];
PQ.cartes['X-09'] = Object.assign(JSON.parse(JSON.stringify(PQ.cartes['X-04'])), {code: 'X-09', nom: 'FAUX · Injection en veine (démo)', statut: 'complet', controles: [],
  lignes: [Object.assign(JSON.parse(JSON.stringify(PQ.cartes['X-02'].lignes[2])), {id: 'X-09#1', produit: 'P-906', produit_nom: 'Produit F (démo)', voie: 'IV', dose_fixe: 10, unite: 'mL',
    qui: ['salarie_forme'], qui_texte: 'salarié formé'})]});
PQ.produits['P-906'].ordonnance = {statut: 'recue', texte: 'FAUX'};
PQ.version = 'FAUX-demo-2';
D.paquet = JSON.stringify(PQ); D.maj = 3000; vieillir(); delete PAQ.M; delete PAQ.K;
const f7 = fiche('M', '9905', 'X-01');
ok(ecr('M', 'sante.v6_valider', f7).ok, 'nouveau paquet relu (version 2) : Matteo valide X-01 pour 9905');
x = ecr('M', 'sante.v6_administration', {id: 'a_iv1', soin: f7.id, ligne: 'X-01#2', n: 1, quantite: 17.5, unite: 'mL', voie: 'IV', fait_le: isoLocal(), saisi_horizon: true});
ok(!x.ok && /en veine/.test(x.erreur), 'salarié, ligne « IV ou SC », voie IV : refusée');
x = ecr('M', 'sante.v6_administration', {id: 'a_iv2', soin: f7.id, ligne: 'X-01#2', n: 1, quantite: 17.5, unite: 'mL', fait_le: isoLocal(), saisi_horizon: true});
ok(x.ok && x.voie === 'SC' && g.feuilles.Sante6_registre.d.slice(-1)[0][11] === 'SC', 'salarié sans voie choisie : notée en SC (jamais IV) au registre');
ok(!ecr('M', 'sante.v6_administration', {id: 'a_iv3', soin: f7.id, ligne: 'X-01#1', n: 1, quantite: 1, voie: 'IM', fait_le: isoLocal(), saisi_horizon: true}).ok, 'voie qui n\'est pas celle de la ligne : refusée');
x = ecr('M', 'sante.v6_valider', fiche('M', '9905', 'X-09'));
ok(!x.ok && /en veine/.test(x.erreur), 'salarié : un soin en veine seulement est refusé dès la validation');
const f8 = fiche('K', '9905', 'X-09');
ok(ecr('K', 'sante.v6_valider', f8).ok, 'Kevin valide X-09 (une injection en veine seulement)');
x = ecr('M', 'sante.v6_administration', {id: 'a_iv4', soin: f8.id, ligne: 'X-09#1', n: 1, quantite: 10, unite: 'mL', fait_le: isoLocal(), saisi_horizon: true});
ok(!x.ok && /en veine/.test(x.erreur), 'ligne en veine seulement, même marquée « salarié formé » : refusée au salarié (filet du serveur)');
x = ecr('K', 'sante.v6_administration', {id: 'a_iv5', soin: f8.id, ligne: 'X-09#1', n: 1, quantite: 10, unite: 'mL', fait_le: isoLocal(), saisi_horizon: true});
ok(x.ok && x.voie === 'IV', 'Kevin : injection en veine notée');
const itIV = appel('M', 'sante.v6_en_cours', {}).a_faire.find(i => i.soin === f7.id && i.ligne === 'X-01#1');
ok(itIV && Array.isArray(itIV.voies), 'à continuer : voies permises données à l\'écran');

/* ---------- 11. trace du diagnostic : « répondu par le robot » ---------- */
const sess = {id: 'd_trace1', v: 1, paquet: 'FAUX-demo-2', debut: isoLocal(), maj: isoLocal(), mode: 'A', animal: {numero: '9901', categorie: 'vache'}, pile: ['A-0', 'A-0.1'], case: 'A-0.1/02',
  etapes: [{case: 'A-0/02', r: 'Non', src: 'salarie', v: null, t: isoLocal()}, {case: 'A-0.1/01', r: 'Oui', src: 'robot', v: 12, t: isoLocal(), donnee_le: isoLocal(new Date(Date.now() - 3 * 3600000)), dit: 'vêlée il y a 12 jours'}],
  mesures: {temperature_rectale: 38.9, temperature_vaginale: 39.0}, cartes: [], statut: 'en_cours'};
x = ecr('M', 'sante.v6_trace', {session: sess});
ok(x.ok && x.enregistre && x.robot === 1, 'trace enregistrée (1 case répondue par le robot)');
const tr = g.feuilles.Sante6_traces.d.slice(-1)[0], et = JSON.parse(tr[13]);
ok(et[1].par === 'répondu par le robot' && et[1].donnee_le && et[1].v === 12 && et[0].par === undefined, 'trace : case du robot marquée, heure de la donnée et valeur gardées');
ok(tr[1] === 'd_trace1' && tr[8] === 'A-0.1/02' && tr[11] === 2 && JSON.parse(tr[14]).temperature_vaginale === 39, 'trace : id, dernière case, nombre d\'étapes, mesures');
const ra = appel('K', 'sante.v6_animal', {numero: '9901'});
ok(ra.session && ra.session.id === 'd_trace1' && ra.session.case === 'A-0.1/02' && ra.session.par === 'Matteo', 'diagnostic interrompu : repris d\'un autre téléphone');
ecr('M', 'sante.v6_trace', {session: Object.assign({}, sess, {statut: 'fini', cartes: ['X-01']})});
ok(!appel('K', 'sante.v6_animal', {numero: '9901'}).session, 'diagnostic fini : plus de reprise');

/* ---------- 12. registre, alertes, fonctions pour les autres fichiers, installation ---------- */
ok(!appel('M', 'sante.v6_registre', {}).ok, 'registre : pas pour un salarié');
const reg = appel('K', 'sante.v6_registre', {du: J(-1), au: J(0)});
ok(reg.ok && reg.lignes.length === lignes('Sante6_registre') && reg.lignes.every(l => l.date && l.animal && l.medicament && l.fait_par), 'registre (Kevin) : toutes les lignes, lisibles');
ok(appel('K', 'sante.v6_registre', {du: J(-1), au: J(0), animal: '9901'}).lignes.length === 4, 'registre filtré par animal');
const alK = appel('K', 'sante.v6_alertes', {}).alertes;
ok(alK.length && alK.every(a => a.id && a.module === 'sante' && ['jaune', 'orange'].includes(a.niveau) && a.titre && /^sante\?soin6=/.test(a.lien)), 'alertes (forme du socle) : à continuer aujourd\'hui');
const so = G.sante6Soins_(30), ad = G.sante6Administrations_(30);
ok(so.length === lignes('Sante6_soins') && so.every(s => s.id && s.carte && Array.isArray(s.produits)), 'sante6Soins_ : soins récents');
ok(ad.length === lignes('Sante6_registre') && ad.every(a => a.stock_ref && a.produit && a.date), 'sante6Administrations_ : une par ligne de registre');
ok(typeof G.sante6Ouvert_ === 'function' && typeof G.sante6Direction_ === 'function' && typeof G.sante6PaquetPour_ === 'function' && G.sante6PaquetPour_({prenom: 'Matteo', role: 'salarie'}).direction === undefined, 'sante6PaquetPour_ : salarié sans bloc direction');
ok(G.sante6Paquet_().direction && G.sante6Animal_('9902').gestante === true, 'sante6Paquet_ (complet, pour les .gs), sante6Animal_');
const log0 = G.console; G.console = {log() {}};
const inst = G.sante6Installer();
G.console = log0;
ok(/Paquet lu : version FAUX-demo-2/.test(inst) && /Onglets prêts/.test(inst), 'sante6Installer : onglets, paquet lu');

/* réglages lus par le serveur : mêmes défauts que le contrat (S6.C.REGLAGES) */
g.executer('SANTE6_MEMO = {}');
const RG = G.sante6Reglages_();
ok(Object.keys(G.S6.C.REGLAGES).every(k => k in RG) && RG['sante.v6.securite_robot'] === G.S6.C.REGLAGES['sante.v6.securite_robot'] && RG['sante.v6.securite_robot'] === 'confirmer',
  'serveur : tous les réglages du contrat lus, sante.v6.securite_robot = « confirmer » par défaut (passé aux contrôles)');
ok(RG['sante.v6.formes'] === G.S6.C.REGLAGES['sante.v6.formes'] && RG['sante.v6.alerte_stock_pour'] === 'Xavier', 'serveur : défauts de sante.v6.formes et de l\'alerte de stock = ceux du contrat');
let fo = G.sante6Forme_({prenom: 'Matteo', role: 'salarie'}, false);
ok(fo.injection && fo.intramammaire && fo.voie_orale, 'formé par défaut : tous ceux de l\'écran Santé, injections, seringues, drench et bolus (décisions de Kevin)');
reglage('sante.v6.formes', JSON.stringify({voie_orale: ['Alexis']})); g.executer('SANTE6_MEMO = {}');
fo = G.sante6Forme_({prenom: 'Matteo', role: 'salarie'}, false);
ok(fo.injection && fo.intramammaire && !fo.voie_orale && G.sante6Forme_({prenom: 'Alexis', role: 'salarie'}, false).voie_orale, 'réglage sante.v6.formes : un geste nommé ne vaut que pour les prénoms écrits');
reglage('sante.v6.formes', ''); reglage('sante.v6.securite_robot', 'sauter'); g.executer('SANTE6_MEMO = {}');
ok(G.sante6Reglages_()['sante.v6.securite_robot'] === 'sauter', 'sante.v6.securite_robot changé par Kevin : lu par le serveur');
reglage('sante.v6.securite_robot', ''); g.executer('SANTE6_MEMO = {}');

/* ---------- 13. aucun prix, aucun nom de vétérinaire ---------- */
const PRIX = /€|\bprix\b|co[uû]t\b|\btarif|factur/i;
const tout = JSON.stringify(REPONSES) + JSON.stringify(Object.values(g.feuilles).filter(f => /^Sante6_/.test(f.nom)).map(f => f.d));
ok(!PRIX.test(tout), 'aucun mot de prix dans les réponses ni dans les onglets v6');
const src = fs.readFileSync(path.join(RAC, 'apps-script', 'Sante6.gs'), 'utf8');
ok(!PRIX.test(src.replace(/aucun prix/gi, '')), 'aucun mot de prix dans Sante6.gs');
const noms = String(process.env.ARVORIK_NOMS_INTERDITS || '').split(/[;,]/).map(s => s.trim()).filter(Boolean);
if (noms.length) noms.forEach(nm => ok(tout.toLowerCase().indexOf(nm.toLowerCase()) < 0 && src.toLowerCase().indexOf(nm.toLowerCase()) < 0, 'nom interdit absent : ' + nm.slice(0, 2) + '…'));
else console.log('  (ARVORIK_NOMS_INTERDITS absent : recherche des noms sautée, voir tests/sante6_noms_test.js)');

/* ---------- 14. paquet RÉEL (facultatif : ARVORIK_V6_DIR=/home/claude/travail_v6, fichier paquet/sante_v6_paquet.json) ---------- */
const dirV6 = process.env.ARVORIK_V6_DIR, fReel = dirV6 ? path.join(dirV6, 'paquet', 'sante_v6_paquet.json') : '';
if (fReel && fs.existsSync(fReel)) {
  const g2 = F.creer();
  g2.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs']);
  g2.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Matteo', role: 'salarie'}]);
  g2.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  g2.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "sante.v6.ouvert_pour", "tous", "", "sante")');
  g2.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin'}, M: {prenom: 'Matteo', role: 'salarie'}});
  const texteReel = fs.readFileSync(fReel, 'utf8');
  let lu = 0; const f0 = g2.G.DriveApp.getFileById;
  g2.G.DriveApp.getFileById = id => id === 'PAQUET_REEL' ? {getBlob: () => { lu++; return {getDataAsString: () => texteReel}; }, getLastUpdated: () => new Date(1)} : f0(id);
  g2.props.SANTE6_PAQUET_FICHIER = 'PAQUET_REEL';
  let t0 = Date.now(); const rk = g2.appel('K', 'sante.v6_paquet', {}); const tK = Date.now() - t0;
  t0 = Date.now(); const rm = g2.appel('M', 'sante.v6_paquet', {}); const tM = Date.now() - t0;
  t0 = Date.now(); const ri = g2.appel('M', 'sante.v6_paquet', {version: rm.paquet_version}); const tI = Date.now() - t0;
  ok(rk.ok && rm.ok && ri.inchange && lu === 1, 'paquet réel : servi à Kevin et au salarié, « inchangé », une seule lecture de Drive');
  ok(rk.paquet.direction && !rm.paquet.direction && !/"(decision|en_attente|fournisseur)"\s*:/.test(JSON.stringify(rm.paquet)), 'paquet réel salarié : sans bloc direction ni champs internes');
  ok(!/€|\bprix\b|co[uû]t\b|\btarif/i.test(JSON.stringify(rm.paquet)), 'paquet réel salarié : aucun mot de prix');
  ok(Object.values(g2.cache).every(v => Buffer.byteLength(String(v), 'utf8') <= 100 * 1024), 'paquet réel : chaque morceau du cache sous 100 ko');
  console.log('  paquet réel : ' + Math.round(texteReel.length / 1024) + ' ko ; salarié ' + Math.round(JSON.stringify(rm.paquet).length / 1024) + ' ko ; Kevin ' + tK + ' ms, salarié ' + tM + ' ms, « inchangé » ' + tI + ' ms (faux Google)');
} else console.log('  (paquet réel : sauté — ARVORIK_V6_DIR absent ou paquet/sante_v6_paquet.json pas encore construit)');

console.log('sante6_gs_test : ' + n + ' OK');
