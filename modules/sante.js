/* Module Santé – appli Arvorik v0.5 (contrat des modules : voir docs/sante.md).
   Parcours : l'animal (numéro) → le signe → les vérifications (photo presque obligatoire + images de comparaison
   + lecture du chiffre sur la photo) → la consigne et le niveau d'urgence. Chaque passage est enregistré (Sante_passages).
   Règles :
   - La base santé N'EST PAS dans ce fichier (dépôt public) : elle vient de l'API (action sante.base) et reste
     en cache sur le téléphone pour le hors-réseau. Le bloc demo ne contient qu'un petit extrait de 6 signes (textes inventés).
   - Antibiotiques, anti-inflammatoires : seulement le produit « retenu » de la fiche TS validée. (Le téléphone ne lit plus
     Choix_traitements de la Partie Kevin : l'action serveur sante.choix ne sert plus qu'aux téléphones pas encore à jour.)
     La dose vient de la fiche validée, sinon « celle de l'étiquette ». Jamais de dose inventée.
   - Aucun prix, aucun montant, aucun numéro de téléphone dans ce fichier (les numéros sont des réglages de Kevin).
   v0.4 (réponses de Kevin du 06/12/2026) : les choix de la ferme sont lus dans la base santé (bloc « reglages » de
   base_sante_v3) et non écrits ici : message automatique (rouge seulement), prénoms sans accès, ordre d'appel et délai
   avant la clinique, photos (vache entière presque obligatoire), drench réservé (liste), Mastigram+ disponible ou non.
   Questions conditionnelles (« si », ex. BHB seulement si elle mange mal), variantes « en attente validation véto »
   (montrées à Kevin seulement). Images du « Bovin malade » : seulement si images.bovin_malade_autorise = oui.
   v0.5 (demande de Kevin du 06/12/2026, 19 h 30) : écran « Qu'est-ce qui ne va pas ? » (problèmes classés par gravité, ordre
   proposé « à valider par le vétérinaire »), soin guidé pas à pas jusqu'à « Saisis le traitement dans Horizon » / « C'est saisi dans
   Horizon » (l'appli ne saisit rien dans Horizon), contrôles « mieux / pareil / pire » aux jours de la fiche, photos d'une vache
   dans le temps, photos proposées pour la galerie (validées par le valideur, réglage sante.valideurs), efficacité des
   protocoles et rapport mensuel pour le vétérinaire, alertes(ctx) pour « Ma journée ». */
(function () {
'use strict';
const ARV = (self.ARVORIK = self.ARVORIK || {});
ARV.modules = ARV.modules || {};

/* ---------- INTERRUPTEUR (SD-3, 25/12/2026) ----------
   true  : aucune dose, aucun produit, aucun rythme, aucun délai de l'ancienne base santé n'est affiché (elle n'a jamais été validée :
           ces chiffres viennent seulement des cartes de la santé v6). Le signalement, les contrôles « mieux, pareil, pire » et les photos restent.
   false : l'écran d'avant. (Même interrupteur dans modules/veaux.js pour « Veau malade ».) */
const MASQUER_ANCIENNES_DOSES = true;
const consigneTraitementTexte = qui => 'Pour le traitement : passe par Diagnostic (cartes validées) ou appelle ' + qui + '.';   // qui : 1er prénom du réglage sante.valideurs

/* ---------- outils ---------- */
const ORDRE = {vert: 0, jaune: 1, orange: 2, rouge: 3};
const PRIX = /€|\bprix\b|montant|co[uû]t|\bcher\b|chère|tarif|factur|\bMCA\b/i;
const CLE_BASE = 'arvorik_sante_base', CLE_JOUR = 'arvorik_sante_jour';
const sansAccent = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = s => sansAccent(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const escD = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const numD = s => { if (typeof s === 'number') return isFinite(s) ? s : null; const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const vide = v => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const LS = {
  lire(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const hhmm = d => (d || new Date()).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
const jour = d => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const nouvelId = () => 'S' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
const estKevin = u => ['kevin', 'admin'].includes(String((u || {}).role || '').toLowerCase());

/* MASQUE:DEBUT – ce bloc est le MÊME dans apps-script/Sante.gs et modules/sante.js (tests/sante1_veaux_f6_gs_test.js casse s'ils diffèrent).
   L'ancienne base santé n'a jamais été validée : ses doses, rythmes, délais et produits ne partent plus au téléphone.
   Règle d'une phrase libre : un nombre (en chiffres ou en lettres), une unité, un mot de rythme, de durée, de délai ou de piqûre, ou un
   produit de sa pharmacie → la phrase entière est retirée. Mieux vaut retirer trop. */
var MASQUE_MOTS = new RegExp("\\b(?:" + [
  "une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille|millions?|" +
  "zero|septante|octante|nonante|milliards?|demie?s?|moities?|tiers|quarts?|doubles?|doubler|triples?|tripler|quintuples?|(?:diz|douz|quinz|vingt|trent|quarant|cinquant|soixant|cent)aines?|" +
  "premiere?s?|seconde?s?|\\w+iemes?|quelques|plusieurs",
  "[mcd]l|cc|mg|kg|ui|litres?|(?:milli|centi|deci)litres?|(?:milli|micro|kilo)?grammes?|kilos?|unites?|comprimes?|cachets?|pilules?|bolus|gelules?|capsules?|" +
  "injecteurs?|seringues?|tubes?|flacons?|ampoules?|sachets?|bouteilles?|pots?|cuilleres?|cuillerees?|gouttes?|bouffees?|poches?|verres?|volumes?|pressions?|mcg|implants?|oblets?|sprays?|pulveris\\w*|mesures?|dos(?:e|es|age|ages|er)|posologies?",
  "fois|jours?|journees?|quotidien\\w*|heures?|semaines?|mois|matins?|soirs?|midi|nuits?|pendant|durant|durees?|duree|renouvel\\w*|repet\\w*|refaire|chaque|toute?s les|tous les|" +
  "(?:sur)?(?:len)?demain|minutes?|ans?|annees?|mensuel\\w*|hebdomadaire\\w*|journalier\\w*|recommencer|prolonger|poursuivre|redonner|" +
  "traites?|laits?|laitieres?|viandes?|abattoirs?|abattages?|abattre|delais?|attentes?|attendre",
  "veines?|\\w*veineu\\w*|perfus\\w*|i ?v|i ?m|s ?c|inject\\w*|piq\\w*|sous cutan\\w*|intramuscul\\w*"
].join("|") + ")\\b");
/* tournures sans danger, enlevées avant le contrôle */
var MASQUE_NEUTRES = /\bdans l heure\b|\bbilan du jour\b|\baujourd hui\b|\bpremiers? jets?\b/g;
/* questions dont l'aide est le mode d'emploi d'un examen (étapes photo) : une durée ou une goutte de réactif y reste permise */
var MASQUE_EXAMENS = ["TEMP", "TEMPV", "BHB", "CMT", "BOUSE", "SG09_GRAVE", "SV01_SANG", "SV01_OEIL", "SG13_ASPECT", "MAMELLE", "SG08_GRADE", "SG08_MASTI", "SG18_GROS",
  "BOITE", "SG05_APPUI", "SG05_PIED", "DEBOUT", "SG21_ASPECT", "SG17_TYPE", "SV03_CHAUD", "SG24_QUOI", "PHOTO"];
var MASQUE_SOIN = /\b(?:dos(?:e|es|age|er)|posologies?|delais?|laits? \w+ \d|viandes?|abattoirs?|renouvel\w*|donn\w*|administr\w*|bolus|drench\w*|veines?|\w*veineu\w*|perfus\w*|i ?v|i ?m|s ?c|inject\w*|piq\w*)\b/;
function masqueNorm_(texte) { return String(texte === undefined || texte === null ? "" : texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
function masqueMots_(texte) { return masqueNorm_(texte).replace(/[^a-z0-9]+/g, " ").trim(); }
/* noms à reconnaître : nom entier (4 lettres ou plus) et, s'il en a 5, son premier mot */
function masqueNoms_(b) {
  var o = {}, l = [];
  var ajoute = function (x) { var n = masqueMots_(x && typeof x === "object" ? x.nom || x.produit : x), m = n.split(" ")[0]; if (n.length > 3) o[n] = 1; if (m.length > 4 && m !== "produit") o[m] = 1; };
  for (var k in (b && b.pharmacie) || {}) ajoute(b.pharmacie[k]);
  [].concat((b && b.stock_ferme) || []).forEach(ajoute);
  for (var n in o) l.push(n);
  return l;
}
function masqueProduit_(noms, texte) { var t = " " + masqueMots_(texte) + " "; return noms.some(function (n) { return t.indexOf(" " + n + " ") >= 0; }); }
function masqueChiffree_(noms, texte) {
  var t = masqueMots_(texte);
  if (t === "separer le lait") return false;                              // protection, sans chiffre : elle reste
  t = t.replace(MASQUE_NEUTRES, " ");
  return /[0-9%\u00b5\u03bc\u00bc-\u00be\u00b2\u00b3\u00b9\u2150-\u218f\u2460-\u24ff]/.test(masqueNorm_(texte)) || MASQUE_MOTS.test(t) || masqueProduit_(noms, texte);
}
/* jours de contrôle lus dans une phrase de recontrôle (« dans 2 jours », « demain ») ; duree = durée de traitement comptée */
function masqueJours_(texte, duree) {
  var x = masqueNorm_(texte), j = {}, m, i, l = [];
  if ((m = x.match(/pendant (\d+) jours?/))) for (i = 1; i <= Math.min(+m[1], 10); i++) j[i] = 1;
  var re = /(\d+)(?:\s*(?:a|ou)\s*\d+)?\s*jours?( apres la fin du traitement)?/g;
  while ((m = re.exec(x))) { if (x.slice(Math.max(0, m.index - 9), m.index).indexOf("pendant") >= 0) continue; j[+m[1] + (m[2] ? (Number(duree) || 0) : 0)] = 1; }
  if (/semaine/.test(x)) j[7] = 1;
  if (/chaque jour/.test(x) && !/pendant/.test(x)) j[1] = j[2] = j[3] = 1;
  if (/demain|\d+\s*h\b|heure|traite|repas|matin|soir|passage|24 h|tout de suite/.test(x)) j[1] = 1;
  for (var k in j) if (+k > 0 && +k <= 60) l.push(+k);
  return l.sort(function (a, b) { return a - b; });
}
/* la base servie : seulement les champs connus ; rien d'autre ne passe. consigne = phrase qui remplace un traitement */
function masqueBase_(b, consigne, duree) {
  if (!b || b.masque) return b;
  var noms = masqueNoms_(b), libre = function (x) { return typeof x === "string" && !masqueChiffree_(noms, x) ? x : ""; };
  var lignes = function (l) { return [].concat(l || []).map(libre).filter(function (x) { return x !== ""; }); };
  var titre = function (x, secours) { return masqueProduit_(noms, x) || /\b(?:dos(?:e|es|age)|delais?|veines?)\b|\d\s*(?:ml|mg|cc|ui|l)\b/.test(masqueNorm_(x)) ? secours : x; };
  var prendre = function (o, cles) { var r = {}; cles.forEach(function (k) { if (o && o[k] !== undefined) r[k] = o[k]; }); return r; };
  var question = function (q) {
    var r = prendre(q, ["cle", "commune", "texte", "type", "options", "unite", "auto", "materiel", "info", "si", "actif_si", "valeur_si_inactif", "obligatoire"]);
    if (r.texte !== undefined) r.texte = titre(r.texte, r.texte ? "Question " + (r.cle || "") : r.texte);
    var examen = q.type === "nombre" || !!q.materiel || MASQUE_EXAMENS.indexOf(q.cle) >= 0;
    if (q.aide) r.aide = examen ? (MASQUE_SOIN.test(masqueMots_(q.aide)) || masqueProduit_(noms, q.aide) ? "" : q.aide) : libre(q.aide);
    return r;
  };
  var recursif = function (o) {                                           // réglages de la ferme : jamais une phrase de soin
    if (Array.isArray(o)) return o.map(recursif);
    if (o && typeof o === "object") { var r = {}; for (var k in o) r[k] = recursif(o[k]); return r; }
    return typeof o === "string" ? titre(o, "") : o;
  };
  var niveaux = {}, communes = {}, soins = {}, k;
  for (k in b.niveaux || {}) {
    niveaux[k] = prendre(b.niveaux[k], ["nom", "message_auto"]);
    ["appel", "texte", "recontrole"].forEach(function (c) { niveaux[k][c] = libre(b.niveaux[k][c]); });
  }
  for (k in b.questions_communes || {}) communes[k] = question(b.questions_communes[k]);
  for (k in b.soins_simples || {}) {
    var s = b.soins_simples[k], reserve = Array.isArray(s.autorises) || !!s.autorises_reglage, cache = !!(s.produit || s.dose || masqueChiffree_(noms, s.nom));
    soins[k] = prendre(s, ["autorises", "autorises_reglage"]);
    soins[k].nom = cache && (!reserve || masqueChiffree_(noms, s.nom)) ? consigne : s.nom;
    soins[k].texte = libre(s.texte); soins[k].statut = libre(s.statut); if (s.reserve) soins[k].reserve = libre(s.reserve);
    if (cache) soins[k].masque = true;
  }
  var fiche = function (p) {
    var r = prendre(p, ["id", "type", "population", "statut", "suivi_jours"]);
    r.titre = titre(p.titre, "Fiche " + p.id); r.validation = prendre(p.validation, ["statut", "par", "date"]); r.masque = true;
    r.sections = [{ titre: "Traitement", lignes: [consigne] }];
    return r;
  };
  var chemin = function (c) {
    var r = prendre(c, ["id", "si", "niveau", "renvoi", "pathologies", "soins", "suivi_jours"]), t = c.traitement, avant = [].concat(c.consigne || []);
    r.quand = titre(c.quand, ""); r.appel = libre(c.appel); r.recontrole = libre(c.recontrole); r.consigne = lignes(avant);
    if (r.consigne.length < avant.length) r.consigne.push(consigne);
    if (t) { r.traitement = prendre(t, ["type", "ref", "etapes", "mode"]); r.traitement.texte = t.type === "protocole_valide" ? consigne : libre(t.texte) || (t.texte ? consigne : ""); }
    if (c.variantes) r.variantes = c.variantes.map(function (v) { var x = prendre(v, ["id", "statut", "active", "a_valider_par"]); x.titre = libre(v.titre); x.consigne = lignes(v.consigne); return x; });
    /* la phrase part, les jours de contrôle restent : « mieux, pareil, pire » est toujours rappelé aux mêmes dates */
    if (!(c.suivi_jours && c.suivi_jours.length)) {
      var j = masqueJours_(c.recontrole, duree); if (!j.length && c.niveau !== "vert") j = masqueJours_(((b.niveaux || {})[c.niveau] || {}).recontrole, duree);
      if (j.length) { r.suivi_jours = j; r.suivi_lu = true; }
    }
    return r;
  };
  return { masque: true, meta: b.meta, niveaux: niveaux, questions_communes: communes, soins_simples: soins,
    boutons: (b.boutons || []).map(function (x) { return prendre(x, ["id", "titre", "signes", "veau", "ajout"]); }),
    signes: (b.signes || []).map(function (x) { var r = prendre(x, ["id", "nom", "population"]); r.a_savoir = lignes(x.a_savoir); r.questions = (x.questions || []).map(question); r.chemins = (x.chemins || []).map(chemin); return r; }),
    protocoles_valides: (b.protocoles_valides || []).map(fiche), protocoles_pr: (b.protocoles_pr || []).map(fiche),
    pharmacie: {}, pathologies: b.pathologies, reglages: recursif(b.reglages || {}), stock_ferme: [] };
}
/* MASQUE:FIN */
const donneDose = (base, texte) => masqueChiffree_(masqueNoms_(base), texte);
const aideMontree = (base, q, mesure) => !q.aide || !MASQUER_ANCIENNES_DOSES || !(mesure ? MASQUE_SOIN.test(masqueMots_(q.aide)) || masqueProduit_(masqueNoms_(base), q.aide) : donneDose(base, q.aide)) ? q.aide || '' : '';
/* la base telle qu'on la garde et l'affiche : vidée ici aussi, si le serveur n'est pas encore à jour */
const baseMasquee = (base, consigne, duree) => MASQUER_ANCIENNES_DOSES ? masqueBase_(base, consigne, duree) : base;
/* F6 : l'ancienne base déjà gardée sur ce téléphone est vidée de ses doses et produits, tout de suite et même sans réseau (copie du module, et dernière
   réponse gardée par le socle) ; version vide : la prochaine lecture reprend celle du serveur */
function purgerAncienneBase(consigne, duree) {
  if (!MASQUER_ANCIENNES_DOSES) return;
  try {
    const c = LS.lire(CLE_BASE);
    if (c && c.base && !c.base.masque) { localStorage.removeItem(CLE_BASE); LS.ecrire(CLE_BASE, {version: '', recu: c.recu, base: baseMasquee(c.base, consigne, duree)}); }
  } catch (e) { try { localStorage.removeItem(CLE_BASE); } catch (x) { /* mémoire bloquée */ } }
  try {
    const l = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('arvorik_c1_sante.base|') && !/"masque":true/.test(localStorage.getItem(k) || '')) l.push(k); }
    l.forEach(k => localStorage.removeItem(k));
  } catch (e) { /* mémoire bloquée */ }
}
/* lignes à afficher : toutes si l'interrupteur est à false, sinon sans celles qui donnent une dose */
const sansDose = (base, lignes) => (lignes || []).filter(x => !MASQUER_ANCIENNES_DOSES || !donneDose(base, x));

/* ---------- images de comparaison (même contenu que docs/images_categories.json) ----------
   groupe = galerie montrée à une étape ; remplit = réponses données quand le salarié touche une image de la catégorie. */
const G1 = 'lait modifié seulement (grumeaux, aqueux)', G2 = 'lait modifié + quartier dur, chaud ou gonflé';
const IMAGES = {
  groupes: {
    temperature: "Écran du thermomètre (exemple de photo bien prise)",
    bhb: "Écran du lecteur BHB (exemple de photo bien prise)",
    cmt: "Palette CMT",
    bouses: "Bouses de vache adulte",
    veau_diarrhee: "Diarrhée du veau",
    veau_oeil: "Œil du veau (déshydratation)",
    ecoulement_vaginal: "Écoulement à la vulve / fouille vaginale",
    mamelle_lait: "Mamelle et premiers jets",
    oedeme: "Œdème de la mamelle",
    mastigram: "Test Mastigram+",
    boiterie: "Boiterie (note de locomotion 1 à 5)",
    pied: "Pied levé et lavé",
    etat_general: "État général (debout, couchée)",
    etat_corporel: "État corporel (note 2 à 4)",
    oeil: "Œil de vache ou de génisse",
    plaie: "Plaie, gonflement, abcès",
    veau_nombril: "Nombril du veau",
    matrice: "Ce qui sort de la vulve"
  },
  categories: [
    {id: 'temperature_ecran_lisible', groupe: 'temperature', titre: 'Écran lisible', montre: "Écran du thermomètre net, chiffre entier visible, sans reflet.", remplit: {}},
    {id: 'bhb_ecran_lisible', groupe: 'bhb', titre: 'Écran lisible', montre: "Écran du lecteur BHB net, chiffre et unité visibles.", remplit: {}},
    {id: 'cmt_negatif', groupe: 'cmt', titre: 'Négatif', montre: "Mélange liquide, aucun filament.", remplit: {CMT: 'négatif'}},
    {id: 'cmt_traces', groupe: 'cmt', titre: 'Traces', montre: "Léger dépôt qui disparaît en tournant la palette.", remplit: {CMT: 'traces'}},
    {id: 'cmt_1plus', groupe: 'cmt', titre: '+', montre: "Filaments nets, le mélange ne prend pas en gel.", remplit: {CMT: '+'}},
    {id: 'cmt_2plus', groupe: 'cmt', titre: '++', montre: "Mélange épais, début de gel.", remplit: {CMT: '++'}},
    {id: 'cmt_3plus', groupe: 'cmt', titre: '+++', montre: "Gel épais qui colle au fond de la coupelle.", remplit: {CMT: '+++'}},
    {id: 'bouses_normales', groupe: 'bouses', titre: 'Normales', montre: "Bouse en galette, se tient, légère dépression au centre.", remplit: {BOUSE: 'normales', SG09_GRAVE: 'non'}},
    {id: 'bouses_liquides', groupe: 'bouses', titre: 'Liquides', montre: "Bouse qui coule, éclabousse, ne fait pas de galette.", remplit: {BOUSE: 'liquides (diarrhée)', SG09_GRAVE: 'non'}},
    {id: 'bouses_seches', groupe: 'bouses', titre: 'Sèches, rares, collantes', montre: "Bouse en boules ou en tas épais, collante, peu abondante.", remplit: {BOUSE: 'rares, sèches ou collantes'}},
    {id: 'bouses_sang', groupe: 'bouses', titre: 'Noires ou avec du sang', montre: "Bouse noire (goudron) ou avec du sang rouge, des caillots.", remplit: {BOUSE: 'noires ou avec du sang', SG09_GRAVE: 'oui'}},
    {id: 'bouses_fibrine', groupe: 'bouses', titre: 'Peaux, glaires, caillots', montre: "Bouse avec des peaux (fibrine), des glaires ou des caillots.", remplit: {SG09_GRAVE: 'oui'}},
    {id: 'veau_bouse_normale', groupe: 'veau_diarrhee', titre: 'Normale', montre: "Bouse de veau pâteuse, jaune à brun clair.", remplit: {SV01_SANG: 'non'}},
    {id: 'veau_diarrhee_jaune', groupe: 'veau_diarrhee', titre: 'Jaune liquide', montre: "Diarrhée jaune, liquide.", remplit: {SV01_SANG: 'non'}},
    {id: 'veau_diarrhee_blanche', groupe: 'veau_diarrhee', titre: 'Blanche ou grise', montre: "Diarrhée blanchâtre ou grise, pâteuse à liquide.", remplit: {SV01_SANG: 'non'}},
    {id: 'veau_diarrhee_aqueuse', groupe: 'veau_diarrhee', titre: "Comme de l'eau", montre: "Diarrhée très liquide, aqueuse, verdâtre ou claire.", remplit: {SV01_SANG: 'non'}},
    {id: 'veau_diarrhee_sang_glaires', groupe: 'veau_diarrhee', titre: 'Sang ou glaires', montre: "Diarrhée avec du sang ou des glaires (coccidiose possible).", remplit: {SV01_SANG: 'oui'}},
    {id: 'veau_oeil_normal', groupe: 'veau_oeil', titre: 'Œil normal', montre: "Œil bien rond, au ras de l'orbite.", remplit: {SV01_OEIL: 'non'}},
    {id: 'veau_oeil_enfonce_peu', groupe: 'veau_oeil', titre: 'Un peu enfoncé (2-3 mm)', montre: "Petit creux entre l'œil et la paupière.", remplit: {SV01_OEIL: 'un peu (2-3 mm)'}},
    {id: 'veau_oeil_enfonce_net', groupe: 'veau_oeil', titre: 'Très enfoncé (4 mm ou plus)', montre: "Œil nettement au fond de l'orbite, creux bien visible.", remplit: {SV01_OEIL: 'nettement (4 mm ou plus)'}},
    {id: 'ecoulement_vaginal_clair', groupe: 'ecoulement_vaginal', titre: 'Clair et filant', montre: "Glaire claire, filante (souvent normale, chaleur).", remplit: {SG13_ASPECT: 'clair et filant'}},
    {id: 'ecoulement_vaginal_purulent', groupe: 'ecoulement_vaginal', titre: 'Blanc ou jaune, crémeux', montre: "Pus blanc ou jaune, crémeux, sur le gant.", remplit: {SG13_ASPECT: 'blanc ou jaune, crémeux'}},
    {id: 'ecoulement_vaginal_malodorant', groupe: 'ecoulement_vaginal', titre: 'Brun ou rouge, qui pue', montre: "Liquide brun-rouge, fétide (métrite grave).", remplit: {SG13_ASPECT: 'brun ou rouge, liquide, qui pue'}},
    {id: 'mamelle_saine', groupe: 'mamelle_lait', titre: 'Mamelle et lait normaux', montre: "Quartiers souples, lait blanc homogène sur le bol à fond noir.", remplit: {MAMELLE: 'non', SG08_GANGRENE: 'non'}},
    {id: 'lait_grumeaux', groupe: 'mamelle_lait', titre: 'Grumeaux', montre: "Grumeaux ou flocons sur le bol à fond noir.", remplit: {MAMELLE: 'oui', SG08_GRADE: G1}},
    {id: 'lait_aqueux', groupe: 'mamelle_lait', titre: 'Lait aqueux', montre: "Lait clair, jaunâtre ou comme de l'eau.", remplit: {MAMELLE: 'oui', SG08_GRADE: G1}},
    {id: 'lait_sang', groupe: 'mamelle_lait', titre: 'Sang dans le lait', montre: "Lait rosé ou avec des traces de sang.", remplit: {MAMELLE: 'oui', SG08_GRADE: G1}},
    {id: 'mamelle_quartier_dur', groupe: 'mamelle_lait', titre: 'Quartier dur, gonflé', montre: "Un quartier plus gros, dur au toucher.", remplit: {MAMELLE: 'oui', SG08_GRADE: G2}},
    {id: 'mamelle_quartier_rouge_chaud', groupe: 'mamelle_lait', titre: 'Quartier rouge, chaud', montre: "Peau du quartier rouge, chaude, douloureuse.", remplit: {MAMELLE: 'oui', SG08_GRADE: G2}},
    {id: 'mamelle_gangrene', groupe: 'mamelle_lait', titre: 'Quartier froid, violet ou noir', montre: "Quartier froid, violet à noir, sécrétion qui pue (urgence).", remplit: {MAMELLE: 'oui', SG08_GRADE: G2, SG08_GANGRENE: 'oui'}},
    {id: 'mamelle_oedeme_leger', groupe: 'oedeme', titre: 'Œdème léger', montre: "Mamelle gonflée, le doigt laisse une marque, trayons normaux.", remplit: {SG18_GROS: 'non'}},
    {id: 'mamelle_oedeme_fort', groupe: 'oedeme', titre: 'Œdème très fort', montre: "Mamelle énorme, trayons écartés, peau qui craque, marche mal.", remplit: {SG18_GROS: 'oui'}},
    {id: 'mastigram_positif', groupe: 'mastigram', titre: 'Positif : 2 barrettes roses', montre: "Les 2 barrettes roses (Gram +).", remplit: {SG08_MASTI: 'positif (2 barrettes roses)'}},
    {id: 'mastigram_negatif', groupe: 'mastigram', titre: 'Négatif : barrette du haut', montre: "Seule la barrette du haut est rose.", remplit: {SG08_MASTI: 'négatif (seule la barrette du haut)'}},
    {id: 'mastigram_rate', groupe: 'mastigram', titre: 'Raté : aucune barrette', montre: "Aucune barrette rose (test à refaire).", remplit: {SG08_MASTI: 'aucune barrette rose (test raté)'}},
    {id: 'boiterie_score_1', groupe: 'boiterie', titre: 'Note 1 : marche normale', montre: "Dos plat debout et en marchant, pas réguliers.", remplit: {BOITE: 'non', SG05_APPUI: 'normalement'}},
    {id: 'boiterie_score_2', groupe: 'boiterie', titre: 'Note 2 : dos un peu voûté', montre: "Dos plat debout, voûté en marchant, pas encore de boiterie nette.", remplit: {BOITE: 'oui', SG05_APPUI: 'normalement'}},
    {id: 'boiterie_score_3', groupe: 'boiterie', titre: 'Note 3 : boite un peu', montre: "Dos voûté debout et en marchant, pas raccourcis d'une patte.", remplit: {BOITE: 'oui', SG05_APPUI: 'un peu'}},
    {id: 'boiterie_score_4', groupe: 'boiterie', titre: 'Note 4 : boite nettement', montre: "Dos voûté, épargne nettement une patte.", remplit: {BOITE: 'oui', SG05_APPUI: 'un peu'}},
    {id: 'boiterie_score_5', groupe: 'boiterie', titre: 'Note 5 : ne pose plus le pied', montre: "Refuse d'appuyer sur une patte.", remplit: {BOITE: 'oui', SG05_APPUI: 'pas du tout'}},
    {id: 'pied_normal', groupe: 'pied', titre: 'Rien de visible', montre: "Pied propre, onglons et peau normaux.", remplit: {SG05_PIED: 'rien de visible'}},
    {id: 'pied_panaris', groupe: 'pied', titre: 'Panaris (entre les onglons)', montre: "Gonflé entre les onglons, crevasse, odeur forte.", remplit: {SG05_PIED: 'entre les onglons : gonflé, crevasse, odeur forte'}},
    {id: 'pied_mortellaro', groupe: 'pied', titre: 'Mortellaro (fraise)', montre: "Plaie rouge, en fraise, derrière le pied au-dessus du talon.", remplit: {SG05_PIED: 'plaie rouge (fraise) derrière le pied, au-dessus du talon'}},
    {id: 'pied_sole_corps_etranger', groupe: 'pied', titre: 'Caillou, clou, trou dans la sole', montre: "Corps étranger ou trou noir dans la sole.", remplit: {SG05_PIED: 'caillou, clou ou trou dans la sole'}},
    {id: 'articulation_gonflee', groupe: 'pied', titre: 'Articulation gonflée', montre: "Genou, jarret ou boulet gonflé.", remplit: {SG05_ARTIC: 'oui'}},
    {id: 'etat_debout_normal', groupe: 'etat_general', titre: 'Debout, marche bien', montre: "Vache debout, tête haute, attentive.", remplit: {DEBOUT: 'debout, marche bien'}},
    {id: 'etat_se_leve_peine', groupe: 'etat_general', titre: 'Se lève avec peine', montre: "Vache qui se relève en plusieurs fois, reste à genoux.", remplit: {DEBOUT: 'debout, se lève avec peine'}},
    {id: 'etat_couchee', groupe: 'etat_general', titre: 'Couchée, ne se relève pas', montre: "Vache couchée, n'arrive pas à se relever.", remplit: {DEBOUT: 'couchée, ne se relève pas'}},
    {id: 'etat_corporel_2', groupe: 'etat_corporel', titre: 'Note 2 : maigre', montre: "Côtes et pointes des hanches très visibles.", remplit: {}},
    {id: 'etat_corporel_2_5', groupe: 'etat_corporel', titre: 'Note 2,5', montre: "Côtes visibles, pointes des hanches marquées.", remplit: {}},
    {id: 'etat_corporel_3', groupe: 'etat_corporel', titre: 'Note 3', montre: "Côtes à peine visibles, hanches arrondies.", remplit: {}},
    {id: 'etat_corporel_3_5', groupe: 'etat_corporel', titre: 'Note 3,5', montre: "Côtes non visibles, dos plat et couvert.", remplit: {}},
    {id: 'etat_corporel_4', groupe: 'etat_corporel', titre: 'Note 4 : grasse', montre: "Gras à la base de la queue, hanches noyées.", remplit: {}},
    {id: 'oeil_pleure', groupe: 'oeil', titre: 'Pleure seulement', montre: "Larmes qui coulent, œil clair.", remplit: {SG21_ASPECT: 'pleure seulement'}},
    {id: 'oeil_tache_blanche', groupe: 'oeil', titre: 'Tache blanche ou bleue', montre: "Tache blanche ou bleutée sur l'œil (kératite).", remplit: {SG21_ASPECT: 'tache blanche ou bleue'}},
    {id: 'oeil_gonfle_blesse', groupe: 'oeil', titre: 'Gonflé ou blessé', montre: "Paupières gonflées, plaie autour de l'œil.", remplit: {SG21_ASPECT: 'gonflé ou blessé'}},
    {id: 'plaie_ouverte', groupe: 'plaie', titre: 'Plaie ouverte', montre: "Peau ouverte, plaie qui saigne ou suinte.", remplit: {SG17_TYPE: 'plaie ouverte'}},
    {id: 'plaie_abces', groupe: 'plaie', titre: 'Abcès (mou et chaud)', montre: "Boule molle, chaude, sous la peau.", remplit: {SG17_TYPE: 'gonflement mou et chaud (abcès ?)'}},
    {id: 'plaie_crepite', groupe: 'plaie', titre: 'Gonflement qui crépite', montre: "Gonflement qui crépite sous la main (urgence).", remplit: {SG17_TYPE: 'gonflement qui crépite sous la main'}},
    {id: 'trayon_blesse', groupe: 'plaie', titre: 'Trayon blessé', montre: "Trayon coupé, écrasé ou crevassé.", remplit: {SG17_TYPE: 'trayon blessé', SG01_TRAYON: 'oui'}},
    {id: 'veau_nombril_normal', groupe: 'veau_nombril', titre: 'Nombril normal', montre: "Nombril fin, sec, pas chaud.", remplit: {SV03_CHAUD: 'non', SV03_PUS: 'non', SV03_HERNIE: 'non'}},
    {id: 'veau_nombril_gonfle', groupe: 'veau_nombril', titre: 'Gros et chaud', montre: "Nombril gros, chaud, douloureux.", remplit: {SV03_CHAUD: 'oui'}},
    {id: 'veau_nombril_pus', groupe: 'veau_nombril', titre: 'Coule (pus)', montre: "Nombril qui coule, pus.", remplit: {SV03_CHAUD: 'oui', SV03_PUS: 'oui'}},
    {id: 'veau_hernie', groupe: 'veau_nombril', titre: 'Hernie (boule molle)', montre: "Boule molle qui rentre quand on appuie.", remplit: {SV03_HERNIE: 'oui'}},
    {id: 'prolapsus_uterin', groupe: 'matrice', titre: 'Matrice sortie', montre: "Grosse masse rouge après le vêlage (matrice).", remplit: {SG24_QUOI: 'grosse masse rouge après le vêlage (matrice)'}},
    {id: 'prolapsus_vaginal', groupe: 'matrice', titre: 'Vagin sorti', montre: "Boule rose quand elle est couchée, avant le vêlage.", remplit: {SG24_QUOI: 'boule rose qui sort quand elle est couchée, avant le vêlage (vagin)'}}
  ]
};
const catsDuGroupe = g => IMAGES.categories.filter(c => c.groupe === g);

/* ---------- étapes d'observation avec photo (clé de question → galerie) ---------- */
const ETAPES = {
  TEMP: {groupe: 'temperature', lire: true, titre: "Photo de l'écran du thermomètre", aide: "Le chiffre doit être lisible. L'appli le lit, tu vérifies."},
  TEMPV: {groupe: 'temperature', lire: true, titre: "Photo de l'écran du thermomètre", aide: "Le chiffre doit être lisible. L'appli le lit, tu vérifies."},
  BHB: {groupe: 'bhb', lire: true, titre: "Photo de l'écran du lecteur BHB", aide: "Le chiffre doit être lisible. L'appli le lit, tu vérifies."},
  CMT: {groupe: 'cmt', lire: true, titre: 'Photo de la palette CMT', aide: 'Les 4 coupelles bien visibles, palette penchée.'},
  BOUSE: {groupe: 'bouses', titre: 'Photo des bouses'},
  SG09_GRAVE: {groupe: 'bouses', titre: 'Photo de la bouse'},
  SV01_SANG: {groupe: 'veau_diarrhee', titre: 'Photo de la diarrhée du veau'},
  SV01_OEIL: {groupe: 'veau_oeil', titre: "Photo de l'œil du veau, de côté"},
  SG13_ASPECT: {groupe: 'ecoulement_vaginal', titre: "Photo de l'écoulement (sur le gant de fouille)"},
  MAMELLE: {groupe: 'mamelle_lait', titre: 'Photo de la mamelle et des premiers jets (bol à fond noir)'},
  SG08_GRADE: {groupe: 'mamelle_lait', titre: 'Photo du quartier et des premiers jets (bol à fond noir)'},
  SG08_MASTI: {groupe: 'mastigram', titre: 'Photo du test Mastigram+'},
  SG18_GROS: {groupe: 'oedeme', titre: 'Photo de la mamelle, de côté'},
  BOITE: {groupe: 'boiterie', titre: 'Photo de la vache debout, de côté (le dos)'},
  SG05_APPUI: {groupe: 'boiterie', titre: 'Photo de la vache debout, de côté (le dos)'},
  SG05_PIED: {groupe: 'pied', titre: 'Photo du pied levé et lavé'},
  DEBOUT: {groupe: 'etat_general', titre: "Photo de l'animal entier"},
  SG21_ASPECT: {groupe: 'oeil', titre: "Photo de l'œil"},
  SG17_TYPE: {groupe: 'plaie', titre: 'Photo de la plaie ou du gonflement'},
  SV03_CHAUD: {groupe: 'veau_nombril', titre: 'Photo du nombril'},
  SG24_QUOI: {groupe: 'matrice', titre: 'Photo de ce qui sort'},
  PHOTO: {groupe: '', titre: 'Photo pour Kevin'}
};
/* galerie de la question « Photo » générale, selon le signe */
const GROUPE_PHOTO_SIGNE = {SG05: 'pied', SG08: 'mamelle_lait', SG09: 'bouses', SG13: 'ecoulement_vaginal', SG17: 'plaie', SG20: 'etat_corporel', SG21: 'oeil', SG24: 'matrice', SV01: 'veau_diarrhee'};
const RAISONS = ['appareil en panne', 'animal dangereux', 'urgence', 'autre : …'];
const PLAGES = {TEMP: [30, 44], TEMPV: [30, 44], BHB: [0, 10], JV: [0, 999], AGEV: [0, 999], SV01_PLI: [0, 30], SG10_FR: [5, 150], SV06_BRIX: [5, 40], SG12_HEURES: [0, 500]};

/* ---------- v0.5 : problèmes classés par GRAVITÉ (écran « Qu'est-ce qui ne va pas ? ») ----------
   Proposition de Claude, À VALIDER PAR LE VÉTÉRINAIRE : pour chaque problème (signe de la base santé),
   u = urgence, c = risque de complication, m = risque de mortalité (0 à 3) et la couleur :
   rouge = appeler tout de suite (ordre d'appel de la base), orange = soigner aujourd'hui, jaune = surveiller.
   Une table « gravite » dans la base santé (validée par le vétérinaire) passe avant ; un réglage de Kevin (sante.gravite, JSON) passe avant tout.
   La couleur ne remplace pas le niveau donné par la fiche après les vérifications (la fiche peut monter au rouge). */
const GRAVITE_PROPOSEE = {
  SG14: {u: 3, c: 3, m: 3, couleur: 'rouge'}, SG07: {u: 3, c: 3, m: 3, couleur: 'rouge'}, SG24: {u: 3, c: 3, m: 3, couleur: 'rouge'},
  SG22: {u: 3, c: 3, m: 3, couleur: 'rouge'}, SG11: {u: 3, c: 2, m: 3, couleur: 'rouge'}, SG06: {u: 3, c: 3, m: 2, couleur: 'rouge'},
  SV04: {u: 3, c: 3, m: 3, couleur: 'rouge'}, SV07: {u: 3, c: 2, m: 3, couleur: 'rouge'},
  SG16: {u: 2, c: 3, m: 2, couleur: 'orange'}, SG10: {u: 2, c: 2, m: 2, couleur: 'orange'}, SG04: {u: 2, c: 2, m: 2, couleur: 'orange'},
  SG23: {u: 2, c: 2, m: 2, couleur: 'orange'}, SG08: {u: 2, c: 2, m: 1, couleur: 'orange'}, SG15: {u: 2, c: 2, m: 1, couleur: 'orange'},
  SG02: {u: 2, c: 2, m: 1, couleur: 'orange'}, SG19: {u: 2, c: 2, m: 1, couleur: 'orange'}, SG12: {u: 2, c: 2, m: 1, couleur: 'orange'},
  SG13: {u: 2, c: 2, m: 1, couleur: 'orange'}, SG17: {u: 2, c: 2, m: 1, couleur: 'orange'}, SG09: {u: 2, c: 1, m: 1, couleur: 'orange'},
  SG01: {u: 2, c: 1, m: 1, couleur: 'orange'}, SG99: {u: 2, c: 1, m: 1, couleur: 'orange'},
  SV01: {u: 2, c: 2, m: 3, couleur: 'orange'}, SV02: {u: 2, c: 3, m: 2, couleur: 'orange'}, SV06: {u: 2, c: 2, m: 2, couleur: 'orange'},
  SV03: {u: 2, c: 2, m: 1, couleur: 'orange'}, SV05: {u: 2, c: 2, m: 1, couleur: 'orange'},
  SG05: {u: 1, c: 2, m: 0, couleur: 'jaune'}, SG20: {u: 1, c: 1, m: 1, couleur: 'jaune'}, SG21: {u: 1, c: 1, m: 0, couleur: 'jaune'},
  SG18: {u: 1, c: 1, m: 0, couleur: 'jaune'}, SG03: {u: 1, c: 1, m: 0, couleur: 'jaune'}
};
const COULEURS = ['rouge', 'orange', 'jaune'];
/* gravité retenue pour chaque problème : réglage de Kevin > table validée de la base > proposition ci-dessus > orange par défaut */
function graviteDe(base, ctx) {
  const g = {}, b = (base && base.gravite) || null, valide = !!(b && (b.valide_par || b.validee_par));
  let r = reg(ctx, 'sante.gravite', '');
  if (typeof r === 'string' && r.trim()) { try { r = JSON.parse(r); } catch (e) { r = null; } }
  const lire = (x, source) => {
    if (!x) return null;
    const o = typeof x === 'string' ? {couleur: x} : Object.assign({}, x);
    if (!COULEURS.includes(o.couleur)) o.couleur = (o.u || 0) >= 3 ? 'rouge' : (o.u || 0) >= 2 || (o.c || 0) + (o.m || 0) >= 4 ? 'orange' : 'jaune';
    ['u', 'c', 'm'].forEach(k => { o[k] = Number(o[k]) || 0; });
    o.source = source; return o;
  };
  ((base && base.signes) || []).forEach(s => {
    g[s.id] = lire(r && typeof r === 'object' ? r[s.id] : null, 'reglage') || lire(b && (b.problemes || b)[s.id], valide ? 'base' : 'base_a_valider')
      || lire(GRAVITE_PROPOSEE[s.id], 'proposition') || {couleur: 'orange', u: 2, c: 1, m: 1, source: 'defaut'};
  });
  g._valide = valide && !(r && typeof r === 'object' && Object.keys(r).length);
  g._validePar = valide ? (b.valide_par || b.validee_par) + (b.date ? ' le ' + b.date : '') : '';
  return g;
}
/* problèmes d'une catégorie (vache, génisse, veau), du plus grave au moins grave */
function problemesTries(base, cat, grav) {
  const rang = {rouge: 0, orange: 1, jaune: 2}, ordre = {};
  ((base && base.signes) || []).forEach((s, i) => { ordre[s.id] = i; });
  return ((base && base.signes) || []).filter(s => !cat || !(s.population || []).length || s.population.includes(cat)).map(s => Object.assign({id: s.id, nom: s.nom}, grav[s.id] || {}))
    .sort((a, b) => rang[a.couleur] - rang[b.couleur] || b.u - a.u || b.m - a.m || b.c - a.c || ordre[a.id] - ordre[b.id]);
}
/* ---------- v0.5 : jours de contrôle après le soin ----------
   fiche TS (suivi_jours, validé par le vétérinaire) > chemin (suivi_jours) > texte du recontrôle (« Dans 2 jours », « Demain »,
   « Matin et soir pendant 3 jours », « bilan 21 jours après la fin du traitement »…) > réglage sante.suivi.jours_defaut. */
function joursDuTexte(t, dureeTraitement) {
  const x = sansAccent(String(t || '')).toLowerCase(), j = new Set();
  let m;
  if ((m = x.match(/pendant (\d+) jours?/))) { for (let i = 1; i <= Math.min(+m[1], 10); i++) j.add(i); }
  const re = /(\d+)(?:\s*(?:a|à|ou)\s*\d+)?\s*jours?( apres la fin du traitement)?/g;
  while ((m = re.exec(x))) { if (x.slice(Math.max(0, m.index - 9), m.index).includes('pendant')) continue; j.add(+m[1] + (m[2] ? (Number(dureeTraitement) || 0) : 0)); }
  if (/semaine/.test(x)) j.add(7);
  if (/chaque jour/.test(x) && !/pendant/.test(x)) [1, 2, 3].forEach(i => j.add(i));
  if (/demain|\d+\s*h\b|heure|traite|repas|matin|soir|passage|24 h|tout de suite/.test(x)) j.add(1);
  return [...j].filter(n => n > 0 && n <= 60).sort((a, b) => a - b);
}
function joursSuivi(fiche, chemin, niveau, opts) {
  const o = opts || {}, propres = l => [...new Set((l || []).map(Number).filter(n => n > 0 && n <= 60))].sort((a, b) => a - b);
  if (fiche && Array.isArray(fiche.suivi_jours) && fiche.suivi_jours.length) return {jours: propres(fiche.suivi_jours), source: 'fiche'};
  if (chemin && Array.isArray(chemin.suivi_jours) && chemin.suivi_jours.length) return {jours: propres(chemin.suivi_jours), source: chemin.suivi_lu ? 'texte' : 'chemin'};
  const t = joursDuTexte(chemin && chemin.recontrole, o.duree);
  if (t.length) return {jours: t, source: 'texte'};
  if (niveau === 'vert') return {jours: [], source: 'aucun'};
  const n = joursDuTexte(o.texteNiveau, o.duree);
  if (n.length) return {jours: n, source: 'texte'};
  return {jours: propres(o.defaut || [1, 3]), source: 'defaut'};
}
function ajouterJours(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }

/* ---------- moteur (règles de meta.moteur de la base santé) ---------- */
function egal(x, y) {
  const nx = numD(x), ny = numD(y);
  if (typeof y === 'number' && nx !== null) return nx === y;
  if (typeof x === 'number' && ny !== null) return x === ny;
  return String(x) === String(y);
}
function cond(c, rep) {
  const a = rep[c.q], val = c.val;
  if (vide(a)) return false;                                   // question sans réponse : condition fausse
  switch (c.op) {
    case '=': return Array.isArray(a) ? a.some(x => egal(x, val)) : egal(a, val);
    case '!=': return Array.isArray(a) ? !a.some(x => egal(x, val)) : !egal(a, val);
    case 'in': return (val || []).some(v => Array.isArray(a) ? a.some(x => egal(x, v)) : egal(a, v));
    case '<': case '<=': case '>': case '>=': {
      const n = numD(a), v = Number(val); if (n === null) return false;
      return c.op === '<' ? n < v : c.op === '<=' ? n <= v : c.op === '>' ? n > v : n >= v;
    }
    case 'entre': { const n = numD(a); return n !== null && n >= Number(val[0]) && n <= Number(val[1]); }
    default: return false;
  }
}
function evaluer(signe, rep) { return ((signe && signe.chemins) || []).find(ch => (ch.si || []).every(c => cond(c, rep))) || null; }

/* complète la base reçue : questions communes, index des signes et des fiches */
function preparer(base) {
  const qc = base.questions_communes || {};
  base._signes = {}; base._fiches = {};
  (base.signes || []).forEach(s => {
    s.questions = (s.questions || []).map(q => (q.commune && qc[q.cle]) ? Object.assign({}, qc[q.cle], q) : q);
    (s.chemins || []).forEach(ch => { ch.soins = (ch.soins || []).map(x => typeof x === 'string' ? x : x.id); });
    base._signes[s.id] = s;
  });
  (base.protocoles_valides || []).forEach(p => { base._fiches[p.id] = p; });
  (base.protocoles_pr || []).forEach(p => { base._fiches[p.id] = p; });
  base.pharmacie = base.pharmacie || {}; base.soins_simples = base.soins_simples || {}; base.niveaux = base.niveaux || {};
  return base;
}
function signesDuBouton(base, b, cat) {
  const S = base._signes;
  if (cat === 'veau' && b.veau && S[b.veau]) return [b.veau];
  return (b.signes || []).filter(id => S[id] && (!cat || !(S[id].population || []).length || S[id].population.includes(cat)));
}

/* étapes photo : celles du module, complétées ou remplacées par base.reglages.photos.etapes (ex. vache entière, SA4) */
function etapesDe(base) {
  const e = {}, b = deBase(base, 'photos.etapes') || {};
  Object.keys(ETAPES).forEach(k => { e[k] = Object.assign({}, ETAPES[k]); });
  Object.keys(b).forEach(k => { if (b[k] && typeof b[k] === 'object') e[k] = Object.assign({}, e[k] || {}, b[k]); });
  return e;
}
/* question qui dépend d'un réglage (ex. test Mastigram+ pas encore à la ferme → « actif_si »: "mastigram.disponible") */
function questionActive(ctx, base, q) { return !q.actif_si || vrai(regBase(ctx, base, q.actif_si, false)); }
/* question posée seulement si ses conditions « si » sont vraies (ex. BHB seulement si elle mange mal) */
function questionVisible(q, rep) { return !(q.si && q.si.length) || q.si.every(c => cond(c, rep)); }
/* soin réservé (ex. drench : salariés formés) : Kevin, ou prénom dans la liste (réglage de Kevin, sinon liste de la base) */
function autorise(ctx, base, soin, u) {
  if (!soin || (!Array.isArray(soin.autorises) && !soin.autorises_reglage)) return {reserve: false, ok: true, liste: []};
  const liste = soin.autorises_reglage ? listeBase(ctx, base, soin.autorises_reglage) : [];
  const l = liste.length ? liste : enListe(soin.autorises || []);
  return {reserve: true, ok: estKevin(u) || l.map(norm).includes(norm((u || {}).prenom)), liste: l};
}

/* ---------- traitements : Choix_traitements (validé véto) sinon « retenu » de la fiche TS ---------- */
const nomPh = (base, k) => (base.pharmacie[k] && base.pharmacie[k].nom) || k;
function pharmaParNom(base, nom) {
  const n = norm(nom), ph = base.pharmacie;
  if (!n) return null;
  for (const k in ph) if (norm(ph[k].nom) === n || norm(k) === n) return k;
  for (const k in ph) { const m = norm(ph[k].nom); if (m.length > 3 && (m.startsWith(n) || n.startsWith(m))) return k; }
  return null;
}
const optionDe = (e, k) => [...(e.options || []), ...(e.tous || [])].find(o => o.p === k) || null;
const numEtape = s => { const m = String(s ?? '').match(/^\s*(\d+)/); return m ? +m[1] : null; };
const estOui = v => norm(v) === 'oui';
function choixValide(choix, ts, n) {
  return (choix || []).filter(r => r.protocole === ts && numEtape(r.etape) === n && estOui(r.valide_veto))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;
}
function produitsEtape(base, ts, n, choix) {
  const p = base._fiches[ts], e = p && p.etapes && p.etapes[n - 1];
  if (!e) return null;
  const lignes = [], vus = new Set();
  const ajouter = (nom, role) => {
    const k = pharmaParNom(base, nom), o = k ? optionDe(e, k) : null, ph = k ? base.pharmacie[k] : null;
    const l = {nom: ph ? ph.nom : String(nom).trim(), role, dose: (o && o.dose) || null, rythme: (o && o.rythme) || '', note: (o && o.note) || '',
      alerte: (o && o.alerte) || '', delaiLait: (ph && ph.delai_lait) || '', delaiViande: (ph && ph.delai_viande) || '', classe: (ph && ph.classe) || ''};
    if (vus.has(norm(l.nom))) return; vus.add(norm(l.nom)); lignes.push(l);
  };
  const decoupe = s => String(s || '').split('+').map(x => x.trim()).filter(Boolean);
  const ch = choixValide(choix, ts, n);
  let source;
  if (ch && decoupe(ch.produit_retenu).length) {
    decoupe(ch.produit_retenu).forEach(x => ajouter(x, 'Proposition 1'));
    decoupe(ch.produit_secours).forEach(x => ajouter(x, 'Proposition 2 (si pas en stock)'));
    source = {type: 'choix', date: ch.date || ''};
  } else if (ch) {
    source = {type: 'sans_produit'};
  } else if (e.retenu) {
    ajouter(nomPh(base, e.retenu), 'Proposition 1'); source = {type: 'fiche'};
  } else if ((e.options || []).length === 1) {
    ajouter(nomPh(base, e.options[0].p), 'Proposition 1'); source = {type: 'fiche'};
  } else if ((e.options || []).length > 1) {
    source = {type: 'a_choisir', noms: e.options.map(o => nomPh(base, o.p))};
  } else source = {type: (e.tous || []).length ? 'fiche' : 'sans_produit'};
  (e.tous || []).forEach(o => ajouter(nomPh(base, o.p), 'Pour toutes'));
  const attente = (choix || []).filter(r => r.protocole === ts && numEtape(r.etape) === n && !estOui(r.valide_veto));
  return {fiche: p, etape: e, n, lignes, source, attente};
}

/* ---------- données de démonstration : structure de la base (3 signes), textes, produits et doses INVENTÉS.
   La vraie base santé n'est jamais dans ce dépôt public : elle est servie par l'API (Drive). ---------- */
/* DEMO_BASE:DEBUT */
const DEMO_BASE = {"meta":{"nom":"Démo (3 signes, contenu inventé)","version":"demo-v3-2026-12-06","date":"2026-12-06","statut":"DÉMO : structure de la base, textes et produits inventés. Pas une consigne réelle.","moteur":{"ordre":"Poser les questions du signe dans l'ordre (celles marquées « auto » sont pré-remplies depuis Horizon, le salarié peut corriger). Puis lire les chemins dans l'ordre : le 1er dont toutes les conditions sont vraies donne la consigne.","conditions":"q = clé de la question ; op parmi =, !=, in (val = liste), <, <=, >, >=, entre (val = [min, max] inclus). Une question sans réponse rend la condition fausse."}},"niveaux":{"rouge":{"nom":"URGENT","appel":"Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire)","texte":"Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire). Rester près de l'animal. Faire seulement les gestes de la fiche.","recontrole":"Rester près de l'animal jusqu'à l'arrivée de Kevin ou du vétérinaire. Personne ne répond : rappeler toutes les 10 minutes.","message_auto":true},"orange":{"nom":"DANS L'HEURE","appel":"Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire)","texte":"Prévenir Kevin dans l'heure (sinon Xavier). Faire les premiers soins de la fiche en attendant.","recontrole":"Dans 2 h : revoir l'animal (température, appétit) ; Kevin n'a pas rappelé : rappeler.","message_auto":false},"jaune":{"nom":"À SOIGNER","appel":"Pas d'appel : Kevin le voit au bilan du jour dans l'appli","texte":"Faire les soins de la fiche, tout noter dans l'appli. Kevin le voit au bilan du jour.","recontrole":"Demain matin, au passage santé.","message_auto":false},"vert":{"nom":"SURVEILLER","appel":"Pas d'appel","texte":"Rien d'urgent. Refaire le contrôle au moment indiqué.","recontrole":"Demain matin, au passage santé.","message_auto":false}},"boutons":[{"id":"B01","titre":"Boite","signes":["SG05"],"veau":"SV05"},{"id":"B02","titre":"Température","signes":["SG04"],"veau":"SV02"},{"id":"B03","titre":"Mammite","signes":["SG08"]},{"id":"B04","titre":"Diarrhée","signes":["SG09"],"veau":"SV01"},{"id":"B05","titre":"Ne vient plus au robot","signes":["SG01"]},{"id":"B06","titre":"Respire mal","signes":["SG10"],"veau":"SV02"},{"id":"B07","titre":"Veau malade","signes":["SV01","SV02","SV03","SV04","SV05","SV07","SV06","SG21","SG17","SG22","SG99"]},{"id":"B08","titre":"Couchée / se lève mal","signes":["SG06"],"ajout":true,"note":"Vêlée depuis 3 jours ou moins : l'appli passe toute seule à « Couchée après vêlage »."},{"id":"B09","titre":"Ne mange plus","signes":["SG02"],"veau":"SV04","ajout":true},{"id":"B10","titre":"Autre signe","ajout":true,"signes":["SG03","SG07","SG11","SG12","SG13","SG14","SG15","SG16","SG17","SG18","SG19","SG20","SG21","SG22","SG23","SG24","SG99"]}],"signes":[{"id":"SG04","nom":"Température (fièvre ou trop basse)","population":["vache","génisse"],"note":null,"a_savoir":["Démo : extrait d'exemple, pas une consigne réelle."],"questions":[{"cle":"TEMP","commune":true},{"cle":"DEBOUT","commune":true},{"cle":"APPETIT","commune":true},{"cle":"CHALEUR","commune":true},{"cle":"GESTANTE","commune":true},{"cle":"JV","commune":true},{"cle":"SG04_AUTRE","texte":"Tu vois aussi :","type":"choix","options":["lait anormal ou quartier dur","boiterie","toux ou respire vite","diarrhée","écoulement à la vulve","rien d'autre"],"commune":false}],"chemins":[{"id":"SG04-C1","quand":"41 °C ou plus","si":[{"q":"TEMP","op":">=","val":41}],"niveau":"rouge","consigne":["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.","Démo : consigne d'exemple (41 °C ou plus)."],"soins":["SS01","SS02"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"},"variantes":[{"id":"SG04-C1-V1","titre":"Démo : variante d'exemple","statut":"en attente validation véto","active":false,"consigne":["Démo : consigne de la variante (pas en service)."]}]},{"id":"SG04-C2","quand":"Moins de 38 °C et couchée","si":[{"q":"TEMP","op":"<","val":38},{"q":"DEBOUT","op":"=","val":"couchée, ne se relève pas"}],"niveau":"rouge","consigne":["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.","Démo : consigne d'exemple (Moins de 38 °C et couchée)."],"soins":["SS12"],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Couchée après vêlage (0 à 3 jours) »."},"renvoi":"SG07"},{"id":"SG04-C3","quand":"Moins de 38 °C","si":[{"q":"TEMP","op":"<","val":38}],"niveau":"orange","consigne":["Démo : consigne d'exemple (Moins de 38 °C)."],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"}},{"id":"SG04-C4","quand":"Plus de 40,5 °C","si":[{"q":"TEMP","op":">","val":40.5}],"niveau":"orange","consigne":["Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire par téléphone).","Démo : consigne d'exemple (Plus de 40,5 °C)."],"soins":["SS01","SS02","SS16"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"}},{"id":"SG04-C5","quand":"40 °C ou plus chez une vache pleine","si":[{"q":"TEMP","op":">=","val":40},{"q":"GESTANTE","op":"=","val":"oui"}],"niveau":"orange","consigne":["Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire par téléphone).","Démo : consigne d'exemple (40 °C ou plus chez une vache pleine)."],"soins":["SS16"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"}},{"id":"SG04-C6","quand":"Fièvre + mamelle","si":[{"q":"TEMP","op":">=","val":39.5},{"q":"SG04_AUTRE","op":"=","val":"lait anormal ou quartier dur"}],"niveau":"orange","consigne":["Ouvrir la fiche « Mammite ».","Démo : consigne d'exemple (Fièvre + mamelle)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Mammite (lait anormal, grumeaux, quartier dur) »."},"recontrole":"Suivre la fiche « Mammite (lait anormal, grumeaux, quartier dur) » (l'appli l'ouvre avec les réponses déjà données).","renvoi":"SG08"},{"id":"SG04-C7","quand":"Fièvre + boiterie","si":[{"q":"TEMP","op":">=","val":39.5},{"q":"SG04_AUTRE","op":"=","val":"boiterie"}],"niveau":"jaune","consigne":["Ouvrir la fiche « Boite ».","Démo : consigne d'exemple (Fièvre + boiterie)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Boite »."},"recontrole":"Suivre la fiche « Boite » (l'appli l'ouvre avec les réponses déjà données).","renvoi":"SG05"},{"id":"SG04-C8","quand":"Fièvre + toux","si":[{"q":"TEMP","op":">=","val":39.5},{"q":"SG04_AUTRE","op":"=","val":"toux ou respire vite"}],"niveau":"orange","consigne":["Ouvrir la fiche « Respire mal / tousse ».","Démo : consigne d'exemple (Fièvre + toux)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Respire mal / tousse »."},"recontrole":"Suivre la fiche « Respire mal / tousse » (l'appli l'ouvre avec les réponses déjà données).","renvoi":"SG10"},{"id":"SG04-C9","quand":"Fièvre + diarrhée","si":[{"q":"TEMP","op":">=","val":39.5},{"q":"SG04_AUTRE","op":"=","val":"diarrhée"}],"niveau":"orange","consigne":["Ouvrir la fiche « Diarrhée ».","Démo : consigne d'exemple (Fièvre + diarrhée)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Diarrhée »."},"recontrole":"Suivre la fiche « Diarrhée » (l'appli l'ouvre avec les réponses déjà données).","renvoi":"SG09"},{"id":"SG04-C10","quand":"Fièvre + écoulement","si":[{"q":"TEMP","op":">=","val":39.5},{"q":"SG04_AUTRE","op":"=","val":"écoulement à la vulve"}],"niveau":"orange","consigne":["Ouvrir la fiche « Écoulement / métrite ».","Démo : consigne d'exemple (Fièvre + écoulement)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Écoulement à la vulve / métrite »."},"recontrole":"Suivre la fiche « Écoulement à la vulve / métrite » (l'appli l'ouvre avec les réponses déjà données).","renvoi":"SG13"},{"id":"SG04-C11","quand":"39,5 à 40,5 °C, aucun autre signe, par forte chaleur ou fraîche vêlée","si":[{"q":"TEMP","op":">=","val":39.5},{"q":"SG04_AUTRE","op":"=","val":"rien d'autre"},{"q":"APPETIT","op":"=","val":"normal"}],"niveau":"vert","consigne":["Démo : consigne d'exemple (39,5 à 40,5 °C, aucun autre signe, par forte chaleur ou fraîche vêlée)."],"soins":["SS16"],"traitement":{"type":"aucun","texte":"Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."},"recontrole":"Demain matin"},{"id":"SG04-C12","quand":"Fièvre sans cause trouvée","si":[{"q":"TEMP","op":">=","val":39.5}],"niveau":"orange","consigne":["Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire par téléphone).","Démo : consigne d'exemple (Fièvre sans cause trouvée)."],"soins":["SS01","SS02","SS16"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"},"recontrole":"Dans 6 h"},{"id":"SG04-C13","quand":"Température normale","si":[],"niveau":"vert","consigne":["Démo : consigne d'exemple (Température normale)."],"traitement":{"type":"aucun","texte":"Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."}}]},{"id":"SG08","nom":"Mammite (lait anormal, grumeaux, quartier dur)","population":["vache","génisse"],"note":null,"a_savoir":["Démo : extrait d'exemple, pas une consigne réelle."],"questions":[{"cle":"SG08_GRADE","texte":"Que vois-tu ?","type":"choix","options":["lait modifié seulement (grumeaux, aqueux)","lait modifié + quartier dur, chaud ou gonflé","vache abattue, fièvre ou ne mange plus"],"aide":"Premiers jets dans un bol à fond noir ; palper le quartier.","commune":false},{"cle":"QUARTIER","commune":true},{"cle":"SG08_GANGRENE","texte":"Quartier froid, violet ou noir, sécrétion qui pue ?","type":"choix","options":["oui","non"],"commune":false},{"cle":"TEMP","commune":true},{"cle":"APPETIT","commune":true},{"cle":"SG08_DEJA","texte":"C'est sa 2e mammite de la lactation (déjà traitée, voir Horizon) ?","type":"choix","options":["oui","non"],"auto":"Horizon","commune":false},{"cle":"SG08_PRUDENCE","texte":"Un facteur de prudence ? (3e veau ou plus, vêlée depuis moins de 30 jours, plus de 200 000 cellules avant, forte chaleur, vache maigre ou en cétose)","type":"choix","options":["oui","non"],"aide":"Liste de la fiche validée TS01.","auto":"Horizon en partie","commune":false},{"cle":"SG08_MASTI","texte":"Test Mastigram+ ?","type":"choix","options":["positif (2 barrettes roses)","négatif (seule la barrette du haut)","aucune barrette rose (test raté)","pas encore fait","pas de kit ou pas d'incubateur"],"materiel":"Mastigram+","commune":false,"actif_si":"mastigram.disponible","valeur_si_inactif":"pas de kit ou pas d'incubateur"},{"cle":"CMT","commune":true},{"cle":"PHOTO","commune":true}],"chemins":[{"id":"SG08-C1","quand":"Quartier froid, violet, qui pue","si":[{"q":"SG08_GANGRENE","op":"=","val":"oui"}],"niveau":"rouge","consigne":["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.","Démo : consigne d'exemple (Quartier froid, violet, qui pue)."],"soins":["SS13"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"}},{"id":"SG08-C2","quand":"Grade 3 : vache abattue, fièvre ou ne mange plus","si":[{"q":"SG08_GRADE","op":"=","val":"vache abattue, fièvre ou ne mange plus"}],"niveau":"rouge","consigne":["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.","Démo : consigne d'exemple (Grade 3 : vache abattue, fièvre ou ne mange plus)."],"soins":["SS13","SS03","SS02","SS16"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[3],"mode":null,"texte":"Traitement : fiche TS01 « Mammite clinique », étape 3 « Signes généraux (grade 3) ou mammite déjà traitée cette lactation : traitement de seconde intention » (démo) : à suivre telle qu'elle est."},"recontrole":"Dans 12 h, puis à chaque traite"},{"id":"SG08-C3","quand":"Fièvre (39,5 °C ou plus)","si":[{"q":"TEMP","op":">=","val":39.5}],"niveau":"rouge","consigne":["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.","Démo : consigne d'exemple (Fièvre (39,5 °C ou plus))."],"soins":["SS13","SS16"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[3],"mode":null,"texte":"Traitement : fiche TS01 « Mammite clinique », étape 3 « Signes généraux (grade 3) ou mammite déjà traitée cette lactation : traitement de seconde intention » (démo) : à suivre telle qu'elle est."},"recontrole":"Dans 12 h, puis à chaque traite"},{"id":"SG08-C4","quand":"Ne mange plus","si":[{"q":"APPETIT","op":"=","val":"rien"}],"niveau":"rouge","consigne":["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.","Démo : consigne d'exemple (Ne mange plus)."],"soins":["SS13","SS16"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[3],"mode":null,"texte":"Traitement : fiche TS01 « Mammite clinique », étape 3 « Signes généraux (grade 3) ou mammite déjà traitée cette lactation : traitement de seconde intention » (démo) : à suivre telle qu'elle est."},"recontrole":"Dans 12 h, puis à chaque traite"},{"id":"SG08-C5","quand":"2e mammite de la lactation","si":[{"q":"SG08_DEJA","op":"=","val":"oui"}],"niveau":"orange","consigne":["Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire par téléphone).","Démo : consigne d'exemple (2e mammite de la lactation)."],"soins":["SS13"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[3],"mode":null,"texte":"Traitement : fiche TS01 « Mammite clinique », étape 3 « Signes généraux (grade 3) ou mammite déjà traitée cette lactation : traitement de seconde intention » (démo) : à suivre telle qu'elle est."},"recontrole":"À chaque traite ; bilan 21 jours après la fin du traitement"},{"id":"SG08-C6","quand":"Test pas encore fait","si":[{"q":"SG08_MASTI","op":"=","val":"pas encore fait"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Test pas encore fait)."],"soins":["SS13"],"traitement":{"type":"protocole_valide","ref":"PR17","etapes":null,"mode":null,"texte":"Protocole PR17 « Test Mastigram+ : quand le faire, comment, comment lire le résultat » (démo) : à suivre tel qu'il est."},"recontrole":"Avant la traite suivante, avec le résultat du test"},{"id":"SG08-C7","quand":"Test raté (aucune barrette rose)","si":[{"q":"SG08_MASTI","op":"=","val":"aucune barrette rose (test raté)"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Test raté (aucune barrette rose))."],"soins":["SS13"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[1],"mode":"avec_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 1 « 1er cas, lait modifié seulement (grade 1) » (conduite avec le test Mastigram+) (démo) : à suivre telle qu'elle est."},"recontrole":"Avant la traite suivante"},{"id":"SG08-C8","quand":"Test positif, quartier dur, chaud ou gonflé (grade 2)","si":[{"q":"SG08_MASTI","op":"=","val":"positif (2 barrettes roses)"},{"q":"SG08_GRADE","op":"=","val":"lait modifié + quartier dur, chaud ou gonflé"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Test positif, quartier dur, chaud ou gonflé (grade 2))."],"soins":["SS13"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[2],"mode":"avec_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 2 « 1er cas, quartier dur, chaud ou gonflé, sans fièvre (grade 2) » (conduite avec le test Mastigram+) (démo) : à suivre telle qu'elle est."},"recontrole":"À chaque traite ; bilan 21 jours après la fin du traitement"},{"id":"SG08-C9","quand":"Test positif, lait modifié seulement (grade 1)","si":[{"q":"SG08_MASTI","op":"=","val":"positif (2 barrettes roses)"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Test positif, lait modifié seulement (grade 1))."],"soins":["SS13"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[1],"mode":"avec_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 1 « 1er cas, lait modifié seulement (grade 1) » (conduite avec le test Mastigram+) (démo) : à suivre telle qu'elle est."},"recontrole":"À chaque traite ; bilan 21 jours après la fin du traitement"},{"id":"SG08-C10","quand":"Test négatif, grade 2","si":[{"q":"SG08_MASTI","op":"=","val":"négatif (seule la barrette du haut)"},{"q":"SG08_GRADE","op":"=","val":"lait modifié + quartier dur, chaud ou gonflé"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Test négatif, grade 2)."],"soins":["SS13","SS16"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[2],"mode":"avec_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 2 « 1er cas, quartier dur, chaud ou gonflé, sans fièvre (grade 2) » (conduite avec le test Mastigram+) (démo) : à suivre telle qu'elle est."},"recontrole":"À chaque traite"},{"id":"SG08-C11","quand":"Test négatif, grade 1","si":[{"q":"SG08_MASTI","op":"=","val":"négatif (seule la barrette du haut)"}],"niveau":"vert","consigne":["Démo : consigne d'exemple (Test négatif, grade 1)."],"soins":["SS13","SS16"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[1],"mode":"avec_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 1 « 1er cas, lait modifié seulement (grade 1) » (conduite avec le test Mastigram+) (démo) : à suivre telle qu'elle est."},"recontrole":"À chaque traite"},{"id":"SG08-C12","quand":"Pas de test, facteur de prudence","si":[{"q":"SG08_MASTI","op":"=","val":"pas de kit ou pas d'incubateur"},{"q":"SG08_PRUDENCE","op":"=","val":"oui"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Pas de test, facteur de prudence)."],"soins":["SS13"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[1,2],"mode":"sans_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 1 « 1er cas, lait modifié seulement (grade 1) » / étape 2 « 1er cas, quartier dur, chaud ou gonflé, sans fièvre (grade 2) » (conduite sans test) (démo) : à suivre telle qu'elle est."},"recontrole":"À chaque traite"},{"id":"SG08-C13","quand":"Pas de test, vache sans facteur de prudence","si":[{"q":"SG08_MASTI","op":"=","val":"pas de kit ou pas d'incubateur"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Pas de test, vache sans facteur de prudence)."],"soins":["SS13","SS16"],"traitement":{"type":"protocole_valide","ref":"TS01","etapes":[1,2],"mode":"sans_test","texte":"Traitement : fiche TS01 « Mammite clinique », étape 1 « 1er cas, lait modifié seulement (grade 1) » / étape 2 « 1er cas, quartier dur, chaud ou gonflé, sans fièvre (grade 2) » (conduite sans test) (démo) : à suivre telle qu'elle est."},"recontrole":"Dans 24 h (et à chaque traite)"},{"id":"SG08-C14","quand":"Grade ou test pas renseigné","si":[],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Grade ou test pas renseigné)."],"soins":["SS13"],"traitement":{"type":"aucun","texte":"Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."},"recontrole":"Tout de suite (avant de partir de la stabulation)"}]},{"id":"SG15","nom":"Fraîche vêlée qui mange mal / cétose (BHB)","population":["vache"],"note":null,"a_savoir":["Démo : extrait d'exemple, pas une consigne réelle."],"questions":[{"cle":"JV","commune":true},{"cle":"DEBOUT","commune":true},{"cle":"TEMP","commune":true},{"cle":"OREILLES","commune":true},{"cle":"AVALE","commune":true},{"cle":"APPETIT","commune":true},{"cle":"BHB","commune":true,"si":[{"q":"APPETIT","op":"in","val":["moins","rien"]}]},{"cle":"BOUSE","commune":true},{"cle":"MAMELLE","commune":true}],"chemins":[{"id":"SG15-C1","quand":"Couchée","si":[{"q":"DEBOUT","op":"=","val":"couchée, ne se relève pas"}],"niveau":"rouge","consigne":["Ouvrir la fiche « Couchée après vêlage ».","Démo : consigne d'exemple (Couchée)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Couchée après vêlage (0 à 3 jours) »."},"renvoi":"SG07"},{"id":"SG15-C2","quand":"Fièvre","si":[{"q":"TEMP","op":">=","val":39.5}],"niveau":"orange","consigne":["Démo : consigne d'exemple (Fièvre)."],"traitement":{"type":"renvoi","texte":"Traitement : voir la fiche « Température (fièvre ou trop basse) »."},"recontrole":"Suivre la fiche « Température (fièvre ou trop basse) » (l'appli l'ouvre avec les réponses déjà données).","renvoi":"SG04"},{"id":"SG15-C3","quand":"Oreilles froides, vêlée depuis 3 jours ou moins, avale bien","si":[{"q":"OREILLES","op":"=","val":"oui"},{"q":"JV","op":"<=","val":3},{"q":"AVALE","op":"=","val":"oui"}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (Oreilles froides, vêlée depuis 3 jours ou moins, avale bien)."],"soins":["SS05","SS02"],"traitement":{"type":"protocole_valide","ref":"TS05","etapes":[1],"mode":null,"texte":"Traitement : fiche TS05 « Fièvre de lait : premiers soins par les salariés », étape 1 « Vache encore debout, qui avale bien » (démo) : à suivre telle qu'elle est."},"recontrole":"Dans 12 h"},{"id":"SG15-C4","quand":"BHB 2,0 ou plus","si":[{"q":"BHB","op":">=","val":2.0}],"niveau":"orange","consigne":["Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire par téléphone).","Démo : consigne d'exemple (BHB 2,0 ou plus)."],"soins":["SS04","SS03","SS02"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"},"recontrole":"BHB dans 2 jours"},{"id":"SG15-C5","quand":"BHB 1,2 à 2,0","si":[{"q":"BHB","op":">=","val":1.2}],"niveau":"jaune","consigne":["Démo : consigne d'exemple (BHB 1,2 à 2,0)."],"soins":["SS04","SS02"],"traitement":{"type":"aucun","texte":"Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."},"recontrole":"BHB dans 2 à 3 jours"},{"id":"SG15-C6","quand":"Ne mange plus","si":[{"q":"APPETIT","op":"=","val":"rien"}],"niveau":"orange","consigne":["Prévenir Kevin dans l'heure (sinon Xavier, sinon le vétérinaire par téléphone).","Démo : consigne d'exemple (Ne mange plus)."],"soins":["SS03","SS02","SS01"],"traitement":{"type":"en_attente","texte":"Traitement : protocole de Claude Arvorik validé par le vétérinaire – en attendant, appelle Kevin"},"recontrole":"Dans 24 h"},{"id":"SG15-C7","quand":"BHB pas mesuré ou normal","si":[],"niveau":"jaune","consigne":["Démo : consigne d'exemple (BHB pas mesuré ou normal)."],"soins":["SS02"],"traitement":{"type":"aucun","texte":"Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."},"recontrole":"Demain"}]}],"questions_communes":{"TEMP":{"texte":"Température rectale (thermomètre, 1 minute) ?","type":"nombre","unite":"°C","materiel":"thermomètre","aide":"Normal : 38 à 39 °C (veau : 38,5 à 39,5 °C)."},"APPETIT":{"texte":"Elle mange ?","type":"choix","options":["normal","moins","rien"]},"DEBOUT":{"texte":"Elle est :","type":"choix","options":["debout, marche bien","debout, se lève avec peine","couchée, ne se relève pas"]},"JV":{"texte":"Vêlée depuis combien de jours ?","type":"nombre","unite":"jours","auto":"Horizon"},"GESTANTE":{"texte":"Elle est pleine ?","type":"choix","options":["oui","non"],"auto":"Horizon"},"MAMELLE":{"texte":"Mamelle : un quartier dur, chaud, gonflé ou du lait anormal aux premiers jets ?","type":"choix","options":["oui","non"]},"CHALEUR":{"texte":"Il fait très chaud (alerte chaleur Horizon, THI 68 ou plus) ?","type":"choix","options":["oui","non"],"auto":"Horizon"},"CMT":{"texte":"CMT (le quartier le plus fort) ?","type":"choix","options":["négatif","traces","+","++","+++","pas fait"],"materiel":"CMT"},"BHB":{"texte":"BHB au lecteur (sang) ?","type":"nombre","unite":"mmol/L","materiel":"lecteur BHB","aide":"Laisser vide si pas mesuré."},"BOUSE":{"texte":"Les bouses ?","type":"choix","options":["normales","liquides (diarrhée)","rares, sèches ou collantes","noires ou avec du sang","pas de bouse"]},"AVALE":{"texte":"Elle avale bien (tête relevée, pas de bave) ?","type":"choix","options":["oui","non"]},"OREILLES":{"texte":"Oreilles froides ?","type":"choix","options":["oui","non"]},"QUARTIER":{"texte":"Quel quartier ?","type":"choix_multiple","options":["avant gauche","avant droit","arrière gauche","arrière droit"],"info":true},"PHOTO":{"texte":"Photo (facultatif)","type":"photo","info":true,"aide":"Elle part avec la fiche pour Kevin."},"VACHE_ENTIERE":{"texte":"Photo de la vache entière, de côté","type":"photo","info":true}},"soins_simples":{"SS01":{"nom":"Isoler au box infirmerie","texte":"Démo : soin d'exemple.","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"},"SS02":{"nom":"Faire boire de l'eau tiède","texte":"Démo : soin d'exemple.","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"},"SS03":{"nom":"Drencher (sonde)","texte":"Démo : soin d'exemple.","produit":"Produit de démo","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo","autorises":[],"autorises_reglage":"drench.autorises","reserve":"Démo : seulement un salarié formé (liste réglée par Kevin)."},"SS04":{"nom":"Propylène glycol par la bouche","texte":"Démo : soin d'exemple.","produit":"Produit de démo","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"},"SS05":{"nom":"Calcium par bolus (démo)","texte":"Démo : soin d'exemple.","produit":"Produit de démo","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"},"SS12":{"nom":"Vache à terre : la mettre au confort","texte":"Démo : soin d'exemple.","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"},"SS13":{"nom":"Séparer le lait","texte":"Démo : soin d'exemple.","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"},"SS16":{"nom":"Température 2 fois par jour","texte":"Démo : soin d'exemple.","dose":null,"statut":"conseil – à valider par Kevin (démo)","source":"démo"}},"protocoles_valides":[{"id":"TS01","titre":"Mammite clinique","population":["vache"],"etapes":[{"titre":"1er cas, lait modifié seulement (grade 1)","quand":"","options":[{"p":"demo_a","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_b","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_c","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_d","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"tous":[],"choix":"intramammaire","consignes":[],"retenu":"demo_c","avant":["Démo : texte d'exemple, pas une consigne réelle."],"avant_sans_test":["Démo : texte d'exemple, pas une consigne réelle."]},{"titre":"1er cas, quartier dur, chaud ou gonflé, sans fièvre (grade 2)","quand":"","options":[{"p":"demo_a","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_b","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_c","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_d","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"tous":[{"p":"demo_e","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"choix":"intramammaire","consignes":[],"retenu":"demo_b","avant":["Démo : texte d'exemple, pas une consigne réelle."],"avant_sans_test":[]},{"titre":"Signes généraux (grade 3) ou mammite déjà traitée cette lactation : traitement de seconde intention","quand":"","options":[{"p":"demo_f","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_g","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"tous":[{"p":"demo_e","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"choix":"antibiotique injectable","consignes":["Démo : texte d'exemple, pas une consigne réelle."],"retenu":"demo_f","avant":["Démo : texte d'exemple, pas une consigne réelle."],"avant_sans_test":[]},{"titre":"Bilan à 21 jours","quand":"","options":[],"tous":[],"choix":"","consignes":["Démo : texte d'exemple, pas une consigne réelle."],"retenu":null}],"consignes":["Démo : texte d'exemple, pas une consigne réelle."],"interdits":[],"source":"démo","statut":"démo","validation":{"statut":"démo","par":"exemple","date":""}},{"id":"TS05","titre":"Fièvre de lait : premiers soins par les salariés","population":["vache"],"etapes":[{"titre":"Vache encore debout, qui avale bien","quand":"","options":[{"p":"demo_h","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"tous":[],"choix":"calcium par la bouche","consignes":[],"retenu":null},{"titre":"Calcium par piqûre (IM ou sous la peau)","quand":"","options":[],"tous":[{"p":"demo_i","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"choix":"","consignes":["Démo : texte d'exemple, pas une consigne réelle."],"retenu":null},{"titre":"Anti-inflammatoire","quand":"","options":[{"p":"demo_e","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""},{"p":"demo_j","dose":"dose de démonstration","rythme":"rythme de démonstration","note":""}],"tous":[],"choix":"anti-inflammatoire","consignes":[],"retenu":"demo_j"}],"consignes":["Démo : texte d'exemple, pas une consigne réelle."],"interdits":[],"source":"démo","statut":"démo","validation":{"statut":"démo","par":"exemple","date":""}}],"protocoles_pr":[{"id":"PR17","titre":"Test Mastigram+ : quand le faire, comment, comment lire le résultat","type":"diagnostic","validation":{"statut":"démo","par":"exemple","date":""},"avertissement":"Démo.","sections":[{"titre":"Quand faire le test","cle":"quand","lignes":["Démo : texte d'exemple, pas une consigne réelle."]},{"titre":"Faire le test","cle":"faire","lignes":["Démo : texte d'exemple, pas une consigne réelle."]},{"titre":"Lire le résultat","cle":"lecture","lignes":["Démo : texte d'exemple, pas une consigne réelle."]},{"titre":"Pourquoi ce test","cle":"pourquoi","lignes":["Démo : texte d'exemple, pas une consigne réelle."]}]}],"pharmacie":{"demo_a":{"id":"demo_a","nom":"Produit A (démo)","classe":"antibiotique","antibiotique":true,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_b":{"id":"demo_b","nom":"Produit B (démo)","classe":"antibiotique","antibiotique":true,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_c":{"id":"demo_c","nom":"Produit C (démo)","classe":"antibiotique","antibiotique":true,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_d":{"id":"demo_d","nom":"Produit D (démo)","classe":"antibiotique","antibiotique":true,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_e":{"id":"demo_e","nom":"Produit E (démo)","classe":"anti-inflammatoire","antibiotique":false,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_f":{"id":"demo_f","nom":"Produit F (démo)","classe":"antibiotique","antibiotique":true,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_g":{"id":"demo_g","nom":"Produit G (démo)","classe":"antibiotique","antibiotique":true,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_h":{"id":"demo_h","nom":"Produit H (démo)","classe":"calcium/minéral","antibiotique":false,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_i":{"id":"demo_i","nom":"Produit I (démo)","classe":"calcium/minéral","antibiotique":false,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"},"demo_j":{"id":"demo_j","nom":"Produit J (démo)","classe":"anti-inflammatoire","antibiotique":false,"voie":"démo","delai_lait":"x jours (démo)","delai_viande":"x jours (démo)"}},"reglages":{"messages":{"auto_niveaux":["rouge"]},"acces":{"exclus":["Alexis"]},"appel":{"ordre":["Kevin","Xavier","Clinique vétérinaire"],"delai_clinique_min":10},"photos":{"obligatoire":"presque","etapes":{"VACHE_ENTIERE":{"groupe":"etat_general","titre":"Photo de la vache entière, de côté","aide":"Toute la vache dans la photo : tête, dos, pattes.","obligatoire":"presque","toujours":true},"DEBOUT":{"groupe":"etat_general","titre":"Photo de la vache entière, de côté","aide":"Toute la vache dans la photo : tête, dos, pattes.","obligatoire":"presque","toujours":true}}},"drench":{"autorises":[]},"mastigram":{"disponible":false}}};
/* v0.5 : 3 problèmes de démo en plus (textes INVENTÉS), pour voir le rouge, le jaune et un veau dans la liste par gravité */
DEMO_BASE.signes.push(
  {id: 'SG07', nom: 'Couchée après vêlage (0 à 3 jours)', population: ['vache'], a_savoir: ["Démo : extrait d'exemple, pas une consigne réelle."],
    questions: [{cle: 'DEBOUT', commune: true}, {cle: 'AVALE', commune: true}, {cle: 'TEMP', commune: true}],
    chemins: [{id: 'SG07-C1', quand: 'Couchée après vêlage', si: [], niveau: 'rouge', consigne: ["Appeler Kevin tout de suite (sinon Xavier, sinon le vétérinaire par téléphone). Ne pas laisser l'animal seul.", "Démo : consigne d'exemple (couchée après vêlage)."],
      soins: ['SS12'], traitement: {type: 'protocole_valide', ref: 'TS05', etapes: [2], mode: null, texte: 'Traitement : fiche TS05, étape 2 (démo) : à suivre telle qu\'elle est.'}, recontrole: 'Dans 2 h, puis demain matin'}]},
  {id: 'SG05', nom: 'Boite', population: ['vache', 'génisse'], a_savoir: ["Démo : extrait d'exemple, pas une consigne réelle."],
    questions: [{cle: 'DEBOUT', commune: true}, {cle: 'SG05_APPUI', texte: 'Elle pose le pied ?', type: 'choix', options: ['normalement', 'un peu', 'pas du tout'], commune: false}],
    chemins: [{id: 'SG05-C1', quand: 'Ne pose plus le pied', si: [{q: 'SG05_APPUI', op: '=', val: 'pas du tout'}], niveau: 'orange', consigne: ["Démo : consigne d'exemple (ne pose plus le pied)."], soins: ['SS01'], traitement: {type: 'aucun', texte: "Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."}, recontrole: 'Dans 3 jours'},
      {id: 'SG05-C2', quand: 'Boiterie légère', si: [], niveau: 'jaune', consigne: ["Démo : consigne d'exemple (boiterie légère)."], traitement: {type: 'aucun', texte: "Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."}, recontrole: 'Bilan de la semaine'}]},
  {id: 'SV01', nom: 'Veau : diarrhée', population: ['veau'], a_savoir: ["Démo : extrait d'exemple, pas une consigne réelle."],
    questions: [{cle: 'SV01_SANG', texte: 'Du sang ou des glaires dans la diarrhée ?', type: 'choix', options: ['oui', 'non'], commune: false}, {cle: 'TEMP', commune: true}],
    chemins: [{id: 'SV01-C1', quand: 'Diarrhée avec du sang', si: [{q: 'SV01_SANG', op: '=', val: 'oui'}], niveau: 'orange', consigne: ["Démo : consigne d'exemple (diarrhée avec du sang)."], soins: ['SS02'], traitement: {type: 'en_attente', texte: 'Traitement : protocole validé par le vétérinaire – en attendant, appelle Kevin'}, recontrole: 'Matin et soir pendant 3 jours'},
      {id: 'SV01-C2', quand: 'Diarrhée simple', si: [], niveau: 'jaune', consigne: ["Démo : consigne d'exemple (diarrhée simple)."], soins: ['SS02'], traitement: {type: 'aucun', texte: "Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."}, recontrole: 'Demain matin'}]});
/* DEMO_BASE:FIN */
const DEMO_CHOIX = [
  {protocole: 'TS01', etape: '1. 1er cas, lait modifié seulement (grade 1)', produit_retenu: 'Produit C (démo)', produit_secours: 'Produit B (démo)', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'},
  {protocole: 'TS01', etape: '1. 1er cas, lait modifié seulement (grade 1)', produit_retenu: 'Produit Z (démo)', produit_secours: '', raison_sans_montant: 'exemple de démo ; à faire valider par le vétérinaire', valide_veto: 'non', date: '2026-12-06'},
  {protocole: 'TS01', etape: '2. 1er cas, quartier dur, chaud ou gonflé, sans fièvre (grade 2)', produit_retenu: 'Produit B (démo)', produit_secours: 'Produit C (démo)', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'},
  {protocole: 'TS01', etape: '3. Signes généraux (grade 3) ou mammite déjà traitée cette lactation : traitement de seconde intention', produit_retenu: 'Produit F (démo)', produit_secours: 'Produit G (démo)', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'},
  {protocole: 'TS01', etape: '4. Bilan à 21 jours', produit_retenu: '', produit_secours: '', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'},
  {protocole: 'TS05', etape: '1. Vache encore debout, qui avale bien', produit_retenu: 'Produit H (démo)', produit_secours: '', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'},
  {protocole: 'TS05', etape: '2. Calcium par piqûre (IM ou sous la peau)', produit_retenu: 'Produit I (démo)', produit_secours: '', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'},
  {protocole: 'TS05', etape: '3. Anti-inflammatoire', produit_retenu: 'Produit J (démo)', produit_secours: 'Produit E (démo)', raison_sans_montant: 'exemple de démo', valide_veto: 'oui', date: '2026-12-06'}
];
const DEMO_ANIMAUX = [
  {numero: '3550', nom: 'NOISETTE', categorie: 'vache', lactation: 3, jours: 9, gestante: 'non', robot: '102', lot: 'VL'},
  {numero: '3096', nom: 'GAZELLE', categorie: 'vache', lactation: 1, jours: 142, gestante: 'oui', robot: '104', lot: 'VL'},
  {numero: '3375', nom: 'BRUYÈRE', categorie: 'vache', lactation: 2, jours: 61, gestante: 'non', robot: '101', lot: 'VL'},
  {numero: '6011', nom: '', categorie: 'génisse', lactation: 0, gestante: 'oui', lot: 'Génisses Plémy'},
  {numero: '7712', nom: '', categorie: 'veau', age_jours: 8, lot: 'Veaux'}
];
const DEMO_MEM = {passages: [
  {heure: '06:42', prenom: 'Matteo', animal: '3375', signe: 'Mammite (lait anormal, grumeaux, quartier dur)', niveau: 'jaune', chemin: 'Test positif, lait modifié seulement (grade 1)', sansPhoto: [], photos: 3},
  {heure: '07:15', prenom: 'Elise', animal: '3096', signe: 'Température (fièvre ou trop basse)', niveau: 'vert', chemin: 'Température normale', sansPhoto: ['TEMP : appareil en panne'], photos: 0}
]};

/* ---------- le module ---------- */
let S = null;   // état du passage en cours (gardé si on quitte puis revient sur le module)
let ONGLET = 'signaler';   // v0.5 : signaler | revoir | photos | valider | horizon | efficacite
let SOIN_OUVERT = null;    // v0.5 : contrôle ouvert depuis un lien (« sante?onglet=revoir&soin=… »)
const CLE_ALERTES = 'arvorik_sante_alertes';

function nouveauPassage() {
  return {ecran: 'signe', id: nouvelId(), debut: new Date().toISOString(), numero: '', animal: null, cat: '', bouton: null,
    chaine: [], resultats: {}, rep: {}, src: {}, pasMesure: {}, lu: {}, photos: {}, urgentEnvoye: false, enregistre: '', appels: [], fait: false,
    probleme: '', donne: null, saisi: false, soinEnvoye: false, proposees: {}};
}

/* v0.6.0 : la santé v6 (ARVORIK.sante6, modules/sante6.js) reprend la main quand le réglage sante.v6.ouvert_pour l'ouvre pour la personne.
   Sinon rien ne change : l'écran v0.5 ci-dessous reste tel quel (c'est aussi le retour arrière). Voir docs/sante_v6.md. */
function v6(ctx, f) { try { return !!(ARV.sante6 && typeof ARV.sante6[f] === 'function' && typeof ARV.sante6.ouvertPour === 'function' && ARV.sante6.ouvertPour(ctx)); } catch (e) { return false; } }

ARV.modules.sante = {
  titre: 'Santé',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/><path d="M12 9v6M9 12h6"/></svg>',
  groupe: 'sante',
  roles: ['salarie', 'kevin'],

  tuile(ctx) {
    const u = (ctx && ctx.utilisateur) || {};
    if (exclu(ctx, u)) return null;
    if (v6(ctx, 'tuile')) return ARV.sante6.tuile(ctx);
    const j = (LS.lire(CLE_JOUR) || []).filter(p => p.date === jour());
    const urgent = j.some(p => p.niveau === 'rouge' && !p.fait);
    const al = LS.lire(CLE_ALERTES), revoir = al && al.prenom === u.prenom ? (al.l || []).filter(a => /^sante_ctl_/.test(a.id)).length : 0;
    return {titre: "Qu'est-ce qui ne va pas ?", sous: revoir ? revoir + ' vache' + (revoir > 1 ? 's' : '') + ' soignée' + (revoir > 1 ? 's' : '') + ' à revoir'
      : j.length ? j.length + ' signalement' + (j.length > 1 ? 's' : '') + " aujourd'hui sur ce téléphone" : 'Le problème, les vérifications, le soin guidé',
      etat: urgent ? 'alerte' : revoir ? 'a_faire' : 'ok', badge: urgent ? 'URGENT' : revoir ? String(revoir) : (j.length ? String(j.length) : '')};
  },

  /* v0.5 : alertes pour « Ma journée » (socle) : vaches soignées à revoir, PIRE, soin pas trouvé dans Horizon, photos à valider.
     Promise [{id, module, niveau: rouge|orange|jaune|bleu|vert, titre, sous, lien, messageEnvoye?}] ; hors réseau : dernière liste gardée. */
  async alertes(ctx) {
    const u = (ctx && ctx.utilisateur) || {};
    if (ctx && ctx.demo) DEMO_CTX = ctx;
    if (exclu(ctx, u)) return [];
    if (v6(ctx, 'alertes')) return ARV.sante6.alertes(ctx);
    return ARV.modules.sante.alertesV05(ctx);
  },
  /* v0.6.0 : alertes de la santé v0.5 (la v6 les reprend avec les siennes) */
  async alertesV05(ctx) {
    const u = (ctx && ctx.utilisateur) || {};
    try {
      const r = await ctx.api('sante.alertes', {});
      const l = ((r && r.alertes) || []).filter(a => a && a.titre);
      LS.ecrire(CLE_ALERTES, {quand: Date.now(), prenom: u.prenom, l});
      try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'sante'}})); } catch (e) { /* hors navigateur */ }
      return l;
    } catch (e) {
      const c = LS.lire(CLE_ALERTES);
      return c && c.prenom === u.prenom ? (c.l || []).map(a => Object.assign({}, a, {sous: (a.sous || '') + ' (liste gardée sur le téléphone)'})) : [];
    }
  },

  /* v0.6.0 : écrans v0.5 (À revoir, Photos, À valider, Horizon, Efficacité) appelés par la santé v6 */
  rendreV05(el, ctx) { return ARV.modules.sante.rendre(el, Object.assign({}, ctx, {params: Object.assign({}, ctx.params || {}, {v05: 1})})); },

  rendre(el, ctx) {
    const u = ctx.utilisateur || {};
    if (ctx.demo) DEMO_CTX = ctx;
    const ferme = () => { el.innerHTML = '<div class="sante"><div class="alert i">Le module santé n\'est pas ouvert pour toi. Une vache malade : appelle Kevin.</div></div>'; };
    if (exclu(ctx, u)) return ferme();
    if (!(ctx.params && ctx.params.v05) && v6(ctx, 'rendre')) return ARV.sante6.rendre(el, ctx);
    const params = ctx.params || {};
    /* v0.5.3 : diagnostic guidé ouvert depuis « Bovins à consulter » (premier diagnostic de Claude, arbres de la ferme) */
    if (params.diag && params.diag.numero) {
      if (!S || !S.diag || S.diag.cle !== JSON.stringify(params.diag)) {
        S = nouveauPassage(); S.numero = String(params.diag.numero); S.cat = params.diag.cat || 'vache';
        S.diag = {cle: JSON.stringify(params.diag), dossier: params.diag, rep: Object.assign({}, params.diag.reponses || {}), fin: null}; S.ecran = 'diag';   // v0.6.1 : T° déjà prises (vache qui s'aggrave)
      }
      ONGLET = 'signaler';
      delete params.diag;   // consommé : rouvrir Santé plus tard reprend ce diagnostic sans le recommencer
    } else
    if (!S || params.nouveau || (params.numero && params.numero !== S.numero)) S = nouveauPassage();
    if (params.numero && !S.numero) S.numero = String(params.numero);
    if (params.onglet) ONGLET = ONGLETS.some(o => o.id === params.onglet) ? params.onglet : 'signaler';
    else if (params.nouveau || params.numero) ONGLET = 'signaler';
    SOIN_OUVERT = params.soin ? String(params.soin) : null;
    const V = vue(el, ctx);
    V.charger().then(() => { if (exclu(ctx, u, V.base())) { S = null; return ferme(); } V.dessiner(); });
  },

  /* réglages montrés à Kevin (Administration › Réglages). Vide = valeur de la base santé (réponses du 06/12/2026). */
  reglages: {
    'sante.acces.exclus': {defaut: '', defautTexte: 'vide = base santé', titre: 'Santé : prénoms sans accès au module (vide = base santé : Alexis)'},
    'sante.appel.ordre': {defaut: '', defautTexte: 'vide = base santé', titre: "Santé : ordre d'appel en urgence, séparé par ; (vide = base santé)"},
    'sante.appel.delai_clinique_min': {defaut: '', defautTexte: 'vide = base santé', titre: 'Santé : minutes sans réponse avant d\'appeler la clinique (vide = base santé)'},
    'sante.messages.auto_niveaux': {defaut: '', defautTexte: 'vide = base santé', titre: 'Santé : niveaux qui envoient un message automatique à Kevin (vide = base santé : rouge)'},
    'sante.drench.autorises': {defaut: '', defautTexte: 'vide = Kevin seul', titre: 'Santé : prénoms des salariés formés au drench, séparés par ; (vide = personne, seulement Kevin)'},
    'sante.mastigram.disponible': {defaut: '', defautTexte: 'vide = base santé', titre: 'Santé : test Mastigram+ disponible à la ferme (oui / non ; vide = base santé)'},
    'sante.photos.obligatoire': {defaut: '', defautTexte: 'vide = base santé', titre: 'Santé : photo aux étapes (presque / oui / non ; vide = base santé)'},
    'sante.valideurs': {defaut: 'Xavier', titre: 'Santé et pharmacie : qui décide et valide (prénoms séparés par ; – Kevin toujours)'},
    'sante.gravite': {defaut: '', defautTexte: 'vide = proposition à valider par le vétérinaire', titre: 'Santé : gravité des problèmes (JSON {"SG04":"orange",…} ; vide = base santé, sinon proposition de Claude)'},
    'sante.suivi.jours_defaut': {defaut: '1 ; 3', titre: 'Santé : jours de contrôle quand la fiche n\'en donne pas (à valider par le vétérinaire)'},
    'sante.suivi.duree_traitement_j': {defaut: 3, titre: 'Santé : durée de traitement comptée pour « N jours après la fin du traitement »'},
    'sante.rechute_jours': {defaut: 30, titre: 'Santé : rechute = nouveau cas du même animal, même fiche, dans ces jours (à valider par le vétérinaire)'}
  },

  demo: {},
  _moteur: {cond, evaluer, preparer, produitsEtape, choixValide, pharmaParNom, signesDuBouton, IMAGES, ETAPES, PRIX, deBase, etapesDe, questionActive, questionVisible, autorise, imagesPermises, imageBloquee,
    GRAVITE_PROPOSEE, graviteDe, donneDose, baseMasquee, purgerAncienneBase, problemesTries, joursDuTexte, joursSuivi, estValideur: (ctx, u) => estValideur(ctx, u)}
};

/* F6 : dès l'ouverture de l'appli, avant tout écran */
purgerAncienneBase(consigneTraitementTexte(ARV.modules.sante.reglages['sante.valideurs'].defaut), 3);

/* bloc demo : réponses de l'API en mode démo (clés « sante.xxx » et « xxx ») */
const DEMO = {
  base: () => ({base: JSON.parse(JSON.stringify(DEMO_BASE)), version: 'demo'}),
  choix: () => ({source: 'Partie Kevin – démo', lignes: DEMO_CHOIX.map(r => Object.assign({}, r))}),
  animal: d => { const a = DEMO_ANIMAUX.find(x => x.numero === String((d || {}).numero || '').trim()); return a ? {trouve: true, animal: Object.assign({}, a)} : {trouve: false}; },
  passage: d => {
    DEMO_MEM.passages.unshift({heure: hhmm(), prenom: d.prenom || 'démo', animal: d.animal, signe: d.signe_noms, niveau: d.niveau, chemin: d.quand,
      sansPhoto: (d.photos || []).filter(p => p.raison).map(p => p.cle + ' : ' + p.raison), photos: (d.photos || []).filter(p => p.photo).length});
    return {enregistre: true, id: d.id};
  },
  photo: d => ({enregistre: true, fichier: 'demo_' + (d.cle || '') + '.jpg'}),
  suivi: () => ({enregistre: true}),
  jour: () => ({passages: DEMO_MEM.passages.slice(0, 30)}),
  /* v0.5 : suivi après soin, Horizon, galerie, efficacité (données INVENTÉES, gardées le temps de l'onglet) */
  soin: d => {
    const ex = DEMO_SUIVI.soins.find(x => x.id === d.id), o = ex || {id: d.id, prenom: demoU().prenom || 'démo', statut: 'en cours', controles: []};
    ['date', 'animal', 'categorie', 'probleme', 'probleme_nom', 'hypothese', 'niveau', 'fiche', 'fiche_titre', 'etapes', 'produit_donne', 'dose', 'delai_lait'].forEach(k => { if (d[k] !== undefined) o[k] = d[k]; });
    if (Array.isArray(d.controles)) o.controles = d.controles.map(c => ({j: c.j, date: c.date}));
    if (d.saisi_horizon) o.saisi_horizon = 'oui'; else if (!o.saisi_horizon) o.saisi_horizon = o.produit_donne ? 'non' : 'rien à saisir';
    if (!ex) DEMO_SUIVI.soins.unshift(o);
    return {enregistre: true, id: o.id, controles: o.controles, saisi_horizon: o.saisi_horizon};
  },
  a_revoir: () => {
    const auj = jour(), pub = demoSoinPublic, dus = [];
    DEMO_SUIVI.soins.forEach(x => { if (/gu[ée]ri|clos/.test(x.statut)) return; (x.controles || []).forEach(c => { if (DEMO_SUIVI.ctl.some(k => k.soin === x.id && k.j === c.j)) return; const e = demoEcart(c.date, auj); if (e >= 0) dus.push({soin: pub(x), j: c.j, date: c.date, retard: e}); }); });
    dus.sort((a, b) => b.retard - a.retard);
    /* « liste » : même forme que sante_aRevoir_(u) côté serveur (assistant, « Ma journée ») */
    const u = demoU(), val = estValideur(DEMO_CTX, u), liste = dus.map(x => ({animal: x.soin.animal, type: 'contrôle', motif: 'J' + x.j + ' : mieux, pareil ou pire ? · ' + x.soin.probleme_nom + (x.retard > 0 ? ' · en retard de ' + x.retard + ' j' : ''),
      niveau: x.retard > 0 ? 'orange' : 'jaune', quand: x.date, fiche: x.soin.fiche || '', soin: x.soin.id, j: x.j}));
    DEMO_SUIVI.soins.forEach(x => {
      if (/gu[ée]ri|clos/.test(x.statut) || !(val || x.prenom === u.prenom)) return;
      if (x.statut === 'pire' && !x.decision) liste.unshift({animal: x.animal, type: 'soin en cours', motif: 'PIRE au contrôle · ' + x.probleme_nom + ' · décision à prendre', niveau: 'rouge', quand: x.date, fiche: x.fiche || '', soin: x.id, j: null});
      if (x.verif === 'manque') liste.unshift({animal: x.animal, type: 'horizon', motif: 'soin pas trouvé dans l\'export Horizon (' + (x.produit_donne || 'médicament') + ') : le lait n\'est peut-être pas séparé', niveau: 'rouge', quand: x.date, fiche: x.fiche || '', soin: x.id, j: null});
      else if (x.prenom === u.prenom && x.produit_donne && x.saisi_horizon !== 'oui') liste.push({animal: x.animal, type: 'horizon', motif: 'saisir le traitement dans Horizon (' + x.produit_donne + ')', niveau: 'jaune', quand: x.date, fiche: x.fiche || '', soin: x.id, j: null});
    });
    return {aujourdhui: auj, dus, recents: DEMO_SUIVI.soins.map(pub), valideur: val, liste};
  },
  controle: d => {
    const x = DEMO_SUIVI.soins.find(y => y.id === d.soin); if (!x) throw new Error('Soin introuvable.');
    DEMO_SUIVI.ctl.push({soin: x.id, j: Number(d.j), etat: d.etat, prenom: demoU().prenom, fait: jour(), photo: !!d.photo});
    if (d.photo) DEMO_SUIVI.photos.push({animal: x.animal, quand: jour() + ' ' + hhmm(), etape: 'CONTROLE_J' + d.j, prenom: demoU().prenom, url: svgDemo('J' + d.j + ' ' + d.etat, 140)});
    if (d.proposer) DEMO_SUIVI.props.push({id: 'P' + Date.now().toString(36), prenom: demoU().prenom, animal: x.animal, etape: 'CONTROLE_J' + d.j, categorie: d.proposer, quand: hhmm(), url: svgDemo(d.proposer, 200), pret: true});
    const dernier = Math.max(...(x.controles || [{j: d.j}]).map(c => c.j));
    x.statut = d.etat === 'pire' ? 'pire' : d.etat === 'mieux' && d.j >= dernier ? 'guéri' : d.etat === 'pareil' && d.j >= dernier ? 'pas mieux' : 'en cours';
    return {enregistre: true, statut: x.statut, message: d.etat === 'pire' || x.statut === 'pas mieux' ? valideursNoms(DEMO_CTX) : []};
  },
  decision: d => { const x = DEMO_SUIVI.soins.find(y => y.id === d.soin); if (!x) throw new Error('Soin introuvable.'); if (!estValideur(DEMO_CTX, demoU())) throw new Error('Réservé au valideur et à Kevin.'); x.decision = d.texte; x.decide_par = demoU().prenom + ' ' + hhmm(); x.statut = d.statut || x.statut; return {enregistre: true}; },
  alertes: () => {
    const u = demoU(), val = estValideur(DEMO_CTX, u), r = DEMO.a_revoir(), out = [];
    r.dus.forEach(x => out.push({id: 'sante_ctl_' + x.soin.id + '_' + x.j, module: 'sante', niveau: x.retard > 0 ? 'orange' : 'jaune', titre: x.soin.animal + ' à revoir (J' + x.j + ')',
      sous: x.soin.probleme_nom + (x.retard > 0 ? ' · en retard de ' + x.retard + ' j' : ' · mieux, pareil ou pire ?'), lien: 'sante?onglet=revoir&soin=' + x.soin.id}));
    DEMO_SUIVI.soins.forEach(x => {
      if (x.prenom === u.prenom && x.produit_donne && x.saisi_horizon !== 'oui' && x.verif !== 'manque') out.push({id: 'sante_hz_' + x.id, module: 'sante', niveau: 'jaune', titre: 'Saisir le traitement de ' + x.animal + ' dans Horizon', sous: x.produit_donne, lien: 'sante?onglet=revoir&soin=' + x.id});
      if (!val) return;
      if (x.statut === 'pire' && !x.decision) out.push({id: 'sante_pire_' + x.id, module: 'sante', niveau: 'rouge', messageEnvoye: true, titre: x.animal + ' : PIRE au contrôle', sous: x.probleme_nom + ' · décide de la suite', lien: 'sante?onglet=revoir&soin=' + x.id});
      if (x.verif === 'manque') out.push({id: 'sante_manque_' + x.id, module: 'sante', niveau: 'rouge', messageEnvoye: true, titre: x.animal + ' : soin pas trouvé dans Horizon', sous: (x.produit_donne || '') + ' · par ' + x.prenom + ' : le lait n\'est peut-être pas séparé', lien: 'sante?onglet=horizon'});
    });
    const np = DEMO_SUIVI.props.filter(p => !p.statut).length;
    if (val && np) out.push({id: 'sante_propositions', module: 'sante', niveau: 'jaune', titre: np + ' photo' + (np > 1 ? 's' : '') + ' proposée' + (np > 1 ? 's' : '') + ' pour la galerie', sous: 'à valider', lien: 'sante?onglet=valider'});
    const rang = {rouge: 0, orange: 1, jaune: 2, bleu: 3, vert: 4};
    return {alertes: out.sort((a, b) => rang[a.niveau] - rang[b.niveau])};
  },
  /* v0.5.3 : bovins signalés par un salarié (« Bovins à consulter ») */
  signaler: d => { const x = {id: 'SG' + Date.now().toString(36), animal: String(d.animal || '').trim(), categorie: d.categorie || 'vache', motifs: d.motifs || [], motifs_txt: d.motifs_txt || '', remarque: d.remarque || '', prenom: demoU().prenom || 'démo', heure: hhmm(), date: jour()};
    if (!x.animal) throw new Error('Écris le numéro.'); DEMO_SUIVI.signales = (DEMO_SUIVI.signales || []).filter(y => y.animal !== x.animal); DEMO_SUIVI.signales.unshift(x); return {enregistre: true, id: x.id}; },
  signales: () => ({signales: (DEMO_SUIVI.signales || []).filter(x => !x.vu)}),
  /* v0.5.5 : contrôle court des passages de 13 h / 17 h */
  revisite: d => { if (!d.necessaire) throw new Error('Réponds : c\'était nécessaire de la revoir ?'); if (d.necessaire === 'non' && !String(d.pourquoi || '').trim()) throw new Error('Dis pourquoi ce n\'était pas nécessaire (écrit ou dicté).');
    (DEMO_SUIVI.revisites = DEMO_SUIVI.revisites || []).push({...d, prenom: demoU().prenom, quand: hhmm()}); return {enregistre: true, id: 'RV' + Date.now().toString(36)}; },
  signale_vu: d => { const x = (DEMO_SUIVI.signales || []).find(y => y.id === d.id); if (x) { x.vu = demoU().prenom + ' ' + hhmm(); x.resultat = d.resultat || ''; } return {enregistre: true}; },
  photos_animal: d => ({numero: d.numero, photos: DEMO_SUIVI.photos.filter(p => String(p.animal) === String(d.numero).trim()).slice().reverse()}),
  proposer: d => { DEMO_SUIVI.props.push({id: 'P' + Date.now().toString(36), prenom: demoU().prenom, animal: d.animal, etape: d.etape, categorie: d.categorie, quand: hhmm(), url: svgDemo(d.categorie, 200), pret: true}); return {enregistre: true}; },
  propositions: () => { if (!estValideur(DEMO_CTX, demoU())) throw new Error('Réservé au valideur et à Kevin.'); return {propositions: DEMO_SUIVI.props.filter(p => !p.statut)}; },
  proposition_decider: d => { const p = DEMO_SUIVI.props.find(x => x.id === d.id); if (!p) throw new Error('Proposition introuvable.'); p.statut = d.decision === 'valider' ? 'validée' : 'refusée'; return {enregistre: true, statut: p.statut}; },
  horizon: d => {
    if (!estValideur(DEMO_CTX, demoU())) throw new Error('Réservé au valideur et à Kevin.');
    if (d && d.lancer) return {import: {fichiers: [{fichier: jour() + ' – Traitements saisis (Horizon) – v1.csv (démo)', lignes: DEMO_SUIVI.horizon.length}], lues: DEMO_SUIVI.horizon.length, nouvelles: 0}, verification: {vus: 1, manquent: ['3550'], attente: 0}};
    return {lignes: DEMO_SUIVI.horizon, soins: DEMO_SUIVI.soins.filter(x => x.verif === 'manque' || (x.produit_donne && x.verif !== 'vu')).map(demoSoinPublic)};
  },
  efficacite: d => { if (!estValideur(DEMO_CTX, demoU())) throw new Error('Réservé au valideur et à Kevin.'); const m = (d && d.mois) || jour().slice(0, 7); return Object.assign({du: m + '-01', au: m + '-28', rechute_jours: 30}, DEMO_EFF); },
  rapport: d => { const e = DEMO.efficacite(d); DEMO_SUIVI.rapports++; const v = DEMO_SUIVI.rapports;
    const csv = '\uFEFFRapport santé pour le vétérinaire;' + d.mois + ';v' + v + ' (DÉMO, chiffres inventés)\r\nProtocole;Titre;Détail;Cas;Contrôlés;Mieux au 1er contrôle;% mieux;Pareil;Pire;Rechutes;Sans contrôle\r\n' +
      e.lignes.map(g => [g.protocole, g.titre, g.detail, g.cas, g.controles, g.mieux, g.pct ?? '', g.pareil, g.pire, g.rechutes, g.sans_controle].join(';')).join('\r\n') + '\r\n';
    return {mois: d.mois, rapport_version: v, fichier: d.mois + ' – Rapport santé pour le vétérinaire – v' + v + '.csv', lien: '', efficacite: e, csv}; }
};
/* ---------- données de démo v0.5 (INVENTÉES) ---------- */
let DEMO_CTX = null;
const demoU = () => (DEMO_CTX && DEMO_CTX.utilisateur) || {};
const demoJ = k => { const d = new Date(); d.setDate(d.getDate() + k); return jour(d); };
const demoEcart = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
function svgDemo(texte, teinte) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="hsl(${teinte},35%,72%)"/><text x="80" y="58" font-size="13" text-anchor="middle" font-family="sans-serif">démo</text><text x="80" y="78" font-size="11" text-anchor="middle" font-family="sans-serif">${escD(String(texte)).slice(0, 26)}</text></svg>`);
}
function demoSoinPublic(x) {
  return Object.assign({}, x, {controles: (x.controles || []).map(c => { const f = DEMO_SUIVI.ctl.find(k => k.soin === x.id && k.j === c.j); return {j: c.j, date: c.date, fait: f ? f.fait : '', etat: f ? f.etat : '', prenom: f ? f.prenom : ''}; })});
}
const DEMO_SUIVI = {
  rapports: 0,
  signales: [{id: 'SGDEMO1', animal: '3810', categorie: 'génisse', motifs: ['boite'], motifs_txt: 'Boite', remarque: '', prenom: 'Elise', heure: '07:05', date: demoJ(0)}],
  soins: [
    {id: 'DEMO1', date: demoJ(-3), prenom: 'Matteo', animal: '3375', categorie: 'vache', probleme: 'SG08', probleme_nom: 'Mammite (lait anormal, grumeaux, quartier dur)', hypothese: 'Test positif, lait modifié seulement (grade 1)',
      niveau: 'jaune', fiche: 'TS01', fiche_titre: 'Mammite clinique', etapes: '1', produit_donne: 'Produit C (démo)', saisi_horizon: 'oui', verif: 'vu', statut: 'en cours', controles: [{j: 1, date: demoJ(-2)}, {j: 3, date: demoJ(0)}]},
    {id: 'DEMO2', date: demoJ(-1), prenom: 'Elise', animal: '3096', categorie: 'vache', probleme: 'SG04', probleme_nom: 'Température (fièvre ou trop basse)', hypothese: 'Fièvre sans cause trouvée',
      niveau: 'orange', fiche: '', produit_donne: '', saisi_horizon: 'rien à saisir', statut: 'en cours', controles: [{j: 1, date: demoJ(0)}, {j: 3, date: demoJ(2)}]},
    {id: 'DEMO3', date: demoJ(-4), prenom: 'Kerian', animal: '3550', categorie: 'vache', probleme: 'SG15', probleme_nom: 'Fraîche vêlée qui mange mal / cétose (BHB)', hypothese: 'BHB 1,2 à 2,0',
      niveau: 'jaune', fiche: '', produit_donne: 'Produit de démo', saisi_horizon: 'non', verif: 'manque', statut: 'en cours', controles: [{j: 2, date: demoJ(-2)}, {j: 4, date: demoJ(0)}]},
    {id: 'DEMO4', date: demoJ(-2), prenom: 'Matteo', animal: '7712', categorie: 'veau', probleme: 'SV01', probleme_nom: 'Veau : diarrhée', hypothese: 'Diarrhée avec du sang',
      niveau: 'orange', fiche: '', produit_donne: '', saisi_horizon: 'rien à saisir', statut: 'pire', controles: [{j: 1, date: demoJ(-1)}, {j: 2, date: demoJ(0)}, {j: 3, date: demoJ(1)}]}
  ],
  ctl: [{soin: 'DEMO1', j: 1, etat: 'mieux', prenom: 'Matteo', fait: demoJ(-2)}, {soin: 'DEMO4', j: 1, etat: 'pire', prenom: 'Matteo', fait: demoJ(-1)}],
  photos: [{animal: '3375', quand: demoJ(-3) + ' 07:10', etape: 'MAMELLE', prenom: 'Matteo', url: svgDemo('1er passage', 20)}, {animal: '3375', quand: demoJ(-2) + ' 07:40', etape: 'CONTROLE_J1', prenom: 'Matteo', url: svgDemo('J1 mieux', 140)},
    {animal: '7712', quand: demoJ(-2) + ' 18:05', etape: 'SV01_SANG', prenom: 'Matteo', url: svgDemo('1er passage', 30)}, {animal: '7712', quand: demoJ(-1) + ' 08:00', etape: 'CONTROLE_J1', prenom: 'Matteo', url: svgDemo('J1 pire', 0)}],
  props: [{id: 'PDEMO1', prenom: 'Matteo', animal: '3375', etape: 'MAMELLE', categorie: 'lait_grumeaux', quand: demoJ(-3).split('-').reverse().slice(0, 2).join('/') + ' 07:10', url: svgDemo('grumeaux', 50), pret: true}],
  horizon: [{date: demoJ(-3), animal: '3375', maladie: 'Mammite (démo)', produit: 'PRODUIT C (DÉMO)', dose: '1 injecteur', delai_lait: '5 jours'},
    {date: demoJ(-2), animal: '3375', maladie: 'Mammite (démo)', produit: 'PRODUIT C (DÉMO)', dose: '1 injecteur', delai_lait: '5 jours'}]
};
const DEMO_EFF = {cas: 9, lignes: [
  {protocole: 'TS01', titre: 'Mammite clinique', detail: '', cas: 5, controles: 5, mieux: 4, pct: 80, pareil: 1, pire: 0, rechutes: 1, sans_controle: 0},
  {protocole: 'TS01', titre: 'Mammite clinique', detail: 'étape 1 · Produit C (démo)', cas: 3, controles: 3, mieux: 3, pct: 100, pareil: 0, pire: 0, rechutes: 0, sans_controle: 0},
  {protocole: 'TS01', titre: 'Mammite clinique', detail: 'étape 2 · Produit B (démo)', cas: 2, controles: 2, mieux: 1, pct: 50, pareil: 1, pire: 0, rechutes: 1, sans_controle: 0},
  {protocole: 'TS05', titre: 'Fièvre de lait : premiers soins par les salariés', detail: '', cas: 2, controles: 2, mieux: 2, pct: 100, pareil: 0, pire: 0, rechutes: 0, sans_controle: 0},
  {protocole: 'Sans fiche · SG05', titre: 'Boite', detail: '', cas: 2, controles: 1, mieux: 0, pct: 0, pareil: 0, pire: 1, rechutes: 0, sans_controle: 1}]};
Object.keys(DEMO).forEach(k => { ARV.modules.sante.demo[k] = DEMO[k]; ARV.modules.sante.demo['sante.' + k] = DEMO[k]; });

function reg(ctx, cle, def) {
  if (!ctx || typeof ctx.reglage !== 'function') return def;
  try { const v = ctx.reglage(cle, def); return (v === undefined || v === null || v === '' || (v && typeof v.then === 'function')) ? def : v; } catch (e) { return def; }
}
function listeReg(ctx, cle, def) { const v = reg(ctx, cle, def); return enListe(v); }
function enListe(v) { return Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : String(v ?? '').split(/\s*[;,]\s*/).map(x => x.trim()).filter(Boolean); }
function vrai(v) { return v === true || /^(oui|vrai|true|1|x)$/i.test(String(v ?? '').trim()); }
/* Réglages santé : ceux de Kevin (onglet Reglages, clé « sante.<chemin> ») passent avant ceux de la base santé
   (base.reglages.<chemin>, réponses de Kevin du 06/12/2026). Aucune valeur métier écrite dans ce fichier. */
function deBase(base, chemin) { return String(chemin).split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), base && base.reglages); }
function regBase(ctx, base, chemin, secours) { const b = deBase(base, chemin); return reg(ctx, 'sante.' + chemin, b === undefined ? secours : b); }
function listeBase(ctx, base, chemin) { return enListe(regBase(ctx, base, chemin, [])); }
/* base gardée sur le téléphone (pour la tuile, avant le chargement) */
function baseLocale(ctx) { return ctx && ctx.demo ? DEMO_BASE : ((LS.lire(CLE_BASE) || {}).base || null); }
/* v0.5 : qui décide et valide (réglage sante.valideurs, par défaut celui déclaré dans « reglages ») ; Kevin toujours */
function estValideur(ctx, u) {
  if (estKevin(u)) return true;
  if (/^(chef|responsable)$/i.test(String((u || {}).role || ''))) return true;
  const def = ((ARV.modules.sante.reglages || {})['sante.valideurs'] || {}).defaut || '';
  return listeReg(ctx, 'sante.valideurs', def).map(norm).includes(norm((u || {}).prenom));
}
function valideursNoms(ctx) { return listeReg(ctx, 'sante.valideurs', ((ARV.modules.sante.reglages || {})['sante.valideurs'] || {}).defaut || ''); }
const ONGLETS = [{id: 'signaler', titre: 'Signaler'}, {id: 'revoir', titre: 'À revoir'}, {id: 'photos', titre: 'Photos'},
  {id: 'valider', titre: 'À valider', valideur: true}, {id: 'horizon', titre: 'Horizon', valideur: true}, {id: 'efficacite', titre: 'Efficacité', valideur: true}];
function exclu(ctx, u, base) { return !estKevin(u) && listeBase(ctx, base || baseLocale(ctx), 'acces.exclus').map(norm).includes(norm(u.prenom)); }
/* images du livre « Le bovin malade » : montrées seulement si le réglage images.bovin_malade_autorise = oui (accord écrit de l'éditeur) */
function imageBloquee(im) { return !!im && (vrai(im.bloque) || vrai(im.bloque_accord_editeur) || /\ble bovin malade\b/i.test(String(im.source || ''))); }
function imagesPermises(ctx, liste) { const ok = vrai(reg(ctx, 'images.bovin_malade_autorise', false)); return (liste || []).filter(im => ok || !imageBloquee(im)); }

/* ======================================================================================= */
function vue(el, ctx) {
  const esc = ctx.esc || escD, num = s => { const v = ctx.num ? ctx.num(s) : numD(s); return v === undefined ? null : v; };
  const fr = (n, d = 1) => numD(n) === null ? '' : String(Number(n).toLocaleString('fr-FR', {maximumFractionDigits: d}));
  const u = ctx.utilisateur || {}, kevin = estKevin(u), valideur = estValideur(ctx, u);
  let base = null, avertBase = '', erreurBase = '';
  const api = (action, d) => ctx.api('sante.' + action, d || {});

  /* ---------- chargement : base (cache local + API) ---------- */
  async function charger() {
    const duree = Number(reg(ctx, 'sante.suivi.duree_traitement_j', 3)) || 0;
    purgerAncienneBase(CONSIGNE_TRAITEMENT, duree);
    const c = ctx.demo ? null : LS.lire(CLE_BASE);
    if (c && c.base) base = preparer(c.base);
    try {
      const r = await api('base', {version: c ? c.version : ''});
      if (r && r.base) { const b = baseMasquee(r.base, CONSIGNE_TRAITEMENT, duree); if (!ctx.demo) LS.ecrire(CLE_BASE, {version: r.version || '', recu: Date.now(), base: b}); base = preparer(b); purgerAncienneBase(CONSIGNE_TRAITEMENT, duree); }
    } catch (e) {
      if (!base) erreurBase = e.message || String(e);
      else avertBase = 'Pas de réseau : base santé gardée sur le téléphone' + (c && c.recu ? ' (reçue le ' + new Date(c.recu).toLocaleDateString('fr-FR') + ')' : '') + '.';
    }
  }

  function dessiner() {
    if (!base) {
      el.innerHTML = `<div class="sante">${entete('Santé', "Qu'est-ce que tu vois ?", 'accueil')}
        <div class="alert b">La base santé n'est pas encore sur ce téléphone (il faut du réseau une première fois).<br>${esc(erreurBase)}</div>
        ${blocAppel('rouge', true)}</div>`;
      brancher(); return;
    }
    if (ONGLET === 'revoir') return SOIN_OUVERT ? ouvrirSoin(SOIN_OUVERT) : ecranRevoir();
    if (ONGLET === 'photos') return ecranPhotos();
    if (ONGLET === 'valider' && valideur) return ecranValider();
    if (ONGLET === 'horizon' && valideur) return ecranHz();
    if (ONGLET === 'efficacite' && valideur) return ecranEfficacite();
    ONGLET = 'signaler';
    if (S.ecran === 'diag') return ecranDiag();
    if (S.ecran === 'liste') return ecranListe();
    if (S.ecran === 'questions') return ecranQuestions();
    if (S.ecran === 'consigne') return ecranConsigne();
    if (S.ecran === 'horizon') return ecranHorizon();
    if (S.ecran === 'kevin') return ecranKevin();
    return ecranSigne();
  }
  /* v0.5 : petits onglets du module (téléphone = agir ; « Efficacité » se lit mieux sur l'ordinateur) */
  function onglets() {
    const l = ONGLETS.filter(o => !o.valideur || valideur);
    return `<nav class="sante-onglets" aria-label="Santé">${l.map(o => `<button type="button" class="sante-onglet" data-act="onglet" data-o="${o.id}" aria-pressed="${ONGLET === o.id}">${esc(o.titre)}${o.id === 'revoir' && nbRevoir() ? ` <span class="sante-pastille">${nbRevoir()}</span>` : ''}</button>`).join('')}</nav>`;
  }
  function nbRevoir() { const al = LS.lire(CLE_ALERTES); return al && al.prenom === u.prenom ? (al.l || []).filter(a => /^sante_ctl_/.test(a.id)).length : 0; }
  /* v0.5 : soin guidé pas à pas */
  const PAS = ['Animal et problème', 'Observations', 'Hypothèse', 'Soin', 'Horizon'];
  function pasapas(n) {
    return `<ol class="sante-pasapas" aria-label="Étape ${n} sur ${PAS.length}">${PAS.map((t, i) => `<li class="${i + 1 < n ? 'fait' : i + 1 === n ? 'encours' : ''}"><span>${i + 1}</span>${esc(t)}</li>`).join('')}</ol>`;
  }

  /* ---------- morceaux communs ---------- */
  function entete(sous, titre, retour, appel) {
    return `<div class="sante-tete"><button type="button" class="sante-retour" data-act="retour" data-vers="${esc(retour || '')}" aria-label="Retour">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="sante-titres"><div class="sante-sous">${esc(sous)}</div><h2>${esc(titre)}</h2></div>
      ${appel && ordreAppel().length ? `<button type="button" class="sante-mini-appel" data-act="appel" data-i="0">Appeler ${esc(ordreAppel()[0].nom)}</button>` : ''}</div>`
      + (avertBase ? `<div class="alert w">${esc(avertBase)}</div>` : '')
      + (base && /brouillon|démo|demo/i.test((base.meta || {}).statut || '') ? `<div class="sante-brouillon">${esc(/démo|demo/i.test(base.meta.statut) ? 'Démo : extrait de ' + (base.signes || []).length + ' signes, pas une consigne réelle.' : 'Base santé : brouillon à valider par Kevin.')}</div>` : '');
  }
  const animalTxt = () => [S.numero || 'sans numéro', S.animal && S.animal.nom].filter(Boolean).join(' ');
  const signe = id => base._signes[id];
  const signeCourant = () => signe(S.chaine[S.chaine.length - 1]);

  /* ordre d'appel et délai avant la clinique : base santé (QK08), réglables par Kevin ; numéros : réglages sante.tel.<prénom> (SA2) */
  function ordreAppel() {
    return listeBase(ctx, base, 'appel.ordre').map(n => ({nom: n, tel: String(reg(ctx, 'sante.tel.' + norm(n.split(' ')[0]), '') || '').replace(/[^\d+]/g, '')}));
  }
  function blocAppel(niveau, fort) {
    const o = ordreAppel(), delai = Number(regBase(ctx, base, 'appel.delai_clinique_min', 0)) || 0;
    if (!o.length) return `<div class="card sante-appel ${esc(niveau || '')}"><h3>Qui appeler</h3><p>${esc(((base.niveaux || {})[niveau] || {}).appel || '')}</p><div class="sante-appel-msg"></div></div>`;
    const depuis = S.appels.length ? Math.floor((Date.now() - new Date(S.appels[0].a).getTime()) / 60000) : null;
    const l = o.map((p, i) => {
      const quand = i === 0 ? 'tout de suite' : i === o.length - 1 && o.length > 2 && delai ? `si personne n'a répondu dans ${delai} min` : `si ${esc(o[i - 1].nom)} ne répond pas`;
      const pret = i < o.length - 1 || o.length <= 2 || (depuis !== null && depuis >= delai);
      const ap = S.appels.filter(a => a.qui === p.nom).length;
      return `<div class="sante-appel-l${pret ? '' : ' attente'}"><span class="n">${i + 1}</span><span class="t"><b>${esc(p.nom)}</b><small>${quand}${ap ? ' · appelé ' + ap + ' fois' : ''}</small></span>
        <button type="button" class="btn ${i === 0 && fort ? 'bad' : ''} petit" data-act="appel" data-i="${i}">Appeler</button></div>`;
    }).join('');
    const reponse = S.appels.some(a => a.reponse) ? `<div class="alert o">${esc(S.appels.find(a => a.reponse).qui)} a répondu.</div>`
      : S.appels.length ? `<div class="btns deux"><button type="button" class="btn petit" data-act="repondu" data-i="0">${esc(o[0].nom)} a répondu</button><button type="button" class="btn petit" data-act="repondu" data-i="1">${esc((o[1] || o[0]).nom)} a répondu</button></div>` : '';
    return `<div class="card sante-appel ${esc(niveau || '')}"><h3>${fort ? 'Appelle maintenant, dans cet ordre' : 'Qui appeler'}</h3>${l}${reponse}<div class="sante-appel-msg"></div></div>`;
  }

  /* ---------- écran 1 : « Qu'est-ce qui ne va pas ? » : l'animal et le problème, classés par gravité ---------- */
  let GRAV = null;
  const grav = () => GRAV || (GRAV = graviteDe(base, ctx));
  function ecranSigne() {
    if (!S.cat) S.cat = (S.animal && S.animal.categorie) || 'vache';
    const a = S.animal, G = grav(), ordre = ordreAppel();
    const info = a ? [a.nom, a.categorie, a.lactation ? a.lactation + 'e lactation' : '', a.jours !== undefined && a.jours !== null && a.categorie === 'vache' ? 'vêlée il y a ' + a.jours + ' jours' : '',
      a.age_jours !== undefined && a.age_jours !== null ? a.age_jours + ' jours' : '', a.lot].filter(Boolean).join(' · ') : '';
    const pbs = problemesTries(base, S.cat, G);
    const titres = {rouge: `Rouge : appelle tout de suite${ordre.length ? ' (' + ordre.map(o => o.nom.split(' ')[0]).join(' → ') + ')' : ''}`, orange: 'Orange : à soigner aujourd\'hui', jaune: 'Jaune : à surveiller'};
    const choisi = pbs.find(p => p.id === S.probleme);
    el.innerHTML = `<div class="sante">${entete('Santé · signaler un animal', "Qu'est-ce qui ne va pas ?", 'accueil', true)}${onglets()}${pasapas(1)}
      <div class="sante-champ"><label for="sante-num">Numéro de l'animal</label>
        <input id="sante-num" class="sante-gros" inputmode="numeric" autocomplete="off" value="${esc(S.numero)}" placeholder="ex. 3550">
        <div id="sante-info" class="${a ? 'sante-ok' : 'mut'}">${a ? esc(info) : S.numero ? 'Pas trouvé dans la liste : tu peux continuer.' : ''}</div></div>
      <div class="sante-lbl">C'est :</div>
      <div class="sante-opts n3">${['vache', 'génisse', 'veau'].map(c => `<button type="button" class="sante-opt" data-act="cat" data-v="${c}" aria-pressed="${S.cat === c}">${c}</button>`).join('')}</div>
      <div class="sante-lbl">Le problème, du plus grave au moins grave</div>
      <div class="sante-grav-note">${G._valide ? 'Ordre de gravité validé par ' + esc(G._validePar) + '.' : 'Ordre de gravité (urgence, risque de complication, risque de mortalité) proposé par Claude : <b>à valider par le vétérinaire</b>.'}</div>
      ${COULEURS.map(c => { const l = pbs.filter(p => p.couleur === c); return l.length ? `<div class="sante-grav ${c}"><div class="sante-grav-t">${esc(titres[c])}</div>
        <div class="sante-signes">${l.map(p => `<button type="button" class="sante-signe sante-pb ${c}" data-act="pb" data-id="${esc(p.id)}" aria-pressed="${S.probleme === p.id}">${esc(p.nom)}</button>`).join('')}</div></div>` : ''; }).join('')}
      ${choisi && choisi.couleur === 'rouge' ? blocAppel('rouge', true) : ''}
      <div id="sante-msg"></div>
      <button type="button" class="sante-go" data-act="continuer">Continuer ${fleche()}</button>
      ${kevin ? '<button type="button" class="btn sante-large" data-act="kevin">Passages du jour (Kevin)</button>' : ''}
    </div>`;
    brancher();
    const inp = el.querySelector('#sante-num');
    let t = null;
    inp.addEventListener('input', () => { S.numero = inp.value.trim(); S.animal = null; clearTimeout(t); t = setTimeout(chercherAnimal, 450); });
    if (S.numero && !S.animal) chercherAnimal();
  }
  async function chercherAnimal() {
    const n = S.numero, zone = el.querySelector('#sante-info');
    if (!n || !zone) return;
    try {
      const r = await api('animal', {numero: n});
      if (n !== S.numero) return;
      if (r && r.trouve && r.animal) {
        S.animal = r.animal;
        if (r.animal.categorie && !S.cat) S.cat = r.animal.categorie;
        prerempliHorizon();
        ecranSigne();
      } else zone.textContent = 'Pas trouvé dans la liste : tu peux continuer.';
    } catch (e) { zone.textContent = 'Liste des animaux pas disponible (réseau) : tu peux continuer.'; }
  }
  function prerempliHorizon() {
    const a = S.animal || {};
    const mettre = (k, v) => { if (v !== undefined && v !== null && v !== '' && (vide(S.rep[k]) || S.src[k] === 'horizon')) { S.rep[k] = v; S.src[k] = 'horizon'; } };
    if (a.categorie === 'vache') mettre('JV', a.jours);
    mettre('AGEV', a.age_jours);
    if (a.gestante === 'oui' || a.gestante === 'non') mettre('GESTANTE', a.gestante);
    if (a.categorie) mettre('CAT', a.categorie);
  }
  function continuer() {
    const msg = el.querySelector('#sante-msg');
    if (!S.numero) { msg.innerHTML = '<div class="alert b">Écris le numéro de l\'animal (ou « 0 » si tu ne le connais pas).</div>'; return; }
    if (!S.cat) { msg.innerHTML = '<div class="alert b">Touche : vache, génisse ou veau.</div>'; return; }
    if (S.probleme && base._signes[S.probleme]) {   // v0.5 : problème choisi dans la liste par gravité
      S.rep.CAT = S.cat; S.src.CAT = S.src.CAT || 'salarie';
      /* « Se lève mal / reste couchée » d'une vache vêlée depuis 3 jours ou moins → « Couchée après vêlage » (note du bouton de la base) */
      if (S.probleme === 'SG06' && numD(S.rep.JV) !== null && numD(S.rep.JV) <= 3 && base._signes.SG07) return commencer('SG07');
      return commencer(S.probleme);
    }
    if (!S.bouton) { msg.innerHTML = '<div class="alert b">Touche le problème que tu vois.</div>'; return; }
    const b = (base.boutons || []).find(x => x.id === S.bouton);
    if (!b) { msg.innerHTML = '<div class="alert b">Touche le signe que tu vois.</div>'; return; }
    S.rep.CAT = S.cat; S.src.CAT = S.src.CAT || 'salarie';
    let l = signesDuBouton(base, b, S.cat);
    /* bouton « Couchée / se lève mal » : vêlée depuis 3 jours ou moins → « Couchée après vêlage » (note du bouton B08) */
    if (b.id === 'B08' && numD(S.rep.JV) !== null && numD(S.rep.JV) <= 3 && base._signes.SG07) l = ['SG07'];
    if (l.length === 1) return commencer(l[0]);
    S.ecran = 'liste'; ecranListe();
  }
  function commencer(id) { S.chaine = [id]; S.resultats = {}; S.ecran = 'questions'; ecranQuestions(); }

  /* ---------- v0.5.3 : diagnostic guidé de Claude (arbres de la ferme) ----------
     Toujours la température rectale ET vaginale ; puis un tri rapide seulement pour les maladies que Horizon rend possibles ;
     puis la branche de l'arbre : diagnostic probable, ce qui a le mieux réussi à la ferme (à valider par le vétérinaire),
     et la fiche de soin de la base santé, ouverte avec les réponses déjà données. */
  const ARB = () => (window.ARVORIK || {}).arbres;
  function ecranDiag() {
    const AR = ARB(), D = S.diag, d = D.dossier || {};
    if (!AR) { S.ecran = 'signe'; return ecranSigne(); }
    if (D.fin) return ecranDiagFin();
    const Q = AR.questions(d), vis = new Set(AR.visibles(Q, D.rep).map(q => q.cle));
    const info = [d.cat, d.nom, d.dim !== null && d.dim !== undefined && d.cat === 'vache' ? 'vêlée il y a ' + d.dim + ' jours' : ''].filter(Boolean).join(' · ');
    const c0 = (d.candidats || [])[0];
    el.innerHTML = `<div class="sante">${entete('Diagnostic · ' + animalTxt(), 'Premier diagnostic de Claude', 'bovins', true)}
      <div class="card sante-diag"><div class="sante-sous">${esc(info || 'Bovin')}</div>
        <div class="sante-diag-t">${esc(d.titre || 'Diagnostic complet')}</div>
        ${c0 && c0.raisons && c0.raisons.length ? `<div class="mut">Pourquoi : ${esc(c0.raisons.join(', '))}</div>` : ''}
        ${(d.pourquoi || []).length || (d.raisons || []).length ? `<ul class="sante-diag-l">${(d.pourquoi || []).map(x => `<li>${esc(x)}</li>`).join('')}${(d.raisons || []).map(x => `<li>${esc(x)} sur 24 h (Horizon)</li>`).join('')}</ul>` : ''}
        ${d.stat ? `<div class="sante-diag-stat">${esc(d.stat)}</div>` : ''}</div>
      <div class="sante-lbl">Vérifie sur la vache${(d.candidats || []).length > 1 ? ' (tri rapide)' : ''}</div>
      ${Q.map(q => carteDiag(q, vis.has(q.cle))).join('')}
      <div id="sante-msg"></div>
      <button type="button" class="sante-go" data-act="dfin">Voir le diagnostic ${fleche()}</button>
      <button type="button" class="btn sante-large" data-act="dautre">Ce n'est pas ça : choisir le problème</button></div>`;
    brancher();
    el.querySelectorAll('input[data-dcle]').forEach(i => i.addEventListener('input', () => { const v = num(i.value); D.rep[i.dataset.dcle] = v === null ? '' : v; }));
  }
  function carteDiag(q, visible) {
    const v = S.diag.rep[q.cle];
    let w = '';
    if (q.type === 'nombre') w = `<div class="sante-nb"><input class="sante-gros" inputmode="decimal" data-dcle="${esc(q.cle)}" value="${v === undefined || v === null || v === '' ? '' : esc(fr(v, 1))}" aria-label="${esc(q.texte)}">${q.unite ? `<span>${esc(q.unite)}</span>` : ''}</div>`;
    else {
      const long = (q.options || []).some(o => o.length > 14) || (q.options || []).length > 3;
      w = `<div class="sante-opts ${long ? 'n1' : 'n' + q.options.length}">${q.options.map((o, j) => `<button type="button" class="sante-opt" data-act="dopt" data-dcle="${esc(q.cle)}" data-j="${j}" aria-pressed="${v === o}">${esc(o)}</button>`).join('')}</div>`;
    }
    return `<div class="card sante-q" data-dq="${esc(q.cle)}"${visible ? '' : ' hidden'}><div class="sante-qt">${esc(q.texte)}</div>${w}${q.aide ? `<div class="mut">${esc(q.aide)}</div>` : ''}</div>`;
  }
  function diagChoix(b) {
    const AR = ARB(), D = S.diag, Q = AR.questions(D.dossier), q = Q.find(x => x.cle === b.dataset.dcle); if (!q) return;
    D.rep[q.cle] = q.options[+b.dataset.j];
    el.querySelectorAll(`[data-dq="${CSS.escape(q.cle)}"] .sante-opt`).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const vis = new Set(AR.visibles(Q, D.rep).map(x => x.cle));
    Q.forEach(x => { const c = el.querySelector(`[data-dq="${CSS.escape(x.cle)}"]`); if (c) c.hidden = !vis.has(x.cle); if (!vis.has(x.cle)) delete D.rep[x.cle]; });
    const c = el.querySelector(`[data-dq="${CSS.escape(q.cle)}"]`); if (c) c.classList.remove('sante-manque');
  }
  function diagFin() {
    const AR = ARB(), D = S.diag, Q = AR.questions(D.dossier), manque = AR.manquantes(Q, D.rep), msg = el.querySelector('#sante-msg');
    el.querySelectorAll('[data-dq]').forEach(c => c.classList.toggle('sante-manque', manque.includes(c.dataset.dq)));
    if (manque.length) {
      const t = manque.filter(k => /^T_/.test(k));
      msg.innerHTML = `<div class="alert b">${t.length ? 'Prends la température rectale et la température vaginale. ' : ''}Réponds à ${manque.length > 1 ? 'toutes les questions encadrées' : 'la question encadrée'}.</div>`;
      const c = el.querySelector(`[data-dq="${CSS.escape(manque[0])}"]`); if (c && c.scrollIntoView) c.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    D.fin = AR.conclure(D.dossier, D.rep);
    if (D.dossier.signaleId && !D.vu) { D.vu = true; api('signale_vu', {_ecriture: true, id: D.dossier.signaleId, animal: S.numero, resultat: D.fin.titre}).catch(() => {}); }
    ecranDiagFin();
  }
  function ecranDiagFin() {
    const AR = ARB(), c = S.diag.fin, br = c.branche || {}, f = c.trouve && base._signes[c.fiche];
    el.innerHTML = `<div class="sante">${entete('Diagnostic · ' + animalTxt(), c.trouve ? 'Diagnostic probable' : 'Pas de diagnostic net', 'diag', true)}
      <div class="card sante-diag ${c.trouve ? '' : 'rien'}"><div class="sante-diag-t">${esc(c.titre)}</div>
        ${(c.pourquoi || []).length ? `<div class="mut">${esc(c.pourquoi.join(' · '))}</div>` : ''}${c.trouve ? '' : `<p>${esc(c.conseil)}</p>`}</div>
      ${c.trouve ? `${MASQUER_ANCIENNES_DOSES ? `<div class="card sante-trait"><h3>Traitement</h3>${consigneTraitement()}</div>` : `<div class="card sante-ferme"><h3>Ce qui a le mieux marché à la ferme</h3>
        <p class="sante-ferme-t"><b>${esc(br.trt)} : ${esc(br.score)} réussis</b>${br.peu ? ' <span class="badge w">peu de cas</span>' : ''}</p>
        <p>Produits : ${esc(br.produits)}</p>
        <p class="mut">Toutes les « ${esc(br.titre.toLowerCase())} » : ${esc(br.toutes)} réussies (${esc(br.cas)} cas).${br.note ? ' ' + esc(br.note) : ''}</p>
        <p class="mut">Source : ${esc(AR.SOURCE)}. Réussi = pas retraité dans les 30 jours, encore là 60 jours après, lait et rumination revenus.</p>
        <div class="alert w">${esc(AR.A_VALIDER)} Le soin à faire est celui de la fiche validée.</div></div>`}
        <button type="button" class="sante-go" data-act="dfiche">${f ? 'Suivre la fiche « ' + esc(f.nom) + ' »' : 'Choisir la fiche de soin'} ${fleche()}</button>` : ''}
      <button type="button" class="btn sante-large" data-act="dautre">${c.trouve ? 'Ce n\'est pas ça : choisir le problème' : 'Choisir le problème'}</button>
      <button type="button" class="btn sante-large" data-act="retour" data-vers="diag">Revenir aux vérifications</button></div>`;
    brancher();
  }
  function diagVersFiche(autre) {
    const D = S.diag, c = D.fin, d = D.dossier || {};
    if (c && c.pourFiche) Object.entries(c.pourFiche).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') { S.rep[k] = v; S.src[k] = 'claude'; } });
    if (d.cat === 'vache' && d.dim !== null && d.dim !== undefined && d.dim !== '') { S.rep.JV = Number(d.dim); S.src.JV = 'horizon'; }
    S.rep.CAT = S.cat; S.src.CAT = 'claude';
    if (c && c.trouve) S.claude = {titre: c.titre, pourquoi: (c.pourquoi || []).join(', '), branche: (c.branche || {}).id || ''};
    if (!autre && c && c.trouve && base._signes[c.fiche]) { S.probleme = c.fiche; return commencer(c.fiche); }
    S.ecran = 'signe'; return ecranSigne();
  }

  function ecranListe() {
    const b = (base.boutons || []).find(x => x.id === S.bouton) || {titre: ''};
    const l = signesDuBouton(base, b, S.cat);
    el.innerHTML = `<div class="sante">${entete(animalTxt() + ' · ' + b.titre, 'Précise le signe', 'signe', true)}
      <div class="sante-liste">${l.map(id => `<button type="button" class="sante-signe large" data-act="signe" data-id="${esc(id)}">${esc(signe(id).nom)}</button>`).join('')}</div></div>`;
    brancher();
  }

  /* ---------- écran 2 : les vérifications ---------- */
  let ETP = null;   // étapes photo (module + base santé), calculées une fois la base chargée
  const etapes = () => ETP || (ETP = etapesDe(base));
  function etapesActives() { return listeReg(ctx, 'sante.etapes_photo', Object.keys(etapes())); }
  function questionsAVoir(s) {
    const avant = new Set();
    S.chaine.slice(0, -1).forEach(id => questionsDe(signe(id)).forEach(q => avant.add(q.cle)));
    return questionsDe(s).filter(q => !avant.has(q.cle));
  }
  function questionsDe(s) {
    let qs = (s.questions || []).filter(q => q.cle !== 'CAT' && questionActive(ctx, base, q));
    const actives = etapesActives(), E = etapes();
    const avecPhoto = qs.some(q => q.cle !== 'PHOTO' && E[q.cle] && actives.includes(q.cle));
    if (avecPhoto) qs = qs.filter(q => q.cle !== 'PHOTO');   // la question « Photo » générale ne double pas une photo d'étape
    return qs;
  }
  /* questions désactivées par un réglage (Mastigram+ pas là) : elles prennent leur « valeur_si_inactif » (source : base) */
  function appliquerInactifs() {
    S.chaine.forEach(id => (signe(id).questions || []).forEach(q => {
      if (questionActive(ctx, base, q) || q.valeur_si_inactif === undefined) return;
      if (vide(S.rep[q.cle]) || S.src[q.cle] === 'base') { S.rep[q.cle] = q.valeur_si_inactif; S.src[q.cle] = 'base'; }
    }));
  }
  /* questions conditionnelles cachées : leur réponse ne compte pas (ex. BHB d'une vache qui mange bien) */
  function oublierCachees(s) {
    questionsDe(s).filter(q => !questionVisible(q, S.rep)).forEach(q => { delete S.rep[q.cle]; delete S.lu[q.cle]; delete S.photos[q.cle]; delete S.pasMesure[q.cle]; });
  }
  function majVisibles() {
    questionsAVoir(signeCourant()).forEach(q => { const c = el.querySelector(`[data-q="${CSS.escape(q.cle)}"]`); if (c) c.hidden = !questionVisible(q, S.rep); });
  }
  function confPhoto(s, q, dejaGroupes) {
    const E = etapes();
    if (!E[q.cle] || !etapesActives().includes(q.cle)) return null;
    const c = Object.assign({}, E[q.cle]);
    if (q.cle === 'PHOTO') c.groupe = GROUPE_PHOTO_SIGNE[s.id] || '';
    /* ordre : réglage de Kevin (sante.photos.obligatoire) > étape de la base > base (photos.obligatoire) > réglage du socle photos.mode */
    const obl = String(reg(ctx, 'sante.photos.obligatoire', '') || c.obligatoire || deBase(base, 'photos.obligatoire') || reg(ctx, 'photos.mode', 'presque'));
    c.obligatoire = c.groupe && dejaGroupes.has(c.groupe) && !c.toujours ? 'non' : obl;   // même galerie déjà photographiée (sauf étape « toujours », ex. vache entière)
    if (c.groupe) dejaGroupes.add(c.groupe);
    c.lire = !!c.lire && reg(ctx, 'sante.lecture_chiffre', true) !== false && String(reg(ctx, 'sante.lecture_chiffre', true)) !== 'non';
    return c;
  }
  function ecranQuestions() {
    const s = signeCourant();
    if (!s) { S.ecran = 'signe'; return ecranSigne(); }
    appliquerInactifs();
    const qs = questionsAVoir(s), groupes = new Set();
    S.chaine.slice(0, -1).forEach(id => questionsDe(signe(id)).forEach(q => { const c = etapes()[q.cle]; if (c && c.groupe && S.photos[q.cle]) groupes.add(c.groupe); }));
    S.conf = {};
    qs.forEach(q => { S.conf[q.cle] = confPhoto(s, q, groupes); });
    const horizon = qs.filter(q => S.src[q.cle] === 'horizon').map(q => `${q.texte.replace(/\s*\?$/, '')} : ${typeof S.rep[q.cle] === 'number' ? fr(S.rep[q.cle], 0) : S.rep[q.cle]}${q.unite ? ' ' + q.unite : ''}`);
    const viaDiag = S.claude && S.chaine.length === 1 ? `<div class="sante-info">Diagnostic de Claude : ${esc(S.claude.titre)}${S.claude.pourquoi ? ' (' + esc(S.claude.pourquoi) + ')' : ''}. Les réponses déjà données sont reprises.</div>` : '';
    const via = S.chaine.length > 1 ? `<div class="alert i">Suite de la fiche « ${esc(signe(S.chaine[S.chaine.length - 2]).nom)} » : encore quelques vérifications.</div>` : '';
    const rougeDirect = S.chaine.length === 1 && (grav()[S.chaine[0]] || {}).couleur === 'rouge';
    el.innerHTML = `<div class="sante">${entete(animalTxt() + ' · ' + s.nom, 'Quelques vérifications', 'questions', true)}${pasapas(2)}
      ${rougeDirect ? blocAppel('rouge', true) : ''}${viaDiag}${via}${horizon.length ? `<div class="sante-info">Déjà lu dans Horizon : ${esc(horizon.join(' · '))}. Tu peux corriger.</div>` : ''}
      ${sansDose(base, s.a_savoir).length ? `<details class="sante-savoir"><summary>À savoir</summary>${sansDose(base, s.a_savoir).map(x => `<p>${esc(x)}</p>`).join('')}</details>` : ''}
      ${qs.map(q => carte(q)).join('')}
      <div id="sante-msg"></div>
      <button type="button" class="sante-go" data-act="voir">Voir ce qu'il faut faire ${fleche()}</button></div>`;
    brancher();
    qs.forEach(q => { if (S.conf[q.cle]) montrerPhoto(q); });
  }
  function carte(q) {
    const k = q.cle, v = S.rep[k];
    let w = '';
    if (q.type === 'choix' || q.type === 'choix_multiple') {
      const long = (q.options || []).some(o => o.length > 14) || (q.options || []).length > 3;
      w = `<div class="sante-opts ${long ? 'n1' : 'n' + q.options.length}">${q.options.map((o, j) => {
        const on = q.type === 'choix_multiple' ? (Array.isArray(v) && v.includes(o)) : v === o;
        return `<button type="button" class="sante-opt" data-act="${q.type === 'choix' ? 'opt' : 'multi'}" data-cle="${esc(k)}" data-j="${j}" aria-pressed="${on}">${esc(o)}</button>`;
      }).join('')}</div>`;
    } else if (q.type === 'nombre') {
      w = `<div class="sante-nb"><input class="sante-gros" inputmode="decimal" data-cle="${esc(k)}" value="${v === undefined || v === null ? '' : esc(fr(v, 2))}" aria-label="${esc(q.texte)}">${q.unite ? `<span>${esc(q.unite)}</span>` : ''}</div>
        <button type="button" class="sante-pm" data-act="pasmesure" data-cle="${esc(k)}" aria-pressed="${!!S.pasMesure[k]}">${q.auto ? 'je ne sais pas' : 'pas mesuré'}</button>`;
    } else if (q.type === 'texte') {
      w = `<textarea data-cle="${esc(k)}" rows="3" aria-label="${esc(q.texte)}">${esc(v || '')}</textarea>`;
    }
    const src = S.src[k] === 'horizon' ? '<div class="sante-src">lu dans Horizon</div>' : S.src[k] === 'claude' ? '<div class="sante-src">noté au diagnostic : vérifie</div>' : S.src[k] === 'image' ? '<div class="sante-src">rempli par l\'image choisie : vérifie</div>' : '';
    return `<div class="card sante-q" id="sq-${esc(k)}" data-q="${esc(k)}"${questionVisible(q, S.rep) ? '' : ' hidden'}><div class="sante-qt">${esc(q.texte)}</div>${w}
      ${q.type !== 'photo' && aideMontree(base, q, q.type === 'nombre' || !!q.materiel || !!etapes()[q.cle]) ? `<div class="mut">${esc(q.aide)}</div>` : ''}${q.materiel ? `<div class="mut">Matériel : ${esc(q.materiel)}</div>` : ''}
      <div class="sante-srcz">${src}</div><div class="sante-lu"></div>${S.conf[k] ? `<div class="sante-ph" data-ph="${esc(k)}"></div>` : ''}</div>`;
  }
  function majCarte(k) {
    const c = el.querySelector(`[data-q="${CSS.escape(k)}"]`); if (!c) return;
    const v = S.rep[k];
    const q = questionDe(k);
    c.querySelectorAll('.sante-opt[data-j]').forEach(b => {
      const o = q && q.options ? q.options[+b.dataset.j] : undefined;
      b.setAttribute('aria-pressed', String(Array.isArray(v) ? v.includes(o) : v === o));
    });
    const inp = c.querySelector('input[data-cle]'); if (inp && document.activeElement !== inp) inp.value = v === undefined || v === null ? '' : fr(v, 2);
    const pm = c.querySelector('.sante-pm'); if (pm) pm.setAttribute('aria-pressed', String(!!S.pasMesure[k]));
    c.querySelector('.sante-srcz').innerHTML = S.src[k] === 'image' ? '<div class="sante-src">rempli par l\'image choisie : vérifie</div>' : S.src[k] === 'horizon' ? '<div class="sante-src">lu dans Horizon</div>' : S.src[k] === 'claude' ? '<div class="sante-src">noté au diagnostic : vérifie</div>' : '';
    c.classList.remove('sante-manque');
  }
  function questionDe(k) { for (const id of S.chaine) { const q = (signe(id).questions || []).find(x => x.cle === k); if (q) return q; } return null; }

  /* ---------- photo presque obligatoire + galerie + lecture du chiffre ---------- */
  function montrerPhoto(q) {
    const k = q.cle, c = S.conf[k], div = el.querySelector(`[data-ph="${CSS.escape(k)}"]`);
    if (!div) return;
    const deja = S.photos[k];
    if (deja && (deja.photo || deja.raison)) {
      div.innerHTML = `<div class="sante-phres">${deja.photo ? '<b>Photo prise.</b>' : `<b>Sans photo :</b> ${esc(deja.raison)}`}${deja.exemple ? ` · ressemble à « ${esc(titreCat(deja.exemple))} »` : ''}
        <button type="button" class="btn petit" data-act="rephoto" data-cle="${esc(k)}">Refaire</button></div>`;
      return;
    }
    const opts = {cle: k, titre: c.titre, aide: c.aide || '', exemples: c.groupe || '', categories: c.groupe ? catsDuGroupe(c.groupe).map(x => ({id: x.id, titre: x.titre})) : [], envoyer: false,
      obligatoire: c.obligatoire, lireChiffre: !!c.lire, raisons: listeReg(ctx, 'sante.raisons_sans_photo', RAISONS.join(',')),
      surChange: r => recuPhoto(k, r)};
    const f = typeof ctx.photoEtape === 'function' ? ctx.photoEtape : photoLocale;
    try { Promise.resolve(f.call(ctx, div, opts)).then(r => recuPhoto(k, r)).catch(() => {}); } catch (e) { photoLocale(div, opts).then(r => recuPhoto(k, r)); }
  }
  function titreCat(id) { const c = IMAGES.categories.find(x => x.id === id); return c ? c.titre : id; }
  function trouverCat(x) {
    if (!x) return null;
    const ids = typeof x === 'string' ? [x] : [x.categorie, x.id, x.cat].filter(Boolean);
    for (const id of ids) {
      const c = IMAGES.categories.find(k => k.id === id) || IMAGES.categories.filter(k => String(id).startsWith(k.id)).sort((a, b) => b.id.length - a.id.length)[0];
      if (c) return c;
    }
    return null;
  }
  function recuPhoto(k, r) {
    if (!r) return;
    const p = S.photos[k] = Object.assign(S.photos[k] || {}, {photo: r.photo || null, raison: r.photo ? null : (r.raison || null)});
    /* le bloc photo peut redonner tout son état à chaque changement : on n'applique que ce qui est nouveau
       (sinon une correction du salarié ou un chiffre déjà vérifié serait écrasé) */
    if (r.choixExemple) { const c = trouverCat(r.choixExemple); if (c && c.id !== p.exemple) { p.exemple = c.id; appliquerExemple(k, c); } }
    const lu = r.chiffreLu ? JSON.stringify([r.chiffreLu.texte, r.chiffreLu.nombre]) : '';
    if (lu && lu !== p.luTexte) { p.luTexte = lu; proposerChiffre(k, r.chiffreLu); }
    const m = el.querySelector(`[data-q="${CSS.escape(k)}"]`); if (m) m.classList.remove('sante-manque');
  }
  function appliquerExemple(k, cat) {
    const visibles = new Set(questionsAVoir(signeCourant()).map(q => q.cle));
    Object.entries(cat.remplit || {}).forEach(([cle, val]) => {
      if (!visibles.has(cle)) return;
      if (cle === k || vide(S.rep[cle]) || S.src[cle] === 'image') { S.rep[cle] = val; S.src[cle] = 'image'; delete S.pasMesure[cle]; majCarte(cle); }
    });
    majVisibles();
  }
  function proposerChiffre(k, lu) {
    const q = questionDe(k); if (!q) return;
    let val = null, aff = '';
    if (q.type === 'nombre') {
      val = lu.nombre !== undefined && lu.nombre !== null ? numD(lu.nombre) : numD(lu.texte);
      if (val === null) return;
      aff = fr(val, 2) + (q.unite ? ' ' + q.unite : '');
    } else if (k === 'CMT') {
      const t = String(lu.texte || lu.nombre || '').toLowerCase(), plus = (t.match(/\+/g) || []).length;
      val = /neg|nég|^-$|^0$/.test(t) ? 'négatif' : /trace/.test(t) ? 'traces' : plus ? '+'.repeat(Math.min(plus, 3)) : null;
      if (!val) return; aff = val;
    } else return;
    S.rep[k] = val; S.src[k] = 'photo'; delete S.pasMesure[k];
    S.lu[k] = {valeur: val, confirme: false, confiance: lu.confiance ?? null};
    majCarte(k);
    const z = el.querySelector(`[data-q="${CSS.escape(k)}"] .sante-lu`);
    const pl = PLAGES[k], bizarre = pl && typeof val === 'number' && (val < pl[0] || val > pl[1]);
    if (z) z.innerHTML = `<div class="alert ${bizarre ? 'b' : 'i'}">Lu sur la photo : <b>${esc(aff)}</b>${bizarre ? ' : chiffre bizarre, regarde bien' : ''}. C'est bien ça ?
      <div class="btns deux"><button type="button" class="btn ok petit" data-act="confirmer" data-cle="${esc(k)}">Oui, c'est ça</button><button type="button" class="btn petit" data-act="corriger" data-cle="${esc(k)}">Je corrige</button></div></div>`;
  }
  /* bloc photo de secours, si le socle ne fournit pas encore ctx.photoEtape */
  function photoLocale(div, o) {
    return new Promise(fin => {
      const etat = {photo: null, raison: null, choixExemple: null, chiffreLu: null};
      const finir = () => { if (o.surChange) o.surChange(Object.assign({}, etat)); fin(Object.assign({}, etat)); };
      div.innerHTML = `<div class="sante-photo"><div class="sante-ph-t">${esc(o.titre)}${o.obligatoire === 'presque' || o.obligatoire === 'oui' ? ' <span class="sante-obl">photo demandée</span>' : ''}</div>
        ${o.aide ? `<div class="mut">${esc(o.aide)}</div>` : ''}
        <label class="btn p sante-ph-btn">Prendre la photo<input type="file" accept="image/*" capture="environment" hidden></label>
        <div class="sante-ph-ap"></div>
        ${o.obligatoire !== 'oui' ? `<button type="button" class="sante-lien" data-l="sans">Pas de photo ?</button><div class="sante-ph-sans" hidden>
          <div class="mut">Choisis la raison (Kevin la voit) :</div><div class="sante-opts n1">${o.raisons.map(r => `<button type="button" class="sante-opt sante-raison" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
          <input type="text" class="sante-ph-autre" placeholder="Écris la raison" hidden></div>` : ''}
        ${o.exemples ? `<div class="sante-ph-t2">À quoi ça ressemble le plus ?</div><div class="sante-galerie"></div>` : ''}</div>`;
      const gal = div.querySelector('.sante-galerie');
      if (gal) {
        const cats = o.categories.map(x => IMAGES.categories.find(c => c.id === (x && x.id ? x.id : x))).filter(Boolean);
        const montrer = imgs => {
          gal.innerHTML = cats.map(c => { const im = (imgs[c.id] || [])[0];
            return `<button type="button" class="sante-ex" data-cat="${esc(c.id)}" aria-pressed="false">${im ? `<img src="${esc(im.url)}" alt="" loading="lazy">` : '<span class="sante-ex-vide"></span>'}<span>${esc(c.titre)}</span></button>`; }).join('');
        };
        montrer({});
        if (typeof ctx.images === 'function') Promise.all(cats.map(c => Promise.resolve(ctx.images(c.id)).then(l => [c.id, imagesPermises(ctx, l)]).catch(() => [c.id, []])))
          .then(r => { const m = {}; r.forEach(([id, l]) => { m[id] = l; }); montrer(m); }).catch(() => {});
        gal.addEventListener('click', e => {
          const b = e.target.closest('.sante-ex'); if (!b) return;
          gal.querySelectorAll('.sante-ex').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
          etat.choixExemple = {categorie: b.dataset.cat, id: b.dataset.cat}; if (o.surChange) o.surChange(Object.assign({}, etat));
        });
      }
      div.querySelector('input[type=file]').addEventListener('change', async e => {
        const ap = div.querySelector('.sante-ph-ap');
        try {
          const p = ctx.photo ? await ctx.photo(e.target) : null;
          if (!p) { ap.innerHTML = '<div class="alert w">Photo impossible sur ce téléphone : choisis une raison.</div>'; return; }
          etat.photo = p; etat.raison = null;
          ap.innerHTML = `<img class="sante-ph-img" src="data:${esc(p.type || 'image/jpeg')};base64,${p.base64}" alt="Photo prise">`;
          if (o.lireChiffre && typeof ctx.lireChiffre === 'function') {
            ap.insertAdjacentHTML('beforeend', '<div class="mut">Lecture du chiffre…</div>');
            try { etat.chiffreLu = await ctx.lireChiffre(p); } catch (x) { etat.chiffreLu = null; }
            const m = ap.querySelector('.mut'); if (m) m.remove();
          }
          finir();
        } catch (x) { ap.innerHTML = `<div class="alert w">${esc(x.message || x)}</div>`; }
      });
      const sans = div.querySelector('[data-l="sans"]');
      if (sans) sans.addEventListener('click', () => { div.querySelector('.sante-ph-sans').hidden = false; sans.hidden = true; });
      const zs = div.querySelector('.sante-ph-sans');
      if (zs) zs.addEventListener('click', e => {
        const b = e.target.closest('[data-r]'); if (!b) return;
        zs.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        const autre = zs.querySelector('.sante-ph-autre');
        if (/^autre/i.test(b.dataset.r)) { autre.hidden = false; autre.focus(); autre.oninput = () => { etat.raison = autre.value.trim() ? 'autre : ' + autre.value.trim() : null; if (etat.raison) finir(); }; return; }
        autre.hidden = true; etat.raison = b.dataset.r; finir();
      });
    });
  }

  /* ---------- contrôle des réponses, puis consigne ---------- */
  function valider() {
    const s = signeCourant(), manque = [];
    questionsAVoir(s).forEach(q => {
      const k = q.cle, v = S.rep[k];
      if (!questionVisible(q, S.rep)) return;                       // question pas posée (condition « si » fausse)
      if (q.info && q.type !== 'photo') { /* information pour Kevin : pas obligatoire */ }
      else if ((q.type === 'choix' || q.type === 'choix_multiple') && vide(v)) manque.push([k, 'Réponds à : ' + q.texte]);
      else if (q.type === 'nombre') {
        if (vide(v) && !S.pasMesure[k]) manque.push([k, (q.auto ? 'Écris le chiffre ou touche « je ne sais pas » : ' : 'Écris le chiffre ou touche « pas mesuré » : ') + q.texte]);
        else if (!vide(v) && PLAGES[k] && (v < PLAGES[k][0] || v > PLAGES[k][1])) manque.push([k, 'Chiffre impossible pour : ' + q.texte]);
        else if (S.lu[k] && !S.lu[k].confirme) manque.push([k, 'Confirme le chiffre lu sur la photo : ' + q.texte]);
      } else if (k === 'CMT' && S.lu[k] && !S.lu[k].confirme) manque.push([k, 'Confirme le CMT lu sur la photo.']);
      const c = S.conf[k];
      if (c && (c.obligatoire === 'presque' || c.obligatoire === 'oui')) {
        const p = S.photos[k] || {};
        if (c.obligatoire === 'oui' && !p.photo) manque.push([k, 'Prends la photo : ' + c.titre]);
        else if (!p.photo && !p.raison) manque.push([k, 'Prends la photo, ou choisis pourquoi tu ne peux pas : ' + c.titre]);
      }
    });
    el.querySelectorAll('.sante-manque').forEach(x => x.classList.remove('sante-manque'));
    if (!manque.length) return true;
    manque.forEach(([k]) => { const c = el.querySelector(`[data-q="${CSS.escape(k)}"]`); if (c) c.classList.add('sante-manque'); });
    el.querySelector('#sante-msg').innerHTML = `<div class="alert b">${esc(manque[0][1])}${manque.length > 1 ? ` (et ${manque.length - 1} autre${manque.length > 2 ? 's' : ''} en rouge)` : ''}</div>`;
    const c = el.querySelector(`[data-q="${CSS.escape(manque[0][0])}"]`); if (c && c.scrollIntoView) c.scrollIntoView({behavior: 'smooth', block: 'center'});
    return false;
  }
  function voir(sansControle) {
    if (!sansControle && !valider()) return;
    const s = signeCourant();
    appliquerInactifs(); oublierCachees(s);
    const ch = evaluer(s, S.rep);
    S.resultats[s.id] = ch;
    if (ch && messageAuto(ch.niveau)) urgence(s, ch);
    if (ch && ch.renvoi && base._signes[ch.renvoi] && !S.chaine.includes(ch.renvoi)) {
      S.chaine.push(ch.renvoi);
      appliquerInactifs();
      const reste = questionsAVoir(signe(ch.renvoi)).filter(q => !q.info && questionVisible(q, S.rep) && vide(S.rep[q.cle]) && !S.pasMesure[q.cle]);
      if (!reste.length) return voir(true);
      S.ecran = 'questions'; ecranQuestions(); scrollTo(0, 0); return;
    }
    S.ecran = 'consigne'; ecranConsigne(); scrollTo(0, 0);
  }
  function niveauMax() {
    let n = null;
    S.chaine.forEach(id => { const c = S.resultats[id]; if (c && (n === null || ORDRE[c.niveau] > ORDRE[n])) n = c.niveau; });
    return n || 'orange';
  }
  /* message automatique à Kevin : seulement pour les niveaux de la base (SA1 : le rouge), réglable par Kevin */
  function messageAuto(niveau) { return listeBase(ctx, base, 'messages.auto_niveaux').map(norm).includes(norm(niveau)); }
  function urgence(s, ch) {
    if (S.urgentEnvoye) return;
    S.urgentEnvoye = ch.niveau;
    const nom = ((base.niveaux || {})[ch.niveau] || {}).nom || ch.niveau;
    const texte = ch.niveau === 'rouge' ? `URGENT santé – ${animalTxt()} : ${s.nom}. ${ch.quand}. ${u.prenom || 'Un salarié'} reste près de l'animal (${hhmm()}).`
      : `Santé (${nom}) – ${animalTxt()} : ${s.nom}. ${ch.quand}. Signalé par ${u.prenom || 'un salarié'} à ${hhmm()}.`;
    envoyerMessage(texte);
  }
  function envoyerMessage(texte) {
    try {
      if (ctx.messages && typeof ctx.messages.envoyer === 'function') {
        Promise.resolve(ctx.messages.envoyer({a: 'kevin', texte, lien: '#sante'})).catch(() => {});
        if (ctx.bandeau) ctx.bandeau('Message envoyé à Kevin.');
      }
    } catch (e) { /* le message part avec le passage (onglet Sante_passages) */ }
  }

  /* ---------- écran 3 : la consigne ---------- */
  function ecranConsigne() {
    const sFin = signeCourant(), ch = S.resultats[sFin.id];
    const niv = ch ? ch.niveau : 'orange', nmax = niveauMax(), N = base.niveaux[nmax] || {}, Nf = base.niveaux[niv] || {};
    const manqueRenvoi = ch && ch.renvoi && !base._signes[ch.renvoi];
    const consigne = ch ? consigneMontree(ch) : ["Aucune consigne trouvée dans la base : appelle Kevin."];
    const soins = ch ? soinsMontres(ch) : [];
    const variantes = (ch && ch.variantes) || [], vActives = variantes.filter(v => v.active === true), vAttente = variantes.filter(v => v.active !== true);
    const pourquoi = resumeReponses();
    const aSavoir = sansDose(base, [].concat(...S.chaine.map(id => signe(id).a_savoir || [])));
    el.innerHTML = `<div class="sante">${entete(animalTxt(), 'Ce que tu fais maintenant', 'consigne', nmax !== 'rouge')}${pasapas(ch && ch.traitement && ch.traitement.type === 'protocole_valide' ? 4 : 3)}
      <div class="sante-niv ${esc(nmax)}"><b>${esc(N.nom || nmax)}</b><span>${esc(sansDose(base, [(ch && ch.appel) || '', N.appel || '']).filter(Boolean)[0] || '')}</span></div>
      ${nmax === 'rouge' || nmax === 'orange' ? blocAppel(nmax, nmax === 'rouge') : ''}
      <div class="card sante-prob"><div class="mut">Hypothèse la plus probable</div><div class="sante-prob-t">${esc(ch ? ch.quand : 'Pas de consigne trouvée')}</div>
        ${(ch && ch.pathologies || []).length && base.pathologies ? `<div class="mut">${esc(ch.pathologies.map(p => base.pathologies[p]).filter(Boolean).join(' ; '))}</div>` : ''}
        <div class="mut">${esc(S.chaine.map(id => signe(id).nom).join(' → '))}${pourquoi ? ' · ' + esc(pourquoi) : ''}</div></div>
      <div class="sante-faire"><div class="sante-faire-t">À faire, dans l'ordre</div>
        ${consigne.map((c, i) => `<div class="sante-pas"><span class="n">${i + 1}</span><div><b>${esc(c)}</b></div></div>`).join('')}
        ${soins.map((x, i) => `<div class="sante-pas"><span class="n">${consigne.length + i + 1}</span><div><b>${esc(x.nom)}</b>
          ${x.texte ? `<small>${esc(x.texte)}</small>` : ''}${x.produit ? `<small>Produit : ${esc(x.produit)}</small>` : ''}
          <small>${MASQUER_ANCIENNES_DOSES ? '' : `Dose : ${esc(x.dose || "celle de l'étiquette du produit")}. `}${esc(x.statut ? (/conseil/i.test(x.statut) ? 'Conseil de Claude, à valider par Kevin.' : x.statut) : 'Conseil de Claude, à valider par Kevin.')}</small>${blocReserve(x)}</div></div>`).join('')}
        ${vActives.map(v => `<div class="sante-pas sante-variante"><span class="n">+</span><div><b>${esc(sansDose(base, [v.titre])[0] || 'Variante')}</b>${sansDose(base, v.consigne).map(c => `<small>${esc(c)}</small>`).join('')}<small>${esc(v.statut || '')}</small></div></div>`).join('')}
        ${manqueRenvoi ? `<div class="sante-pas"><span class="n">!</span><div><b>La fiche suivante n'est pas dans la base du téléphone : appelle Kevin.</b></div></div>` : ''}
        <button type="button" class="sante-fait" data-act="fait">${S.fait ? "C'est fait : suite (Horizon, contrôles)" : "C'est fait"}</button></div>
      ${kevin && vAttente.length ? `<div class="sante-kevin">Kevin seulement – pas en service : ${vAttente.map(v => `<div><b>${esc(sansDose(base, [v.titre])[0] || 'Variante')}</b> (${esc(v.statut || 'en attente')}${v.a_valider_par ? ', à valider par ' + esc(v.a_valider_par) : ''})${sansDose(base, v.consigne).map(c => `<br>• ${esc(c)}`).join('')}</div>`).join('')}</div>` : ''}
      ${blocTraitement(ch)}
      <div class="card"><h3>Recontrôle</h3><p>${esc(recontroleMontre(ch, nmax, (ch && ch.recontrole) || Nf.recontrole || N.recontrole || ''))}</p></div>
      ${nmax !== 'rouge' && nmax !== 'orange' ? blocAppel(nmax, false) : ''}
      ${aSavoir.length ? `<div class="sante-alerte"><b>À savoir :</b>${aSavoir.map(x => `<div>• ${esc(x)}</div>`).join('')}</div>` : ''}
      <div class="sante-note">Antibiotiques et anti-inflammatoires : seulement selon le protocole validé par le vétérinaire.${MASQUER_ANCIENNES_DOSES ? '' : " La dose est celle de la fiche validée ou de l'étiquette, jamais une autre."}</div>
      <div id="sante-enr" class="mut"></div>
      <button type="button" class="sante-noir" data-act="accueil">Retour à l'accueil</button></div>`;
    brancher();
    enregistrer(ch, nmax);
    clearInterval(S.minuteur);
    if (nmax === 'rouge' || nmax === 'orange') S.minuteur = setInterval(() => {   // l'ordre d'appel avance avec le temps (clinique après N min)
      const b = el.querySelector('.sante-appel');
      if (!b || !el.isConnected || S.ecran !== 'consigne') { clearInterval(S.minuteur); return; }
      b.outerHTML = blocAppel(nmax, nmax === 'rouge');
    }, 30000);
  }
  /* soin réservé (ex. drench : salariés formés, liste réglée par Kevin) */
  function blocReserve(x) {
    const a = autorise(ctx, base, x, u);
    if (!a.reserve) return '';
    if (a.ok) return `<small class="sante-reserve ok">${esc(x.reserve || 'Soin réservé.')} Tu es dans la liste.</small>`;
    return `<small class="sante-reserve">Pas toi : ${esc(x.reserve || 'soin réservé.')} ${a.liste.length ? 'Personnes formées : ' + esc(a.liste.join(', ')) + '.' : "Personne n'est encore dans la liste : appelle Kevin."}</small>`;
  }
  function resumeReponses() {
    const cles = ['TEMP', 'TEMPV', 'BHB', 'CMT', 'APPETIT', 'BOUSE', 'JV', 'AGEV'];
    return cles.filter(k => !vide(S.rep[k])).map(k => {
      const q = questionDe(k), v = S.rep[k];
      const lib = {TEMP: '', TEMPV: '', BHB: 'BHB ', CMT: 'CMT ', APPETIT: 'mange : ', BOUSE: 'bouses ', JV: 'vêlée depuis ', AGEV: 'âge '}[k];
      return lib + (typeof v === 'number' ? fr(v, 1) : v) + (q && q.unite ? ' ' + q.unite.replace('mmol/L', '') : '');
    }).join(' · ').replace(/\s+·/g, ' ·').trim();
  }
  /* SD-3 : la consigne qui remplace l'ancien traitement, avec un bouton vers le Diagnostic v6 s'il est ouvert pour la personne */
  const CONSIGNE_TRAITEMENT = consigneTraitementTexte(valideursNoms(ctx)[0] || 'Kevin');
  /* cet écran peut être dessiné DANS la santé v6 (« Contrôles à revoir », « Photos ») : params.v05 fait alors dire « fermée » à ouvertPour,
     on demande donc sans lui ; 'serveur' = santé v6 pas encore sur le serveur, le Diagnostic ne s'ouvrirait pas */
  const v6Ouverte = () => (ctx.params || {}).v05 !== 'serveur' && v6(Object.assign({}, ctx, {params: Object.assign({}, ctx.params, {v05: 0})}), 'rendre');
  function consigneTraitement() {
    return `<p class="sante-masque"><b>${esc(CONSIGNE_TRAITEMENT)}</b></p>${v6Ouverte() ? '<button type="button" class="btn p" data-act="diag6">Ouvrir Diagnostic</button>' : ''}`;
  }
  function versDiag6(numero, cat) { ctx.aller('sante', {diag6: {numero: String(numero || ''), cat: norm(cat) === 'genisse' ? 'genisse' : cat || 'vache', source: 'signale'}}); }
  /* recontrôle : la phrase de l'ancienne base si elle n'a pas de chiffre, sinon les jours de contrôle prévus */
  function recontroleMontre(ch, nmax, texte) {
    if (!MASQUER_ANCIENNES_DOSES || (texte && !donneDose(base, texte))) return texte;
    const j = suiviPrevu(ch, nmax).controles;
    return (j.length ? 'Contrôle « mieux, pareil, pire » prévu : ' + j.map(c => dateCourte(c.date)).join(', ') + '. ' : '') + 'Avant, demande à ' + (valideursNoms(ctx)[0] || 'Kevin') + ' quand la revoir.';
  }
  /* soins simples : ceux qui ont un produit ou une dose ne sont pas montrés, sauf un soin réservé (drench) pour garder son « Pas toi » ;
     les autres (isoler, séparer le lait…) restent, sans texte chiffré */
  function soinsMontres(ch) {
    const l = (ch.soins || []).map(id => Object.assign({id}, base.soins_simples[id] || {nom: id}));
    return MASQUER_ANCIENNES_DOSES ? l.filter(x => !donneDose(base, x.nom) && x.nom !== CONSIGNE_TRAITEMENT && ((!x.produit && !x.dose && !x.masque) || autorise(ctx, base, x, u).reserve)).map(x => Object.assign({}, x, {produit: '', texte: sansDose(base, [x.texte || ''])[0] || ''})) : l;
  }
  function consigneMontree(ch) {
    const l = ch.consigne || [], m = sansDose(base, l);
    return !m.includes(CONSIGNE_TRAITEMENT) && (m.length < l.length || soinsMontres(ch).length < (ch.soins || []).length) ? m.concat(CONSIGNE_TRAITEMENT) : m;
  }
  function blocTraitement(ch) {
    if (!ch) return '';
    const t = ch.traitement || {};
    const titre = '<h3>Traitement</h3>';
    if (MASQUER_ANCIENNES_DOSES) return `<div class="card sante-trait">${titre}${t.type !== 'protocole_valide' ? sansDose(base, [t.texte || "Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin."]).filter(x => x !== CONSIGNE_TRAITEMENT).map(x => `<p>${esc(x)}</p>`).join('') : ''}${consigneTraitement()}</div>`;
    if (t.type !== 'protocole_valide') return `<div class="card sante-trait">${titre}<p>${esc(t.texte || "Aucun antibiotique ni anti-inflammatoire sans l'accord de Kevin.")}</p></div>`;
    const fiche = base._fiches[t.ref];
    if (!fiche) return `<div class="card sante-trait">${titre}<p>${esc(t.texte)}</p><div class="alert w">Fiche ${esc(t.ref)} pas sur le téléphone : appelle Kevin avant de traiter.</div></div>`;
    const val = fiche.validation || {};
    let h = `<div class="card sante-trait">${titre}<p class="mut">Fiche ${esc(fiche.id)} « ${esc(fiche.titre)} »${val.statut ? ` – ${esc(val.statut)} par ${esc(val.par || 'le vétérinaire')}${val.date ? ' le ' + esc(val.date) : ''}` : ''}.</p>`;
    if (!fiche.etapes) {   // protocole PR (document de l'élevage) : à lire tel quel
      h += (fiche.sections || []).map(sc => `<details class="sante-sec"><summary>${esc(sc.titre)}</summary><ul>${(sc.lignes || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>`).join('');
      return h + '</div>';
    }
    const etapes = (t.etapes && t.etapes.length) ? t.etapes : fiche.etapes.map((_, i) => i + 1);
    if (etapes.length > 1) h += '<div class="alert i">Choisis l\'étape qui correspond à l\'animal :</div>';
    etapes.forEach(n => {
      const r = produitsEtape(base, fiche.id, n, []); if (!r) return;
      const e = r.etape, avant = t.mode === 'sans_test' ? e.avant_sans_test : t.mode === 'avec_test' ? e.avant : null;
      h += `<div class="sante-etape"><div class="sante-etape-t">Étape ${n} : ${esc(e.titre)}</div>${e.quand ? `<div class="mut">${esc(e.quand)}</div>` : ''}
        ${(avant || []).length ? `<ul class="sante-avant">${avant.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${r.lignes.map(l => `<div class="sante-prod"><span class="badge ${/^Proposition 1/.test(l.role) ? 'o' : ''}">${esc(l.role)}</span><b>${esc(l.nom)}</b>
          <div>Dose : ${esc(l.dose || "celle de l'étiquette (pas de dose dans la fiche validée)")}</div>${l.rythme ? `<div>Rythme : ${esc(l.rythme)}</div>` : ''}
          ${l.delaiLait ? `<div class="mut">Lait à séparer : ${esc(l.delaiLait)}${l.delaiViande ? ' · viande : ' + esc(l.delaiViande) : ''}</div>` : ''}
          ${l.note && !PRIX.test(l.note) ? `<div class="mut">${esc(l.note)}</div>` : ''}${l.alerte ? `<div class="alert b">${esc(l.alerte)}</div>` : ''}</div>`).join('')}
        <div class="sante-srcprod">${esc(r.source.type === 'fiche' ? 'Produit retenu dans la fiche validée.'
          : r.source.type === 'a_choisir' ? 'Produit pas encore choisi (' + r.source.noms.join(', ') + ') : demande à Kevin lequel prendre.'
          : 'Pas de médicament à donner à cette étape.')}</div>
        ${(e.consignes || []).map(x => `<div class="mut">• ${esc(x)}</div>`).join('')}</div>`;
    });
    h += (fiche.consignes || []).map(x => `<div class="mut">• ${esc(x)}</div>`).join('') + (fiche.interdits || []).map(x => `<div class="alert b">${esc(x)}</div>`).join('');
    return h + '</div>';
  }

  /* ---------- enregistrement du passage (onglet Sante_passages) et des photos (Drive) ---------- */
  async function enregistrer(ch, nmax) {
    const s0 = S;   // le passage de CET appel : S peut être remis à zéro (bouton Accueil) pendant les envois
    const cle = S.chaine.join('>') + '|' + (ch ? ch.id : '') + '|' + JSON.stringify(S.rep);
    if (S.enregistre === cle) return;
    const revision = S.enregistre ? (S.revision = (S.revision || 1) + 1) : 1;
    S.enregistre = cle;
    const sFin = signeCourant();
    const photos = Object.entries(S.photos).map(([k, p]) => ({cle: k, photo: !!p.photo, raison: p.raison || '', exemple: p.exemple || '',
      chiffre_lu: S.lu[k] ? String(S.lu[k].valeur) : '', confirme: S.lu[k] ? !!S.lu[k].confirme : ''}));
    const d = {
      _ecriture: true, id: S.id, revision, heure_locale: new Date().toISOString(), debut: S.debut, prenom: u.prenom || '',
      animal: S.numero, nom: (S.animal && S.animal.nom) || '', categorie: S.cat,
      signes: S.chaine.join(' > '), signe_noms: S.chaine.map(id => signe(id).nom).join(' > '),
      chemin: ch ? ch.id : '', quand: ch ? ch.quand : '', niveau: nmax, urgence: (base.niveaux[nmax] || {}).nom || nmax,
      reponses: S.rep, sources: S.src, pas_mesure: Object.keys(S.pasMesure).filter(k => S.pasMesure[k]),
      photos, consigne: texteConsigne(ch), traitement: MASQUER_ANCIENNES_DOSES ? CONSIGNE_TRAITEMENT : ch && ch.traitement ? (ch.traitement.texte || '') : '',
      message: S.urgentEnvoye ? (S.urgentEnvoye === 'rouge' ? 'urgent' : String(S.urgentEnvoye)) : '', base_version: (base.meta || {}).version || ''
    };
    const z = () => el.querySelector('#sante-enr');
    try {
      await api('passage', d);
      if (z()) z().textContent = `Passage enregistré à ${hhmm()}${revision > 1 ? ' (correction)' : ''}.`;
    } catch (e) { if (z()) z().textContent = 'Pas de réseau : le passage partira dès que possible.'; }
    for (const [k, p] of Object.entries(s0.photos)) {
      if (!p.photo || p.envoyee) continue;
      try { await api('photo', {_ecriture: true, id: s0.id, cle: k, animal: s0.numero, base64: p.photo.base64, type: p.photo.type || 'image/jpeg', exemple: p.exemple || ''}); p.envoyee = true; }
      catch (e) { /* gardée par la file du socle */ }
    }
    const j = (LS.lire(CLE_JOUR) || []).filter(x => x.date === jour() && x.id !== s0.id);
    j.push({date: jour(), id: s0.id, animal: s0.numero, niveau: nmax, fait: s0.fait});
    LS.ecrire(CLE_JOUR, j);
  }
  function texteConsigne(ch) {
    if (!ch) return 'Aucune consigne trouvée : appeler Kevin.';
    return [...consigneMontree(ch), ...soinsMontres(ch).map(x => 'Soin : ' + x.nom)].join(' | ');
  }
  function suivi(evenement) { api('suivi', {_ecriture: true, id: S.id, animal: S.numero, evenement, heure_locale: new Date().toISOString()}).catch(() => {}); }

  /* ---------- Kevin : passages du jour ---------- */
  async function ecranKevin() {
    const bm = vrai(reg(ctx, 'images.bovin_malade_autorise', false));
    el.innerHTML = `<div class="sante">${entete('Santé · Kevin', 'Passages du jour', 'signe')}
      <div class="sante-info">Images du « Bovin malade » : ${bm ? 'montrées (accord écrit de l\'éditeur reçu)' : 'pas montrées (réglage images.bovin_malade_autorise ≠ oui)'}.</div>
      <div id="sante-kl" class="mut">Chargement…</div></div>`;
    brancher();
    try {
      const r = await api('jour', {});
      const l = (r && r.passages) || [];
      el.querySelector('#sante-kl').outerHTML = l.length ? l.map(p => `<div class="card sante-pass ${esc(p.niveau)}"><div class="sante-pass-h"><b>${esc(p.animal)}</b><span class="badge ${p.niveau === 'rouge' ? 'b' : p.niveau === 'orange' ? 'w' : p.niveau === 'vert' ? 'o' : ''}">${esc((base.niveaux[p.niveau] || {}).nom || p.niveau)}</span></div>
        <div>${esc(p.signe)}</div><div class="mut">${esc(p.chemin || '')}</div><div class="mut">${esc(p.prenom)} · ${esc(p.heure)} · ${esc(p.photos || 0)} photo(s)</div>
        ${(p.sansPhoto || []).length ? `<div class="alert w">Sans photo : ${esc(p.sansPhoto.join(' ; '))}</div>` : ''}
        ${(p.liens || []).map((x, i) => `<a href="${esc(x)}" target="_blank" rel="noopener">photo ${i + 1}</a>`).join(' ')}</div>`).join('') : '<div class="alert o">Aucun passage aujourd\'hui.</div>';
    } catch (e) { const z = el.querySelector('#sante-kl'); if (z) z.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }


  /* =================== v0.5 : étape 5 « Saisis le traitement dans Horizon » =================== */
  function chFinal() { const sF = signeCourant(); return sF ? S.resultats[sF.id] : null; }
  /* produits proposés par la consigne : fiche TS validée (produit « retenu ») + soins simples avec un produit */
  function produitsProposes(ch) {
    const out = [], t = (ch && ch.traitement) || {};
    if (MASQUER_ANCIENNES_DOSES) return out;                       // SD-3 : aucun produit de l'ancienne base ; la personne écrit ce qu'elle a donné
    if (t.type === 'protocole_valide' && base._fiches[t.ref] && base._fiches[t.ref].etapes) {
      const f = base._fiches[t.ref], et = (t.etapes && t.etapes.length) ? t.etapes : f.etapes.map((_, i) => i + 1);
      et.forEach(n => { const r = produitsEtape(base, f.id, n, []); if (r) r.lignes.forEach(l => out.push({nom: l.nom, dose: l.dose || "celle de l'étiquette", delai: l.delaiLait || '', role: l.role, etape: n, etapeTitre: r.etape.titre})); });
    }
    ((ch && ch.soins) || []).forEach(id => { const x = base.soins_simples[id]; if (x && x.produit) out.push({nom: x.produit, dose: x.dose || "celle de l'étiquette", delai: '', role: 'Soin simple : ' + x.nom, soin: true}); });
    return out;
  }
  function suiviPrevu(ch, nmax) {
    const t = (ch && ch.traitement) || {}, f = t.type === 'protocole_valide' ? base._fiches[t.ref] : null;
    const def = listeReg(ctx, 'sante.suivi.jours_defaut', ((ARV.modules.sante.reglages || {})['sante.suivi.jours_defaut'] || {}).defaut || '').map(Number).filter(n => n > 0);
    const js = joursSuivi(f, ch, nmax, {duree: Number(reg(ctx, 'sante.suivi.duree_traitement_j', 3)) || 0, texteNiveau: ((base.niveaux || {})[nmax] || {}).recontrole, defaut: def});
    return {jours: js.jours, source: js.source, controles: js.jours.map(j => ({j, date: ajouterJours(jour(), j)}))};
  }
  const dateCourte = iso => { const d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('fr-FR', {weekday: 'short', day: '2-digit', month: '2-digit'}); };
  function soinEnvoyer(extra) {
    const ch = chFinal(), nmax = niveauMax(), t = (ch && ch.traitement) || {}, f = t.type === 'protocole_valide' ? base._fiches[t.ref] : null, sp = suiviPrevu(ch, nmax);
    const d = Object.assign({_ecriture: true, id: S.id, date: jour(), animal: S.numero, categorie: S.cat, probleme: S.chaine[0], probleme_nom: (signe(S.chaine[0]) || {}).nom || '',
      signes: S.chaine.join(' > '), hypothese: ch ? ch.quand : '', niveau: nmax, chemin: ch ? ch.id : '', fiche: f ? f.id : '', fiche_titre: f ? f.titre : '',
      etapes: f ? ((t.etapes && t.etapes.length) ? t.etapes : []).join(',') : '', produits_proposes: [...new Set(produitsProposes(ch).map(x => x.nom))],
      controles: sp.controles, base_version: (base.meta || {}).version || '', diagnostic_claude: S.claude ? S.claude.titre + (S.claude.pourquoi ? ' (' + S.claude.pourquoi + ')' : '') : ''}, S.donne ? {produit_donne: S.donne.nom, dose: S.donne.dose || '', delai_lait: S.donne.delai || ''} : {},
      S.donne && S.donne.etape ? {etapes: String(S.donne.etape)} : {}, extra || {});
    S.soinEnvoye = true;
    return api('soin', d).then(r => { const z = el.querySelector('#sante-hz-enr'); if (z) z.textContent = r && r.enAttente ? 'Pas de réseau : le soin partira dès que possible.' : `Soin enregistré à ${hhmm()}.`; return r; })
      .catch(e => { const z = el.querySelector('#sante-hz-enr'); if (z) z.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; });
  }
  function ecranHorizon() {
    const ch = chFinal(), nmax = niveauMax(), prods = produitsProposes(ch), sp = suiviPrevu(ch, nmax), t = (ch && ch.traitement) || {};
    const f = t.type === 'protocole_valide' ? base._fiches[t.ref] : null, maladie = f ? f.titre : ((signe(S.chaine[0]) || {}).nom || '');
    const choisi = S.donne, aSaisir = choisi && choisi.nom;
    const photos = Object.entries(S.photos).filter(([, p]) => p.photo);
    el.innerHTML = `<div class="sante">${entete(animalTxt(), 'Saisis le traitement dans Horizon', 'consigne')}${pasapas(5)}
      <div class="card"><h3>Qu'as-tu donné ?</h3>
        ${MASQUER_ANCIENNES_DOSES ? consigneTraitement() : prods.length ? '' : '<p class="mut">La consigne ne donne pas de médicament.</p>'}
        <div class="sante-opts n1">${prods.map((x, i) => `<button type="button" class="sante-opt" data-act="donne" data-i="${i}" aria-pressed="${!!(choisi && choisi.nom === x.nom && choisi.etape === x.etape)}"><b>${esc(x.nom)}</b><small class="sante-opt-sous">${esc(x.etape ? 'Étape ' + x.etape + ' · ' + x.role : x.role)}</small></button>`).join('')}
          <button type="button" class="sante-opt" data-act="donne" data-i="aucun" aria-pressed="${!!(choisi && !choisi.nom)}">Aucun médicament</button>
          <button type="button" class="sante-opt" data-act="donne" data-i="autre" aria-pressed="${!!(choisi && choisi.autre)}">${MASQUER_ANCIENNES_DOSES ? 'Un médicament (écris son nom)' : 'Un autre produit (écris-le)'}</button></div>
        ${choisi && choisi.autre ? `<input class="sante-gros" id="sante-autre-prod" placeholder="Nom du produit" value="${esc(choisi.nom || '')}"><div class="alert w">Antibiotiques et anti-inflammatoires : seulement selon la fiche validée par le vétérinaire. Préviens ${esc(valideursNoms(ctx).concat(['Kevin']).join(' ou '))}.</div>` : ''}</div>
      ${aSaisir ? `<div class="card sante-hz"><h3>À saisir dans Horizon</h3>
        <dl class="sante-dl"><dt>Date</dt><dd>${esc(new Date().toLocaleDateString('fr-FR'))}</dd><dt>N° vache</dt><dd>${esc(S.numero)}</dd><dt>Maladie</dt><dd>${esc(maladie)}</dd>
          <dt>Produit</dt><dd>${esc(choisi.nom)}</dd>${MASQUER_ANCIENNES_DOSES ? '' : `<dt>Dose</dt><dd>${esc(choisi.dose || "celle de l'étiquette")}</dd><dt>Délai d'attente lait</dt><dd>${esc(choisi.delai || 'voir la notice / Horizon')}</dd>`}</dl>
        <button type="button" class="sante-go" data-act="saisi" ${S.saisi ? 'disabled' : ''}>${S.saisi ? "Noté : c'est saisi dans Horizon" : "C'est saisi dans Horizon"}</button>
        <p class="mut">L'appli ne saisit rien dans Horizon. Demain, elle cherche ce traitement dans l'export « Traitements saisis » ; s'il manque, ${esc(valideursNoms(ctx).join(', ') || 'Kevin')} est prévenu.</p></div>`
      : choisi ? '<div class="alert o">Pas de médicament : rien à saisir dans Horizon.</div>' : ''}
      <div class="card"><h3>Contrôles après le soin</h3>
        ${sp.jours.length ? `<p>${sp.controles.map(c => `<b>J${c.j}</b> (${esc(dateCourte(c.date))})`).join(' · ')} : « mieux, pareil ou pire » avec une photo. L'appli le rappelle dans « Ma journée ».</p>
          <p class="mut">${sp.source === 'fiche' ? 'Jours de la fiche protocole validée.' : sp.source === 'chemin' ? 'Jours de la fiche.' : 'Jours lus dans le recontrôle de la fiche' + (sp.source === 'defaut' ? ' (pas de jour donné : jours par défaut)' : '') + ' : <b>à valider par le vétérinaire</b>.'}</p>` : '<p class="mut">Rien d\'urgent : pas de contrôle prévu.</p>'}</div>
      ${photos.length ? `<div class="card"><h3>Tes photos</h3><p class="mut">Une photo très nette peut servir d'exemple « À quoi ça ressemble le plus ? ». ${esc(valideursNoms(ctx).join(', ') || 'Kevin')} décide.</p>
        ${photos.map(([k, p]) => { const cat = p.exemple || (catsDuGroupe((etapes()[k] || {}).groupe || '')[0] || {}).id || ''; return cat ? `<label class="sante-case"><input type="checkbox" data-act="proposer" data-cle="${esc(k)}" data-cat="${esc(cat)}" ${S.proposees[k] ? 'checked disabled' : ''}> Proposer la photo « ${esc((etapes()[k] || {}).titre || k)} » comme « ${esc(titreCat(cat))} »</label>` : ''; }).join('')}</div>` : ''}
      <div id="sante-hz-enr" class="mut"></div>
      <button type="button" class="sante-noir" data-act="terminer">Terminé</button></div>`;
    brancher();
    const ap = el.querySelector('#sante-autre-prod');
    if (ap) ap.addEventListener('change', () => { S.donne = {nom: ap.value.trim(), dose: '', delai: '', autre: true}; soinEnvoyer(); ecranHorizon(); });
  }

  /* =================== v0.5 : vaches soignées à revoir, contrôle « mieux / pareil / pire » =================== */
  let REVOIR = null, CTRL = null;
  const couleurStatut = st => /pire/.test(st) ? 'rouge' : /pas mieux/.test(st) ? 'orange' : /gu[ée]ri|clos/.test(st) ? 'vert' : 'bleu';
  function carteSoin(x, due) {
    const s0 = due ? due.soin : x, coul = due ? (due.retard > 0 ? 'orange' : 'jaune') : couleurStatut(s0.statut || '');
    const prochain = (s0.controles || []).find(c => !c.fait);
    const bouton = due ? `<button type="button" class="btn p petit" data-act="controler" data-soin="${esc(s0.id)}" data-j="${due.j}">Mieux, pareil ou pire ?</button>`
      : prochain && s0.statut !== 'guéri' ? `<button type="button" class="btn petit" data-act="controler" data-soin="${esc(s0.id)}" data-j="${prochain.j}">Contrôle J${prochain.j}</button>` : '';
    return `<div class="card sante-carte ${coul}"><div class="sante-carte-h"><b>${esc(s0.animal)}</b>${due ? `<span class="badge ${due.retard > 0 ? 'w' : ''}">J${due.j}${due.retard > 0 ? ' · en retard de ' + due.retard + ' j' : " · aujourd'hui"}</span>` : `<span class="badge">${esc(s0.statut || 'en cours')}</span>`}</div>
      <div>${esc(s0.probleme_nom || s0.probleme)}${s0.hypothese ? ' · ' + esc(s0.hypothese) : ''}</div>
      <div class="mut">Soigné le ${esc(dateCourte(s0.date))} par ${esc(s0.prenom)}${s0.produit_donne ? ' · ' + esc(s0.produit_donne) : ''}${s0.fiche ? ' · ' + esc(s0.fiche) : ''}</div>
      ${(s0.controles || []).filter(c => c.fait).map(c => `<div class="sante-ctl ${c.etat === 'pire' ? 'rouge' : c.etat === 'mieux' ? 'vert' : 'jaune'}">J${c.j} : ${esc(c.etat)} (${esc(c.prenom)})</div>`).join('')}
      ${s0.verif === 'manque' ? '<div class="alert w">Pas trouvé dans l\'export Horizon.</div>' : ''}
      ${s0.decision ? `<div class="sante-kevin">Décision : ${esc(s0.decision)} (${esc(s0.decide_par)})</div>` : ''}
      <div class="btns">${bouton}<button type="button" class="btn petit" data-act="voir_photos" data-n="${esc(s0.animal)}">Photos</button>
        ${valideur && /pire|pas mieux/.test(s0.statut || '') && !due ? `<button type="button" class="btn w petit" data-act="decider" data-soin="${esc(s0.id)}">Décider</button>` : ''}</div></div>`;
  }
  async function ecranRevoir() {
    el.innerHTML = `<div class="sante">${entete('Santé · suivi après soin', 'Vaches soignées à revoir', 'accueil')}${onglets()}<div id="sante-rv" class="mut">Chargement…</div></div>`;
    brancher();
    try {
      REVOIR = await api('a_revoir', {});
      const dus = REVOIR.dus || [], rec = (REVOIR.recents || []).filter(x => !dus.some(d => d.soin.id === x.id));
      const z = el.querySelector('#sante-rv'); if (!z) return;
      z.outerHTML = `<div class="sante-liste">${dus.length ? dus.map(d => carteSoin(null, d)).join('') : '<div class="alert o">Aucune vache à revoir aujourd\'hui.</div>'}</div>
        ${rec.length ? `<div class="sante-lbl">Soins des 3 dernières semaines</div><div class="sante-liste">${rec.map(x => carteSoin(x)).join('')}</div>` : ''}`;
    } catch (e) { const z = el.querySelector('#sante-rv'); if (z) z.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }
  async function ouvrirSoin(id) {
    SOIN_OUVERT = null;
    try {
      REVOIR = REVOIR || await api('a_revoir', {});
      const d = (REVOIR.dus || []).find(x => x.soin.id === id), r = (REVOIR.recents || []).find(x => x.id === id);
      if (d) return ecranControle(d.soin, d.j);
      if (r) { const c = (r.controles || []).find(x => !x.fait); if (c) return ecranControle(r, c.j); }
    } catch (e) { /* liste */ }
    ecranRevoir();
  }
  function ecranControle(soin, j) {
    CTRL = {soin, j, etat: CTRL && CTRL.soin.id === soin.id && CTRL.j === j ? CTRL.etat : '', photo: null, raison: null, remarque: '', proposer: false, cat: ''};
    const groupe = GROUPE_PHOTO_SIGNE[soin.probleme] || '';
    el.innerHTML = `<div class="sante">${entete(soin.animal + ' · contrôle J' + j, 'Mieux, pareil ou pire ?', 'revoir')}
      <div class="card"><b>${esc(soin.probleme_nom || soin.probleme)}</b>${soin.hypothese ? ' · ' + esc(soin.hypothese) : ''}
        <div class="mut">Soigné le ${esc(dateCourte(soin.date))} par ${esc(soin.prenom)}${soin.produit_donne ? ' · ' + esc(soin.produit_donne) : ''}</div></div>
      <div class="sante-etats">${[['mieux', 'Mieux'], ['pareil', 'Pareil'], ['pire', 'Pire']].map(([v, t]) => `<button type="button" class="sante-etat ${v}" data-act="etat" data-v="${v}" aria-pressed="${CTRL.etat === v}">${t}</button>`).join('')}</div>
      <div class="card sante-q" data-q="CONTROLE"><div class="sante-ph" data-ph="CONTROLE"></div></div>
      <label class="sante-case" id="sante-prop" hidden><input type="checkbox" data-act="ctl_proposer"> Proposer cette photo pour la galerie « À quoi ça ressemble le plus ? »</label>
      <textarea id="sante-rem" rows="2" placeholder="Remarque (facultatif)"></textarea>
      <div id="sante-msg"></div>
      <button type="button" class="sante-go" data-act="enr_controle">Enregistrer le contrôle</button>
      <button type="button" class="btn sante-large" data-act="voir_photos" data-n="${esc(soin.animal)}">Photos de ${esc(soin.animal)} dans le temps</button></div>`;
    brancher();
    const div = el.querySelector('[data-ph="CONTROLE"]');
    const opts = {cle: 'CONTROLE_J' + j, titre: 'Photo de l\'animal (comme au premier passage)', aide: 'Même endroit, même angle : on voit si ça va mieux.', exemples: groupe,
      categories: groupe ? catsDuGroupe(groupe).map(x => ({id: x.id, titre: x.titre})) : [], envoyer: false, obligatoire: 'presque', ref: soin.animal,
      raisons: listeReg(ctx, 'sante.raisons_sans_photo', RAISONS.join(',')), surChange: r => recuCtl(r)};
    const f = typeof ctx.photoEtape === 'function' ? ctx.photoEtape : photoLocale;
    try { Promise.resolve(f.call(ctx, div, opts)).then(recuCtl).catch(() => {}); } catch (e) { photoLocale(div, opts).then(recuCtl); }
  }
  function recuCtl(r) {
    if (!r || !CTRL) return;
    CTRL.photo = r.photo || null; CTRL.raison = r.photo ? null : (r.raison || null);
    if (r.choixExemple) { const c = trouverCat(r.choixExemple); if (c) CTRL.cat = c.id; }
    const p = el.querySelector('#sante-prop'); if (p) p.hidden = !CTRL.photo;
  }
  async function enregistrerControle() {
    const msg = el.querySelector('#sante-msg');
    if (!CTRL.etat) { msg.innerHTML = '<div class="alert b">Touche : mieux, pareil ou pire.</div>'; return; }
    if (!CTRL.photo && !CTRL.raison) { msg.innerHTML = '<div class="alert b">Prends la photo, ou choisis pourquoi tu ne peux pas.</div>'; return; }
    const soin = CTRL.soin, cat = CTRL.proposer ? (CTRL.cat || (catsDuGroupe(GROUPE_PHOTO_SIGNE[soin.probleme] || '')[0] || {}).id || '') : '';
    const d = {_ecriture: true, _file: !!CTRL.photo, soin: soin.id, j: CTRL.j, etat: CTRL.etat, raison: CTRL.raison || '', remarque: (el.querySelector('#sante-rem') || {}).value || '',
      photo: CTRL.photo ? {base64: CTRL.photo.base64, type: CTRL.photo.type || 'image/jpeg'} : null, proposer: cat};
    const b = el.querySelector('[data-act="enr_controle"]'); if (b) b.disabled = true;
    try {
      const r = await api('controle', d);
      REVOIR = null;
      const qui = (r && r.message && r.message.length) ? r.message.join(', ') : valideursNoms(ctx).join(', ');
      el.querySelector('.sante-go').outerHTML = `<div class="alert ${CTRL.etat === 'pire' ? 'b' : 'o'}">${r && r.enAttente ? 'Pas de réseau : le contrôle partira dès que possible.' : 'Contrôle enregistré.'}
        ${CTRL.etat === 'pire' ? ` Message envoyé à ${esc(qui)} : il décide de la suite.` : ''}</div>${signeGrave(d.remarque)}
        ${CTRL.etat === 'pire' ? `<button type="button" class="sante-go" data-act="repasser" data-n="${esc(soin.animal)}">Refaire un passage santé pour ${esc(soin.animal)}</button>` : ''}
        <button type="button" class="sante-noir" data-act="onglet" data-o="revoir">Retour à la liste</button>`;
      if (CTRL.etat === 'pire' && ctx.bandeau) ctx.bandeau('PIRE : message envoyé à ' + qui + '.', 'w');
    } catch (e) { msg.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; if (b) b.disabled = false; }
  }
  /* remarque avec un signe grave (« couchée », « ne mange plus »…) : la même phrase que dans « Bovins à consulter » (integres.js) */
  function signeGrave(texte) { const g = ARV.signeGrave; return g && g.est(texte) ? g.html : ''; }
  function ecranDecider(id) {
    const s0 = ((REVOIR && REVOIR.recents) || []).find(x => x.id === id) || ((REVOIR && REVOIR.dus) || []).map(d => d.soin).find(x => x.id === id);
    if (!s0) return ecranRevoir();
    el.innerHTML = `<div class="sante">${entete(s0.animal + ' · ' + (s0.probleme_nom || ''), 'Décider de la suite', 'revoir')}${carteSoin(s0)}
      <textarea id="sante-dec" rows="3" placeholder="Ta décision (ex. vétérinaire appelé, fiche suivante, réforme…)"></textarea>
      <div class="sante-opts n3">${[['vétérinaire', 'Vétérinaire'], ['en cours', 'Continuer'], ['clos', 'Clore']].map(([v, t]) => `<button type="button" class="sante-opt" data-act="dec_statut" data-v="${v}">${t}</button>`).join('')}</div>
      <div id="sante-msg"></div></div>`;
    brancher();
    el.querySelectorAll('[data-act="dec_statut"]').forEach(b => b.addEventListener('click', async ev => {
      ev.stopPropagation();
      const t = (el.querySelector('#sante-dec') || {}).value || '';
      if (!t.trim()) { el.querySelector('#sante-msg').innerHTML = '<div class="alert b">Écris ta décision en quelques mots.</div>'; return; }
      try { await api('decision', {_ecriture: true, soin: id, texte: t.trim(), statut: b.dataset.v}); REVOIR = null; ctx.bandeau && ctx.bandeau('Décision notée.', 'o'); ecranRevoir(); }
      catch (e) { el.querySelector('#sante-msg').innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
    }));
  }

  /* =================== v0.5 : photos d'une même vache dans le temps =================== */
  let PH_NUM = '';
  async function ecranPhotos(numero) {
    PH_NUM = numero !== undefined ? numero : (PH_NUM || S.numero || '');
    el.innerHTML = `<div class="sante">${entete('Santé · photos', 'Photos d\'une vache dans le temps', 'accueil')}${onglets()}
      <div class="sante-champ"><label for="sante-phn">Numéro de l'animal</label><div class="sante-nb"><input id="sante-phn" class="sante-gros" inputmode="numeric" value="${esc(PH_NUM)}">
        <button type="button" class="btn p" data-act="voir_photos">Voir</button></div></div><div id="sante-phl"></div></div>`;
    brancher();
    if (!PH_NUM) return;
    const z = el.querySelector('#sante-phl'); z.innerHTML = '<div class="mut">Chargement…</div>';
    try {
      const r = await api('photos_animal', {numero: PH_NUM});
      const l = ((r && r.photos) || []).slice().reverse();
      z.innerHTML = l.length ? `<div class="sante-frise">${l.map(x => `<figure class="sante-fig">${x.url ? `<img src="${esc(x.url)}" alt="Photo du ${esc(x.quand)}" loading="lazy">` : '<span class="sante-ex-vide"></span>'}
        <figcaption><b>${esc(String(x.quand).slice(0, 10).split('-').reverse().join('/'))}</b> ${esc(etiquetteEtape(x.etape))}<br><span class="mut">${esc(x.prenom)}</span>${x.lien ? ` · <a href="${esc(x.lien)}" target="_blank" rel="noopener">Drive</a>` : ''}</figcaption></figure>`).join('')}</div>`
        : '<div class="alert i">Pas encore de photo pour cet animal.</div>';
    } catch (e) { z.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }
  function etiquetteEtape(k) { const m = /^CONTROLE_J(\d+)/.exec(k || ''); return m ? 'contrôle J' + m[1] : ((etapes()[k] || {}).titre || k || '').replace(/^Photo (de la |du |de l'|des )?/i, ''); }

  /* =================== v0.5 : photos proposées pour la galerie (valideur) =================== */
  async function ecranValider() {
    el.innerHTML = `<div class="sante">${entete('Santé · galerie de référence', 'Photos proposées', 'accueil')}${onglets()}<div id="sante-vl" class="mut">Chargement…</div></div>`;
    brancher();
    const z = () => el.querySelector('#sante-vl');
    try {
      const r = await api('propositions', {}), l = (r && r.propositions) || [];
      const opts = sel => Object.keys(IMAGES.groupes).map(g => `<optgroup label="${esc(IMAGES.groupes[g])}">${catsDuGroupe(g).map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.titre)}</option>`).join('')}</optgroup>`).join('');
      if (z()) z().outerHTML = l.length ? `<div class="sante-liste">${l.map(x => `<div class="card sante-carte jaune" data-prop="${esc(x.id)}">
        ${x.url ? `<img class="sante-ph-img" src="${esc(x.url)}" alt="Photo proposée">` : '<div class="alert i">Photo pas encore arrivée dans Drive.</div>'}
        <div class="mut">Proposée par ${esc(x.prenom)} · ${esc(x.animal)} · ${esc(etiquetteEtape(x.etape))} · ${esc(x.quand)}</div>
        <label>Catégorie <select class="champ" data-cat>${opts(x.categorie)}</select></label>
        <div class="btns deux"><button type="button" class="btn ok petit" data-act="valider_prop" data-id="${esc(x.id)}" ${x.pret ? '' : 'disabled'}>Valider : devient exemple</button>
          <button type="button" class="btn petit" data-act="refuser_prop" data-id="${esc(x.id)}">Refuser</button></div></div>`).join('')}</div>`
        : '<div class="alert o">Aucune photo proposée.</div>';
    } catch (e) { if (z()) z().innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }
  async function deciderProposition(id, oui) {
    const c = el.querySelector(`[data-prop="${CSS.escape(id)}"]`), cat = c ? c.querySelector('[data-cat]').value : '';
    try {
      await api('proposition_decider', {_ecriture: true, id, decision: oui ? 'valider' : 'refuser', categorie: cat, titre: titreCat(cat)});
      if (c) c.outerHTML = `<div class="alert o">${oui ? 'Validée : elle apparaît dans la galerie « ' + esc(titreCat(cat)) + ' ».' : 'Refusée.'}</div>`;
    } catch (e) { if (ctx.bandeau) ctx.bandeau(e.message || String(e)); }
  }

  /* =================== v0.5 : vérification Horizon (valideur) =================== */
  async function ecranHz(lancer) {
    el.innerHTML = `<div class="sante">${entete('Santé · Horizon (lecture seule)', 'Traitements saisis dans Horizon', 'accueil')}${onglets()}
      <div class="sante-info">L'appli lit l'export « Traitements saisis » déposé chaque matin dans Drive. Elle ne saisit rien dans Horizon.</div>
      <button type="button" class="btn sante-large" data-act="hz_lancer">Relire l'export maintenant</button><div id="sante-hzr" class="mut">Chargement…</div></div>`;
    brancher();
    const z = () => el.querySelector('#sante-hzr');
    try {
      let bilan = '';
      if (lancer) {
        const r0 = await api('horizon', {lancer: true}), im = r0.import || {};
        bilan = `<div class="alert i">${esc((im.fichiers || []).length)} fichier(s) lu(s), ${esc(im.nouvelles || 0)} ligne(s) nouvelle(s) ; vus : ${esc((r0.verification || {}).vus || 0)}, manquent : ${esc(((r0.verification || {}).manquent || []).join(', ') || 'aucun')}.
          ${(im.fichiers || []).filter(f => f.erreur || (f.manquantes || []).length).map(f => `<br>${esc(f.fichier)} : ${esc(f.erreur || 'colonnes pas trouvées : ' + f.manquantes.join(', '))}`).join('')}</div>`;
      }
      const r = await api('horizon', {});
      if (!z()) return;
      z().outerHTML = bilan + `<div class="sante-lbl">Soins à vérifier</div>${(r.soins || []).length ? `<div class="sante-liste">${r.soins.map(x => `<div class="card sante-carte ${x.verif === 'manque' ? 'orange' : 'bleu'}"><b>${esc(x.animal)}</b> · ${esc(x.produit_donne || 'médicament')} · ${esc(dateCourte(x.date))} · ${esc(x.prenom)}
        <div class="mut">${x.verif === 'manque' ? 'Pas trouvé dans l\'export' : 'Pas encore vérifié'}${x.saisi_horizon === 'oui' ? ' · noté « saisi »' : ' · pas noté « saisi »'}</div></div>`).join('')}</div>` : '<div class="alert o">Rien à vérifier.</div>'}
        <div class="sante-lbl">Lignes relues (14 derniers jours)</div>
        <div class="sante-table"><table><thead><tr><th>Date</th><th>N°</th><th>Maladie</th><th>Produit</th><th>Dose</th><th>Délai lait</th></tr></thead>
        <tbody>${(r.lignes || []).map(l => `<tr><td>${esc(String(l.date).split('-').reverse().join('/'))}</td><td>${esc(l.animal)}</td><td>${esc(l.maladie)}</td><td>${esc(l.produit)}</td><td>${esc(l.dose)}</td><td>${esc(l.delai_lait)}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Aucune ligne.</td></tr>'}</tbody></table></div>`;
    } catch (e) { if (z()) z().innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }

  /* =================== v0.5 : efficacité des protocoles, rapport mensuel pour le vétérinaire (ordinateur) =================== */
  let EFF = null, EFF_MOIS = '';
  async function ecranEfficacite(mois) {
    EFF_MOIS = mois || EFF_MOIS || jour().slice(0, 7);
    el.innerHTML = `<div class="sante sante-large-ecran">${entete('Santé · piloter', 'Efficacité des protocoles', 'accueil')}${onglets()}
      <div class="sante-barre"><label>Mois <input type="month" id="sante-mois" class="champ" value="${esc(EFF_MOIS)}"></label>
        <button type="button" class="btn" data-act="eff_voir">Voir</button><button type="button" class="btn p" data-act="rapport">Rapport du mois pour le vétérinaire</button>
        <button type="button" class="btn" data-act="csv">Télécharger le tableau (CSV)</button></div>
      <div id="sante-effr"></div><div id="sante-eff" class="mut">Chargement…</div></div>`;
    brancher();
    const z = () => el.querySelector('#sante-eff');
    try {
      EFF = await api('efficacite', {mois: EFF_MOIS});
      if (!z()) return;
      const pct = g => g.pct === null || g.pct === undefined ? '–' : g.pct + ' %';
      z().outerHTML = `<div class="sante-table"><table><thead><tr><th>Protocole</th><th>Détail</th><th>Cas</th><th>Contrôlés</th><th>Mieux au 1er contrôle</th><th>Pire</th><th>Rechutes</th><th>Sans contrôle</th></tr></thead>
        <tbody>${(EFF.lignes || []).map(g => `<tr class="${g.detail ? 'det' : 'prot'}"><td>${g.detail ? '' : `<b>${esc(g.protocole)}</b> ${esc(g.titre)}`}</td><td>${esc(g.detail)}</td><td>${g.cas}</td><td>${g.controles}</td>
          <td class="${g.pct !== null && g.pct < 50 ? 'bas' : ''}">${g.mieux} (${pct(g)})</td><td>${g.pire}</td><td>${g.rechutes}</td><td>${g.sans_controle}</td></tr>`).join('') || '<tr><td colspan="8" class="mut">Aucun soin noté sur ce mois.</td></tr>'}</tbody></table></div>
        <p class="mut">${esc(EFF.cas || 0)} soin(s) du ${esc(String(EFF.du).split('-').reverse().join('/'))} au ${esc(String(EFF.au).split('-').reverse().join('/'))}. « Mieux au 1er contrôle » : sur les soins contrôlés.
          Rechute = nouveau soin du même animal pour la même fiche dans les ${esc(EFF.rechute_jours)} jours : règle proposée, <b>à valider par le vétérinaire</b>.</p>`;
    } catch (e) { if (z()) z().innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }
  function telecharger(nom, texte) {
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texte], {type: 'text/csv;charset=utf-8'})); a.download = nom;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } catch (e) { if (ctx.bandeau) ctx.bandeau('Téléchargement impossible sur cet appareil.'); }
  }
  function csvEfficacite() {
    const q = v => { const x = String(v ?? ''); return /[";\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const l = [['Protocole', 'Titre', 'Détail', 'Cas', 'Contrôlés', 'Mieux au 1er contrôle', '% mieux', 'Pareil', 'Pire', 'Rechutes', 'Sans contrôle'].join(';')]
      .concat(((EFF && EFF.lignes) || []).map(g => [g.protocole, g.titre, g.detail, g.cas, g.controles, g.mieux, g.pct ?? '', g.pareil, g.pire, g.rechutes, g.sans_controle].map(q).join(';')));
    return '﻿' + l.join('\r\n') + '\r\n';
  }
  async function rapportMois() {
    const z = el.querySelector('#sante-effr');
    z.innerHTML = '<div class="mut">Rapport en cours…</div>';
    try {
      const r = await api('rapport', {_ecriture: true, mois: EFF_MOIS});
      if (r && r.enAttente) { z.innerHTML = '<div class="alert w">Pas de réseau : le rapport sera fait dès que possible.</div>'; return; }
      z.innerHTML = `<div class="alert o">Rapport ${esc(r.mois)} v${esc(r.rapport_version)} enregistré : onglet « Sante_rapport_mensuel » et fichier « ${esc(r.fichier)} »${r.lien ? ` (<a href="${esc(r.lien)}" target="_blank" rel="noopener">Drive</a>)` : ''}. Aucun mail n'est envoyé.
        <button type="button" class="btn petit" data-act="csv_rapport">Télécharger ce rapport</button></div>`;
      z.dataset.csv = r.csv || ''; z.dataset.nom = r.fichier || 'rapport.csv';
    } catch (e) { z.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
  }

  /* ---------- événements ---------- */
  function brancher() {
    el.onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b || !el.contains(b)) return;
      const a = b.dataset.act, k = b.dataset.cle;
      if (a === 'retour') return retour(b.dataset.vers);
      if (a === 'dopt') return diagChoix(b);
      if (a === 'dfin') return diagFin();
      if (a === 'dfiche') return diagVersFiche(false);
      if (a === 'dautre') return diagVersFiche(true);
      if (a === 'cat') { S.cat = b.dataset.v; S.bouton = null; if (S.probleme && !problemesTries(base, S.cat, grav()).some(p => p.id === S.probleme)) S.probleme = ''; return ecranSigne(); }
      /* v0.5 */
      if (a === 'onglet') { ONGLET = b.dataset.o; REVOIR = b.dataset.o === 'revoir' ? null : REVOIR; return dessiner(); }
      if (a === 'pb') { S.probleme = b.dataset.id; S.bouton = null; return ecranSigne(); }
      if (a === 'donne') {
        const l = produitsProposes(chFinal()), i = b.dataset.i;
        S.donne = i === 'aucun' ? {nom: ''} : i === 'autre' ? {nom: '', autre: true} : Object.assign({}, l[+i]);
        S.saisi = false; if (i !== 'autre') soinEnvoyer(); return ecranHorizon();
      }
      if (a === 'saisi') { if (!S.donne || !S.donne.nom) return; S.saisi = true; soinEnvoyer({saisi_horizon: true}); b.textContent = "Noté : c'est saisi dans Horizon"; b.disabled = true; return; }
      if (a === 'proposer') { const k = b.dataset.cle; if (!S.proposees[k]) { S.proposees[k] = true; b.disabled = true; api('proposer', {_ecriture: true, soin: S.id, etape: k, animal: S.numero, categorie: b.dataset.cat}).catch(() => {}); } return; }
      if (a === 'terminer') { if (!S.soinEnvoye) soinEnvoyer(); if (S.donne && S.donne.nom && !S.saisi && ctx.bandeau) ctx.bandeau('Pense à saisir ' + S.donne.nom + ' dans Horizon : demain, l\'appli vérifie.', 'w'); S = nouveauPassage(); ONGLET = 'signaler'; return ecranSigne(); }
      if (a === 'controler') { const id = b.dataset.soin, j = +b.dataset.j, d = ((REVOIR && REVOIR.dus) || []).find(x => x.soin.id === id && x.j === j), r = ((REVOIR && REVOIR.recents) || []).find(x => x.id === id); return ecranControle(d ? d.soin : r, j); }
      if (a === 'etat') { CTRL.etat = b.dataset.v; el.querySelectorAll('.sante-etat').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
      if (a === 'ctl_proposer') { CTRL.proposer = b.checked; return; }
      if (a === 'enr_controle') return enregistrerControle();
      if (a === 'diag6') return versDiag6(S && S.numero, S && S.cat);
      if (a === 'repasser' && MASQUER_ANCIENNES_DOSES && v6Ouverte()) return versDiag6(b.dataset.n, CTRL && CTRL.soin ? CTRL.soin.categorie : '');
      if (a === 'repasser') { S = nouveauPassage(); S.numero = b.dataset.n; ONGLET = 'signaler'; return ecranSigne(); }
      if (a === 'decider') return ecranDecider(b.dataset.soin);
      if (a === 'voir_photos') { ONGLET = 'photos'; const i = el.querySelector('#sante-phn'); return ecranPhotos(b.dataset.n || (i ? i.value.trim() : '')); }
      if (a === 'valider_prop' || a === 'refuser_prop') return deciderProposition(b.dataset.id, a === 'valider_prop');
      if (a === 'hz_lancer') return ecranHz(true);
      if (a === 'eff_voir') { const m = el.querySelector('#sante-mois'); return ecranEfficacite(m ? m.value : ''); }
      if (a === 'rapport') return rapportMois();
      if (a === 'csv') return telecharger('Efficacité des protocoles ' + EFF_MOIS + '.csv', csvEfficacite());
      if (a === 'csv_rapport') { const z = el.querySelector('#sante-effr'); return telecharger(z.dataset.nom, z.dataset.csv); }
      if (a === 'bouton') { S.bouton = b.dataset.id; el.querySelectorAll('.sante-signe').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
      if (a === 'continuer') return continuer();
      if (a === 'signe') return commencer(b.dataset.id);
      if (a === 'kevin') { S.ecran = 'kevin'; return ecranKevin(); }
      if (a === 'opt') { const q = questionDe(k); S.rep[k] = q.options[+b.dataset.j]; S.src[k] = 'salarie'; if (S.lu[k]) S.lu[k].confirme = true; majCarte(k); return majVisibles(); }
      if (a === 'multi') { const q = questionDe(k), o = q.options[+b.dataset.j], l = Array.isArray(S.rep[k]) ? S.rep[k].slice() : []; S.rep[k] = l.includes(o) ? l.filter(x => x !== o) : l.concat(o); S.src[k] = 'salarie'; majCarte(k); return majVisibles(); }
      if (a === 'pasmesure') { S.pasMesure[k] = !S.pasMesure[k]; if (S.pasMesure[k]) { delete S.rep[k]; delete S.lu[k]; const z = el.querySelector(`[data-q="${CSS.escape(k)}"] .sante-lu`); if (z) z.innerHTML = ''; } return majCarte(k); }
      if (a === 'confirmer') { if (S.lu[k]) S.lu[k].confirme = true; b.closest('.sante-lu').innerHTML = '<div class="sante-src">chiffre lu sur la photo, vérifié</div>'; return; }
      if (a === 'corriger') { if (S.lu[k]) S.lu[k].confirme = true; S.src[k] = 'salarie'; b.closest('.sante-lu').innerHTML = ''; const i = el.querySelector(`input[data-cle="${CSS.escape(k)}"]`); if (i) { i.focus(); i.select(); } return; }
      if (a === 'rephoto') { delete S.photos[k]; delete S.lu[k]; const z = el.querySelector(`[data-q="${CSS.escape(k)}"] .sante-lu`); if (z) z.innerHTML = ''; return montrerPhoto(questionDe(k)); }
      if (a === 'voir') return voir();
      if (a === 'appel') return appeler(+b.dataset.i);
      if (a === 'repondu') { const o = ordreAppel()[+b.dataset.i] || ordreAppel()[0]; S.appels.push({qui: o.nom, a: new Date().toISOString(), reponse: true}); suivi(o.nom + ' a répondu'); return dessiner(); }
      if (a === 'fait') {   // v0.5 : « C'est fait » ouvre l'étape 5 (Horizon, contrôles) ; le soin est enregistré (suivi)
        if (!S.fait) { S.fait = true; suivi('fait'); const j = (LS.lire(CLE_JOUR) || []).map(x => x.id === S.id ? Object.assign(x, {fait: true}) : x); LS.ecrire(CLE_JOUR, j); soinEnvoyer(); }
        S.ecran = 'horizon'; clearInterval(S.minuteur); ecranHorizon(); return scrollTo(0, 0);
      }
      if (a === 'accueil') { S = null; if (ctx.aller) ctx.aller('accueil'); else el.innerHTML = ''; }
    };
    el.oninput = e => {
      const t = e.target, k = t.dataset && t.dataset.cle; if (!k) return;
      const q = questionDe(k); if (!q) return;
      if (q.type === 'nombre') { const n = num(t.value); if (n === null) delete S.rep[k]; else S.rep[k] = n; delete S.pasMesure[k]; if (S.lu[k] && t.value !== '') S.lu[k].confirme = true; }
      else S.rep[k] = t.value;
      S.src[k] = 'salarie';
      const pm = el.querySelector(`[data-q="${CSS.escape(k)}"] .sante-pm`); if (pm) pm.setAttribute('aria-pressed', 'false');
      majVisibles();
    };
  }
  function appeler(i) {
    const o = ordreAppel()[i] || ordreAppel()[0];
    S.appels.push({qui: o.nom, a: new Date().toISOString()});
    suivi('appel ' + o.nom);
    if (o.tel) { location.href = 'tel:' + o.tel; return; }
    const z = el.querySelector('.sante-appel-msg') || el.querySelector('#sante-msg');
    const t = `Le numéro de ${o.nom} n'est pas encore réglé dans l'appli : appelle avec ton téléphone.`;
    if (z) z.innerHTML = `<div class="alert w">${esc(t)}</div>`; else if (ctx.bandeau) ctx.bandeau(t);
  }
  function retour(vers) {
    if (vers === 'accueil') { if (ctx.aller) ctx.aller('accueil'); return; }
    if (vers === 'bovins') { if (ctx.aller) ctx.aller('vaches_voir'); return; }
    if (vers === 'diag' && S.diag) { S.diag.fin = null; S.ecran = 'diag'; return ecranDiag(); }
    if (vers === 'revoir') { ONGLET = 'revoir'; return ecranRevoir(); }
    if (S.ecran === 'horizon' && vers === 'consigne') { S.ecran = 'consigne'; return ecranConsigne(); }
    if (vers === 'questions') {
      if (S.chaine.length > 1) { const id = S.chaine.pop(); delete S.resultats[id]; return ecranQuestions(); }
      if (S.diag && S.diag.fin) { S.ecran = 'diag'; return ecranDiag(); }
      S.ecran = 'signe'; return ecranSigne();
    }
    if (vers === 'consigne') { S.ecran = 'questions'; const id = S.chaine[S.chaine.length - 1]; delete S.resultats[id]; return ecranQuestions(); }
    S.ecran = 'signe'; ecranSigne();
  }
  const fleche = () => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  return {charger, dessiner, base: () => base};
}
})();
