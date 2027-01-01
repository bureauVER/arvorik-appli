/* v0.7.0 – Un texte reçu reste un texte dans la feuille, une valeur reste une valeur. Vrais fichiers .gs, faux Google, données INVENTÉES.
   1. Relecture du code : chaque écriture des fichiers apps-script/*.gs passe par celluleApi_ / caseApi_, ou figure dans la liste ci-dessous.
   2. Un jeu d'actions normales (toutes les pages de l'appli) écrit exactement les mêmes cases avec et sans la protection.
   3. Les mêmes actions, puis TOUTES les actions de l'API, avec un texte piégé dans chaque champ (texte, liste, objet, nom de champ, après un
      séparateur) : aucune case d'aucune feuille ne commence par un signe sans apostrophe. Fait deux fois : l'appli entière, puis sans la
      protection de l'entrée (textesRecusApi_) : chaque écriture se protège toute seule.
   4 à 9. Journal, tables, caractères invisibles, lignes piégées déjà dans la feuille, chiffres des photos.
   Usage : node tests/formule_gs_test.js (environ une minute)   (DETAIL=1 : cases atteintes, actions normales refusées) */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm');
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const DOSSIER = path.join(F.RACINE, 'apps-script'), FICHIERS = fs.readdirSync(DOSSIER).filter(f => /\.gs$/.test(f)).sort();
const SOURCES = Object.fromEntries(FICHIERS.map(f => [f, fs.readFileSync(path.join(DOSSIER, f), 'utf8')]));

/* ---------- 1. chaque écriture du code ---------- */
/* écritures sans texte reçu : en-têtes, valeurs fixes, nombres, « oui / non », textes qui ont déjà leur apostrophe */
const PERMIS = {
  'Api.gs': ['setValue(Number(net))', 'setValue(true)', 'setValue(bouses)', '"Porcherie (heures restantes)"])).appendRow(ligne)', 'setValues([entetes])', 'setValue(champs.actif ? "oui" : "non")',
    'setValue(voit === true ? "oui"', 'setValue("Visible dès")', 'ligne.push(visibleDes); ongletMessagesApi_().appendRow(ligne)', 'MESSAGES_ENTETES).appendRow(ligne)', 'setValues([JOURNAL_ENTETES])',
    'appendRow([mois, f.getId(), lignes.length, new Date()])'],
  'Assistant.gs': ['setValue("annulée")', 'setValues([ent])'], 'Commande.gs': ['setValues([manque])'], 'Gnr.gs': ['setValues(l)', 'setValue(k)'], 'Images.gs': ['setValue(h)'], 'Melangeuse.gs': ['setValues([manque])'], 'Prepa.gs': ['setValues([manque])', 'r.map(prepa_case_)'],
  'Pharmacie.gs': ['setValues([entetes.slice(n)])', 'setValues([["reçue", "\'" + c.commandee, "\'" + pharmaAujourdhui_()]])'], 'Refus.gs': ['setValue("\'" + Utilities.formatDate', 'setValues([manque])'],
  /* refonte, jugées une par une. En-têtes fixes du fichier : « setValues([manque]) ». Texte libre : protégé, prouvé au § 10 */
  'Aliments.gs': ['setValues([manque])'],   // en-têtes fixes (les lignes passent par caseApi_)
  'RationRef.gs': ['setValues([manque])',   // en-têtes fixes
    'return cellule(o[e] === undefined ? "" : o[e]);'],   // cellule = caseApi_ : nom d'aliment, motif, auteur (§ 10)
  'Auge.gs': ['setValues([manque])',   // en-têtes fixes
    'setValue("\'" + augev_jour_(m, tz)',   // date et heure du serveur, déjà avec apostrophe
    'setValue(augev_case_(u.prenom))',   // augev_case_ = caseApi_ (§ 10)
    'appendRow(rows[0])', 'setValues(rows)',   // lignes de augev_ligne_ / conversion : textes par augev_case_, le reste listes fermées et nombres (§ 10)
    'setValue(kg)'],   // nombre calculé (augev_calcul_)
  'Effectifs.gs': ['setValues([manque])'],   // en-têtes fixes (les lignes passent par casesApi_)
  'Sante.gs': ['setValues([entetes.slice(n)])'], 'SanteAttention.gs': ['appendRow(ATTENTION_ENTETES)'], 'Stocks.gs': ['setValues([entetes])'], 'Veaux.gs': ['setValues([manque])']
};
let vues = 0; const nues = [];
FICHIERS.forEach(f => {
  const s = SOURCES[f], re = /\.(appendRow|setValues?|setFormulas?\w*|setRichTextValues?)\(/g; let m;
  while ((m = re.exec(s))) {
    const debut = s.lastIndexOf('\n', m.index) + 1; if (/^\s*(\/\/|\/?\*)/.test(s.slice(debut, m.index))) continue;
    vues++;
    let i = m.index + m[0].length, n = 1, q = '';   // jusqu'à la parenthèse fermante (les textes entre guillemets sont sautés)
    for (; n && i < s.length; i++) { const c = s[i]; if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (c === '"') q = c; else if (c === '(') n++; else if (c === ')') n--; }
    const appel = s.slice(m.index, i), autour = s.slice(debut, i);
    if (!/\b(celluleApi_|casesApi_|caseApi_)\b/.test(appel) && !(PERMIS[f] || []).some(x => autour.includes(x))) nues.push(f + ':' + (s.slice(0, m.index).split('\n').length) + ' ' + appel.slice(0, 80));
  }
});
ok(vues > 110 && !nues.length, `${vues} écritures relues dans ${FICHIERS.length} fichiers : toutes protégées ou sans texte reçu` + (nues.length ? ' : ' + nues.join(' | ') : ''));

/* ---------- le monde ---------- */
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', X = 'CLEXAVIER00000000001';
const T0 = new Date('2026-12-24T09:00:00').getTime(), p2 = x => String(x).padStart(2, '0');
const isoJ = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => { const d = new Date(T0); d.setDate(d.getDate() + k); return isoJ(d); };
const PHOTO = {base64: 'aGVsbG8=', type: 'image/jpeg'}, PHOTO_LUE = {base64: 'UklGR' + 'A'.repeat(203), type: 'image/webp'};   // 2e : assez grande pour partir au 2e lecteur
const ALIMENTS_CMD = [{cle: 'A902', code: 'A902', aliment: 'Ensilage de maïs', kg: 2500, ms: 35}, {cle: 'A901', code: 'A901', aliment: 'Paille', kg: 100, ms: 88}];
const nombreSigne = v => /^\s*[+-]\s*[\d\s]*[.,]?\d*\s*$/.test(v) && /\d/.test(v);
/* tout ce qui ne se voit pas : blancs, contrôle (Cc), format (Cf), lettres vides, étiquettes ; liste du test, écrite à part de celle d'Api.gs */
const INVISIBLES = [[0, 0x20], [0x7f, 0xa0], [0xad, 0xad], [0x61c, 0x61c], [0x115f, 0x1160], [0x180e, 0x180e], [0x200b, 0x200f], [0x2028, 0x202f], [0x2060, 0x206f], [0x3164, 0x3164], [0xfeff, 0xfeff], [0xffa0, 0xffa0], [0xfff9, 0xfffb], [0xe0001, 0xe007f],
  /* accents seuls, sélecteurs de variante, braille vide, usage privé, demi-caractères isolés, FFFE */
  [0x300, 0x36f], [0x180b, 0x180d], [0x2800, 0x2800], [0xfe00, 0xfe0f], [0xe000, 0xe003], [0xd800, 0xd803], [0xdffc, 0xdfff], [0xfffe, 0xfffe], [0xe0100, 0xe01ef]]
  .flatMap(([a, b]) => Array.from({length: b - a + 1}, (_, i) => a + i));
const INV = new Set(INVISIBLES.map(c => String.fromCodePoint(c))), sansBlancs = v => { const l = [...v.slice(0, 40)]; while (l.length && INV.has(l[0])) l.shift(); return l.join(''); };
const danger = v => /^[=+\-@]/.test(sansBlancs(v)) && !nombreSigne(v);
/* faux Sheets qui fait comme Google : l'apostrophe de tête n'est pas gardée dans la valeur ; une case qui commence par un signe sans elle est notée.
   La marque invisible de l'entrée compte comme un blanc (plus sévère que Google) */
function commeGoogle(sh, etat) {
  const poser = (v, j) => {
    if (typeof v !== 'string') return v;
    if (/ZZ1/.test(v)) etat.atteintes[sh.nom + ' / ' + j] = 1;
    if (v[0] === "'") return v.slice(1);
    if (danger(v)) etat.dangers.push(sh.nom + ' / colonne ' + (j + 1) + ' : ' + JSON.stringify(v.slice(0, 40)));
    return v;
  };
  const ajout = sh.appendRow, plage = sh.getRange;
  sh.appendRow = r => { etat.ecrits.push([sh.nom, r]); return ajout(r.map(poser)); };
  sh.getRange = (r, c, a, b) => { const g = plage(r, c, a, b), sv = g.setValues; g.setValues = v => { etat.ecrits.push([sh.nom, r, c, v]); return sv(v.map(l => l.map((x, j) => poser(x, c - 1 + j)))); }; return g; };
  return sh;
}
const PLANS = {};
function monde() {
  const g = F.creer(), G = g.G, etat = {dangers: [], ecrits: [], atteintes: {}, horloge: T0, id: 0, claude: null};
  const V = vm.runInContext('Date', G);   // même heure et mêmes identifiants à chaque monde : les feuilles se comparent
  const D = function (...a) { return a.length ? new V(...a) : new V(etat.horloge); }; D.prototype = V.prototype; D.now = () => etat.horloge; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
  G.Utilities.getUuid = () => { const h = p2((++etat.id).toString(16)).padStart(12, '0'); return h.slice(0, 8) + '-' + h.slice(8) + '-4000-8000-' + h; };
  const ss = G.SpreadsheetApp.getActive(), neuf = ss.insertSheet; ss.insertSheet = n => commeGoogle(neuf(n), etat);
  g.charger(FICHIERS.map(f => 'apps-script/' + f));
  /* le planning des mélangeuses (calcul pur, long) n'est refait que si ses données changent */
  const planifier = G.mel_planifier_; G.mel_planifier_ = o => { const c = JSON.stringify(o); if (!(c in PLANS)) PLANS[c] = JSON.stringify(planifier(o)); return JSON.parse(PLANS[c]); };
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'salarie', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Léa', mail: 'lea@ferme-test.invalid'}, {prenom: 'Xavier'}]);
  const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
  regler('acces.semaine_test', 'non'); regler('sante.v6.ouvert_pour', 'tous'); regler('equipe.responsables', 'Xavier');
  /* feuille mélangeuse, paquet santé et liste des vaches inventés */
  const fm = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = fm.getId();
  const o = require('./alim_feuille_fictive')();
  Object.keys(o).forEach(n => { const sh = commeGoogle(fm.insertSheet(n), etat); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
  const lire = t => ({getDataAsString: () => t}), id0 = G.DriveApp.getFileById;
  const paquet = fs.readFileSync(path.join(__dirname, 'donnees/sante6_paquet_FAUX.json'), 'utf8');
  G.DriveApp.getFileById = id => id === 'PAQUET' ? {getBlob: () => lire(paquet), getLastUpdated: () => new Date(1000)} : id0(id);
  g.props.SANTE6_PAQUET_FICHIER = 'PAQUET'; g.props.SANTE_LISTE_FICHIER = 'LISTE';
  g.drive.fichiers.LISTE = lire(JSON.stringify({genere_le: new Date(T0).toISOString(), passage: '05:00', vaches: ['9901', '9902'].map(numero => ({numero, nom: '', lactation: 3, jours_lactation: 40, robot: 'R1',
    niveau_attention: 20, categorie: 'vache', criteres: [], pourquoi: ['lait −15 %'], v6: {poids_kg: 700, poids_date: J(-3), gestante: false, au_robot: false, tarie: false}}))}));
  /* faux Claude : la lecture de la note recopie le texte (piégé ou non) */
  g.props.ANTHROPIC_API_KEY = 'FAUSSE';
  G.UrlFetchApp = {fetch: () => ({getResponseCode: () => 200, getContentText: () => JSON.stringify({stop_reason: 'end_turn', usage: {input_tokens: 8, output_tokens: 2},
    content: [{type: 'text', text: JSON.stringify(etat.claude || {categorie: 'a_surveiller', texte_propre: 'Grumeaux, à surveiller.', date_depart: null, actions: []})}]})})};
  return Object.assign(g, {etat});
}
/* prescription faite comme sur le téléphone, avec le noyau du serveur */
function fiche(g) {
  const S6 = g.G.S6, P = S6.paquet.preparer(g.appel(K, 'sante.v6_paquet', {}).paquet, {}), an = JSON.parse(JSON.stringify(g.appel(K, 'sante.v6_animal', {numero: '9901'}))), t = '2026-12-24T09:00:00+01:00';
  const ctx = {animal: an.animal, etat: {}, en_cours: an.en_cours, maintenant: t, utilisateur: {prenom: 'Kevin', role: 'kevin', direction: true, forme: {injection: true, intramammaire: true, voie_orale: true}}, reglages: {}, reponses_securite: {}};
  const presc = JSON.parse(JSON.stringify(S6.doses.prescrire(P, 'X-01', ctx, {debut: t, quartiers: ['AVG']}))); let v;
  for (let i = 0; i < 6; i++) { v = JSON.parse(JSON.stringify(S6.controles.evaluer(P, presc, ctx))); const q = (v.a_demander || []).map(x => x.fait || x).filter(k => !(k in ctx.reponses_securite)); if (!q.length) break; q.forEach(k => { ctx.reponses_securite[k] = false; }); }
  return {id: 's_t1', diagnostic: 'd_t1', animal: an.animal, carte: 'X-01', paquet: P.version, prescription: presc, verdict: v, reponses_securite: ctx.reponses_securite, valide_le: t, valide_par: 'Kevin', appel: null, hors_reseau: false, fuseau_min: 60};
}
const derniere = (g, onglet, c) => String(((g.feuilles[onglet] || {d: [[]]}).d.slice(-1)[0] || [])[c] || '');
/* actions normales, dans l'ordre : [qui, action, données ou fonction(g)] ; elles remplissent la base les unes après les autres */
const NORMALES = [
  [L, 'question6h', {bouses: 'normales', auge: '2 h', restes: 'un peu', refus: '3 %', remarque: 'rien à dire'}], [K, 'validation', {decision: 'Validée', proposition: 'plus de maïs', commentaire: 'bien'}],
  [L, 'tache', {id: 'bottes', remarque: '2 bottes de foin'}],
  [K, 'socle.reglage_ecrire', {cle: 'test.decalage', valeur: '-5', module: 'test'}], [K, 'socle.reglage_ecrire', {cle: 'test.texte', valeur: 'matin', module: 'test'}],
  [K, 'socle.personne_ecrire', {prenom: 'Nina', role: 'salarie', mail: 'nina@ferme-test.invalid', nouveau: true}], [K, 'socle.droit_ecrire', {prenom: 'Léa', module: 'gnr', voit: true}],
  [L, 'messages.envoyer', {a: 'Kevin', texte: 'Le silo 3 est vide', lien: 'stocks', module: 'stocks'}], [K, 'messages.lu', g => ({id: derniere(g, 'Messages', 0)})], [K, 'messages.chauffeur', {prenom: 'Léa'}],
  [L, 'photos.enregistrer', {module: 'gnr', cle: 'heures', ref: '6R1', photo: PHOTO, exemple: 'net', chiffreLu: 1762.7, chiffreRetenu: '1762,8'}], [L, 'photos.enregistrer', {module: 'gnr', cle: 'heures', raison: 'appareil en panne'}],
  [L, 'socle.alerte', {id: 'ex:V1', niveau: 'rouge', texte: 'Veau 12 couché', lien: 'veaux', module: 'veaux'}], [X, 'journee.alerte_vue', g => ({id: derniere(g, 'Alertes', 0)})],
  [K, 'consignes.creer', {pour: 'Léa', jour: J(0), texte: 'La barrière est cassée', photo: PHOTO, urgent: true, source: 'assistant', dicte: true}], [L, 'consignes.fait', g => ({id: derniere(g, 'Consignes', 0)})],
  [K, 'consignes.creer', {pour: 'tous', jour: J(1), texte: 'Balayer'}], [K, 'consignes.annuler', g => ({id: derniere(g, 'Consignes', 0)})],
  [L, 'journee.fait', {tache: 'bottes', remarque: 'fini à 9 h'}], [L, 'journee.heures', {debut: '06:00', fin: '19:30'}],
  [L, 'assistant.noter', {phrase: 'combien de jours de soja', intention: 'stock'}],
  [L, 'assistant.note', {animal: '9902', motif: 'note', texte: 'quelques grumeaux je la surveille', source: 'vocal'}], [K, 'assistant.relire', g => ({note_id: derniere(g, 'Assistant notes', 0)})],
  [K, 'assistant.decider', g => ({note_id: derniere(g, 'Assistant notes', 0), categorie: 'reforme_depart', date_depart: J(4), texte_propre: 'Réformée, part lundi.'})],
  [K, 'gnr.listes', {chauffeurs: [{code: 'KE', prenom: 'Kevin', nom: 'T', alias: 'kev'}, {code: 'LE', prenom: 'Léa'}], machines: [{code: '6R1', nom: 'Tracteur 6R', immat: 'AA-1', resGnr: 300, note: 'neuf'}, {code: 'AUT', nom: 'Autre'}], travaux: [{code: 'MEL', nom: 'Mélangeuse'}], carnets: [{numero: 1, du: J(-20), indexDebut: 5000}]}],
  [L, 'gnr.plein', {id: 'g1', date: J(-1), machine: '6R1', heures: 1762.7, litres_gnr: '186,5', plein_complet: true, adblue_l: 5, index_cuve_apres: 5186, travail_avant: 'MEL', travail_apres: 'MEL', remarque: 'rien', photo_pompe: PHOTO, raison_sans_photo_heures: 'cassé', lu_pompe: '186,5', lu_heures: '1762', choix_exemple: 'pompe', confirme: ['litres'], chiffres_corriges: ['186']}],
  [K, 'gnr.plein_modifier', {id: 'g1', litres_gnr: 187, remarque: 'corrigé', travail_apres: 'MEL'}],
  [K, 'gnr.reprise', {source: 'carnet', pleins: [{id: 'r1', date: J(-9), chauffeur: 'KE', machine: '6R1', heures: 1700, litres_gnr: 90, index_cuve_apres: 5010, travail_avant: 'MEL', remarque: 'papier', statut: 'à vérifier'}]}],
  [K, 'kpi.regler', {salaries: ['ms_vache'], seuils: {mammites_pct: {orange: 3, rouge: 5}}, profils: {vaches: ['ms_vache']}, personnes: {'Léa': ['vaches']}}],
  [L, 'refus.enregistrer', {id: 'R1', lot: 'VL_BREHAND', nomLot: 'Vaches laitières', heure: '08:00', kgRestant: 125, consoKgH: 250, resteMin: 30, fin: '10:30', chauffe: 'non', paille: 'oui', gratte: 'oui', cas: 1, consigne: 'Nettoie toute l\'auge', impose: true, message: 'Il reste de la ration.', pasAvant: '10:00', typeChauffeur: 'maintenant', photos: {entree: PHOTO, fond: null}, raisons: {entree: '', fond: 'trop sombre'}, exemples: {entree: 'plein', fond: 'vide'}}],
  [L, 'refus.auge6h', {id: 'Auge0001', heure: '06:05', reste: 'peu', chauffe: 'oui', consigne: 'Jette tout + lame orange (ça chauffe)'}],
  [L, 'refus.auge_photo', {id: 'Auge0001', cote: '1', repere: 'Couloir sud, entrée (est)', prise_a: J(0) + ' 05:58', galerie: true, photo: PHOTO}], [K, 'refus.auge_vue', {id: 'Auge0001'}],
  [L, 'refus.fait', {id: 'R1', lot: 'VL_BREHAND', grattage: true}], [L, 'refus.grattage', {lot: 'VL_BREHAND', source: 'chauffeur', remarque: 'bien'}],
  [K, 'melangeuse.valider', {decision: 'Validée', commentaire: 'bon', proposition: 'pareil'}], [K, 'melangeuse.chauffeur', {prenom: 'Léa'}], [K, 'melangeuse.bouses', {niveau: 'normales'}], [K, 'melangeuse.vljour', {nb: 2}], [K, 'melangeuse.ordre', {ordre: ['Paille', 'Foin']}],
  [K, 'melangeuse.pesee', {id: 'CH1', tournee: 'VL', ordre: 1, code: 'A902', aliment: 'Ensilage de maïs', lot: '', cible: 3000, lu: 3010, saisi: '3010', net: 3010, ecart: -0.3, horsTolerance: false, tolerance: 2, lecture: 'net', corrige: false, heure: '07:15', photo: PHOTO, raison: 'sombre', exemple: 'poids lu', ration: 'auto', marque: 'tapé'}],
  [K, 'melangeuse.corriger', {id: 'CH1', tournee: 'VL', ordre: 1, code: 'A902', aliment: 'Ensilage de maïs', lot: '', cible: 3000, lu: 3010, saisi: 2400, net: 2400, ecart: 0.3, horsTolerance: false, tolerance: 2, lecture: 'net', heure: '07:16', raison: 'erreur', exemple: 'poids tapé', ration: 'auto', n: 1, annule: false, marque: 'tapé'}],
  [K, 'melangeuse.fin', {id: 'CH1', tournee: 'VL', date: J(0), debut: '07:10', finChargement: '07:40', fin: '08:00', debutDistribution: '07:50', dureeDistributionMin: 10, pauseMin: 5, horsTolerance: 0, ration: 'auto', repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, jours: 1, lignes: [{code: 'A902', aliment: 'Ensilage de maïs', net: 3010, ms: 35}], etapes: [{etape: 'Distribuer aux VL', heure: '08:00'}], augeAvant: 'un_peu', augeChauffe: true, origine: 'déclarée', remarque: 'ok', commentaire: 'ok', message: 'ok'}],
  /* v0.6.7 : Commande.gs et Lecteur.gs */
  [K, 'melangeuse.pluie', {code: 'A902', baisse: 0.5}],
  [K, 'melangeuse.commander', {id: 'K1', date: J(0), depart: {type: 'poids', cle: 'A902', kg: 2500}, lignes: ALIMENTS_CMD, total: 2600, prepaKg: 0, equilibre: {etat: 'vert', titre: 'Équilibre bon', messages: ['rien']}}],
  [K, 'melangeuse.commander', {id: 'K1', annule: true}], [K, 'melangeuse.commander', {id: 'K2', date: J(0), depart: 'pleine', lignes: ALIMENTS_CMD, total: 2600, equilibre: 'vert'}],
  [K, 'melangeuse.pesee', {id: 'CH2', tournee: 'VL2', ordre: 1, code: 'A902', aliment: 'Ensilage de maïs', cible: 2500, lu: 2500, saisi: 2500, net: 2500, ecart: 0, tolerance: 2, lecture: 'net', heure: '09:40', photo: PHOTO_LUE, ration: 'auto', marque: 'lu', confiance: 95, cas: 'A', luTel: 2500}],
  [K, 'melangeuse.lire', {photo: PHOTO_LUE}], [K, 'melangeuse.controler', {id: 'CH2'}], [K, 'melangeuse.banc', {n: 5}],
  [L, 'melangeuse.vljour', {augeVide: '08:30', debutVeille: '09:30', demain: '10:00'}], [K, 'melangeuse.vljour', {nb: 2, portee: 'toujours'}],
  [K, 'melangeuse.declarer', {id: 'D1', date: J(0), heure: '09:30', lignes: ALIMENTS_CMD, total: 2600, auge: 'un_peu', chauffe: 'oui', prepaKg: 0, commande: 'K2'}],
  [X, 'prepa.box', {box: '3', vaches: 6}], [K, 'prepa.box', {box: 3, zeo: 0, depuis: J(-1), revoir: J(10)}], [X, 'prepa.box', {box: '2', vaches: '9'}],
  [K, 'melangeuse.ms', {code: 'A902', fourrage: 'Maïs', vide: 100, frais: 600, sec: 275, photo: PHOTO, remarque: 'ok', raison: 'rien', exemple: 'balance', source: 'four'}],
  [K, 'ration.proposer', {lot: 'VL_BREHAND', aliments: [{code: 'A902', aliment: 'Ensilage de maïs', kgMS: 8.5}], commentaire: 'plus de maïs', raison: 'stock'}], [K, 'ration.decider', g => ({id: derniere(g, 'Propositions_ration', g.feuilles.Propositions_ration.d[0].indexOf('id')), decision: 'acceptée', commentaire: 'oui'})], [K, 'ration.ms', {code: 'A902', fourrage: 'Maïs', ms: 35, source: 'labo'}],
  [K, 'pharmacie.produit', {nom: 'Flacon FAUX', unite: 'flacon', contenance: 100, unite_contenance: 'ml', seuil: 1, vise: 3, alias: 'flacon demo', fournisseur: 'demo', remarque: 'frigo', categorie: 'autre'}],
  [K, 'pharmacie.entree', g => ({id: derniere(g, 'Pharmacie_produits', 0), quantite: '2,5', source: 'réception', remarque: 'ok'})], [K, 'pharmacie.entree', g => ({id: derniere(g, 'Pharmacie_produits', 0), type: 'correction', quantite: 1, remarque: 'cassé'})],
  [K, 'pharmacie.inventaire', g => ({raison: 'photo floue', remarque: 'fait', comptes: [{id: derniere(g, 'Pharmacie_produits', 0), quantite: 3, remarque: 'ouvert'}]})],
  [K, 'pharmacie.inventaire', g => ({format: 2, inventaire: 'I1', raison: 'un par un', remarque: 'vu', fini: true, comptes: [{id: derniere(g, 'Pharmacie_produits', 0), nom: 'Flacon FAUX', confirme: true, quantite: 2, perimes: 1, recompte: true, remarque: '2 flacons (photo)', detail: [{nb: 2, entame: null, quantite: 2, perime_le: J(90), perime: false, ouvert_le: J(-3), photo: 'php_1', source: 'photo'}]}, {id: '', nom: 'Flacon inconnu', confirme: false, quantite: 1, remarque: 'étiquette abîmée'}]})],
  [K, 'pharmacie.commander', g => ({lignes: [{id: derniere(g, 'Pharmacie_produits', 0), quantite: 2}], remarque: 'vite'})], [K, 'pharmacie.recu', g => ({commande: derniere(g, 'Pharmacie_commandes', 0), quantite: 2, remarque: 'reçu'})],
  [L, 'pharmacie.signaler', {produit: 'Gants', texte: 'presque vide'}],
  [L, 'sante.passage', {id: 'PV1', animal: '9902', nom: 'Demo', categorie: 'vache', signes: 'S1', signe_noms: 'mange moins', chemin: 'A', quand: 'ce matin', niveau: 'jaune', urgence: 'non', reponses: {fievre: 'non', liste: ['a', 'b']}, sources: {fievre: 'salarié'}, pas_mesure: ['x'], photos: [{cle: 'oeil', photo: true, exemple: 'clair', chiffre_lu: '38,5', confirme: true}, {cle: 'bouse', raison: 'nuit'}], consigne: 'surveiller', traitement: 'rien', message: 'oui', base_version: 'v5', revision: 1}],
  [L, 'sante.suivi', {id: 'PV1', animal: '9902', evenement: 'appel Kevin'}],
  [L, 'sante.soin', {id: 'T1', date: J(-1), animal: '9902', categorie: 'vache', probleme: 'SG10', probleme_nom: 'Respire mal', signes: 'toux', hypothese: 'poumon', niveau: 'orange', fiche: 'TS15', fiche_titre: 'Démo', etapes: '1', produits_proposes: ['Produit D'], produit_donne: 'Produit D', dose: '20 ml', delai_lait: '3 j', controles: [{j: 1, date: J(0)}, {j: 3, date: J(2)}]}],
  [L, 'sante.controle', {soin: 'T1', j: 1, etat: 'mieux', raison: 'nuit', remarque: 'mange'}], [X, 'sante.decision', {soin: 'T1', texte: 'à revoir', statut: 'en cours'}],
  [L, 'sante.signaler', {animal: '9902', categorie: 'vache', heure: '08:10', motifs: ['couchee', 'maigre'], motifs_txt: 'Couchée', remarque: 'box'}], [L, 'sante.signale_vu', g => ({id: derniere(g, 'Sante_signales', 0), resultat: 'debout'})],
  [L, 'sante.revisite', {animal: '9902', passage: '13h', raisons: ['lait en baisse'], faits: ['température'], marche: 'oui', temperature: '38,9', mange: 'oui', resultat: 'ok', necessaire: 'non', pourquoi: 'elle allait bien', dicte: true}],
  [L, 'sante.photo', {id: 'PV1', animal: '9902', cle: 'oeil', exemple: 'clair', base64: PHOTO.base64, type: 'image/jpeg'}], [L, 'sante.proposer', {soin: 'T1', etape: 'oeil', animal: '9902', categorie: 'mamelle_saine', fichier: 'F0abcdefghijklmnopqrstuv', remarque: 'belle photo'}],
  [K, 'sante.proposition_decider', g => ({id: derniere(g, 'Sante_propositions', 0), decision: 'valider', categorie: 'mamelle_saine', titre: 'Mamelle', legende: 'normale', remarque: 'bien'})],
  [K, 'sante.rapport', {mois: J(0).slice(0, 7)}],
  [L, 'sante.v6_trace', {session: {id: 'd_t1', v: 1, paquet: 'FAUX', mode: 'A', animal: {numero: '9901', categorie: 'vache'}, pile: ['A-0', 'A-0.1'], case: 'A-0.1/02', etapes: [{case: 'A-0/02', r: 'Non', src: 'salarie', v: null}], mesures: {temperature_rectale: 38.9}, cartes: ['X-01'], statut: 'en_cours'}, fin: {type: 'fin'}}],
  [K, 'sante.v6_valider', fiche], [K, 'sante.v6_administration', {id: 'a_1', soin: 's_t1', ligne: 'X-01#1', n: 1, quantite: 1, unite: 'seringue', fait_le: '2026-12-24T08:55:00+01:00', saisi_horizon: true, marque: true, remarque: 'facile'}],
  [K, 'sante.v6_arreter', {soin: 's_t1', id: 's_t1', raison: 'guérie', motif: 'guérie'}],
  [K, 'sante_direction.ordonnance', {id: 'o_1', carte: 'X-03', photo: PHOTO, remarque: '2 pages'}], [K, 'sante_direction.corrige', {ligne: 'E-01', corrige: true, remarque: 'fait'}], [K, 'sante_direction.relu', {carte: 'X-01', relu: true}],
  [K, 'troupeau.suivi', {fiche: 'T-7.1', session: {id: 'd_t1'}, fin: {type: 'fin'}}], [L, 'vaches_voir.temperatures', {animal: '9902', temperature_rectale: 39.9, temperature_vaginale: 39.7, raison: 'aggrave'}],
  [K, 'stocks.reglages', {reglages: {marge_jours: 5}}], [L, 'stocks.releve', {id: 'silo_atelier', valeur: 500, unite: 'kg', kg: 500, photo: PHOTO, chiffreLu: '500', choixExemple: 'jauge'}], [L, 'stocks.releve', {id: 'silo_atelier', valeur: '480', unite: 'kg', kg: 480, raison: 'panne'}],
  [L, 'stocks.couloir', {id: 'silo4', longueurRestante: 30, hauteurFront: 3, photo: PHOTO, choixExemple: 'front'}],
  [L, 'stocks.inventaire', {inventaire: 'i1', fini: true, comptes: 2, pas_comptes: 1, lignes: [{id: 'silo_atelier', valeur: 450, unite: 'kg', recompte: true, source: 'dit', mots: 'quatre cent cinquante', photo: 'ph_1', avant: {melangeuse: 'oui', camion: 'non'}}, {id: 'silo9v2', valeur: 4, unite: 'sacs', entame: 0.5, source: 'tapé', mots: 'quatre sacs et demi'}, {id: 'silo4', valeur: 28, unite: 'm', hauteur: 3, mots: 'vingt-huit'}]}], [L, 'stocks.bon', {id: 'autre', autre: 'Sel', date: J(-3), valeur: 8, unite: 't', kg: 8000, nBon: 'B12', chiffreLu: '8', raison: 'panne'}],
  [L, 'veaux.naissance', {mere: '9901', sexe: 'Femelle', date: J(0), heure: '06:10', etatVeau: 'vivant', boucle: 'oui', numeroVeau: '99001', poids: '42,5', brix: 25, colostrumL: 4, colostrumHeure: '06:40', colostrumFacon: 'biberon', photos: {boucle: {photo: PHOTO, chiffreLu: {texte: '99001', confiance: 90}}}, remarque: 'facile'}],
  [L, 'veaux.buvee', {date: J(0), moment: 'matin', tous: 'non', pasBu: '99001, 99002', remarque: 'mou', photo: {photo: PHOTO}}],
  [K, 'veaux.allee_ecrire', {allee: [{type: 'niche', nom: '1', remarque: 'propre'}, {type: 'niche', nom: '2'}]}], [L, 'veaux.veau_ecrire', {numero: '99002', champs: {emplacement: '1', naissance: J(-5), sexe: 'Mâle', race: '66', robe: 'pie rouge', mere: '9902', remarque: 'petit'}}],
  [L, 'veaux.soin', {numero: '99002', type: 'bovigrip', date: J(0), remarque: 'ok'}], [L, 'veaux.malade', {numero: '99002', signes: ['Diarrhée'], temperature: 39.5, photo: PHOTO, choixExemple: 'liquide', remarque: 'faible', traitement: 'eau', traitDebut: J(0), traitFin: J(1), revoirLe: J(1), rehydratant: true, rehydJours: 2, photoLe: J(0) + ' 08:00', autre: 'x'}],
  [L, 'veaux.suivi', {numero: '99002', resultat: 'mieux', raison: 'nuit', remarque: 'boit'}], [L, 'veaux.rehydratant', {numero: '99001', debut: J(0), jours: 2}], [L, 'veaux.traitement_fin', {numero: '99002', gueri: 'oui', remarque: 'bien'}],
  [K, 'veaux.plan_ecrire', {plan: {paliers: [{de: 1, a: 60, type: 'ple', litres: 3, moment: 'matin_soir', texte: 'ok'}]}}],
  [L, 'exemple.noter', {machine: '6R1', _a_valider: 'Plein 180 L sur le 6R1', _a_valider_lien: 'gnr'}], [X, 'equipe.valider', g => ({id: derniere(g, 'À valider', 0), decision: 'refuse', remarque: 'photo pas lisible'})],
  [L, 'refus', {lots: {VL: 120, Maguelo: '30,5'}, porcherie: 4}],
  [L, 'auge.evenement', {id: 'augeA1', type: 'jete', couloir: 'sud', valeur: '1,5', unite: 'godet', motif: 'chauffe', heure: '08:00'}], [L, 'auge.evenement', {id: 'augeA2', type: 'reste', couloir: 'tout', valeur: 3, unite: 'heure', kgConfirme: 700}],
  [K, 'auge.nettoyage', {id: 'augeB1', date: J(-3), heure: '08:00', jete: {nord: {valeur: 1, unite: 'm3'}, sud: {}}, resteH: {nord: 2, sud: '1,5'}, resteConfirmeKg: 500}],
  [K, 'auge.conversion', {id: 'augeC1', unite: 'godet', kgParUnite: 180, du: J(-9), methode: 'pesé'}], [L, 'auge.annuler', {id: 'augeA2'}],
  [K, 'prepa.mode', {id: 'prepaA1', box: '3', mode: 'vl', du: J(0), motif: 'reprise'}], [K, 'prepa.recette', {du: J(0), ration_vl: 20, paille: 4, zeo: '1,5', code_paille: 'A901', code_zeo: 'A902', motif: 'essai'}],
];
let nId = 0;
const lancer = (g, [cle, action, d]) => g.appel(cle, action, {_ecriture: true, _id: 'n' + (++nId), _cree: T0, _envoi: T0, ...(typeof d === 'function' ? d(g) : d)});
const EXEMPLE = 'function mod_exemple_noter_(u, p) { return {id: "ex1"}; } function mod_exemple_roles_() { return ["salarie", "kevin"]; }';
const vider = g => g.executer('journalTamponViderApi_()');

/* ---------- 2. actions normales : mêmes cases avec et sans la protection ---------- */
const jouer = nu => {
  nId = 0; const g = monde(); g.executer(EXEMPLE);
  if (nu) g.executer('caseApi_ = celluleApi_ = function (v) { return v; }; textesRecusApi_ = function () {};');
  const refus = [];
  NORMALES.forEach(x => { const r = lancer(g, x); if (!r.ok) refus.push(x[1] + ' : ' + r.erreur); g.etat.horloge += 60000; }); vider(g);
  return {g, refus};
};
const avec = jouer(false), sans = jouer(true), texte = x => JSON.stringify(x);
ok(!avec.refus.length, `${NORMALES.length} actions normales acceptées` + (avec.refus.length ? ' ; refusées : ' + avec.refus.join(' | ') : ''));
ok(texte(avec.g.etat.ecrits) === texte(sans.g.etat.ecrits) && avec.g.etat.ecrits.length > 100, `actions normales : ${avec.g.etat.ecrits.length} écritures identiques avec et sans la protection (nombres, dates, textes, ordre)`);
const type = v => Object.prototype.toString.call(v), tous = g => Object.entries(g.feuilles).flatMap(([n, f]) => f.d.flatMap((l, i) => l.map((v, j) => n + i + '.' + j + type(v))));
const T1 = tous(avec.g), compte = t => T1.filter(x => x.endsWith(t)).length;
ok(texte(T1) === texte(tous(sans.g)) && compte('[object Number]') > 80 && compte('[object Date]') > 80, `types des cases identiques : ${compte('[object Number]')} nombres, ${compte('[object Date]')} dates`);
const cs = avec.g.executer('[caseApi_(-5), caseApi_("-5"), caseApi_("+2,5"), caseApi_("=1"), caseApi_(" \\t@a"), caseApi_("\'08:00"), caseApi_("-2+3"), caseApi_(""), caseApi_(true), caseApi_(null)]');
ok(texte(cs) === texte([-5, '-5', '+2,5', "'=1", "' \t@a", "'08:00", "'-2+3", '', true, null]), 'caseApi_ : nombres, nombres signés et textes déjà protégés pas touchés ; le reste a son apostrophe');

/* ---------- 3. textes piégés partout ---------- */
const PIEGES = ['=', '+', '-', '@'].flatMap(s => ['', ' ', '\t', '\r', '\n', '\u00a0', '\u0000', '\u0001 ', '\u001f', '\u007f', '\u0085', '\u061c', '\u180e', '\u202e', '\u2066', '\u115f', '\u3164', '\uffa0', '\ufff9', '\u{e0001}', '\u{e007f}', '\u0301', '\u034f', '\ufe0f', '\u2800', '\u{e0100}', '\ufffe'].map(b => b + s + 'ZZ1'));
const FORMES = [t => t, t => 'a;' + t, t => 'a,' + t, t => 'a | ' + t, t => 'a\n' + t, t => [t, t], t => ({[t]: t, texte: t, base64: t}), t => [{id: t, nom: t, texte: t}]];
const feuillesTexte = (o, c = []) => o && typeof o === 'object' ? Object.keys(o).flatMap(k => feuillesTexte(o[k], c.concat(k))) : [c];
const remplacer = (o, c, v) => { const n = JSON.parse(JSON.stringify(o)); let x = n; c.slice(0, -1).forEach(k => { x = x[k]; }); x[c[c.length - 1]] = v; return n; };
const champs = {}; FICHIERS.forEach(f => { champs[f] = [...new Set([...SOURCES[f].matchAll(/\bp\.([a-zA-Z_]\w*)/g)].map(m => m[1]))].filter(c => !/^(action|_cle|cle|_ecriture)$/.test(c)); });
const fichierDe = {}; FICHIERS.forEach(f => [...SOURCES[f].matchAll(/^function mod_(\w+)_\(/gm)].forEach(m => { fichierDe[m[1]] = f; }));
const MODULES = ['sante_direction', 'vaches_voir', 'assistant', 'consignes', 'equipe', 'gnr', 'journee', 'kevin', 'kpi', 'ration', 'melangeuse', 'pharmacie', 'prepa', 'rapports', 'refus', 'repro', 'sante', 'troupeau', 'stocks', 'veaux', 'aliments', 'rationref', 'auge', 'effectifs', 'preparer', 'lots', 'historique', 'bilan'];
/* l'état de la base est remis après chaque essai */
const photo = g => ({f: Object.entries(g.feuilles).map(([n, s]) => [n, s.d.map(l => l.slice())]), c: {...g.cache}, p: {...g.props}});
const remettre = (g, s) => { Object.keys(g.feuilles).forEach(n => { if (!s.f.some(x => x[0] === n)) delete g.feuilles[n]; }); s.f.forEach(([n, d]) => { const t = g.feuilles[n].d; t.length = 0; d.forEach(l => t.push(l.slice())); });
  [[g.cache, s.c], [g.props, s.p]].forEach(([a, b]) => { Object.keys(a).forEach(k => { if (!(k in b)) delete a[k]; }); Object.assign(a, b); }); };
function pieger(entree, temoin) {
  nId = 0; const g = monde(); g.executer(EXEMPLE); let n = 0, k = 0;
  if (!entree) g.executer('textesRecusApi_ = function () {};');
  if (temoin) g.executer('caseApi_ = celluleApi_ = function (v) { return v; };');
  const essai = (cle, action, d) => { n++; const t = PIEGES[k % PIEGES.length]; g.etat.claude = {categorie: 'a_surveiller', texte_propre: t, date_depart: null, actions: [], raison: t}; try { g.appel(cle, action, d); vider(g); } catch (e) { /* réponse impossible : seule la feuille compte */ } };
  const vus = new Set();
  NORMALES.forEach(x => {
    const s = photo(g), base = {_ecriture: true, _id: 'p' + n, ...(typeof x[2] === 'function' ? x[2](g) : x[2])}; vus.add(x[1]);
    remettre(g, s);
    const plus = champs[fichierDe[x[1].replace('.', '_')] || 'Api.gs'].filter(c => !(c in base));
    feuillesTexte(base).filter(c => c[0] !== '_ecriture').forEach(c => [FORMES[0], FORMES[0], FORMES[1 + k % (FORMES.length - 1)]].forEach(f => { essai(x[0], x[1], remplacer(base, c, f(PIEGES[k++ % PIEGES.length]))); remettre(g, s); }));
    for (let i = 0; i < FORMES.length; i++) { const t = FORMES[i](PIEGES[k++ % PIEGES.length]); essai(x[0], x[1], {...base, ...Object.fromEntries(plus.map(c => [c, t])), _a_valider: t}); remettre(g, s); }
    if (!entree) plus.forEach(c => { essai(x[0], x[1], {...base, [c]: PIEGES[k++ % PIEGES.length]}); remettre(g, s); });
    lancer(g, x);
  });
  /* toutes les actions de l'API (Kevin, un salarié, sans clé), tous les champs du fichier à la fois */
  const s = photo(g), actions = [...g.executer('Object.keys(LEGACY_API).concat(Object.keys(SOCLE_ACTIONS), Object.keys(AUTH_ACTIONS))'),
    ...Object.keys(fichierDe).map(f => { const m = MODULES.find(y => f.startsWith(y + '_')); return m ? m + '.' + f.slice(m.length + 1) : null; }).filter(Boolean)];
  const actionsTous = [...new Set(actions)];
  actionsTous.forEach(a => [K, L, '', PIEGES[k % PIEGES.length]].forEach(cle => [0, 5, 6].forEach(i => {
    const t = FORMES[i](PIEGES[k++ % PIEGES.length]); essai(cle, a, {...Object.fromEntries(champs[fichierDe[a.replace('.', '_')] || 'Api.gs'].map(c => [c, t])), _ecriture: true, _id: 'z' + n, _qui: undefined}); remettre(g, s); })));
  PIEGES.forEach(t => [K, '', t].forEach(cle => { essai(cle, t, {texte: t}); essai(cle, 'x.' + t, {appareil: t, _vus: [{ecran: t, module: t, onglet: t}]}); }));
  /* suite de la vie des données piégées : mises à jour, « À valider », archive du journal */
  g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'journal.archive_lignes', '1', '', 'test'); g.etat.horloge += 40 * 864e5; g.executer('journalArchiver()');
  Object.values(g.classeurs).slice(1).forEach(c => c.getSheets().forEach(f => f.d.forEach(l => l.forEach(v => { if (typeof v === 'string' && danger(v)) g.etat.dangers.push('archive : ' + v.slice(0, 40)); }))));
  return {n, actions: actionsTous.length, dangers: [...new Set(g.etat.dangers)], total: g.etat.dangers.length, atteintes: Object.keys(g.etat.atteintes)};
}
const court = r => r.dangers.length ? ' : ' + r.dangers.slice(0, 12).join(' | ') : '';
let r = pieger(true);
ok(!r.total && r.actions > 150, `appli entière : ${r.n} appels piégés (${r.actions} actions, ${NORMALES.length} saisies complètes), 0 case dangereuse` + court(r));
r = pieger(false);
if (process.env.DETAIL) console.log(r.atteintes.sort().join('\n'));
ok(!r.total, `sans la protection de l'entrée : chaque écriture se protège toute seule, 0 case dangereuse` + court(r));
const t = pieger(false, true), cols = new Set(t.dangers.map(x => x.split(' : ')[0])), onglets = new Set([...cols].map(x => x.split(' / ')[0]));
ok(cols.size >= 120 && onglets.size >= 25, `témoin : sans aucune protection, le même essai trouve ${cols.size} colonnes dangereuses dans ${onglets.size} onglets`);
if (process.env.DETAIL) console.log([...onglets].join(', '));

/* ---------- 10. ration, matière sèche, auge, effectifs : un texte libre venu d'une personne est protégé par l'écriture elle-même ---------- */
const AVEC_EFFECTIFS = FICHIERS.includes('Effectifs.gs');
/* nu : sans la protection de l'entrée ; temoin : sans aucune protection */
function libres(temoin) {
  const vus = {}, refus = [], dangers = []; let n = 0;
  ['=', ' \u200b+', '\t@', '\u00a0-', '\u{e0001}='].forEach(signe => {
    const g = monde(), T = signe + 'ZZ1', ID = x => '-ZZ1' + x + '000';   // un numéro de saisie ne peut commencer que par « - » ou « _ »
    g.executer('textesRecusApi_ = function () {};');
    if (temoin) g.executer('caseApi_ = celluleApi_ = function (v) { return v; };');
    g.props.API_CLES = JSON.stringify({[K]: {prenom: T, role: 'kevin', actif: true}});
    g.personnes([{prenom: T, role: 'kevin'}]); g.etat.dangers.length = 0;   // les cases posées par le test lui-même ne comptent pas
    const dire = (action, d) => { const x = g.appel(K, action, {_ecriture: true, _id: 'q' + (++n), _cree: T0, _envoi: T0, ...d}); if (!x.ok) refus.push(action + ' : ' + x.erreur); };
    dire('aliments.ecrire', {code: 'A901', nom: T, nomCourt: T, categorie: 'fourrage', emplacement: T, msDefaut: 80, du: J(-5), alias: [T, 'autre'], codeRationneur: T});
    dire('aliments.ms', {id: ID('ms'), code: 'A901', type: 'retenue', correction: -2, motif: T});
    dire('rationref.enregistrer', {id: ID('rr'), lot: 'VL_BREHAND', motif: T, du: J(0), confirme: true, lignes: [{code: 'A901', aliment: T, valeur: 2}]});
    dire('auge.evenement', {id: ID('ev'), type: 'jete', couloir: 'nord', valeur: 1, unite: 'godet'});
    dire('auge.nettoyage', {id: ID('net'), jete: {}, resteH: {nord: 1, sud: 1}});
    dire('auge.annuler', {id: ID('ev')});
    dire('auge.conversion', {id: ID('cv'), unite: 'godet', kgParUnite: 300, du: J(-1), methode: T});
    if (AVEC_EFFECTIFS) dire('effectifs.ecrire', {id: ID('ef'), lots: [{code: 'BOX3', effectif: 7}]});
    /* prémix et Plémy, historique, bilan, demande de Kevin : noms d'aliments, motifs, prénoms, lot d'une annulation */
    dire('aliments.ecrire', {code: 'A902', nom: T, categorie: 'fourrage', msDefaut: 35, du: J(-5)});
    dire('rationref.enregistrer', {id: ID('rp'), lot: 'GEN_PLEMY', motif: T, du: J(0), confirme: true, lignes: [{code: 'A902', aliment: T, valeur: 8}]});
    dire('lots.regler', {id: ID('lr'), codeLot: 'GEN_PLEMY', kgMS: 8, pailleKg: 0, pailleComprise: false, du: J(0)});
    dire('lots.commander', {id: ID('la'), annule: true, lot: T});
    dire('historique.rien', {id: ID('hr'), date: J(-1), lot: 'VL_BREHAND', motif: T});
    dire('bilan.garder', {id: ID('bi'), lundi: J(-10)});
    dire('melangeuse.commander', {id: ID('mc'), date: J(0), depart: T, lignes: [{cle: 'A902', code: 'A902', aliment: T, kg: 2500, ms: 35}], total: 2500, equilibre: T, demande: {texte: T}, nordKg: 800, sudKg: 1700});
    Object.entries(g.feuilles).forEach(([nom, f]) => (f.d[0] || []).forEach((e, j) => { if (f.d.slice(1).some(l => String(l[j]).includes('ZZ1'))) vus[nom + ' / ' + e] = 1; }));
    dangers.push(...g.etat.dangers);
  });
  return {vus, refus, dangers};
}
const ATTENDUS = {Referentiel_aliments: ['nom', 'nom_court', 'emplacement', 'alias', 'code_rationneur', 'auteur'], MS_retenue: ['id', 'motif', 'auteur'], Ration_reference: ['aliment', 'motif', 'auteur'],
  Auge_evenements: ['id', 'groupe', 'annule_par', 'auteur'], Conversions: ['id', 'methode', 'auteur'],
  Lots_cibles: ['id', 'auteur'], Commandes_lots: ['id', 'lot', 'auteur'], Jours_sans: ['id', 'motif', 'auteur'], ...(AVEC_EFFECTIFS ? {Effectifs_jour: ['id', 'auteur']} : {})};
const colonnes = Object.entries(ATTENDUS).flatMap(([o, l]) => l.map(c => o + ' / ' + c));
const lib = libres(false), manquent = colonnes.filter(c => !lib.vus[c]);
ok(!lib.refus.length && !manquent.length, `ration, MS, auge${AVEC_EFFECTIFS ? ', effectifs' : ''} : le texte libre arrive bien dans les ${colonnes.length} colonnes voulues` + (lib.refus.length || manquent.length ? ' ; refus : ' + lib.refus.join(' | ') + ' ; pas atteintes : ' + manquent.join(', ') : ''));
ok(!lib.dangers.length, '… et chacune a son apostrophe, sans la protection de l\'entrée' + (lib.dangers.length ? ' : ' + [...new Set(lib.dangers)].slice(0, 8).join(' | ') : ''));
const temoinLib = libres(true), vusNus = new Set(temoinLib.dangers.map(x => x.split(' : ')[0]));
ok(vusNus.size >= colonnes.length - 1, `témoin : sans aucune protection, ${vusNus.size} colonnes dangereuses sur ces écritures`);

/* ---------- 4. journal : actions mal écrites, codes d'entrée ---------- */
const g = monde(), der = () => { vider(g); return g.feuilles['Journal appli'].d.slice(-1)[0].map(String); }, code = '482913';
[[' auth.code', {code}], ['auth.code ' + code, {}], ['Auth.Code', {code}], ['authcode' + code, {}], ['jour', {code}], ['jour', {code: Number(code)}], ['jour', {code: '482 913'}], ['x' + 'y'.repeat(80), {code}], [code + '.x', {}]].forEach(([a, d]) => ['', K].forEach(cle => {
  g.appel(cle, a, d); const l = der(); ok(!/482\s?913/.test(l.join('|')) && l[2].length <= 60, `journal sans le code : action ${JSON.stringify(a.slice(0, 20))} ${cle ? 'connecté' : 'sans clé'} → « ${l[2]} »`); }));
g.appel('', '=1+1', {}); ok(der()[2] === 'action illisible', 'action mal écrite : « action illisible »');
g.appel('', 'a'.repeat(2e6), {}); ok(der().join('').length < 1500, 'action de 2 millions de caractères : ligne courte');
g.appel(K, 'melangeuse.inconnue', {code: 'A902'}); ok(der()[2] === 'melangeuse.inconnue' && der()[8] === 'code A902', 'action bien écrite et code d\'aliment : notés comme avant');
const noms = g.executer('Object.keys(LEGACY_API).concat(Object.keys(SOCLE_ACTIONS))').concat(Object.keys(fichierDe));
ok(noms.every(a => g.executer('actionJournalApi_')(a) === a), `les ${noms.length} vraies actions gardent leur nom au journal`);

/* ---------- 5. tables : un nom de propriété d'objet n'est pas une entrée ---------- */
const h = monde(), C = 'constructor';
lancer(h, [L, 'sante.soin', {id: C, date: J(-1), animal: '9902', probleme: 'SG10', probleme_nom: 'x', fiche: C, produit_donne: 'x', dose: '1'}]);
let e = h.appel(K, 'sante.efficacite', {mois: J(0).slice(0, 7)}); ok(e.ok && e.lignes.some(l => l.protocole === C && l.sans_controle === 1), 'Efficacité : marche avec un soin nommé « constructor »');
ok(h.executer('pharmaFamille_("constructor")') === 'compte' && h.executer('pharmaFacteur_("constructor")') === 1 && h.executer('pharmaFacteur_("cl")') === 10, 'pharmacie : unité inconnue = à compter');
e = lancer(h, [K, 'gnr.reprise', {pleins: [{id: C, date: J(-9), chauffeur: 'KE', machine: '6R1', heures: 1, litres_gnr: 9, index_cuve_apres: 5010}]}]); ok(e.ajoutes === 1, 'GNR : un plein nommé « constructor » est repris une fois');
lancer(h, [K, 'kpi.regler', {salaries: [C, 'ms_vache']}]); ok(!texte(h.feuilles.Reglages.d).includes(C), 'KPI : indicateur inconnu ignoré');
ok(/Personne inconnue/.test(lancer(h, [K, 'kpi.regler', {personnes: {[C]: ['vaches']}}]).erreur), 'KPI : personne inconnue refusée');
e = lancer(h, [L, 'assistant.note', {animal: '9902', motif: 'note', texte: 'elle boite', source: 'texte'}]);
ok(/^Décision pas valable/.test(lancer(h, [K, 'assistant.decider', {note_id: e.note_id, categorie: C}]).erreur), 'assistant : catégorie inconnue refusée clairement');
e = lancer(h, [L, 'assistant.note', {animal: C, motif: 'note', texte: 'elle boite', source: 'texte'}]); ok(e.ok && h.appel(K, 'jour', {}).ok, 'note sur un animal « constructor » : la journée s\'ouvre toujours');

/* ---------- 6. N1 : un caractère qui ne se voit pas devant le signe ---------- */
const recu = h.executer('(function (t) { var o = {t: t}; textesRecusApi_(o); return o.t; })'), une = h.executer('caseApi_'), rendu = h.executer('textesRendusApi_');
let rates = INVISIBLES.filter(c => ['=', '+', '-', '@'].some(s => { const t = String.fromCodePoint(c) + s + 'ZZ1'; return une(t) !== "'" + t || recu(t)[0] !== "'" || (c !== 0x2060 && rendu(recu(t)) !== t); }));   // U+2060 = la marque de l'appli, retirée à la sortie
ok(!rates.length && INVISIBLES.length > 200, `${INVISIBLES.length} caractères invisibles essayés devant = + - @ : toujours une apostrophe, et l'écran reçoit le texte exact` + (rates.length ? ' ; ratés : ' + rates.map(c => 'U+' + c.toString(16)).join(' ') : ''));
const NORMAUX = ['Le silo 3 est vide', '10-12 jours', "l'auge", '08:00', 'é', '🐄 = ok', '\t2 bottes', 'a = b', '-5', '+2,5', ' - 5', '', ' ', '-', '++', '2026-12-24', '4,5'];
ok(NORMAUX.every(t => recu(t) === t) && NORMAUX.filter(t => !/^[-+]+$/.test(t)).every(t => une(t) === t), 'textes, nombres signés, heures et dates ordinaires : pas touchés');
ok(recu(' '.repeat(3e6)).length === 3e6 && recu('\u0001'.repeat(3e6) + '=1')[0] === "'", '3 millions de blancs : pas de panne');

/* ---------- 7. N2 : une ligne au nom piégé DÉJÀ dans la feuille ne casse plus l'écran (et reste dans la feuille) ---------- */
const NOMS = ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty'], donnees = a => NORMALES.find(x => x[1] === a)[2];
/* même ligne, écrite dans la feuille sous un nom piégé ou sous un nom ordinaire : l'écran doit dire la même chose */
const ecran = (nom, onglet, lignes, lire) => {
  const g = monde(); NORMALES.forEach(x => { lancer(g, x); g.etat.horloge += 60000; }); vider(g);
  lignes(g, nom).forEach(l => g.feuilles[onglet].d.push(l)); const n = g.feuilles[onglet].d.length;
  return [0, 1, 9].map(j => { g.etat.horloge = T0 + 3 * 36e5 + j * 864e5; Object.keys(g.cache).forEach(k => delete g.cache[k]); return lire(g); }).concat(g.feuilles[onglet].d.length === n).map(x => texte(x).split(nom).join('NOM'));
};
const copie = (g, onglet, choix, col, nom) => { const d = g.feuilles[onglet].d, l = d.filter((r, i) => i && choix(r, d[0])).slice(-1)[0].slice(); l[col(d[0])] = nom; return l; };
const pesee = suite => (g, nom) => ['', 'fin'].slice(0, suite ? 2 : 1).map(t => copie(g, 'Chargements', (r, e) => (String(r[e.indexOf('type')]) === 'fin') === (t === 'fin') && /^VL/.test(r[e.indexOf('tournee')]), e => e.indexOf('id_chargement'), nom + (t ? '' : '#1')));
const lireOk = (a, d) => g => { const r = g.appel(K, a, typeof d === 'function' ? d(g) : d || {}); return r.ok ? r : {ERREUR: r.erreur || 'refusé'}; };
[['La semaine (pesée seule)', 'Chargements', pesee(false), lireOk('melangeuse.semaine')], ['La semaine (pesée et fin)', 'Chargements', pesee(true), lireOk('melangeuse.semaine')],
  ['Plan du jour (pesée seule)', 'Chargements', pesee(false), lireOk('melangeuse.plan')], ['Plan du jour (pesée et fin)', 'Chargements', pesee(true), lireOk('melangeuse.plan')],
  ['Passages du jour (photo)', 'Sante_photos', (g, nom) => { const l = ['24/12/2026', nom, 'Léa', '9902', 'oeil', 'clair', 'F1', 'https://drive.exemple/F1']; return [l, l]; }, lireOk('sante.jour')],
  ['Passages du jour (passage)', 'Sante_passages', (g, nom) => [copie(g, 'Sante_passages', () => true, () => 4, nom)], lireOk('sante.jour')],
  ['Bovins signalés', 'Sante_signales', (g, nom) => { const l = copie(g, 'Sante_signales', () => true, () => 5, nom); l[10] = l[11] = l[12] = ''; return [l]; }, lireOk('sante.signales')]
].forEach(([titre, onglet, lignes, lire]) => {
  const bon = ecran('nomordinaire', onglet, lignes, lire), faux = NOMS.filter(n => texte(ecran(n, onglet, lignes, lire)) !== texte(bon));
  ok(!faux.length && !/ERREUR/.test(bon) && bon[3] === 'true', `${titre} : même réponse avec une ligne piégée, le jour même, le lendemain et 9 jours après ; ligne gardée` + (faux.length ? ' ; cassé par ' + faux.join(', ') : ''));
});

/* ---------- 8. les autres tables : un nom absent n'est jamais cherché dans les propriétés communes à tous les objets ---------- */
const m = monde(); NORMALES.forEach(x => { lancer(m, x); m.etat.horloge += 60000; }); vider(m);
const Z = 'zzcanari', sansCache = () => Object.keys(m.cache).forEach(k => delete m.cache[k]);
m.G.__touche = []; m.executer(`Object.defineProperty(Object.prototype, "${Z}", {configurable: true, get: function () { __touche.push(new Error().stack.split("\\n")[2]); return undefined; }, set: function (v) { Object.defineProperty(this, "${Z}", {value: v, writable: true, enumerable: true, configurable: true}); }})`);
const canari = (titre, fichier, f) => { m.G.__touche.length = 0; sansCache(); let r; try { r = f(); } catch (e) { r = e.message; } const vu = m.G.__touche.filter(x => x.includes(fichier + '.gs:')), n = vu.length; ok(!n && r !== false, `${titre} : lecture stricte` + (n ? ' ; lu sans garde : ' + vu[0].trim().slice(0, 90) : r === false ? ' ; mauvaise réponse' : '')); };
canari('Droits (Api)', 'Api', () => m.executer('droitModuleApi_')({prenom: 'Léa', role: 'salarie'}, Z) !== m.executer('droitModuleApi_')({prenom: Z, role: 'nutritionniste'}, 'gnr'));
canari('État des vaches (Assistant)', 'Assistant', () => { m.etat.claude = {categorie: 'grave', texte_propre: 'Couchée.', date_depart: null, actions: []}; const r = lancer(m, [L, 'assistant.note', {animal: Z, motif: 'note', texte: 'couchée', source: 'texte'}]); m.etat.claude = null; sansCache(); return r.ok && m.executer('assistantEtatAnimaux_()')[Z].diagnostic_obligatoire && m.appel(K, 'jour', {}).ok; });
canari('Vaches vues (SanteAttention)', 'SanteAttention', () => texte(m.appel(K, 'jour', {}).sante.attention_vues).includes(Z));
canari('Profils (Kpi)', 'Kpi', () => lancer(m, [K, 'kpi.regler', {personnes: {'Léa': [Z, 'vaches']}}]).ok && !texte(m.feuilles.Reglages.d).includes(Z));
canari('Voie d\'un produit (Sante6)', 'Sante6', () => !!m.executer(`sante6VoieDe_({P: {voies: {}}}, {ligne: "${Z}"})`));
canari('Carte d\'un soin (Sante6)', 'Sante6', () => /inconnue du serveur/.test(lancer(m, [K, 'sante.v6_valider', {...fiche(m), id: 's_z', carte: Z}]).erreur));
canari('Photos d\'ordonnances (Sante6Direction)', 'Sante6Direction', () => lancer(m, [K, 'sante_direction.ordonnance', {id: 'o_z', carte: Z, photo: PHOTO}]).ok && m.executer('s6d_photosRecues_()')[Z].n === 1);
canari('Genre d\'une carte (Sante6Troupeau)', 'Sante6Troupeau', () => m.executer(`s6tCarteGenre_({paquet: {cartes: {}}}, "${Z}") + s6tCarteGenre_({}, "${Z}")`) === '');
canari('Allée des veaux (Veaux)', 'Veaux', () => !/en double/.test(lancer(m, [K, 'veaux.allee_ecrire', {allee: [{type: 'niche', nom: '1'}, {type: 'niche', nom: '2'}, {type: 'niche', nom: Z}]}]).erreur || ''));
m.executer(`delete Object.prototype["${Z}"]`); sansCache();
NOMS.forEach(n => lancer(m, [K, 'sante_direction.ordonnance', {id: 'o_' + n, carte: n, photo: PHOTO}])); m.appel(K, 'sante_direction.etat', {}); m.appel(K, 'melangeuse.plan', {});
lancer(m, [K, 'melangeuse.fin', {...donnees('melangeuse.fin'), id: '__proto__'}]);
ok(m.executer('(function () { var o = []; for (var k in {}) o.push(k); for (var k2 in Object) o.push(k2); return o.join(); })()') === '', 'mélangeuse et ordonnances aux noms piégés : les propriétés communes restent propres');
sansCache(); let st = m.appel(K, 'stocks.etat', {}); ok(st.ok, 'Stocks : s\'ouvre après ces saisies' + (st.ok ? '' : ' ; ' + st.erreur));

/* ---------- 9. Photos : « chiffre lu » ---------- */
const chiffres = d => { lancer(m, [L, 'photos.enregistrer', {module: 'gnr', cle: 'heures', raison: 'essai', ...d}]); return m.feuilles.Photos.d.slice(-1)[0].slice(9, 11); };
ok(texte([chiffres({chiffreLu: 1762.7, chiffreRetenu: '1762,8'}), chiffres({chiffreLu: 0, chiffreRetenu: '-5'}), chiffres({chiffreLu: null}), chiffres({chiffreLu: '', chiffreRetenu: 'lu : 3'})]) === texte([[1762.7, '1762,8'], [0, '-5'], ['', ''], ['', 'lu : 3']]), 'Photos : nombres et textes écrits comme avant');
const l1 = chiffres({chiffreLu: [1, '=ZZ1'], chiffreRetenu: {a: {b: 2}}}), l2 = chiffres({chiffreLu: Array(500).fill(7), chiffreRetenu: ['=ZZ1']});
ok(l1.concat(l2).every(v => typeof v === 'string' && v.length <= 200 && !danger(v)) && /1/.test(l1[0]), 'Photos : une liste ou un objet devient un petit texte, jamais une liste dans la case : ' + l1.join(' | '));

console.log(`formule_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
