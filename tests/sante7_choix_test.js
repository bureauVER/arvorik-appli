/* Santé v7 – S6.choix : un seul produit par besoin. Paquet INVENTÉ tests/donnees/sante7_paquet_FAUX.json (aucune donnée de la ferme).
   Les 4 défauts bloquants du choix : P2, P3, P6, A5 (P1 : délais, aussi dans sante7_doses_test.js). Usage : node tests/sante7_choix_test.js */
'use strict';
if (process.env.TZ !== 'Europe/Paris') {
  const r = require('child_process').spawnSync(process.execPath, [__filename].concat(process.argv.slice(2)),
    {stdio: 'inherit', env: Object.assign({}, process.env, {TZ: 'Europe/Paris'})});
  process.exit(r.status === null ? 1 : r.status);
}
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const RACINE = path.join(__dirname, '..');
const NOYAU = ['contrat', 'doses', 'controles', 'choix', 'paquet'];
const S6 = require(path.join(RACINE, 'sante6/contrat.js'));
NOYAU.slice(1).forEach(f => require(path.join(RACINE, 'sante6', f + '.js')));
const BRUT = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees/sante7_paquet_FAUX.json'), 'utf8'));
const STOCK = BRUT._stock; delete BRUT._stock;
const copie = o => JSON.parse(JSON.stringify(o));
const PAQ = S6.paquet.preparer(BRUT, {});

const SALARIE = {prenom: 'Matteo', role: 'salarie', direction: false};
const KEVIN = {prenom: 'Kevin', role: 'kevin', direction: true};
const VACHE = {numero: '9901', categorie: 'vache', poids_kg: 700, poids_source: 'pese', gestante: false, jours_lactation: 100};
const LEGERE = Object.assign({}, VACHE, {poids_kg: 450});
const PLEINE = Object.assign({}, VACHE, {gestante: true, gestation_j: 200});
const VEAU = {numero: '9902', categorie: 'veau', poids_kg: 60, poids_source: 'pese', age_j: 20};
const GENISSE = {numero: '9903', categorie: 'genisse', poids_kg: 400, poids_source: 'pese', gestante: false};
/* « pleine ? » déjà confirmé à l'écran (le robot ne débloque jamais seul), sauf pour un veau */
const gest = an => an.categorie !== 'veau' && typeof an.gestante === 'boolean' ? {'animal.gestante': an.gestante} : {};
function ctx(animal, qui, rep) {
  return {maintenant: '2027-01-03T08:00:00+01:00', animal: copie(animal || VACHE), etat: {}, en_cours: [], utilisateur: qui || SALARIE, reglages: {}, reponses_securite: Object.assign(gest(animal || VACHE), rep || {})};
}
function stock(modif) { const s = copie(STOCK); Object.keys(modif || {}).forEach(id => { if (modif[id] === null) delete s.produits[id]; else Object.assign(s.produits[id] || (s.produits[id] = {}), modif[id]); }); return s; }
const choisir = (code, c, st, o) => S6.choix.choisir(PAQ, code, c || ctx(), st === undefined ? STOCK : st, o);
const prescrire = (code, c, st, o) => S6.doses.prescrire(PAQ, code, c || ctx(), Object.assign({stock: st === undefined ? STOCK : st}, o || {}));
const besoin = (r, id) => r.besoins.filter(b => b.id === id)[0];
const ecarte = (b, n) => (b.ecartes.filter(e => e.choix.endsWith('/' + n))[0] || {}).code;
const alerte = (b, code) => b.alertes.filter(a => a.code === code)[0];
const donnees = P => P.lignes.filter(l => l.etat !== 'hors_condition').map(l => l.ligne);

/* ---------- ordre et stock ---------- */
{
  let r = choisir('Z-01'), ab = besoin(r, 'antibiotique'), ai = besoin(r, 'anti_inflammatoire');
  ok(ab.produit === 'P-902' && besoin(r, 'antibiotique').ecartes.length === 0, 'stock à finir : la péremption la plus proche passe devant le rang (B avant A)');
  ok(ecarte(ai, 1) === 'condition', 'plus de 500 kg : le choix « 500 kg au plus » est écarté par sa condition');
}
{
  /* D jamais avec B (règle d'association) : avec B retenu, l'anti-inflammatoire D est écarté, le suivant sort */
  const ai = besoin(choisir('Z-01'), 'anti_inflammatoire');
  ok(ai.produit === 'P-905' && ecarte(ai, 2) === 'regle' && /jamais avec B/.test(ai.ecartes.filter(e => e.code === 'regle')[0].raison), 'une règle d\'association écarte l\'anti-inflammatoire : ' + ai.produit);
}
const SANS_B = {'P-902': {stock: 0}};
{
  const r = choisir('Z-01', ctx(), stock(SANS_B)), ab = besoin(r, 'antibiotique'), ai = besoin(r, 'anti_inflammatoire');
  ok(ab.produit === 'P-901' && ecarte(ab, 2) === 'zero', 'zéro au stock → le suivant, tout seul');
  ok(ai.retenu === 'Z-01/anti_inflammatoire/2' && r.faits['etat.antibiotique_prevu'] === true, 'antibiotique prévu : fait calculé, jamais demandé');
  ok(ai.ecartes.length === 1 && ecarte(ai, 1) === 'condition' && ai.autres.length === 1 && ai.autres[0].choix.endsWith('/4'), 'salarié : jamais la veine dans les autres choix');
}
{
  const ab = besoin(choisir('Z-01', ctx(), stock({'P-902': {stock: null, perime_le: null}, 'P-901': null})), 'antibiotique');
  ok(ab.produit === 'P-902' && !!alerte(ab, 'jamais_compte') || ab.produit === 'P-901' && !!alerte(ab, 'jamais_compte'), 'jamais compté : proposé, « Vérifie qu\'il y en a »');
  const r0 = besoin(choisir('Z-01', ctx(), null), 'antibiotique');
  ok(r0.etat === 'retenu' && !!alerte(r0, 'jamais_compte'), 'STOCK jamais reçu : proposé avec la même alerte');
}
{
  const ab = besoin(choisir('Z-01', ctx(), stock({'P-902': {stock_perime: 3, perime_le: '2026-12-01'}})), 'antibiotique');
  ok(ab.produit === 'P-901' && ecarte(ab, 2) === 'perime', 'tout périmé → écarté');
  const vieux = besoin(choisir('Z-01', ctx(), stock({'P-902': {stock: 3, ouvert_le: '2026-12-01'}})), 'antibiotique');
  ok(vieux.produit === 'P-902' && (alerte(vieux, 'ouvert_vieux') || {}).niveau === 'orange', 'flacon ouvert trop vieux et un neuf : proposé, alerte orange');
  const sans = besoin(choisir('Z-01', ctx(), stock({'P-902': {stock: 0.5, ouvert_le: '2026-12-01'}})), 'antibiotique');
  ok(sans.produit === 'P-901' && ecarte(sans, 2) === 'ouvert_vieux', 'flacon ouvert trop vieux sans flacon neuf : écarté');
  const court = besoin(choisir('Z-01', ctx(), stock({'P-902': {stock: 0.2}})), 'antibiotique');
  ok(court.produit === 'P-902' && (alerte(court, 'cure_courte') || {}).niveau === 'orange', 'pas assez pour la cure : proposé, « en commander »');
  const inc = besoin(choisir('Z-01', ctx(), stock({'P-902': {stock: 2, contenance: null}}), {}), 'antibiotique');
  ok(inc.produit === 'P-902' && !alerte(inc, 'cure_courte'), 'contenance absente du stock, même unité : celle du paquet');
  const p2 = copie(BRUT); p2.produits['P-902'].stock.meme_unite = false;
  const inc2 = besoin(S6.choix.choisir(S6.paquet.preparer(p2, {}), 'Z-01', ctx(), stock({'P-902': {stock: 2, contenance: null}})), 'antibiotique');
  ok(!!alerte(inc2, 'cure_inconnue') && !alerte(inc2, 'cure_courte'), 'cure pas calculable : dit, rien d\'inventé');
  const passe = besoin(choisir('Z-01', ctx(), STOCK, {passe: [{produit: 'P-902', raison: 'pas_trouve'}]}), 'antibiotique');
  ok(passe.produit === 'P-901' && ecarte(passe, 2) === 'pas_trouve', '« pas trouvé » → le suivant');
  const f = besoin(choisir('Z-01', ctx(), STOCK, {force: {antibiotique: 'Z-01/antibiotique/3'}}), 'antibiotique');
  ok(f.produit === 'P-903', 'choix forcé : retenu s\'il passe les filtres');
  const fp = besoin(choisir('Z-01', ctx(), stock({'P-903': {stock_perime: 1}}), {force: {antibiotique: 'Z-01/antibiotique/3'}}), 'antibiotique');
  ok(fp.produit === 'P-902' && ecarte(fp, 3) === 'perime', 'choix forcé périmé : refusé');
}

/* ---------- P2 : une seule voie ---------- */
{
  const c = ctx(VACHE, KEVIN), st = stock(SANS_B), P = prescrire('Z-01', c, st), r = P.choix_v7, ai = besoin(r, 'anti_inflammatoire');
  ok(donnees(P).filter(id => /#[456]$/.test(id)).length === 1, 'P2 : direction, 700 kg, une seule ligne de ce produit');
  ok(ai.autres.some(a => a.choix.endsWith('/3')), 'P2 : la veine est dans les autres choix');
  const deux = copie(P); deux.lignes.forEach(l => { if (l.ligne === 'Z-01#6') l.etat = 'ok'; });
  const e = S6.choix.verifier(PAQ, 'Z-01', deux, c, st);
  ok(e.some(x => x.code === 'DEUX_CHOIX' && x.ligne === 'Z-01#6'), 'P2 : les deux validées → refusé (DEUX_CHOIX)');
  ok(!S6.choix.verifier(PAQ, 'Z-01', P, c, st).length, 'une prescription du noyau passe la vérification');
  const v = prescrire('Z-01', ctx(VACHE, KEVIN), st, {force: {anti_inflammatoire: 'Z-01/anti_inflammatoire/3'}});
  ok(donnees(v).indexOf('Z-01#6') >= 0 && donnees(v).indexOf('Z-01#5') < 0, 'P2 : la direction choisit la veine, le muscle sort');
  const s = prescrire('Z-01', ctx(VACHE, SALARIE), st, {force: {anti_inflammatoire: 'Z-01/anti_inflammatoire/3'}});
  ok(donnees(s).indexOf('Z-01#6') < 0 && donnees(s).indexOf('Z-01#5') >= 0, 'P2 : salarié, muscle seulement, même en forçant');
}

/* ---------- P3 : jamais d'anti-inflammatoire seul ---------- */
{
  const st = stock({'P-901': {stock: 0}, 'P-902': {stock: 0}, 'P-903': {stock: 0}});
  [SALARIE, KEVIN].forEach(q => {
    const P = prescrire('Z-01', ctx(VACHE, q), st), r = P.choix_v7, ai = besoin(r, 'anti_inflammatoire');
    ok(!donnees(P).length && ai.etat === 'appeler' && /pas d’antibiotique/.test(ai.appel.texte), 'P3 (' + q.prenom + ') : antibiotique à zéro → aucune ligne, v6 comprise, « appeler »');
    const V = S6.controles.evaluer(PAQ, P, ctx(VACHE, q));
    ok(!V.ok && V.bloquants.some(b => b.regle_id === 'V7_APPEL'), 'P3 (' + q.prenom + ') : on ne valide pas un soin vide');
  });
  ok(choisir('Z-01', ctx(), st).bloque.besoin === 'antibiotique' && choisir('Z-01', ctx(VACHE, KEVIN), st).bloque === null, 'bloque : pour le salarié');
  const P = prescrire('Z-01', ctx(), stock(SANS_B), {lignes: ['Z-01#5']});
  ok(!donnees(P).length, 'liste à la main sans l\'antibiotique : l\'anti-inflammatoire ne sort pas seul');
  const seul = prescrire('Z-01', ctx(), stock(SANS_B)); seul.lignes.forEach(l => { if (l.ligne === 'Z-01#1') l.etat = 'hors_condition'; });
  ok(S6.choix.verifier(PAQ, 'Z-01', seul, ctx(), STOCK).some(x => x.code === 'EXIGE'), 'vérification : anti-inflammatoire sans antibiotique → EXIGE');
  /* deux antibiotiques, même en oubliant choisir */
  ['Z-01', 'Z-05'].forEach(code => {
    const Q = S6.doses.prescrire(PAQ, code, ctx(VACHE, KEVIN, {'ligne.Z-05/antibiotique/2': 'Z-05#1'}), {});
    const chx = {}; donnees(Q).forEach(id => { const x = S6.choix.choixDeLigne(PAQ, id); if (x && x.besoin.id === 'antibiotique') chx[x.choix.id] = 1; });
    ok(Object.keys(chx).length === 1, code + ' : prescrire sans rien choisir ne donne qu\'un antibiotique');
  });
}

/* ---------- P6 : « très légère » est une question ---------- */
{
  let P = prescrire('Z-02'), r = P.choix_v7, q = r.questions[0];
  ok(q.fait === 'etat.mammite_tres_legere' && q.question === 'Lait peu modifié, quartier PAS gonflé, et vache qui mange et rumine bien ?' && !donnees(P).length && P.complet === false, 'P6 : posée avant toute dose');
  ok(S6.controles.questions(PAQ, P, ctx()).some(x => x.fait === q.fait && x.question === q.question), 'P6 : les contrôles la redemandent avec le même texte');
  P = prescrire('Z-02', ctx(VACHE, SALARIE, {'etat.mammite_tres_legere': true}));
  ok(donnees(P).join() === 'Z-02#2' && P.lignes.filter(l => l.ligne === 'Z-02#2')[0].dose_ml === 28, 'P6 : oui → la dose (28 mL inventés pour 700 kg)');
  [false, 'non'].forEach(v => {
    P = prescrire('Z-02', ctx(VACHE, SALARIE, {'etat.mammite_tres_legere': v}));
    ok(!donnees(P).length && P.choix_v7.besoins[0].etat === 'appeler', 'P6 : non (' + v + ') → aucune dose, pas même le choix v6, « appeler »');
  });
}

/* ---------- A5 : une ligne sans dose ne ferme pas la carte ---------- */
{
  let P = prescrire('Z-03');
  ok(donnees(P).join() === 'Z-03#1' && P.lignes[0].dose_ml === 25 && P.complet === true, 'A5 : vache vide, salarié → la dose sort');
  ok(S6.paquet.incomplete(PAQ.cartes['Z-03'], false) === '' && !S6.paquet.incomplete(PAQ.cartes['Z-03'], false, ['Z-03#1']) && !!S6.paquet.incomplete(PAQ.cartes['Z-03'], false, ['Z-03#2']), 'A5 : incomplète jugée sur les lignes retenues');
  P = prescrire('Z-03', ctx(PLEINE));
  ok(!donnees(P).length && P.choix_v7.besoins[0].etat === 'appeler' && P.choix_v7.sans_dose.length === 1, 'A5 : vache pleine → « appeler », la ligne sans dose est dite');
  ok(besoin(P.choix_v7, 'antibiotique').ecartes[0].code === 'condition', 'vache pleine : écarté par la condition');
}

/* ---------- « appeler » en premier, lignes au choix, suite, appeler avant, question seulement si possible, demande, hors besoin ---------- */
{
  let r = choisir('Z-05'), ab = besoin(r, 'antibiotique');
  ok(ecarte(ab, 1) === 'sans_dose' && ab.etat === 'question' && r.questions.some(q => q.fait === 'ligne.Z-05/antibiotique/2' && q.options.length === 2), '« appeler » en premier puis le choix avec dose ; lignes au choix → question');
  let P = prescrire('Z-05', ctx(VACHE, SALARIE, {'ligne.Z-05/antibiotique/2': 'Z-05#2'}));
  ok(donnees(P).indexOf('Z-05#2') >= 0 && donnees(P).indexOf('Z-05#1') < 0, 'une seule des lignes au choix');
  const deux = copie(P); deux.lignes.forEach(l => { if (l.ligne === 'Z-05#1') l.etat = 'ok'; });
  ok(S6.choix.verifier(PAQ, 'Z-05', deux, ctx(), STOCK).some(x => x.code === 'PLUSIEURS_LIGNES'), 'vérification : les deux lignes au choix → PLUSIEURS_LIGNES');
  const st = stock({'P-902': {stock: 0}});
  r = choisir('Z-05', ctx(), st); ab = besoin(r, 'antibiotique');
  ok(ab.etat === 'appeler_avant' && ab.retenu === 'Z-05/antibiotique/3' && !ab.lignes.length && r.bloque && /appeler avant/.test(ab.appel.texte), 'appeler avant : salarié, aucune ligne');
  ok(donnees(prescrire('Z-05', ctx(), st)).join() === 'Z-05#0', 'le prélèvement (hors besoin) reste faisable malgré le blocage');
  P = prescrire('Z-05', ctx(VACHE, KEVIN), st);
  ok(donnees(P).indexOf('Z-05#3') >= 0 && donnees(P).indexOf('Z-05#4') >= 0, 'suite J1 puis J2-J3 : les deux lignes');
  ok(S6.choix.verifier(PAQ, 'Z-05', P, ctx(VACHE, SALARIE), STOCK).some(x => x.code === 'APPELER_AVANT'), 'vérification : APPELER_AVANT');
  ok(donnees(prescrire('Z-05', ctx(VACHE, SALARIE, {'etat.direction_absente': true}), st)).indexOf('Z-05#3') >= 0, 'direction absente : le salarié continue');
  const rep = {'ligne.Z-05/antibiotique/2': 'Z-05#1'};
  r = choisir('Z-05', ctx(VACHE, SALARIE, rep));
  ok(besoin(r, 'intramammaire').etat === 'question' && r.questions.some(q => q.question === 'FAUX : le 1er traitement était celui-là ?'), 'question du choix : le texte du paquet');
  r = choisir('Z-05', ctx(VACHE, SALARIE, rep), stock({'P-906': {stock: 0}, 'P-907': {stock: 5}}));
  ok(r.questions.some(q => q.fait === 'etat.premier_traitement_ubrolexin' && q.choix.endsWith('/2')), 'question posée pour le choix encore possible seulement');
  r = choisir('Z-05', ctx(VACHE, SALARIE, rep), stock({'P-906': {stock: 0}, 'P-907': {stock: 0}}));
  ok(!r.questions.some(q => q.fait === 'etat.premier_traitement_ubrolexin') && besoin(r, 'intramammaire').etat === 'appeler' && !r.bloque, 'aucun choix possible : pas de question, « appeler », le reste n\'est pas bloqué');
  ok(besoin(r, 'drench').etat === 'question', 'demande du besoin : question');
  ok(besoin(choisir('Z-05', ctx(VACHE, SALARIE, {'etat.mange_peu': false})), 'drench').etat === 'sans', 'demande : non → sans');
  const d = besoin(choisir('Z-05', ctx(VACHE, SALARIE, Object.assign({'etat.mange_peu': true}, rep))), 'drench');
  ok(d.etat === 'retenu' && !d.alertes.some(a => a.code === 'jamais_compte'), 'supposé présent : pas d\'alerte « vérifie »');
}

/* ---------- veau et génisse : jamais « pleine ? » pour un veau, jamais « vêlée depuis ? » ---------- */
[VEAU, GENISSE].forEach(an => {
  const P = prescrire('Z-06', ctx(an)), V = S6.controles.evaluer(PAQ, P, ctx(an)), f = V.a_demander.concat(P.choix_v7.a_demander);
  ok(donnees(P).length === 2 && f.indexOf('animal.jours_lactation') < 0 && (an !== VEAU || f.indexOf('animal.gestante') < 0), an.categorie + ' : deux lignes, aucune question évidente (' + f.join(',') + ')');
});
{
  const c = ctx(VEAU, SALARIE, {'animal.jours_lactation': 1}), a = S6.outils.contexteSur(c);
  ok(a.reponses_securite['animal.jours_lactation'] === 1 && a.reponses_securite['animal.gestante'] === false && JSON.stringify(S6.outils.contexteSur(a)) === JSON.stringify(a) && c.reponses_securite['animal.gestante'] === undefined,
    'contexteSur : n\'écrase rien, sans effet la 2e fois, ne touche pas l\'original');
}
{
  const vieux = Object.assign({}, VACHE, {poids_source: 'horizon', poids_date: '2026-06-01', poids_kg: 450});
  const r = choisir('Z-01', ctx(vieux), stock(SANS_B));
  ok(r.questions.some(q => q.fait === 'animal.poids_kg') && !besoin(r, 'anti_inflammatoire').lignes.length, 'poids Horizon trop vieux : il ne décide d\'aucun produit, il est redemandé');
}

/* ---------- partout : jamais deux produits pour un besoin ---------- */
{
  const ids = Object.keys(BRUT.produits);
  const stocks = [null, {produits: {}}, {produits: Object.fromEntries(ids.map(i => [i, {stock: 0}]))}, STOCK,
    {produits: Object.fromEntries(ids.filter((x, i) => i % 2).map(i => [i, {stock: 0}]))}];
  let n = 0; const ko = [];
  Object.keys(PAQ.cartes).forEach(code => [VACHE, PLEINE, GENISSE, VEAU].forEach(an => [SALARIE, KEVIN].forEach(q => stocks.forEach((st, is) => {
    let rep = {};
    for (let tour = 0; tour < 10; tour++) {
      const c = ctx(an, q, rep), P = prescrire(code, c, st), r = P.choix_v7; n++;
      const parBesoin = {};
      donnees(P).forEach(id => { const x = S6.choix.choixDeLigne(PAQ, id); if (x) (parBesoin[x.besoin.id] = parBesoin[x.besoin.id] || {})[x.choix.id] = 1; });
      const deux = Object.keys(parBesoin).some(k => Object.keys(parBesoin[k]).length > 1);
      const seul = !!parBesoin.anti_inflammatoire && PAQ.cartes[code].besoins.some(b => b.exige) && !parBesoin.antibiotique;
      const err = S6.choix.verifier(PAQ, code, P, c, st).filter(e => e.code !== 'APPELER_AVANT');
      if (deux || seul || err.length) ko.push(code + ' ' + an.categorie + ' ' + q.prenom + ' stock' + is + ' ' + JSON.stringify(err));
      const x = r.questions[0]; if (!x) break;
      rep = Object.assign({}, rep, {[x.fait]: x.type === 'nombre' ? (x.fait === 'animal.poids_kg' ? 700 : 100) : x.type === 'choix' ? x.options[tour % x.options.length].v : tour % 2 === 0});
    }
  }))));
  ok(!ko.length, n + ' cas (cartes × animaux × personnes × stocks) : un seul produit par besoin, jamais seul, rien d\'interdit' + (ko.length ? ' : ' + ko.slice(0, 3).join(' / ') : ''));
}

/* ---------- paquet du salarié, formats ---------- */
{
  const p = copie(BRUT), l = p.cartes['Z-01'].lignes[0];
  Object.assign(l, {note_dose: 'SECRET', mention: 'SECRET', exception_s03: 'SECRET', source_lien: 'SECRET', source_lu_le: 'SECRET', cas_douteux: 'SECRET'});
  p.cartes['Z-01'].v7 = 'SECRET'; p.produits['P-901'].ouverte_par = 'SECRET';
  p.cartes['Z-01'].texte.dose_et_consigne = 'FAUX signes. Voir la ligne du produit choisi.';
  const f = S6.paquet.filtrer(p, 'salarie', {}), t = JSON.stringify(f);
  ok(!/SECRET|FAUX note interne|ordonnance_statut|note_direction/.test(t), 'salarié : aucune note interne dans le paquet filtré');
  ok(f.cartes['Z-01'].besoins.length === 2 && f.produits['P-901'].conservation && f.produits['P-901'].stock && /Voir la ligne du produit choisi/.test(f.cartes['Z-01'].texte.dose_et_consigne), 'salarié : besoins, conservation, stock et signes « appeler » gardés');
  ok(S6.paquet.FILTRE === 5, 'filtre 5 : les téléphones redemandent le paquet');
  const Q = S6.doses.prescrire(S6.paquet.preparer(f, {}), 'Z-01', ctx(), {stock: stock(SANS_B)}), R = prescrire('Z-01', ctx(), stock(SANS_B));
  ok(donnees(Q).join() === donnees(R).join(), 'salarié : même choix avec le paquet filtré (téléphone) et entier (serveur)');
  ok(S6.C.FORMATS_PAQUET.length === 2 && S6.C.STATUTS_ORDONNANCE.indexOf('declaree') >= 0 && S6.C.ACTIONS.VELAGE === 'sante.v6_velage' && S6.C.ONGLETS.DATES_PRODUITS === 'Pharmacie_dates', 'contrat : formats, actions, onglet');
  ok(S6.choix.choisir(PAQ, 'Z-99', ctx(), null).v7 === false, 'carte inconnue : v7 false');
}
/* format 1 : mêmes résultats qu'avant (anciens fichiers lus dans git au commit de départ) */
{
  const F1 = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees/sante6_paquet_FAUX.json'), 'utf8'));
  let avant = null;
  try {
    const bac = vm.createContext({});
    ['contrat', 'doses', 'controles', 'paquet'].forEach(f => vm.runInContext(cp.execFileSync('git', ['show', 'b1000f0:sante6/' + f + '.js'], {cwd: RACINE, stdio: ['ignore', 'pipe', 'ignore']}).toString(), bac));
    avant = (code, c) => vm.runInContext('(function(){var p=S6.paquet.preparer(' + JSON.stringify(F1) + ',{}),c=' + JSON.stringify(c) + ',P=S6.doses.prescrire(p,' + JSON.stringify(code) + ',c,{});return JSON.stringify([P,S6.controles.evaluer(p,P,c),S6.paquet.filtrer(p,"salarie",{})])})()', bac);
  } catch (e) { console.log('SAUTE comparaison : commit de départ absent'); }
  if (avant) {
    const p = S6.paquet.preparer(F1, {}); let n = 0; const diff = [];
    Object.keys(F1.cartes).forEach(code => [VACHE, PLEINE].forEach(an => [SALARIE, KEVIN].forEach(q => {
      const c = ctx(an, q), P = S6.doses.prescrire(p, code, c, {}); n++;
      if (JSON.stringify([P, S6.controles.evaluer(p, P, c), S6.paquet.filtrer(p, 'salarie', {})]) !== avant(code, c)) diff.push(code + ' ' + an.gestante + ' ' + q.prenom);
    })));
    ok(!diff.length, 'format 1 : ' + n + ' calculs identiques à avant' + (diff.length ? ' : ' + diff.slice(0, 4).join(', ') : ''));
  }
}
console.log('sante7_choix_test : ' + nOk + ' OK, ' + nKo + ' ECHEC');
process.exit(nKo ? 1 : 0);
