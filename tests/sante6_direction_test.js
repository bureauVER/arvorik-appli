/* v0.6.0 – Test du lot 9 « Santé · à régler » : apps-script/Sante6Direction.gs (services Google imités, tests/faux_google.js)
   et modules/sante_direction.js (affichage sans navigateur). Données : paquet inventé (tests/donnees/sante6_paquet_FAUX.json).
   Avec ARVORIK_V6_DIR=<dossier hors dépôt>, vérifie aussi les vraies données (annexe E, statuts, seuils) ; sinon ces tests sont sautés.
   Usage : node tests/sante6_direction_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const F = require('./faux_google');
let nOk = 0, nKo = 0, nSkip = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const RACINE = path.join(__dirname, '..');
const FAUX = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees/sante6_paquet_FAUX.json'), 'utf8'));

/* ---------- fabrique de serveur de test ---------- */
function serveur(paquet) {
  const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante6Direction.gs']);
  g.props.API_CLES = JSON.stringify({
    KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'responsable', actif: true},
    ELISECLETEST000001: {prenom: 'Elise', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'responsable'}, {prenom: 'Elise', role: 'salarie'}]);
  g.executer('var PAQUET_TEST = ' + JSON.stringify(paquet) + '; function sante6Paquet_() { return PAQUET_TEST; }');
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  return g;
}
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001', E = 'ELISECLETEST000001';
const paquet = JSON.parse(JSON.stringify(FAUX));
paquet.declencheurs = [{id: 'T-X/d1', fiche: 'T-X', titre: 'FAUX · cas en 7 jours', etat: 'sans_seuil', texte_source: 'FAUX', page_pdf: 0},
  {id: 'T-X/d2', fiche: 'T-X', titre: 'FAUX · seuil écrit', etat: 'actif', orange: 3, rouge: 5}];
paquet.direction.questions.push({id: 'T-X/d1q', declencheur: 'T-X/d1', question: 'FAUX : à partir de combien ?', options: [{code: 'a', libelle: 'FAUX : 2 ou plus', orange: 2, rouge: 4}, {code: 'b', libelle: 'FAUX : texte seul'}]});
paquet.direction.questions.push({id: 'QK-05', question: 'FAUX : pas de réglage', en_attendant: 'FAUX'});
paquet.direction.relecture.push({carte: 'X-02', lignes: 1, relu: false});
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/* ---------- 1. droits ---------- */
let g = serveur(paquet), r;
r = g.appel(E, 'sante_direction.etat', {});
ok(!r.ok && /accès|Réservé/.test(r.erreur), 'un salarié ne peut pas lire l\'écran direction (' + (r.erreur || '') + ')');
r = g.appel(E, 'sante_direction.relu', {carte: 'X-01', relu: true, _ecriture: true});
ok(!r.ok, 'un salarié ne peut pas noter une relecture');
r = g.appel(K, 'sante_direction.etat', {});
ok(r.ok && Array.isArray(r.relecture) && r.relecture.length === 2, 'Kevin lit l\'état');
r = g.appel(X, 'sante_direction.etat', {});
ok(r.ok, 'Xavier (direction par le réglage par défaut) lit l\'état');
/* v0.6.0 (lot 7, socle) : l'écran est pour la direction (Kevin + réglage sante.v6.direction), quel que soit le rôle de la personne */
ok(g.executer('mod_sante_direction_ouvert_({prenom: "Elise", role: "salarie"})') === false, 'serveur : un salarié hors direction n\'ouvre pas l\'écran');
ok(g.executer('mod_sante_direction_ouvert_({prenom: "Xavier", role: "salarie"})') === true, 'serveur : Xavier ouvre l\'écran même avec le rôle « salarié » (réglage sante.v6.direction)');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
g.props.API_CLES = JSON.stringify(Object.assign(JSON.parse(g.props.API_CLES), {XAVIERSALARIE00001: {prenom: 'Xavier', role: 'salarie', actif: true}}));
r = g.appel('XAVIERSALARIE00001', 'sante_direction.etat', {});
ok(r.ok, 'Xavier avec le rôle « salarié » lit l\'état (droit de la direction)');
r = g.appel(E, 'sante_direction.etat', {});
ok(!r.ok, 'Elise (salariée) toujours refusée');

/* ---------- 2. état ---------- */
const et = g.appel(K, 'sante_direction.etat', {});
ok(et.a_completer[0].carte === 'X-03' && /manque|FAUX/.test(et.a_completer[0].manque) && et.a_completer[0].photos === 0, 'cartes à compléter : carte, ce qui manque, 0 photo');
ok(et.annexe_e[0].id === 'E-01' && et.annexe_e[0].animal === '9901' && et.annexe_e[0].corrige === false && /unité/.test(et.annexe_e[0].a_corriger), 'annexe E : animal, à corriger, pas corrigé');
ok(et.reglages_qk.length === 1 && et.reglages_qk[0].id === 'QK-02' && et.reglages_qk[0].options.length === 2 && !('effets' in et.reglages_qk[0].options[0]), 'QK-02 : règle en vigueur et options, sans les effets internes');
ok(et.reglages_qk[0].cle === 'sante.v6.qk02' && et.reglages_qk[0].choisi === '', 'QK-02 : réglage sante.v6.qk02, pas encore choisi');
ok(et.seuils_manquants.length === 1 && et.seuils_manquants[0].id === 'T-X/d1' && et.seuils_manquants[0].options.length === 2, 'seuils manquants : seulement les déclencheurs sans seuil écrit');
ok(et.questions.some(q => q.id === 'QK-05'), 'question sans réglage (QK-05) montrée pour mémoire');
ok(et.ouverture_salaries_possible === false && et.resume.a_relire === 2, 'ouverture aux salariés : pas possible tant que rien n\'est relu');

/* ---------- 3. photo d'ordonnance ---------- */
r = g.appel(K, 'sante_direction.ordonnance', {id: 'o_test1', carte: 'X-03', photo: {base64: PIXEL, type: 'image/jpeg'}, remarque: 'FAUX 2 pages', _ecriture: true});
ok(r.ok && r.enregistre && r.fichier, 'photo d\'ordonnance enregistrée (fichier ' + r.fichier + ')');
const nFich = Object.keys(g.drive.fichiers).length;
r = g.appel(K, 'sante_direction.ordonnance', {id: 'o_test1', carte: 'X-03', photo: {base64: PIXEL, type: 'image/jpeg'}, _ecriture: true});
ok(r.ok && r.deja && Object.keys(g.drive.fichiers).length === nFich, 'même envoi rejoué : pas de doublon');
ok(!g.appel(K, 'sante_direction.ordonnance', {id: 'o_t2', photo: {base64: PIXEL}, _ecriture: true}).ok, 'sans carte ni question : refusé');
ok(!g.appel(K, 'sante_direction.ordonnance', {id: 'o_t3', carte: 'X-03', _ecriture: true}).ok, 'sans photo : refusé');
const ligneOrd = g.feuilles['Sante6_ordonnances'].d[1];
ok(ligneOrd && ligneOrd[2] === 'Kevin' && ligneOrd[3] === 'X-03' && ligneOrd[7] === 'à vérifier', 'ligne de l\'onglet Sante6_ordonnances (prénom, carte, statut)');
r = g.appel(X, 'sante_direction.etat', {});
ok(r.a_completer[0].photos === 1 && r.ordonnances[0].photos === 1, 'l\'état montre la photo reçue (carte et ordonnance)');

/* ---------- 4. saisies corrigées ---------- */
r = g.appel(X, 'sante_direction.corrige', {ligne: 'E-01', corrige: true, remarque: 'fait', _ecriture: true});
ok(r.ok, 'Xavier coche « corrigé »');
r = g.appel(K, 'sante_direction.etat', {});
ok(r.annexe_e[0].corrige === true && r.annexe_e[0].corrige_par === 'Xavier', 'l\'état montre corrigé par Xavier');
g.appel(K, 'sante_direction.corrige', {ligne: 'E-01', corrige: false, _ecriture: true});
ok(g.appel(K, 'sante_direction.etat', {}).annexe_e[0].corrige === false, 'décocher remet « pas corrigé » (la dernière ligne fait foi)');
ok(!g.appel(K, 'sante_direction.corrige', {ligne: 'E-99', corrige: true, _ecriture: true}).ok, 'ligne inconnue refusée');
ok(!g.appel(K, 'sante_direction.corrige', {ligne: 'relu:X-01', corrige: true, _ecriture: true}).ok, 'on ne peut pas passer par « corrige » pour noter une relecture');

/* ---------- 5. relecture (Kevin seulement) ---------- */
ok(!g.appel(X, 'sante_direction.relu', {carte: 'X-01', relu: true, _ecriture: true}).ok, 'Xavier ne peut pas noter « relu » (Kevin seulement)');
ok(!g.appel(K, 'sante_direction.relu', {carte: 'Z-99', relu: true, _ecriture: true}).ok, 'carte inconnue refusée');
g.appel(K, 'sante_direction.relu', {carte: 'X-01', relu: true, _ecriture: true});
r = g.appel(K, 'sante_direction.etat', {});
ok(r.relecture[0].relu === true && r.relecture[0].relu_par === 'Kevin' && r.resume.relues === 1 && r.ouverture_salaries_possible === false, 'une carte relue sur deux : ouverture toujours pas possible');
g.appel(K, 'sante_direction.relu', {carte: 'X-02', relu: true, _ecriture: true});
ok(g.appel(K, 'sante_direction.etat', {}).ouverture_salaries_possible === true, 'toutes relues : ouverture possible');
g.appel(K, 'sante_direction.relu', {carte: 'X-02', relu: false, _ecriture: true});
ok(g.appel(K, 'sante_direction.etat', {}).ouverture_salaries_possible === false, 'une carte remise à relire referme l\'ouverture');

/* ---------- 6. choix de Kevin = réglages ---------- */
ok(!g.appel(X, 'sante_direction.choisir', {qk: 'QK-02', code: 'A', _ecriture: true}).ok, 'Xavier ne choisit pas une règle');
ok(!g.appel(K, 'sante_direction.choisir', {qk: 'QK-02', code: 'Z', _ecriture: true}).ok, 'option inconnue refusée');
ok(!g.appel(K, 'sante_direction.choisir', {qk: 'QK-77', code: 'A', _ecriture: true}).ok, 'question inconnue refusée');
r = g.appel(K, 'sante_direction.choisir', {qk: 'QK-02', code: 'A', _ecriture: true});
ok(r.ok && r.cle === 'sante.v6.qk02' && g.executer('reglageApi_("sante.v6.qk02", "")') === 'A', 'QK-02 = A écrit dans le réglage sante.v6.qk02');
ok(g.appel(K, 'sante_direction.etat', {}).reglages_qk[0].choisi === 'A', 'l\'état montre le choix');
g.appel(K, 'sante_direction.choisir', {qk: 'QK-02', code: '', _ecriture: true});
ok(g.executer('reglageApi_("sante.v6.qk02", "x")') === 'x', 'code vide : retour à la règle en vigueur (réglage vide)');
ok(!g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d2', orange: 1, _ecriture: true}).ok, 'seuil déjà écrit dans la fiche : on ne le change pas ici');
ok(!g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', orange: 5, rouge: 2, _ecriture: true}).ok, 'rouge plus bas que l\'orange refusé');
ok(!g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', orange: 'abc', _ecriture: true}).ok, 'chiffre qui n\'en est pas un refusé');
r = g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', orange: '2,5', rouge: 4, choix: 'a', _ecriture: true});
const seuils = JSON.parse(g.executer('reglageApi_("troupeau.seuils", "")'));
ok(r.ok && seuils['T-X/d1'].orange === 2.5 && seuils['T-X/d1'].rouge === 4 && seuils['T-X/d1'].choix === 'a', 'seuil écrit dans troupeau.seuils (JSON, « 2,5 » lu 2.5)');
ok(g.appel(K, 'sante_direction.etat', {}).seuils_manquants[0].choisi.rouge === 4, 'l\'état montre le seuil choisi');
/* v0.6.0 (lot 7) : « en combien de jours » pour un déclencheur qui compte des cas sur une durée */
ok(g.appel(K, 'sante_direction.etat', {}).seuils_manquants[0].jours_demande === false, 'déclencheur sans durée prévue : pas de question « en combien de jours »');
ok(!g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', rouge: 5, jours: 2.5, _ecriture: true}).ok && !g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', rouge: 5, jours: 0, _ecriture: true}).ok,
  'jours : 2,5 ou 0 refusés (nombre entier de 1 à 366)');
r = g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', rouge: 5, jours: '7', _ecriture: true});
const sj = JSON.parse(g.executer('reglageApi_("troupeau.seuils", "")'))['T-X/d1'];
ok(r.ok && sj.rouge === 5 && sj.jours === 7 && !('orange' in sj), 'seuil + durée écrits dans troupeau.seuils : {rouge: 5, jours: 7}');
ok(g.appel(K, 'sante_direction.etat', {}).seuils_manquants[0].choisi.jours === 7, 'l\'état montre la durée choisie');
r = g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', orange: null, rouge: null, jours: null, _ecriture: true});
ok(r.ok && !('T-X/d1' in JSON.parse(g.executer('reglageApi_("troupeau.seuils", "{}")') || '{}')), 'tout vide : seuil effacé');
g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', orange: '2,5', rouge: 4, choix: 'a', _ecriture: true});
g.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/d1', orange: null, rouge: null, _ecriture: true});
ok(!('T-X/d1' in JSON.parse(g.executer('reglageApi_("troupeau.seuils", "{}")') || '{}')), 'seuil effacé');
ok(!g.appel(K, 'sante_direction.choisir', {_ecriture: true}).ok, 'appel vide refusé');

/* ---------- 6 bis. de bout en bout avec Sante6Troupeau.gs : Kevin choisit « 5 en 7 jours » → la fiche s'allume en rouge ---------- */
{
  const gT = F.creer().charger(['apps-script/Api.gs', 'sante6/contrat.js', 'apps-script/Sante6Troupeau.gs', 'apps-script/Sante6Direction.gs']);
  gT.props.API_CLES = JSON.stringify({KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}});
  gT.personnes([{prenom: 'Kevin', role: 'kevin'}]);
  gT.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  const pT = JSON.parse(JSON.stringify(FAUX));
  pT.declencheurs = [{id: 'T-X/D2', fiche: 'T-7.1', titre: 'FAUX · plusieurs mammites en même temps', mesure: 'mammites_cliniques', etat: 'sans_seuil', orange: null, rouge: null, parametres: {cas: null, jours: null}, texte_source: 'FAUX', page_pdf: 0}];
  const p2 = n => String(n).padStart(2, '0'), jour = k => { const d = new Date(); d.setDate(d.getDate() - k); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  gT.executer('var PAQUET_TEST = ' + JSON.stringify(pT) + '; function sante6Paquet_() { return PAQUET_TEST; } function santeHorizonLignesOnglet_() { return '
    + JSON.stringify([0, 1, 3, 5, 6].map((k, i) => ({animal: '990' + (i + 1), date: jour(k), maladie: 'Mammite'}))) + '; }');
  let eT = gT.appel(K, 'sante_direction.etat', {});
  ok(eT.ok && eT.seuils_manquants[0].jours_demande === true, 'déclencheur qui compte des cas (calcul de Sante6Troupeau.gs) : « en combien de jours » demandé');
  ok(gT.appel(K, 'troupeau.etat', {}).alertes.length === 0, 'avant le choix de Kevin : 5 mammites en 7 jours n\'allument rien (pas de seuil écrit)');
  gT.appel(K, 'sante_direction.choisir', {declencheur: 'T-X/D2', rouge: 5, jours: 7, _ecriture: true});
  delete gT.cache.s6t_etat_v1;
  const aT = gT.appel(K, 'troupeau.etat', {}).alertes[0];
  ok(aT && aT.niveau === 'rouge' && aT.fiche === 'T-7.1' && /Kevin/.test(aT.seuil), 'après le choix de Kevin (rouge 5, en 7 jours) : alerte rouge, fiche T-7.1, « seuil choisi par Kevin »');
}

/* ---------- 7. sans paquet ---------- */
const g2 = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante6Direction.gs']);
g2.props.API_CLES = JSON.stringify({KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}}); g2.personnes([{prenom: 'Kevin', role: 'kevin'}]);
r = g2.appel(K, 'sante_direction.etat', {});
ok(!r.ok && /paquet/.test(r.erreur), 'paquet absent : message clair (' + (r.erreur || '') + ')');

/* ---------- 8. module (affichage) ---------- */
const src = fs.readFileSync(path.join(RACINE, 'modules/sante_direction.js'), 'utf8');
const c = {console, document: {addEventListener() {}}, addEventListener() {}}; c.window = c; vm.createContext(c);
vm.runInContext(src, c);
const M = c.ARVORIK.modules.sante_direction, T = M._test;
ok(M.groupe === 'sante' && typeof M.ouvertPour === 'function', 'module : groupe Santé, visible par ouvertPour (v6 ouverte ET direction)');
c.ARVORIK.sante6 = {C: {direction: (v, p, r) => r === 'kevin' || String(p).toLowerCase() === 'xavier'}};
const cx = (prenom, role) => ({utilisateur: {prenom, role}, reglage: (k, d) => d});
ok(M.ouvertPour(cx('Xavier', 'salarie')) === true && M.ouvertPour(cx('Kevin', 'kevin')) === true, 'module : Kevin et Xavier (même salarié) le voient');
ok(M.ouvertPour(cx('Elise', 'salarie')) === false && M.ouvertPour(cx('Alexis', 'responsable')) === false, 'module : les autres salariés ne le voient jamais');
delete c.ARVORIK.sante6;
const esc = T.escL;
const etat = M.demo.etat();
const h = ['cartes', 'horizon', 'regles', 'doses'].map(k => T.vue(etat, k, esc, true));
ok(/J'envoie la photo de l'ordonnance/.test(h[0]) && /registre d'élevage/.test(h[0]), 'écran Cartes : bouton « J\'envoie la photo de l\'ordonnance » et rappel du registre');
ok(/data-corrige="E-01"/.test(h[1]) && /Corrigé|corrigé/.test(h[1]), 'écran Saisies Horizon : case « corrigé »');
ok(/Règle en vigueur/.test(h[2]) && /data-qk-choix="QK-02"/.test(h[2]) && /data-seuil-chiffres/.test(h[2]), 'écran Règles : règle en vigueur, choix, chiffres du seuil');
ok(/data-jours/.test(h[2]) && /En combien de jours/.test(h[2]), 'écran Règles : champ « En combien de jours » pour un déclencheur qui compte des cas');
{ const e3 = M.demo.etat(); e3.seuils_manquants[0].choisi = {choix: '', orange: null, rouge: 5, jours: null};
  ok(/Il manque « en combien de jours »/.test(T.vue(e3, 'regles', esc, true)), 'écran Règles : seuil sans durée signalé « il manque en combien de jours »');
  e3.seuils_manquants[0].choisi.jours = 7;
  ok(/rouge 5 · en 7 jours/.test(T.vue(e3, 'regles', esc, true)), 'écran Règles : « ✓ Choisi · rouge 5 · en 7 jours »'); }
ok(/data-relu="X-01"/.test(h[3]) && /sur 2/.test(h[3]) && /pas encore/.test(h[3]), 'écran Doses : « relu » par carte, compteur, ouverture bloquée');
const hs = T.vue(etat, 'regles', esc, false) + T.vue(etat, 'doses', esc, false);
ok(/data-relu="X-01"[^>]*disabled/.test(hs) && /data-qk-choix="QK-02"[^>]*disabled/.test(hs), 'Xavier : boutons « relu » et choix de règle désactivés');
ok(T.compteurs(etat).cartes === 2 && T.compteurs(etat).doses === 2 && T.compteurs(etat).horizon === 1 && T.compteurs(etat).regles === 2, 'compteurs des quatre onglets');
ok(c.ARVORIK.modules.sante_direction.ouvertPour({}) === true, 'ouvertPour : vrai quand la v6 n\'est pas là (démo)');
c.ARVORIK.sante6 = {ouvertPour: () => false};
ok(M.ouvertPour({}) === false, 'ouvertPour : faux quand la v6 est fermée (sante.v6.ouvert_pour = non)');
/* démo : un tour complet */
const d = M.demo, u = {utilisateur: {prenom: 'Kevin'}};
d.relu({carte: 'X-01', relu: true}, u); d.corrige({ligne: 'E-01', corrige: true}, u); d.choisir({qk: 'QK-02', code: 'B'}, u); d.ordonnance({carte: 'X-03'}, u);
const e2 = d.etat();
ok(e2.relecture[0].relu && e2.annexe_e[0].corrige && e2.reglages_qk[0].choisi === 'B' && e2.a_completer[0].photos === 1, 'démo : relu, corrigé, choix et photo sont gardés');
/* règles du chantier : ni prix, ni vétérinaire nommé, ni donnée de ferme */
const fichiers = ['modules/sante_direction.js', 'modules/sante_direction.css', 'apps-script/Sante6Direction.gs'].map(f => fs.readFileSync(path.join(RACINE, f), 'utf8')).join('\n');
/* noms écrits en morceaux : ce fichier ne doit pas contenir lui-même un nom de vétérinaire ou de clinique (dépôt public) */
const NOMS_INTERDITS = new RegExp(['Si' + 'mon', 'Argu' + 'enon', 'Yan' + 'nick', 'Ples' + 'sala'].join('|'), 'i');
ok(!/€|\beuros?\b|\bprix\b|\btarif\b/i.test(fichiers) && !NOMS_INTERDITS.test(fichiers), 'aucun prix ni nom de vétérinaire dans les fichiers du lot');

/* ---------- 9. vraies données (hors dépôt) ---------- */
const DIR = process.env.ARVORIK_V6_DIR;
if (!DIR || !fs.existsSync(path.join(DIR, 'donnees/annexe_E.json'))) { nSkip++; console.log('SAUTE vraies données (ARVORIK_V6_DIR absent)'); }
else {
  const lire = f => JSON.parse(fs.readFileSync(path.join(DIR, 'donnees', f), 'utf8'));
  const annexe = lire('annexe_E.json'), maj = lire('statuts_v6_maj.json');
  const txt = JSON.stringify(annexe.saisies);
  ok(/9030/.test(txt) && /Intramar/.test(txt) && /Baycox/.test(txt) && /Vitadrench/.test(txt) && /PMSG/.test(txt), 'annexe E réelle : 9030, Intramar Lacto, Baycox, Vitadrench, PMSG présents');
  const reel = JSON.parse(JSON.stringify(FAUX));
  reel.direction = {annexe_e: annexe.saisies, a_completer: maj.a_completer.map(x => ({carte: x.carte, manque: x.quoi, question: '', consigne_appel: x.consigne_appel})),
    ordonnances: maj.ordonnances_a_photographier.map((x, i) => ({id: 'O-' + (i + 1), carte: x.carte, produit: x.produit, texte: x.pourquoi})), questions: maj.questions.filter(q => q.type === 'QK'), relecture: []};
  reel.reglages = []; reel.declencheurs = [];
  const gr = serveur(reel), er = gr.appel(K, 'sante_direction.etat', {});
  ok(er.ok && er.annexe_e.length === annexe.saisies.length && er.annexe_e.every(x => x.id && x.produit && (x.a_corriger || x.note)), 'état avec l\'annexe E réelle : ' + er.annexe_e.length + ' saisies, chacune avec ce qu\'il faut corriger');
  ok(er.annexe_e.some(x => x.animal === '9030') && er.annexe_e.some(x => /Intramar/.test(x.produit)), 'vache 9030 et Intramar Lacto servis');
  ok(er.a_completer.length === maj.a_completer.length && er.ordonnances.length === maj.ordonnances_a_photographier.length, 'cartes à compléter (' + er.a_completer.length + ') et ordonnances (' + er.ordonnances.length + ') servies');
  ok(er.a_completer.every(x => /appeler Kevin ou Xavier/.test(x.appel)), 'chaque carte à compléter garde la consigne d\'appel');
  const hm = T.vue(er, 'horizon', esc, true) + T.vue(er, 'cartes', esc, true);
  ok(!NOMS_INTERDITS.test(hm) && !/€/.test(hm), 'l\'écran réel ne nomme pas de vétérinaire et n\'affiche aucun prix');
}
console.log(`sante6_direction_test : ${nOk} OK, ${nKo} ECHEC, ${nSkip} sauté`);
process.exit(nKo ? 1 : 0);
