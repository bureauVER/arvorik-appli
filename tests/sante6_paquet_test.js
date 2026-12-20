/* v0.6.0 – Test du lot 4 « paquet santé v6 » : sante6/paquet.js (S6.paquet), sante6/demo.js et outils/sante6_paquet.js.
   Données : paquet inventé (tests/donnees/sante6_paquet_FAUX.json). Aucune donnée de la ferme dans ce fichier.
   Avec ARVORIK_V6_DIR=<dossier hors dépôt> (ex. /home/claude/travail_v6) : contrôle aussi le vrai paquet
   (paquet/sante_v6_paquet.json), le reconstruit depuis sources/ et donnees/, et la table à relire (livrables/) ; sautés sinon.
   Usage : node tests/sante6_paquet_test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
let nOk = 0, nKo = 0, nSkip = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
require(path.join(RACINE, 'sante6', 'paquet.js'));
const T = require(path.join(RACINE, 'outils', 'sante6_paquet.js'));
const P = S6.paquet;
const FICHIER_FAUX = path.join(__dirname, 'donnees', 'sante6_paquet_FAUX.json');
const FAUX = JSON.parse(fs.readFileSync(FICHIER_FAUX, 'utf8'));
const copie = o => JSON.parse(JSON.stringify(o));
const ligneDe = (p, id) => { for (const c of Object.values(p.cartes)) for (const l of c.lignes) if (l.id === id) return l; return null; };
const CHIFFRES = ['ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml', 'exemple'];
const montreDose = l => CHIFFRES.some(k => l[k] !== null && l[k] !== undefined);

/* ---------- 1. le paquet FAUX respecte le format et passe tous les contrôles de l'outil ---------- */
{
  const J = T.nouveauJournal();
  const comptes = T.controler(P.completer(copie(FAUX)), J, {reel: false, noms: T.listeNoms({}, null)});
  ok(FAUX.format === S6.C.FORMAT_PAQUET && /FAUX/.test(FAUX.version), 'FAUX : format arvorik-sante6-1, version marquée FAUX');
  ok(!J.erreurs.length, 'FAUX : aucun défaut aux contrôles de l\'outil' + (J.erreurs.length ? ' (' + J.erreurs.slice(0, 3).join(' ; ') + ')' : ''));
  const types = new Set(), modes = new Set(), delais = new Set();
  Object.values(FAUX.arbres).forEach(a => Object.values(a.cases).forEach(c => types.add(c.t)));
  Object.values(FAUX.cartes).forEach(c => c.lignes.forEach(l => { modes.add(l.mode); delais.add(l.delai.lait.type); delais.add(l.delai.viande.type); }));
  ok(S6.C.TYPES_CASE.every(t => types.has(t)), 'FAUX : les 7 types de case sont présents');
  ok(S6.C.MODES_DOSE.every(m => modes.has(m)), 'FAUX : les 5 modes de dose sont présents');
  ok(S6.C.TYPES_DELAI.every(t => delais.has(t)), 'FAUX : les 6 types de délai sont présents');
  const cases = Object.values(FAUX.arbres).reduce((a, x) => a.concat(Object.values(x.cases)), []);
  ok(cases.some(c => c.sorties.length === 3) && cases.some(c => c.t === 'action' && c.sorties.length === 2 && c.sorties.every(s => s.r === '')), 'FAUX : question à 3 sorties, action à 2 suites');
  ok(cases.some(c => c.arbres.length > 1) && cases.some(c => c.cases_cibles.length) && cases.some(c => c.sorties.some(s => FAUX.arbres[s.vers])), 'FAUX : renvoi multiple, renvoi vers une case précise, sortie vers un arbre entier');
  ok(cases.some(c => c.appel === 'direct') && cases.some(c => c.urgent) && cases.some(c => (c.mesures || []).length), 'FAUX : appel direct, urgence, mesures à saisir');
  const etats = new Set(FAUX.declencheurs.map(d => d.etat));
  ok(S6.C.ETATS_DECLENCHEUR.every(e => etats.has(e)), 'FAUX : déclencheurs actif, sans_seuil, sans_donnee et manuel');
  ok(comptes.lignes_dose_salarie > 0 && comptes.lignes_non_verifiees === 1 && comptes.lignes_a_completer === 1, 'FAUX : une ligne non vérifiée, une à compléter, des doses pour le salarié');
}

/* ---------- 2. sante6/demo.js = le FAUX, à l'identique ---------- */
{
  const texte = fs.readFileSync(path.join(RACINE, 'sante6', 'demo.js'), 'utf8');
  ok(texte === T.texteDemo(FAUX), 'demo.js est à jour (node outils/sante6_paquet.js --demo)');
  const D = require(path.join(RACINE, 'sante6', 'demo.js'));
  ok(JSON.stringify(D.DEMO_PAQUET) === JSON.stringify(FAUX), 'S6.DEMO_PAQUET identique au paquet FAUX');
  ok(!/\bfunction\s+\w+\s*\(|require\(|window\.|document\./.test(texte.replace(/typeof window !== 'undefined'[^\n]*/g, '')), 'demo.js : JS pur, sans DOM ni require');
}

/* ---------- 3. forme compacte : rien n'est perdu ---------- */
{
  const comp = P.compacter(FAUX), ent = P.completer(copie(comp)), entier = P.completer(copie(FAUX));
  ok(T.canon(ent) === T.canon(entier), 'completer(compacter(FAUX)) = completer(FAUX) (aucune valeur perdue)');
  ok(JSON.stringify(comp).length < JSON.stringify(FAUX).length * 0.85, 'la forme compacte est plus petite (' + JSON.stringify(comp).length + ' / ' + JSON.stringify(FAUX).length + ')');
  ok(T.canon(P.compacter(comp)) === T.canon(comp) && T.canon(P.completer(copie(entier))) === T.canon(entier) && T.canon(entier) === T.canon(FAUX), 'compacter et completer sont idempotents ; le FAUX a déjà la forme entière');
  ok(!('cartes' in comp.arbres['A-0'].cases['A-0/01']) && !('id' in comp.arbres['A-0'].cases['A-0/01']) && comp.arbres['A-0'].cases['A-0/01'].texte, 'case compacte : sans les valeurs par défaut, texte gardé');
  const l = ligneDe(comp, 'X-01#1');
  ok(!('ml_par_kg' in l) && l.dose_fixe === 1 && l.delai.lait.h === FAUX.cartes['X-01'].lignes[0].delai.lait.h, 'ligne compacte : chiffres absents retirés, chiffres présents gardés');
  ok(comp.arbres['A-0'].cases['A-0/S1'].n === undefined && P.completer(copie(comp)).arbres['A-0'].cases['A-0/S1'].n === null, 'numéro de case : « S1 » → null remis par completer');
}

/* ---------- 4. preparer : réglages QK, sans toucher au paquet reçu ---------- */
{
  const avant = JSON.stringify(FAUX);
  const base = P.preparer(FAUX, {});
  ok(JSON.stringify(FAUX) === avant, 'preparer ne modifie jamais le paquet reçu');
  ok(ligneDe(base, 'X-01#2').max_par_point_ml === null && base._prepare.qk['QK-02'] === 'B', 'sans réglage : la règle en vigueur (QK-02 = B)');
  const a = P.preparer(FAUX, {'sante.v6.qk02': 'A'});
  ok(ligneDe(a, 'X-01#2').max_par_point_ml === 5, 'QK-02 = A : 5 mL au plus par point sur la ligne visée');
  ok(ligneDe(P.preparer(a, {}), 'X-01#2').max_par_point_ml === null, 'retour à la règle en vigueur, même sur un paquet déjà préparé');
  ok(ligneDe(P.preparer(a, {'sante.v6.qk02': 'B'}), 'X-01#2').max_par_point_ml === null, 'QK-02 = B : valeur d\'origine');
  const z = P.preparer(FAUX, {'sante.v6.qk02': 'Z'});
  ok(ligneDe(z, 'X-01#2').max_par_point_ml === null && z._prepare.ignores.some(t => /inconnue/.test(t)), 'option inconnue : règle en vigueur gardée et notée');
  ok(base.arbres['A-0'].cases['A-0/01'].cartes && P.preparer(P.compacter(FAUX), {}).arbres['A-0'].cases['A-0/01'].photos.length === 0, 'preparer remet la forme entière d\'un paquet compact');
  const ix = P.index(base);
  ok(Object.keys(ix.cases).length === Object.values(FAUX.arbres).reduce((n, x) => n + Object.keys(x.cases).length, 0) && ix.carteDe['X-05#2'] === 'X-05' && ix.arbreDe['A-9.9/02'] === 'A-9.9', 'index : cases, lignes → carte, case → arbre');
  ok(!Object.keys(JSON.parse(JSON.stringify(base))).some(k => /^_/.test(k) && k !== '_avertissement'), 'index et trace non recopiés par JSON.stringify');
  /* option désignée par sa lettre (formulaire de Kevin) : code long, lettre A */
  const mini = copie(FAUX);
  mini.reglages[0].options = mini.reglages[0].options.map(o => Object.assign(o, {code: o.code === 'A' ? 'cinq_ml' : 'sans_limite', lettre: o.code}));
  mini.reglages[0].en_vigueur = 'sans_limite';
  ok(ligneDe(P.preparer(mini, {'sante.v6.qk02': 'a'}), 'X-01#2').max_par_point_ml === 5 && ligneDe(P.preparer(mini, {'sante.v6.qk02': 'cinq_ml'}), 'X-01#2').max_par_point_ml === 5, 'réglage par la lettre (a) ou par le code de l\'option');
  ok(P.cles(FAUX).indexOf('sante.v6.qk02') >= 0 && P.reglagesDe(FAUX, (c, d) => (c === 'sante.v6.qk02' ? 'A' : d))['sante.v6.qk02'] === 'A', 'cles / reglagesDe : la clé QK-02 est lue');
}

/* ---------- 5. filtre par rôle ---------- */
{
  const sal = P.filtrer(FAUX, 'salarie', {}), salE = P.completer(copie(sal)), txt = JSON.stringify(sal);
  ok(!sal.direction && !/"bandeaux"|"decision"|"note_direction"|"en_attente"/.test(txt), 'salarié : pas de bloc direction, ni bandeaux ni décisions');
  ok(!('titre' in sal.reglages[0]) && !('libelle' in sal.reglages[0].options[0]) && sal.reglages[0].options[0].effets, 'salarié : règles en attente réduites aux codes et effets');
  const r = ligneDe(salE, 'X-02#1');
  ok(!montreDose(r) && r.mode === 'texte' && r.texte_source === 'Réservé à Kevin ou Xavier.' && r.produit === 'P-903', 'geste réservé : le produit et « Réservé à Kevin ou Xavier. », pas la dose');
  ok(ligneDe(salE, 'X-05#5').texte_source === 'Réservé au vétérinaire.' && !montreDose(ligneDe(salE, 'X-05#5')), 'geste du vétérinaire : « Réservé au vétérinaire. », pas la dose');
  const nv = ligneDe(salE, 'X-05#3');
  ok(nv.a_completer && !montreDose(nv) && ['a_completer', 'sans_objet'].indexOf(nv.delai.lait.type) >= 0 && /appeler Kevin ou Xavier/.test(nv.texte_source), 'ligne non vérifiée : servie « à compléter » (délai « sans objet » gardé), consigne d\'appel, aucun chiffre');
  const iv = ligneDe(salE, 'X-05#4');
  ok(iv.voies.join() === 'IM,SC' && !/\bIV\b/.test(iv.voie_texte) && iv.dose_fixe === 20, 'voie « IV ou IM ou SC » : le salarié voit IM ou SC seulement, avec la dose');
  ok(ligneDe(salE, 'X-01#2').ml_par_kg === 0.025 && ligneDe(salE, 'X-05#2').ml_par_kg === 0.025, 'lignes du salarié formé vérifiées : dose gardée');
  ok(Object.values(salE.cartes).every(c => c.lignes.every(l => !montreDose(l) || (l.qui.indexOf('salarie_forme') >= 0 && l.verifie_pdf === true && !l.a_completer))), 'salarié : aucune dose réservée, non vérifiée ou à compléter');
  ok(!('cartes' in sal.arbres['A-0'].cases['A-0/01']) && salE.arbres['A-0'].cases['A-0/01'].cartes.length === 0, 'filtrer rend la forme compacte (prête à envoyer) ; completer la remet');
  const vis = P.completer(copie(P.filtrer(FAUX, 'salarie', {'sante.v6.dose_reservee_visible': 'oui'})));
  ok(ligneDe(vis, 'X-02#1').ml_par_kg === 0.1 && ligneDe(vis, 'X-05#3').a_completer, 'réglage dose_reservee_visible = oui : dose réservée montrée, ligne non vérifiée toujours masquée');
  const dir = P.completer(copie(P.filtrer(FAUX, 'direction', {})));
  ok(dir.direction && dir.direction.annexe_e.length && ligneDe(dir, 'X-02#1').ml_par_kg === 0.1 && dir.cartes['X-01'].bandeaux.length, 'direction : tout (bloc direction, doses réservées, bandeaux)');
  const sa = P.preparer(sal, {'sante.v6.qk02': 'A'});
  ok(ligneDe(sa, 'X-01#2').max_par_point_ml === 5 && !montreDose(ligneDe(sa, 'X-02#1')) && !sa._prepare.ignores.length, 'paquet salarié repréparé sur le téléphone : QK appliquée, lignes masquées intactes');
  ok(P.filtrer(null, 'salarie', {}) === null && P.preparer(null) === null, 'paquet absent : null, pas d\'erreur');
}

/* ---------- 6. produit retiré → remplaçant ---------- */
{
  const r1 = P.remplacant(FAUX, 'P-990');
  ok(r1 && r1.retire.id === 'P-990' && r1.par.id === 'P-902' && /retiré\. À la place : Produit B/.test(r1.texte), 'retiré par son id : remplaçant donné');
  ok(P.remplacant(FAUX, 'ancien produit z') && P.remplacant(FAUX, 'ancien produit z').par.id === 'P-902', 'retiré par son nom (casse et accents ignorés)');
  const r3 = P.remplacant(FAUX, 'ANCIEN Y');
  ok(r3 && r3.retire.id === 'P-991' && /à confirmer par Kevin/.test(r3.texte), 'nom Horizon d\'un retiré dont le remplaçant est lui-même retiré : « à confirmer par Kevin »');
  ok(P.remplacant(FAUX, 'P-902') === null && P.remplacant(FAUX, 'inconnu du tout') === null && P.remplacant(FAUX, '') === null, 'produit gardé ou inconnu : null');
}

/* ---------- 7. charger (téléphone) : sans IndexedDB dans Node, le serveur répond ---------- */
async function testsCharger() {
  P.courant = null; P._entree = null; P._prenom = null;
  const ctx = {utilisateur: {prenom: 'Matteo'}, reglage: (c, d) => (c === 'sante.v6.qk02' ? 'A' : d),
    api: (a, d) => Promise.resolve(a === 'sante.v6_paquet' ? {paquet: P.filtrer(FAUX, 'salarie', {}), version: 'FAUX-demo-1#s0', role: 'salarie'} : {})};
  const p = await P.charger(ctx);
  ok(p && p.arbres['A-0'].cases['A-0/01'].cartes && ligneDe(p, 'X-01#2').max_par_point_ml === 5 && !p.direction, 'charger : paquet reçu, forme entière, réglage QK du téléphone appliqué');
  let appels = 0;
  const ctx2 = Object.assign({}, ctx, {api: () => { appels++; return Promise.resolve({inchange: true, version: 'FAUX-demo-1#s0'}); }});
  const t0 = Date.now(), p2 = await P.charger(ctx2, {sansVerifier: true});
  ok(p2 && Date.now() - t0 < 200 && appels === 0, 'charger : déjà en mémoire → rendu tout de suite (moins de 0,2 s), sans appel');
  P.courant = null; P._entree = null; P._prenom = null;
  const hors = await P.charger({utilisateur: {prenom: 'Elise'}, api: () => Promise.reject(new Error('pas de réseau'))});
  ok(hors === null, 'charger : rien de gardé et pas de réseau → null (écran « il faut du réseau une première fois »)');
  const faux = await P.charger({utilisateur: {prenom: 'Elise'}, api: () => Promise.resolve({paquet: {format: 'autre'}})});
  ok(faux === null, 'charger : réponse au mauvais format refusée');
  ok(await P.effacer() === false && P.courant === null, 'effacer : mémoire vidée (pas d\'IndexedDB dans Node)');
}

/* ---------- 8. outils de l'outil de construction ---------- */
function testsOutil() {
  ok(T.sansPrix('À fournir : noms exacts, prix et photos d’ordonnances', '', null) === 'À fournir : noms exacts et photos d’ordonnances', 'sans prix : « prix » retiré d\'une énumération, la phrase reste');
  ok(T.sansPrix('flacon de 500 mL (facturé au mL)', '', null) === 'flacon de 500 mL' && T.sansPrix('Même famille, plus cher, interdit chez la vache.', '', null) === 'Même famille, interdit chez la vache.', 'sans prix : parenthèse et morceau de phrase retirés au plus près');
  ok(T.sansPrix('seulement s’il est moins cher', '', null) === '' && T.sansPrix('rien à voir', '', null) === 'rien à voir', 'sans prix : phrase entière retirée si besoin, texte sans prix inchangé');
  const noms = T.listeNoms({}, null);
  ok(noms.length >= 3 && T.chercherNoms('voir le ' + 'Docte' + 'ur Duval' + ' demain', noms).length === 1 && T.chercherNoms('le vétérinaire', noms).length === 0, 'noms interdits : liste de base toujours là, forme « docteur + nom » repérée');
  ok(T.chercherNoms(JSON.stringify(FAUX), noms).length === 0, 'aucun nom de vétérinaire dans le paquet FAUX');
  ok(!T.MOTS_PRIX.test(JSON.stringify(FAUX)), 'aucun mot de prix dans le paquet FAUX');
  const c1 = T.conditionsDe('vache NON gestante ; J1', []), c2 = T.conditionsDe('BHB de 1,2 à 2 ; vache hors robot', ['BHB de 2 à 2,4']);
  ok(c1.length === 1 && c1[0].fait === 'animal.gestante' && c1[0].valeur === false, 'condition « vache NON gestante » → animal.gestante = false');
  ok(c2.some(f => f.fait === 'etat.bhb' && f.op === '<' && f.valeur === 2) && c2.some(f => f.fait === 'animal.propylene_robot' && f.valeur === false), 'condition BHB « 1,2 à 2 » puis « 2 à 2,4 » : borne commune à la tranche suivante');
  ok(T.conditionsDe('vache gestante de 120 j et plus', [])[0].op === '>=' && T.conditionsDe('grade 2', []).length === 0, 'condition « gestante de 120 j et plus » → gestation_j >= 120 ; texte libre → pas de fait inventé');
  ok(T.statutOrdonnance('ordonnance reçue (20/12/2026)') === 'recue' && T.statutOrdonnance('protocole de soins 13/10') === 'protocole_de_soins' && T.statutOrdonnance('sans ordonnance (aliment)') === 'sans_objet' && T.statutOrdonnance('[À COMPLÉTER]') === 'a_photographier' && T.statutOrdonnance('vétérinaire') === 'sans_objet', 'statut d\'ordonnance lu dans le texte');
  ok(T.quiDe('salarié formé, sur avis du vétérinaire').join() === 'salarie_forme' && T.quiDe('le vétérinaire').join() === 'veterinaire' && T.quiDe('Kevin ou Xavier').join() === 'direction' && T.quiDe('sur décision du vétérinaire').join() === 'veterinaire', '« qui » lu dans le texte (avis du vétérinaire ≠ geste du vétérinaire)');
  /* décisions de Kevin (données) : ligne changée, trace gardée, aucune injection en veine par un salarié */
  const cartes = copie(FAUX.cartes), J = T.nouveauJournal();
  T.appliquerQuiKevin(cartes, [{date: '2026-12-20', regle_iv: {voie: 'IV', qui: 'Kevin ou Xavier', texte: 'FAUX : jamais en veine'},
    cartes: [{carte: 'X-02', qui: 'salarié formé', phrase: 'FAUX : phrase de Kevin', lignes: [{ligne: 'X-02#1', qui_pdf: 'Kevin ou Xavier', qui: 'salarié formé'}]},
      {carte: 'X-05', qui: 'salarié formé', phrase: 'FAUX', lignes: [{ligne: 'X-05#5', qui: 'salarié formé'}]}]}], J);
  const l1 = cartes['X-02'].lignes[0], l5 = cartes['X-05'].lignes.filter(l => l.id === 'X-05#5')[0];
  ok(l1.qui.join() === 'salarie_forme' && l1.qui_pdf === 'Kevin ou Xavier' && /décision de Kevin du 20\/12\/2026/.test(l1.qui_source) && cartes['X-02'].decision_kevin.texte === 'FAUX : phrase de Kevin', 'décision de Kevin : « qui » changé, trace (qui_pdf, qui_source, phrase) gardée');
  ok(l5.qui.join() === 'direction' && l5.qui_pourquoi === 'FAUX : jamais en veine' && !J.erreurs.length, 'règle « aucune injection en veine par un salarié » : la ligne en IV revient à Kevin ou Xavier');
  const J2 = T.nouveauJournal(); T.appliquerQuiKevin(copie(FAUX.cartes), [{date: '2026-12-20', cartes: [{carte: 'X-99', qui: 'x', lignes: []}]}], J2);
  ok(J2.erreurs.length === 1, 'décision sur une carte inconnue : erreur');
}

/* ---------- 9. vraies données (ARVORIK_V6_DIR) ---------- */
function lireXlsx(f) {
  /* lecture minimale d'un .xlsx (zip) : texte de chaque feuille */
  const b = fs.readFileSync(f), out = {};
  let i = 0;
  while (i < b.length - 30 && b.readUInt32LE(i) === 0x04034b50) {
    const meth = b.readUInt16LE(i + 8), taille = b.readUInt32LE(i + 18), ln = b.readUInt16LE(i + 26), lx = b.readUInt16LE(i + 28);
    const nom = b.slice(i + 30, i + 30 + ln).toString('utf8'), d = b.slice(i + 30 + ln + lx, i + 30 + ln + lx + taille);
    out[nom] = (meth === 8 ? zlib.inflateRawSync(d) : d).toString('utf8');
    i += 30 + ln + lx + taille;
  }
  return out;
}
function testsReels() {
  const DIR = process.env.ARVORIK_V6_DIR;
  const fichier = DIR && path.join(DIR, 'paquet', 'sante_v6_paquet.json');
  if (!fichier || !fs.existsSync(fichier)) { nSkip++; console.log('SAUTE vrai paquet (ARVORIK_V6_DIR absent ou paquet pas encore construit)'); return; }
  const brut = fs.readFileSync(fichier, 'utf8'), reel = P.completer(JSON.parse(brut));
  ok(Buffer.byteLength(brut, 'utf8') < T.TAILLE_MAX, 'vrai paquet : ' + Buffer.byteLength(brut, 'utf8') + ' octets (< 600 ko)');
  const J = T.nouveauJournal(), cpt = T.controler(reel, J, {reel: true, noms: T.listeNoms({donnees: path.join(DIR, 'donnees')}, null), regle_iv: true});
  ok(!J.erreurs.length, 'vrai paquet : tous les contrôles d\'intégrité passent' + (J.erreurs.length ? ' (' + J.erreurs.slice(0, 3).join(' ; ') + ')' : ''));
  ok(cpt.arbres_A === 56 && cpt.fiches_T === 24 && cpt.cases - cpt.cases_ajoutees === 863 && cpt.cartes === 50 && cpt.produits === 101 && cpt.gardes === 48 && cpt.retires === 53 && cpt.regles === 12,
    `vrai paquet : 56 arbres + 24 fiches, 863 cases du PDF (+${cpt.cases_ajoutees} ajoutée), 50 cartes, 101 produits (48 + 53), 12 règles`);
  ok(cpt.lignes_dose_salarie > 0 && cpt.lignes >= 119, `vrai paquet : ${cpt.lignes} lignes de dose (119 de la table + lignes ajoutées par décision), ${cpt.lignes_dose_salarie} montrées au salarié`);
  const sal = P.completer(copie(P.filtrer(reel, 'salarie', {}))), ts = JSON.stringify(sal);
  ok(!sal.direction && !(reel.direction.annexe_e || []).some(x => String(x.saisi_horizon || '').length > 25 && ts.indexOf(x.saisi_horizon) >= 0), 'vrai paquet salarié : ni bloc direction ni saisies de l\'annexe E');
  ok(Object.values(sal.cartes).every(c => c.lignes.every(l => !montreDose(l) || (l.qui.indexOf('salarie_forme') >= 0 && l.verifie_pdf && !l.a_completer))), 'vrai paquet salarié : aucune dose réservée, non vérifiée ou à compléter');
  ok(Object.values(reel.cartes).every(c => c.lignes.every(l => !montreDose(l) || String(l.texte_source || '').trim())), 'vrai paquet : aucune dose sans texte_source');
  ok(!T.MOTS_PRIX.test(brut) && !T.chercherNoms(brut, T.listeNoms({donnees: path.join(DIR, 'donnees')}, null)).length, 'vrai paquet : aucun mot de prix, aucun nom de vétérinaire');
  ok(reel.reglages.length === 10 && reel.reglages.every(q => q.options.every(o => { const r = {}; r[q.cle] = o.code; const p = P.preparer(reel, r); return !p._prepare.ignores.length; })), 'vrai paquet : chaque option des 10 QK se prépare sans casser une référence');
  ok(['M-07', 'M-08', 'M-09', 'M-10', 'M-11', 'PI-06', 'VE-08'].every(c => reel.cartes[c].lignes.every(l => l.a_completer)), 'mission : M-07 à M-11, PI-06, VE-08 sans dose');
  /* D-02 chez la vache gestante : sans dose (mission), sauf décision écrite de Kevin (20/12, 15 h 39 : « voir notice ») */
  ok(reel.cartes['D-02'].lignes.filter(l => (l.condition.si || []).some(f => f.fait === 'animal.gestation_j' && /^>/.test(f.op))).every(l => l.a_completer || (/d[ée]cision de Kevin/.test(l.source || '') && l.decision_kevin && l.source_dose === 'fiche produit')),
    'mission : D-02 chez la vache gestante sans dose, sauf décision écrite de Kevin (dose de la fiche produit)');
  /* décisions écrites de Kevin (fichiers de données hors dépôt : corrections_paquet_*.json, déclencheurs_T.json) : le paquet porte
     exactement ce qu'elles disent. Aucune dose ni aucun seuil de la ferme n'est écrit ici : tout est relu dans ARVORIK_V6_DIR. */
  const don = path.join(DIR, 'donnees');
  const corr = fs.readdirSync(don).filter(n => /^corrections_paquet_.*\.json$/.test(n)).map(n => JSON.parse(fs.readFileSync(path.join(don, n), 'utf8')));
  const lk = id => ligneDe(reel, id), kev = x => /d[ée]cision de Kevin/.test(String(x.source || '')) && x.decision_kevin;
  const T2P = {dose_fixe: 'dose_fixe', dose_ml_par_kg: 'ml_par_kg', max_par_point_ml: 'max_par_point_ml', nb_administrations: 'nb', intervalle_h: 'intervalle_h', choix: 'choix'};
  const ecarts = [];
  let nK = 0;
  corr.forEach(f => (f.lignes || []).filter(x => kev(x) && (x.ligne || x.nouvelle) && (x.table || x.champs)).forEach(x => {
    const id = x.nouvelle || x.ligne, l = lk(id); nK++;
    if (!l) { ecarts.push(id + ' absente'); return; }
    if (!/d[ée]cision de Kevin/.test(l.source || '')) ecarts.push(id + ' sans trace de la décision');
    const t = x.table || {}, c = x.champs || {};
    if (t.a_completer === false && l.a_completer) ecarts.push(id + ' encore à compléter');
    if (l.a_completer) return;                                     // ligne à compléter : aucun chiffre servi (vérifié plus haut)
    Object.keys(T2P).forEach(k => { if (k in t && t[k] !== (l[T2P[k]] === undefined ? null : l[T2P[k]])) ecarts.push(`${id} ${k} ${t[k]} ≠ ${l[T2P[k]]}`); });
    if (t.categorie && S6.outils.norm(t.categorie) !== l.categorie) ecarts.push(`${id} catégorie`);
    if (t.mode_dose && t.mode_dose !== l.mode) ecarts.push(`${id} mode`);
    ['lait', 'viande'].forEach(s => { const j = t['delai_' + s + '_j']; if (typeof j === 'number' && l.delai[s].h !== j * 24) ecarts.push(`${id} délai ${s}`); });
    ['poids_notice_min_kg', 'dose_texte', 'nb_max', 'ml_par_kg_max', 'duree_j_max', 'source_dose', 'plan_h'].forEach(k => { if (k in c && JSON.stringify(c[k]) !== JSON.stringify(l[k])) ecarts.push(`${id} ${k}`); });
    if ('poids_notice_min_kg' in c && !(l.mode === 'fixe' && l.dose_fixe > 0)) ecarts.push(`${id} poids_notice_min_kg sans dose fixe`);
  }));
  if (nK) ok(!ecarts.length, `décisions de Kevin : ${nK} lignes changées ou ajoutées, le paquet porte exactement la décision écrite` + (ecarts.length ? ' (' + ecarts.slice(0, 4).join(' ; ') + ')' : ''));
  else { nSkip++; console.log('SAUTE décisions de Kevin sur les lignes (aucune dans les fichiers de corrections)'); }
  /* délais : jamais sous la notice ; hors notice : au moins 1,5 fois la notice (notice 0 → au moins 1 j) ; toute ligne hors notice garde
     la notice du produit (le noyau en a besoin pour allonger les délais d'une dose fixe donnée à une vache plus légère) */
  const sous = [];
  Object.values(reel.cartes).forEach(c => c.lignes.forEach(l => ['lait', 'viande'].forEach(s => {
    const d = l.delai[s];
    if (d.type === 'notice' && d.notice_h !== null && d.h < d.notice_h) sous.push(l.id + ' ' + s);
    if (d.type === 'hors_notice' && (d.notice_h === null || d.h < (d.notice_h === 0 ? 24 : Math.ceil(1.5 * d.notice_h / 24 - 1e-9) * 24))) sous.push(l.id + ' ' + s + ' (hors notice)');
  })));
  ok(!sous.length, 'délais : jamais sous la notice, hors notice au moins 1,5 fois la notice (notice gardée sur la ligne)' + (sous.length ? ' : ' + sous.slice(0, 6).join(', ') : ''));
  /* règles en attente tranchées par Kevin (reglages_qk) : règle en vigueur, trace, hors des questions ouvertes ; les autres restent en attente */
  const dq = []; corr.forEach(f => (f.reglages_qk || []).filter(kev).forEach(x => dq.push(x)));
  if (dq.length) {
    const qk = id => reel.reglages.filter(q => q.id === id)[0];
    ok(dq.every(x => qk(x.id) && qk(x.id).en_vigueur === String(x.en_vigueur) && qk(x.id).decide && qk(x.id).options.some(o => o.code === qk(x.id).en_vigueur && o.effet === 'en_vigueur') && !reel.direction.questions.some(q => q.id === x.id)) &&
      reel.reglages.filter(q => !dq.some(x => x.id === q.id)).every(q => !q.decide && reel.direction.questions.some(y => y.id === q.id)),
      `${dq.length} QK tranchées par Kevin : règle en vigueur, trace, retirées des questions ouvertes ; les autres restent en attente`);
    /* une option « calculée » (ancienne règle gardée en réglage) se prépare et revient sur la règle en vigueur */
    const calc = []; reel.reglages.filter(q => q.decide).forEach(q => q.options.filter(o => o.effet === 'calcule').forEach(o => calc.push([q, o])));
    ok(calc.every(([q, o]) => { const r = {}; r[q.cle] = o.code; const a = P.preparer(reel, r), e = o.effets[0], cible = ligneDe(a, e.id), base = ligneDe(P.preparer(reel, {}), e.id);
      return Object.keys(e.champs).every(k => JSON.stringify(cible[k]) === JSON.stringify(e.champs[k])) && JSON.stringify(base) === JSON.stringify(ligneDe(P.preparer(a, {}), e.id)); }),
      `règles tranchées : l'ancienne règle reste un réglage possible (${calc.length} option(s) calculée(s))`);
  } else { nSkip++; console.log('SAUTE règles en attente tranchées (aucune décision dans les fichiers de corrections)'); }
  /* seuils des fiches T choisis par Kevin (declencheurs_T.json, seuil_kevin) */
  const fd = path.join(don, 'declencheurs_T.json'), sk = [], rep = [];
  if (fs.existsSync(fd)) JSON.parse(fs.readFileSync(fd, 'utf8')).fiches.forEach(f => {
    (f.declencheurs || []).forEach(x => { if (x.seuil_kevin) sk.push(x); });
    (f.seuils_manquants || []).forEach(x => { if (x.repondu) rep.push(x.question); });
  });
  if (sk.length) {
    const dk = id => reel.declencheurs.filter(d => d.id === id)[0], num = v => (typeof v === 'number' ? v : null);
    ok(sk.every(x => { const d = dk(x.id), k = x.seuil_kevin; if (!d || !/choix de Kevin/.test(d.origine_seuil || '')) return false;
      if (k.manuel) return d.etat === 'manuel' && d.orange === null && d.rouge === null;
      return d.orange === num(k.orange) && d.rouge === num(k.rouge) && d.fenetre_j === num(k.fenetre_j) && d.op === '>=' && d.etat === (x.donnee_disponible ? 'actif' : 'sans_donnee'); }) &&
      !reel.direction.questions.some(q => q.type === 'seuil_T' && rep.indexOf(q.question) >= 0),
      `${sk.length} seuils des fiches T choisis par Kevin : orange, rouge, fenêtre en jours (manuel : pas d'alerte automatique), retirés des questions`);
  } else { nSkip++; console.log('SAUTE seuils des fiches T de Kevin (aucun dans declencheurs_T.json)'); }
  /* décisions de Kevin du 20/12 (fichier de données qui_kevin_*.json) */
  const q = id => ligneDe(reel, id);
  if (q('M-02A#2') && q('M-02A#2').qui_source) {
    ok(q('M-02A#1').qui.indexOf('salarie_forme') < 0 && q('M-02A#2').qui.indexOf('salarie_forme') >= 0 && q('M-03#3').qui.indexOf('salarie_forme') >= 0, 'décision de Kevin : mammites par le salarié formé, jamais le Trisulmix en veine');
    ok(Object.values(reel.cartes).every(c => c.lignes.every(l => l.qui.indexOf('salarie_forme') < 0 || (l.voies_salarie || l.voies || [l.voie]).indexOf('IV') < 0)), 'décision de Kevin : aucune injection en veine ouverte au salarié');
    if (q('M-02A#9')) ok(q('M-02A#9').voie === 'IM' && q('M-02A#9').qui.indexOf('salarie_forme') >= 0 && /d[ée]cision de Kevin/.test(q('M-02A#9').source || '') &&
      q('M-02A#9').condition.si.some(f => f.fait === 'utilisateur.direction' && f.op === 'faux') && q('M-02A#1').qui.indexOf('salarie_forme') < 0,
      'réponse de Kevin : Trisulmix J1 en veine par Kevin ou Xavier, en IM par le salarié quand ils sont absents (ligne du salarié, trace)');
    if (q('V-01#2') && q('V-01#2').source) ok(q('V-01#2').choix === 1 && !q('V-01#2').a_completer && q('V-01#2').nb === 1 && q('V-01#3').choix === 2, 'réponse de Kevin : V-01 Ketink 1 jour en 1er choix, Metacam en 2e');
    ok(reel.direction.relecture[0].en_premier, 'relecture : les cartes changées par Kevin ou prises sur la fiche produit en tête');
  } else { nSkip++; console.log('SAUTE décisions de Kevin (pas de qui_kevin_*.json appliqué)'); }
  /* déclaration du 20/12 */
  const statuts = path.join(DIR, 'donnees', 'statuts_v6_maj.json');
  if (fs.existsSync(statuts)) {
    const J3 = T.nouveauJournal(), R = T.controlerStatuts(reel, JSON.parse(fs.readFileSync(statuts, 'utf8')), J3);
    ok(!J3.erreurs.length && R.verifies > 50 && R.ordonnances.every(o => o.ok) && R.qy.every(x => x.ok), `déclaration du 20/12 : ${R.verifies} champs retrouvés, ordonnances reçues, QY acceptées ou à compléter` + (J3.erreurs.length ? ' (' + J3.erreurs.slice(0, 2).join(' ; ') + ')' : ''));
  }
  /* S6.moteur (lot 1) s'il est livré */
  const fm = path.join(RACINE, 'sante6', 'moteur.js');
  if (fs.existsSync(fm)) {
    let err = null; try { require(fm); err = S6.moteur && S6.moteur.verifier ? S6.moteur.verifier(P.preparer(reel, {})) : null; } catch (e) { err = ['moteur : ' + e.message]; }
    if (err === null) { nSkip++; console.log('SAUTE S6.moteur.verifier (pas encore exposé)'); } else ok(!err.length, 'S6.moteur.verifier : aucune erreur sur le vrai paquet' + (err.length ? ' (' + err.slice(0, 3).join(' ; ') + ')' : ''));
  } else { nSkip++; console.log('SAUTE S6.moteur.verifier (sante6/moteur.js absent)'); }
  /* reconstruction depuis les sources : même résultat conforme */
  const sources = path.join(DIR, 'sources'), donnees = path.join(DIR, 'donnees');
  if (fs.existsSync(path.join(sources, 'encyclopedie_v6_logiciel.json'))) {
    const b = T.construire({sources, donnees}), J4 = b.J;
    T.controlerStatuts(b.paquet, b.statuts, J4);
    T.controler(b.paquet, J4, {reel: true, noms: T.listeNoms({donnees}, null), regle_iv: b.regle_iv});
    ok(!J4.erreurs.length, 'reconstruction depuis sources/ et donnees/ : conforme' + (J4.erreurs.length ? ' (' + J4.erreurs.slice(0, 3).join(' ; ') + ')' : '') + (J4.manques.length ? ' — attendu : ' + J4.manques.length + ' donnée(s) des lots 1 et 3' : ''));
    console.log('INFO version reconstruite : ' + b.paquet.version + ' (fichier : ' + reel.version + ')');
  }
  /* table des doses à relire */
  const x = path.join(DIR, 'livrables', 'table_des_doses_a_relire.xlsx');
  if (fs.existsSync(x)) {
    const z = lireXlsx(x), f2 = z['xl/worksheets/sheet2.xml'] || '', tout = Object.values(z).join(' ');
    const nLignes = (f2.match(/<row /g) || []).length - 1;
    ok(nLignes === cpt.lignes && /Relu par Kevin/.test(f2) && /Texte du PDF/.test(f2) && /Page du PDF/.test(f2) && /Qui le fait \(v6\)/.test(f2), 'table à relire : une ligne par dose, texte du PDF, page, « Relu par Kevin », qui (Kevin et v6)');
    const relu = []; f2.replace(/<c r="H(\d+)"[^>]*>([\s\S]*?)<\/c>/g, (m, r, c) => { if (Number(r) > 1) relu.push(c.replace(/<[^>]+>/g, '')); return m; });
    ok(relu.length === cpt.lignes && relu.every(v => v === ''), 'table à relire : colonne « Relu par Kevin » vide');
    ok(!T.MOTS_PRIX.test(tout.replace(/<[^>]+>/g, ' ')) && !T.chercherNoms(tout.replace(/<[^>]+>/g, ' '), T.listeNoms({donnees}, null)).length, 'table à relire : aucun prix, aucun nom de vétérinaire');
  } else { nSkip++; console.log('SAUTE table à relire (livrables/table_des_doses_a_relire.xlsx absent)'); }
}

testsOutil();
testsCharger().then(() => {
  try { testsReels(); } catch (e) { ok(false, 'vraies données : ' + (e && e.stack || e)); }
  console.log(`sante6_paquet_test : ${nOk} OK, ${nKo} ECHEC, ${nSkip} sauté`);
  process.exit(nKo ? 1 : 0);
}, e => { ok(false, 'charger : ' + (e && e.stack || e)); console.log(`sante6_paquet_test : ${nOk} OK, ${nKo} ECHEC`); process.exit(1); });
