/* H-5 – La réponse (sante6/reponse.js) : chaque règle sur le paquet FAUX et des cartes inventées.
   Vraies cartes : ARVORIK_V7_DIR=<dossier hors dépôt avec base/paquet_base.json et v7_cartes_arbres.json> ; sinon SAUTÉE.
   Usage : node tests/h5_reponse_test.js */
'use strict';
const fs = require('fs'), path = require('path');
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
['paquet.js', 'moteur.js', 'doses.js', 'controles.js', 'reponse.js'].forEach(f => require(path.join(RACINE, 'sante6', f)));
const R = S6.reponse, M = S6.moteur;
let nOk = 0, nKo = 0;
function ok(c, m, d) { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && d !== undefined ? ' → ' + JSON.stringify(d) : '')); }
const copie = o => JSON.parse(JSON.stringify(o));
const J = '2027-01-03T08:00:00';
const FAUX = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json'), 'utf8'));

const q = (id, texte, plus) => Object.assign({id, t: 'question', texte, sorties: [{r: 'Oui', vers: 'A-H5/F1'}, {r: 'Non', vers: 'A-H5/F2'}]}, plus || {});
const fin = (id, texte, plus) => Object.assign({id, t: 'fin', texte, sorties: []}, plus || {});
const P = copie(FAUX);
const arbre = (aid, cases) => ({id: aid, type: 'A', titre: 'FAUX', depart: cases[0].id, cases: Object.fromEntries(cases.map(c => [c.id, c]))});
P.arbres['A-H5'] = arbre('A-H5', [q('A-H5/01', 'Signe FAUX ?'), q('A-H5/02', 'Mesure le BHB : haut ?'), q('A-H5/03', 'CMT positif ?'),
  q('A-H5/04', 'Signe vital FAUX ?', {urgent: true}), fin('A-H5/F1', 'Guérie : surveiller.'), fin('A-H5/F2', 'Appelle Kevin.'), fin('A-H5/F3', 'Surveiller ce soir.'),
  {id: 'A-H5/AP', t: 'appel', texte: 'Urgence FAUSSE.', urgent: true, appel: 'direct', sorties: []}]);
P.arbres['A-0'].cases['A-0/02'].texte = 'Urgence ?\n• signe un\n• signe deux\n• signe trois\n• signe quatre\n• signe cinq\n• signe six';
const carte = (nom, lignes, plus) => Object.assign({nom, statut: 'complet', lignes}, plus || {});
const ligne = (id, o) => Object.assign({id, produit: 'P-905', produit_nom: 'Produit E (démo, propylène)', dose_fixe: 111, unite: 'mL', voie: 'drench', qui: ['salarie_forme'],
  categorie: 'vache', condition: {si: []}, verifie_pdf: true, texte_source: 'FAUX', mode: 'fixe', delai: {lait: {type: 'sans_objet'}, viande: {type: 'sans_objet'}}}, o || {});
const robot = (v, o) => ligne('C-03#' + v, Object.assign({condition: {si: [{fait: 'animal.propylene_robot', op: '=', valeur: v}, {fait: 'etat.bhb', op: '>=', valeur: 1.4}]}}, o || {}));
P.cartes['C-03'] = carte('Cétose FAUSSE', [robot(true), robot(false)]);
P.cartes['Z-1'] = carte('Carte FAUSSE', [ligne('Z-1#1', {produit: 'P-902', produit_nom: 'Produit B (démo)', voie: 'orale', intervalle_h: 24})]);

const ctx = plus => Object.assign({animal: {categorie: 'vache', numero: '9801', poids_kg: 500}, utilisateur: {prenom: 'Essai'}, reglages: {}, maintenant: J, etat: {}}, plus || {});
const apres = ctx({maintenant: '2027-01-16T08:00:00'});
const dir = ctx({utilisateur: {direction: true}});
const conclure = (id, c) => { const k = P.arbres['A-H5'].cases[id]; return R.conclure(P, {case: id, etapes: []}, {type: k.t === 'appel' ? 'appel' : 'fin', case: id, appel: k.appel}, c || ctx()); };

/* conclure */
let r = conclure('A-H5/F1');
ok(r.reponse === 'ATTENDRE' && r.raison === 'Va mieux. Horizon la suit.' && r.revoir_h === 24, '« guérie » → attendre, jamais « guérie »', r);
ok(r.signes.length === 5, 'cinq signes au plus, lus dans la case d\'urgence', r.signes);
ok(conclure('A-H5/F2').reponse === 'APPELER', 'fin qui dit « appelle » → appeler');
r = conclure('A-H5/F3', ctx({reglages: {'sante.attendre.revoir_h': 12}}));
ok(r.reponse === 'ATTENDRE' && r.revoir_h === 12 && r.raison === 'Surveiller ce soir.', 'autre fin → attendre avec le délai du réglage', r);
r = conclure('A-H5/AP');
ok(r.reponse === 'APPELER' && r.urgent && r.direct, 'case d\'appel urgente et directe', r);
r = R.conclure(P, {case: 'A-H5/99'}, null, ctx());
ok(r.reponse === 'APPELER' && r.source === 'defaut' && r.raison, 'case introuvable → appeler', r);
ok(R.conclure(null, null, null, null).reponse === 'APPELER', 'rien du tout → appeler');
const Pf = copie(P); Pf.reponses = {fins: {'A-H5/F1': {reponse: 'APPELER', raison: 'Règle écrite.'}}};
ok(R.conclure(Pf, {case: 'A-H5/F1'}, {type: 'fin', case: 'A-H5/F1'}, ctx()).raison === 'Règle écrite.', 'la règle écrite passe avant');

/* je ne sais pas */
let n = R.neSaitPas(P, 'A-H5/02', ctx());
ok(n.res.reponse === 'ATTENDRE' && n.res.test === 'bhb', 'BHB impossible → attendre, test BHB', n);
n = R.neSaitPas(P, 'A-H5/03', ctx());
ok(n.res.reponse === 'ATTENDRE' && n.res.test === 'cmt', 'CMT → attendre, test CMT', n);
n = R.neSaitPas(P, 'A-H5/01', ctx());
ok(n.res.reponse === 'APPELER' && n.res.raison === 'Tu ne peux pas répondre à : Signe FAUX ?' && !n.res.urgent, 'sinon appeler, avec la question', n);
ok(R.neSaitPas(P, 'A-H5/04', ctx()).res.urgent === true, 'case d\'urgence vitale → urgent');

/* pause */
const Pp = copie(P);
Pp.reponses = {pause: {'A-H5/01': {geste: 'echantillon', vers: 'A-H5/02'}, 'A-H5/02': {geste: 'flancs', vers: 'A-H5/03'}, 'A-H5/03': {geste: 'flancs', note: 'Note FAUSSE.'}}};
ok(R.pause(Pp, 'A-H5/01', ctx()).vers === 'A-H5/02', 'échantillon en pause : la case saute');
ok(R.pause(Pp, 'A-H5/01', apres) === null, 'le 16/01, on redemande');
ok(R.pause(Pp, 'A-H5/01', ctx({reglages: {'sante.echantillon.pour': '9801@2027-01-04'}})) === null, 'échantillon demandé pour elle demain : on le prend');
ok(R.pause(Pp, 'A-H5/02', ctx({reglages: {'sante.gestes.pause': 'echantillon'}})) === null, 'geste retiré du réglage');
ok(R.pause(Pp, 'A-H5/03', ctx()) === null && R.notePause(Pp, 'A-H5/03', ctx()) === 'Note FAUSSE.', 'case mêlée : posée, avec sa phrase');
const s = M.demarrer(P, {mode: 'A', animal: {numero: '9801', categorie: 'vache'}, prerempli: 'confirmer', utilisateur: {prenom: 'Essai'}, reglages: {}, maintenant: J});
const depart = s.case;
M.sauter(P, s, 'A-H5/01', {src: 'pause', t: J});
ok(s.case === 'A-H5/01' && s.etapes[s.etapes.length - 1].src === 'pause', 'M.sauter avance et laisse une trace');
M.revenir(P, s);
ok(s.case === depart, 'revenir() marche après un saut');
/* caillette */
const Pc = copie(Pp);
const sc = {case: 'A-H5/F3', etapes: [{case: 'A-H5/02', vers: 'A-H5/F3', src: 'pause'}]};
r = R.conclure(Pc, sc, {type: 'fin', case: 'A-H5/F3'}, ctx());
ok(r.reponse === 'APPELER' && r.direct, 'flancs sautés sans guérison → la caillette, appel direct', r);

/* gardes */
ok(R.gardes(P, 'Z-1', dir) === null, 'direction : pas de garde');
ok(R.gardes(P, 'Z-1', ctx()).demander === true, 'salarié : la question est posée');
ok(R.gardes(P, 'Z-1', ctx({garde_repondue: true})) === null, 'pas deux fois');
ok(R.gardes(P, 'Z-1', ctx({reforme: true})).res.reponse === 'APPELER', 'réforme → appeler');
ok(R.gardes(P, 'Z-1', ctx({etat: {couchee: true}})).res.reponse === 'APPELER', 'couchée → appeler');
ok(R.garderRepondre('aucune', ctx()) === null && ['abattue', 'couchee', 'reforme', 'ne_sait_pas'].every(c => R.garderRepondre(c, ctx()).reponse === 'APPELER'), 'les 4 autres choix → appeler');

/* cartes */
const cc = (code, c, p) => R.conclureCarte(p || P, code, {contexte: c || ctx()});
ok(cc('Z-1').reponse === 'TRAITER', 'carte avec une ligne permise → traiter', cc('Z-1'));
ok(cc('X-04').reponse === 'APPELER', 'appel seul → appeler');
ok(cc('X-03').reponse === 'APPELER', 'à compléter → appeler');
ok(cc('NON').reponse === 'APPELER', 'carte absente → appeler');
r = cc('Z-1', ctx({donnes: [{produit: 'P-904', date: '2027-01-03', heure: '06:00'}]}));
ok(r.reponse === 'APPELER' && /déjà fait/.test(r.raison), 'anti-inflammatoire déjà fait → appeler', r);
const Pk = copie(P);
Pk.reponses = {cartes: {'Z-1': {avant: 'appeler_puis', urgent: true, raison: 'Avant FAUX.'}}};
r = cc('Z-1', ctx(), Pk);
ok(r.reponse === 'APPELER' && r.urgent && r.si_absents, 'appeler_puis : appeler d\'abord', r);
ok(cc('Z-1', ctx({etat: {direction_dit_traiter: true}}), Pk).reponse === 'TRAITER', 'la carte s\'ouvre quand Kevin ou Xavier le dit');
ok(cc('Z-1', dir, Pk).reponse === 'TRAITER', 'direction : pas d\'appel à elle-même');
Pk.reponses.cartes['Z-1'] = {avant: 'appeler_direct', raison: 'Direct FAUX.'};
ok(cc('Z-1', dir, Pk).direct === true, 'appeler_direct');
Pk.reponses.cartes['Z-1'] = {avant: 'appeler', raison: 'Fièvre FAUSSE.', si: [{fait: 'etat.ains_24h', op: '=', valeur: true}]};
ok(cc('Z-1', ctx(), Pk).reponse === 'TRAITER', 'condition « anti-inflammatoire depuis 24 h » fausse : rien');
ok(cc('Z-1', ctx({donnes: [{produit: 'P-904', date: '2027-01-02', heure: '12:00'}]}), Pk).raison === 'Fièvre FAUSSE.', 'condition vraie : la raison écrite');
const prFaux = plus => Object.assign({manque: [], lignes: [{ligne: 'Z-1#1', produit: 'P-902', produit_nom: 'Produit B (démo)', etat: 'ok', unite: 'mL', attend: []},
  {ligne: 'Z-1#2', produit: 'P-901', produit_nom: 'Produit A (démo)', etat: 'ok', unite: 'mL', attend: []}]}, plus || {});
r = R.conclureCarte(P, 'Z-1', {pr: prFaux(), verdict: {bloquants: [{ligne: 'Z-1#2', message: 'Bloqué FAUX.'}]}, contexte: ctx()});
ok(r.reponse === 'APPELER' && r.raison === 'Bloqué FAUX.', 'antibiotique bloqué sans remplaçant : pas de demi-traitement', r);
ok(R.conclureCarte(P, 'Z-1', {pr: prFaux({manque: ['poids']}), verdict: {bloquants: []}, contexte: ctx()}).reponse === 'APPELER', 'poids manquant → appeler');
ok(R.conclureCarte(P, 'Z-1', {pr: {choix_v7: {bloque: {texte: 'Choix bloqué FAUX.'}}, lignes: []}, contexte: ctx()}).raison === 'Choix bloqué FAUX.', 'choix bloqué → appeler');
r = R.conclureCarte(P, 'Z-1', {pr: {choix_v7: {besoins: [{etat: 'appeler_avant', appel: {texte: 'Avant.'}}]}, lignes: []}, contexte: ctx()});
ok(r.reponse === 'APPELER' && r.si_absents, 'choix « appeler avant » → appeler, dose si absents', r);

/* propylène */
const pr = (c, p) => R.propylene(p || P, ctx(c));
const deb = {etat: {debout_avale: true}};
ok(pr().demander.join(' ') === 'animal.propylene_robot etat.debout_avale', 'les deux questions');
r = pr(Object.assign({animal: {categorie: 'vache', numero: '9801', propylene_robot: true}}, deb));
ok(r.ok && r.quantite === 111, 'une seule dose pour toutes les lignes : elle est proposée', r);
const Pd = copie(P); Pd.cartes['C-03'].lignes[1].dose_fixe = 222;
ok(R.propylene(Pd, ctx({animal: {categorie: 'vache', propylene_robot: 'je ne sais pas'}, etat: {debout_avale: true}})).quantite === 111, 'robot inconnu : la plus petite dose');
ok(R.propylene(Pd, ctx({animal: {categorie: 'vache', propylene_robot: false}, etat: {debout_avale: true}})).quantite === 222, 'hors robot : sa dose');
ok(pr({etat: {debout_avale: false}}).res.reponse === 'APPELER', 'pas debout → appeler');
ok(pr({reforme: true}).res.reponse === 'APPELER', 'réforme → pas de drench');
const oui = {animal: {categorie: 'vache', propylene_robot: true}, etat: {debout_avale: true}};
ok(pr(Object.assign({stock: {produits: {'P-905': {stock: 0}}}}, oui)).res.reponse === 'APPELER', 'produit à zéro → appeler');
ok(pr(Object.assign({donnes: [{produit: 'P-905', date: '2027-01-03', heure: '06:00'}]}, oui)).res.reponse === 'ATTENDRE', 'déjà donné : pas de 2e dose');
ok(R.propylene(FAUX, ctx()).res.reponse === 'APPELER', 'carte absente → appeler');

/* déjà fait, seuil, signes */
const l = {produit: 'P-902', produit_nom: 'Produit B (démo)', intervalle_h: 24};
const d = (date, heure) => [{produit: 'P-902', date, heure}];
ok(R.dejaFait(P, l, d('2027-01-03', '07:10'), J).texte === 'Produit B (démo) déjà fait ce matin à 7 h 10.', 'bloqué, avec l\'heure');
ok(R.dejaFait(P, l, d('2027-01-02', '18:00'), J) === null, 'prise du lendemain : permise dès le début du jour');
ok(R.dejaFait(P, l, [], J) === null, 'rien de donné');
ok(/aujourd'hui/.test(R.dejaFait(P, {produit: 'P-901'}, [{produit: 'P-901', date: '2027-01-03'}], J).texte), 'sans intervalle : bloqué le jour même');
ok(R.seuilBhb(P) === 1.4 && R.seuilBhb(FAUX) === null, 'seuil BHB lu dans la carte');

/* vraies cartes, hors dépôt */
const dossier = process.env.ARVORIK_V7_DIR;
if (!dossier) console.log('SAUTÉE : vraies cartes (ARVORIK_V7_DIR absent).');
else {
  const T = require(path.join(RACINE, 'outils', 'sante7_chemins.js'));
  const V = T.charger({paquet: path.join(dossier, 'base', 'paquet_base.json'), v7: path.join(dossier, 'v7_cartes_arbres.json'), surcouche: path.join(dossier, 'surcouche_appli_2027-01-03.json')});
  const c = (rob, debout) => ctx({animal: {categorie: 'vache', numero: '9801', propylene_robot: rob}, etat: {debout_avale: debout === undefined ? true : debout, bhb: 1.6}});
  [['robot', true], ['hors robot', false], ['robot inconnu', 'je ne sais pas']].forEach(([nom, v]) => {
    const x = R.propylene(V, c(v));
    ok(x.ok === true ? x.quantite > 0 : x.res && x.res.reponse === 'APPELER', 'C-03 ' + nom + ' : une dose ou appeler', x);
    console.log('      C-03 ' + nom + ' → ' + (x.ok ? x.texte : x.res.reponse + ' : ' + x.res.raison));
  });
  ok(R.conclureCarte(V, 'D-01', {contexte: c(true)}).direct === true, 'D-01 : vétérinaire directement');
  ok(R.conclureCarte(V, 'M-02A', {contexte: c(true)}).reponse === 'APPELER', 'M-02A : appeler d\'abord');
  ok(R.conclureCarte(V, 'VE-03', {contexte: ctx({animal: {categorie: 'veau', numero: '99101', poids_kg: 50}})}).reponse === 'APPELER', 'VE-03 incomplète : appeler');
  ok(!((V.reponses.cartes || {})['PI-02B']), 'PI-02B : pas de 2e règle d\'appel');
  const p2 = R.conclureCarte(V, 'PI-02B', {contexte: c(true)});
  console.log('      PI-02B sans choix du produit → ' + p2.reponse + ' : ' + p2.raison);
}
console.log('\n' + nOk + ' réussis, ' + nKo + ' échecs');
process.exit(nKo ? 1 : 0);
