/* =====================================================================
   Arvorik v0.6.1 – lot b (demande de Kevin du 20/12/2026, « Note globale partie 3 » § 4 b et c, décisions de 17 h) :
   cartes « attention santé » courtes, trois boutons [Diagnostic] [Note ou vocal] [Autre], vache qui s'aggrave.
   À coller comme fichier « SanteAttention » dans le script de la BASE (avec Api.gs et Sante.gs). Rien à lancer à la main.

   1. CALCUL (une fois par liste santé, gardé en cache avec elle) : santeApi_() (Api.gs) appelle santeAttentionCalculer_(out, L).
      Chaque vache reçoit un bloc « attention » : la ligne de la carte (« Suspicion mammite · arrière gauche · grave »),
      la maladie, le quartier (celui dont la conductivité monte le plus), la gravité et ses raisons, la cause évidente
      (retard au robot, fraîche vêlée). Règles validées par Kevin le 20/12 :
      - mammite GRAVE si au moins un : lait des 24 h ≤ 50 % de sa normale ; T° du lait + 1 °C ; rumination effondrée (≤ 65 % de
        sa normale : seuil de l'arbre de tri tiré de l'historique Horizon de la ferme, décision de Kevin du 20/12 à 21 h) ;
        vache couchée ou abattue (bovin signalé « couchée » ou « abattue », ou note que Claude classe « grave »). Sinon LÉGÈRE ;
      - retard au robot à partir de 12 h : cause écrite tout de suite (« Chute de lait due au retard au robot (19 h). La ramener. »),
        pas de gravité ni de température pour l'instant (chez une fraîche vêlée, le retard est écrit dans sa ligne de fraîche) ;
      - fraîche vêlée jusqu'à 14 jours : pas comparée à sa normale (médiane J-14 à J-7 = tarissement), règles des fraîches
        (ingestion comparée aux fraîches saines, BHB à date fixe).
      APPLI-18 (H-1) : chaque carte porte un PRÉ-DIAGNOSTIC (attention.prediag, jamais vide), 2 chiffres au plus, « réformée »,
      et (à chaque « jour ») son rang : urgence, à voir, contrôle, suivie ou faite aujourd'hui. Ce qui a été donné : SanteFaits.gs.
      Tous les seuils sont des RÉGLAGES déclarés ci-dessous (Administration › Réglages), jamais des chiffres perdus dans le code.
   2. PAR PERSONNE (à chaque « jour ») : jourApi_ (Api.gs) appelle santeAttentionPour_(liste, u) :
      - une vache « vue avec une note » (note comprise par Claude, pas grave) SORT de la liste, jusqu'à ce qu'elle s'aggrave ;
      - elle S'AGGRAVE (au passage suivant, comparé à l'instantané pris à la note) si au moins un : lait sous 70 % de sa normale
        ou −20 % depuis la note ; rumination sous 50 % ; T° du lait ≥ 39,5 °C ; conductivité en hausse ; nouvelle alerte du
        robot ; pas venue au robot depuis 12 h. Elle revient alors SANS note rapide : T° rectale et vaginale obligatoires
        (action vaches_voir.temperatures), puis diagnostic complet. Décisions de Kevin du 20/12 à 21 h 40 :
        « conductivité en hausse » = +10 % ou plus sur un quartier par rapport à sa valeur au moment de la note ;
        une vache DÉJÀ sous 70 % de sa normale au moment de la note ne revient que si son lait baisse encore (−20 % depuis
        la note) ou si une autre règle se déclenche (au-dessus de 70 % à la note : elle revient si elle passe sous 70 %) ;
      - note classée « grave » par Claude : même chose (températures puis diagnostic) ;
      - « Autre » compris comme réforme / départ avec alertes coupées : la vache sort de la liste (« Sorties »), sans date de
        retour ; elle ne revient QUE si elle s'aggrave (mêmes règles), décision de Kevin du 20/12 à 21 h ;
      - vache grave dès le départ : diagnostic obligatoire, la note reste possible en plus (elle ne la sort pas de la liste) ;
      - Kevin et la direction (réglage sante.v6.direction) reçoivent la TRACE des notes : texte dicté, réécriture de Claude,
        salarié, heure ; les autres seulement la dernière note réécrite.
   3. NOTES : après chaque réponse de l'action assistant.note (serveur du lot e, Assistant.gs), Api.gs appelle
      santeAttentionNote_(u, p, reponse) : une ligne dans l'onglet « Sante_attention » (avec l'instantané de la vache).
      Une note relue plus tard (en_attente → compris, passage du matin) doit être rappelée par le lot e avec le même note_id :
      la ligne la plus récente donne le statut, la catégorie et la réécriture ; la première garde l'heure, le salarié, le texte
      dicté et l'instantané. Un 2e appel pour la même réponse (même note_id) ne change rien.
   4. ALERTE : le relevé de 10 min (Rapports.gs) appelle santeAttentionPrevenir_(etat) : une vache vue avec une note qui
      s'aggrave → un message « URGENT : vache qui se dégrade… » aux salariés (Xavier compris), une fois par liste.
   Aucun prix ni dose écrits ici (ce qui a été donné est relu par SanteFaits.gs). Le vétérinaire n'est jamais nommé.
   ===================================================================== */
var ATTENTION_ONGLET = "Sante_attention";
var ATTENTION_ENTETES = ["Horodatage", "Fait le (téléphone)", "Animal", "Prénom", "Motif", "Source", "Texte dicté", "Texte propre",
  "Catégorie", "Statut", "Id note", "Date de départ", "Actions", "Message", "Liste du", "Instantané (JSON)"];
var ATTENTION_CACHE = "sante_attention_ev";
var ATTENTION_QUARTIERS = { AVG: "avant gauche", AVD: "avant droit", ARG: "arrière gauche", ARD: "arrière droit" };
/* note « cause expliquée » qui parle d'apprentissage du robot, d'arrivée d'un autre troupeau ou de primipare qui débute (texte sans
   accents). Le mot « robot » seul ne suffit pas (boiterie, panne). Dans le doute : la note n'excuse rien, la vache revient. */
var ATTENTION_APPRENTISSAGE = [/apprentissage/, /apprend\w* (a )?(\w+ ){0,3}?(au |le )?robot/, /decouvr\w* (\w+ ){0,2}?robot|robot.*\b(le |la )?decouvr/,
  /connai\w* (\w+ ){0,3}?pas (encore )?(le )?robot/, /pas (encore )?habituee?s? au robot/, /(vient|viennent|venue?s?|arrivee?s?) (tout juste )?(de |d.)(plessala|un autre (troupeau|elevage))/,
  /arrivee d.un autre (troupeau|elevage)/, /primipare.*(debute|commence|decouvre|apprend)/];
var ATTENTION_PAS_APPRENTISSAGE = /boit|patte|panne|apprentissage (est )?(fini|termine)|apprend plus/;
function santeAttentionNoteApprentissage_(e) {
  if (!e || e.categorie !== "cause_expliquee") return false;
  return [e.texte_propre, e.texte].some(function (x) {
    var t = santeAttentionBas_(x);
    return !ATTENTION_PAS_APPRENTISSAGE.test(t) && ATTENTION_APPRENTISSAGE.some(function (re) { return re.test(t); });
  });
}
var ATTENTION_JOURS_LUS = 30;   // les notes plus vieilles ne sont plus relues (lecture des 600 dernières lignes)
/* Réglages (clé, défaut, titre en français simple). Le téléphone déclare les mêmes (integres.js, test attention_gs_test.js). */
var ATTENTION_REGLAGES = [
  { cle: "sante.attention.grave_lait_pct", defaut: 50, titre: "Mammite grave : lait des 24 h à ce % de sa normale ou moins" },
  { cle: "sante.attention.grave_temp_lait_c", defaut: 1, titre: "Mammite grave : T° du lait au moins ce nombre de °C au-dessus de sa normale" },
  { cle: "sante.attention.grave_rumination_pct", defaut: 65, titre: "Mammite grave : rumination effondrée = rumination des 24 h à ce % de sa normale ou moins" },
  { cle: "sante.attention.retard_robot_h", defaut: 12, titre: "Retard au robot : cause écrite sur la carte à partir de ce nombre d'heures sans venir au robot" },
  { cle: "sante.attention.fraiche_j", defaut: 14, titre: "Fraîche vêlée : jusqu'à ce nombre de jours après le vêlage, pas comparée à sa normale (règles des fraîches)" },
  { cle: "sante.attention.fraiche_bhb", defaut: "4-8 ; 14-21", titre: "Fraîches : BHB à date fixe (jours après le vêlage, ex. « 4-8 ; 14-21 »)" },
  { cle: "sante.attention.aggrave_lait_pct", defaut: 70, titre: "S'aggrave : lait sous ce % de sa normale" },
  { cle: "sante.attention.aggrave_lait_baisse_pct", defaut: 20, titre: "S'aggrave : lait en baisse d'au moins ce % depuis la note" },
  { cle: "sante.attention.aggrave_rumination_pct", defaut: 50, titre: "S'aggrave : rumination sous ce % de sa normale" },
  { cle: "sante.attention.aggrave_temp_lait_c", defaut: 39.5, titre: "S'aggrave : T° du lait à ce chiffre ou plus (°C)" },
  { cle: "sante.attention.aggrave_robot_h", defaut: 12, titre: "S'aggrave : pas venue au robot depuis ce nombre d'heures ou plus" },
  { cle: "sante.attention.aggrave_conductivite_pct", defaut: 10, titre: "S'aggrave : conductivité d'un quartier en hausse d'au moins ce % par rapport à celle de la note (0 = toute hausse)" }
];

/* ---------- petits outils ---------- */
function santeAttentionNb_(v) {
  if (v === null || v === undefined || v === "" || typeof v === "object") return null;
  var x = typeof v === "number" ? v : Number(String(v).replace(",", ".").replace(/\s/g, ""));
  return isFinite(x) ? x : null;
}
function santeAttentionBas_(s) { return String(s === null || s === undefined ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
function santeAttentionArrondi_(x, n) { var f = Math.pow(10, n === undefined ? 3 : n); return Math.round(x * f) / f; }
function santeAttentionFr_(x, n) { return String(santeAttentionArrondi_(x, n === undefined ? 1 : n)).replace(".", ","); }
function santeAttentionCle_(numero) {
  var s = String(numero === null || numero === undefined ? "" : numero).replace(/^'/, "").trim();
  if (typeof santeNumAnimal_ === "function") { var k = santeNumAnimal_(s); if (k) return k; }
  return s;
}
function santeAttentionDate_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v === null || v === undefined ? "" : v).trim(); if (!s) return null;
  var d = new Date(s); return isNaN(d.getTime()) ? null : d;
}
/* les réglages, lus une fois : {grave_lait_pct: 50, …} (valeur choisie par Kevin, sinon le défaut) */
function santeAttentionReglages_() {
  var o = {};
  ATTENTION_REGLAGES.forEach(function (r) {
    var c = r.cle.replace(/^sante\.attention\./, ""), v = r.defaut;
    try { if (typeof reglageApi_ === "function") v = reglageApi_(r.cle, r.defaut); } catch (e) { v = r.defaut; }
    o[c] = v;
  });
  return o;
}
/* tout le texte d'alerte d'une vache (critères, raisons, alertes du robot, suspicions), en minuscules sans accents */
function santeAttentionTexte_(v) {
  var l = [].concat(v.criteres || [], v.pourquoi || [], (v.v6 && v.v6.alertes_robot) || []);
  (v.suspicions || []).forEach(function (s) { if (s && s.motif) l.push(s.motif); });
  return l.map(santeAttentionBas_).join(" | ");
}
/* alertes du robot d'une vache (pour « nouvelle alerte du robot ») : critères + alertes du bloc v6 + quartiers en alerte */
function santeAttentionAlertes_(v) {
  var l = [].concat(v.criteres || [], (v.v6 && v.v6.alertes_robot) || []).map(santeAttentionBas_).filter(String), q = (v.v6 && v.v6.quartiers) || {};
  Object.keys(ATTENTION_QUARTIERS).forEach(function (k) { if (q[k] && q[k].alerte === true) l.push("alerte " + k.toLowerCase()); });
  var vu = {}; return l.filter(function (x) { if (vu[x]) return false; vu[x] = 1; return true; });
}

/* ---------- 1. le calcul d'une vache (pur : aucune lecture de feuille) ---------- */
/* heures depuis la dernière venue au robot : bloc v6 écrit par le PC des robots (heures_sans_robot ou derniere_traite), sinon
   la raison « pas venue au robot depuis 19 h » de la liste. null = inconnu. */
function santeAttentionRetardH_(v, brut6, genere) {
  var b = brut6 || {}, h = santeAttentionNb_(b.heures_sans_robot), x = v.v6 || {};
  if (b.tarie === true || b.au_robot === false || x.tarie === true || x.au_robot === false) return null;   // tarie ou traite ailleurs : pas de retard au robot
  var dt = santeAttentionDate_(b.derniere_traite), g = santeAttentionDate_(genere);
  var hd = dt && g && g.getTime() >= dt.getTime() ? santeAttentionArrondi_((g.getTime() - dt.getTime()) / 3600000, 1) : null;
  if (h !== null || hd !== null) return h === null ? hd : hd === null ? h : Math.max(h, hd);   // les deux se contredisent : le plus long
  var re = /(?:pas venue?|absente?|pas passee?)\s+au robot depuis\s+(\d+(?:[.,]\d+)?)\s*h/;
  var l = (v.pourquoi || []).concat(v.criteres || []);
  for (var i = 0; i < l.length; i++) { var m = re.exec(santeAttentionBas_(l[i])); if (m) return Number(m[1].replace(",", ".")); }
  return null;
}
function santeAttentionMaladie_(v, txt) {
  var s = v.suspicions || [], q = (v.v6 && v.v6.quartiers) || {};
  var susp = function (code, motif) { return s.some(function (x) { var p = String((x && x.pathologie) || "").toUpperCase(); return code.test(p) || motif.test(santeAttentionBas_(x && x.motif)); }); };
  var quartierEnAlerte = Object.keys(ATTENTION_QUARTIERS).some(function (k) { return q[k] && q[k].alerte === true; });
  if (/conductivit|mammite|grumeau|couleur du lait|cellule/.test(txt) || quartierEnAlerte || susp(/^P0(0[1-9]|1[0-9])$/, /mammite/)) return "mammite";
  if (/boit|locomotion/.test(txt) || susp(/^P07(?!1)[0-9]$/, /boit/)) return "boiterie";
  if (/bhb|acetone|cetose/.test(txt) || susp(/^P02[0-9]$/, /cetose|bhb/)) return "cétose";
  if (/metrite|delivrance/.test(txt) || susp(/(?!)/, /metrite|delivrance/)) return "métrite";
  return null;
}
/* quartier « dont la conductivité monte le plus dans Horizon » : hausse sur sa normale si le PC l'écrit (conductivite_normale),
   sinon le quartier le plus haut des quatre, sinon le seul quartier en alerte, sinon celui écrit dans l'alerte (« AvG »). */
function santeAttentionQuartier_(v6, brut6, txt) {
  var q = (v6 && v6.quartiers) || {}, bq = (brut6 && brut6.quartiers) || {}, K = Object.keys(ATTENTION_QUARTIERS), best = null, bv = null;
  K.forEach(function (k) {
    var c = santeAttentionNb_(q[k] && q[k].conductivite), n = santeAttentionNb_(bq[k] && bq[k].conductivite_normale);
    if (c === null || n === null) return;
    var h = santeAttentionArrondi_(c - n); if (h > 0 && (bv === null || h > bv)) { best = k; bv = h; }
  });
  if (best) return best;
  var connus = K.filter(function (k) { return santeAttentionNb_(q[k] && q[k].conductivite) !== null; });
  if (connus.length >= 2) {
    var max = Math.max.apply(null, connus.map(function (k) { return santeAttentionNb_(q[k].conductivite); }));
    var hauts = connus.filter(function (k) { return santeAttentionNb_(q[k].conductivite) === max; });
    var min = Math.min.apply(null, connus.map(function (k) { return santeAttentionNb_(q[k].conductivite); }));
    if (max > min) { var al = hauts.filter(function (k) { return q[k].alerte === true; }); return (al.length ? al : hauts)[0]; }
  }
  var enAlerte = K.filter(function (k) { return q[k] && q[k].alerte === true; });
  if (enAlerte.length === 1) return enAlerte[0];
  var m = /\b(av|ar)\s?(g|d)\b/.exec(txt || "") || /\b(avant|arriere)\s+(gauche|droit)/.exec(txt || "");
  if (m) return (m[1].slice(0, 2) === "av" ? "AV" : "AR") + (m[2].charAt(0) === "g" ? "G" : "D");
  return null;
}
/* BHB à date fixe : « 4-8 ; 14-21 » → le texte pour une fraîche de dim jours */
function santeAttentionBhb_(dim, regle) {
  var f = String(regle || "").split(/\s*;\s*/).map(function (x) { var m = /^(\d+)\s*-\s*(\d+)$/.exec(x.trim()); return m ? [Number(m[1]), Number(m[2])] : null; }).filter(Boolean);
  if (dim === null || !f.length) return "";
  for (var i = 0; i < f.length; i++) {
    if (dim >= f[i][0] && dim <= f[i][1]) return "BHB à faire (J" + f[i][0] + " à J" + f[i][1] + ")";
    if (dim < f[i][0]) return "BHB à J" + f[i][0] + " à J" + f[i][1];
  }
  return "";
}
/* la ligne de la carte : « Suspicion mammite · arrière gauche · grave » ; une cause évidente s'écrit seule */
function santeAttentionLigne_(a) {
  var retard = a.cause && a.cause.type === "retard_robot";
  if (retard && a.gravite !== "grave") return a.cause.texte;
  var p = [];
  if (a.maladie) p.push("Suspicion " + a.maladie);
  if (a.quartier_txt) p.push(a.quartier_txt);
  if (a.fraiche) {
    p.push((p.length ? "fraîche vêlée" : "Fraîche vêlée") + " (" + a.fraiche.jours + " j)");
    if (a.fraiche.retard_h) p.push("pas venue au robot depuis " + a.fraiche.retard_h + " h");
    if (!a.maladie) {
      var ing = a.fraiche.ingestion_pct !== null && a.fraiche.ingestion_pct !== undefined;
      if (ing) p.push("ingestion à " + Math.round(a.fraiche.ingestion_pct) + " % des fraîches saines"); else if (!a.fraiche.retard_h) p.push("règles des fraîches");
      if (a.fraiche.bhb) p.push(a.fraiche.bhb);
    }
  }
  if (a.gravite === "grave") p.push("grave");
  else if (a.gravite === "legere" && a.maladie === "mammite") p.push("légère");
  /* santé 2 (A2) : un retard au robot n'efface plus la gravité ; la ligne dit les deux */
  if (retard) {
    if (!a.maladie) p = ["À examiner"].concat(p, (a.grave_si || []).slice(0, 2));
    p.push("retard au robot" + (a.cause.heures && /\(\d+ h\)/.test(a.cause.texte) ? " (" + a.cause.heures + " h)" : ""));
  }
  if (!p.length) p.push("À examiner" + (a.raison ? " · " + a.raison : ""));
  return p.join(" · ");
}
/* ---------- APPLI-18 : le pré-diagnostic écrit sur chaque carte (pur) ---------- */
var PREDIAG_RE = /pr[eé][\s-]?diagnostic(?:\s+(?:de\s+)?claude)?\s*[:\-–—]?\s*/i;
var PREDIAG_GUERIE = /gueri|guerison|retabli|va mieux/;
var PREDIAG_REVOIR = "Soignée, mais pas revenue à la normale : la revoir.";
function santePrediagCoupe_(t) { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > 120 ? t.slice(0, 119).trim() + "…" : t; }
/* le PC des robots colle parfois « Pré-diagnostic : … » derrière le nom : {nom: propre, texte: le pré-diagnostic ou ""} */
function santePrediagNom_(nom) {
  var s = String(nom === null || nom === undefined ? "" : nom).normalize("NFC"), m = PREDIAG_RE.exec(s);
  if (!m) return { nom: nom || "", texte: "" };
  return { nom: s.slice(0, m.index).replace(/[\s\-–—(\[{:·,;\/|]+$/, ""), texte: s.slice(m.index + m[0].length).replace(/^[\s(\[]+|[\s)\]}\-–—]+$/g, "") };
}
/* le pré-diagnostic écrit par le PC : d'abord une ligne de « pourquoi » (toute la liste du PC, pas les 6 premières seulement), sinon le nom */
function santePrediagPC_(v, brut) {
  var l = [].concat((brut && brut.pourquoi) || [], v.pourquoi || []);
  for (var i = 0; i < l.length; i++) {
    var s = String(l[i] === null || l[i] === undefined ? "" : l[i]).normalize("NFC").trim(), m = PREDIAG_RE.exec(s);
    if (m && m.index === 0) { var t = s.slice(m[0].length).trim(); if (t) return t; }
  }
  return santePrediagNom_(v.nom).texte || santePrediagNom_(brut && brut.nom).texte;
}
function santeRetourPct_() {
  var x = null;
  try { if (typeof reglageApi_ === "function") x = santeAttentionNb_(reglageApi_("sante.suivi.retour_pct", 90)); } catch (e) { x = null; }
  return x > 0 ? x : 90;
}
/* lait ET ingestion des 24 h revenus à leur normale ? Inconnu = non. */
function santeRevenue_(v, a) {
  var d = ((v.mesures || {}).dernieres_24h) || {}, no = v.normale || {}, pct = santeRetourPct_(), h = a ? a.retard_h : null;
  if (h !== null && h !== undefined && h > 24) return false;
  return ["lait", "ingestion"].every(function (k) {
    var x = santeAttentionNb_(d[k]), n = santeAttentionNb_(no[k]);
    return x !== null && n > 0 && santeAttentionArrondi_(x / n * 100) >= pct;
  });
}
var PREDIAG_NOMS = { mammite: "Mammite possible", boiterie: "Boiterie possible", "cétose": "Cétose possible", "métrite": "Métrite possible" };
/* → {texte (jamais vide, 120 caractères au plus), source: pc|regles|horizon|signes, autres: [2 au plus]}.
   signes : codes et textes des signes qui comptent ; null = pas encore calculés (les raisons d'Horizon servent) */
function santePrediag_(v, a, signes) {
  v = v || {}; a = a || {};
  var susp = (v.suspicions || []).map(function (x) { return String((x && x.motif) || "").trim(); }).filter(String);
  var txt = function (s) { return typeof s === "string" ? s : String((s && s.txt) || ""); };
  var texte = "", source = "", autres = [];
  if (a.prediag_pc) { texte = a.prediag_pc; source = "pc"; autres = susp.slice(); }
  else if (a.maladie) {
    texte = PREDIAG_NOMS[a.maladie] || a.maladie + " possible";
    if (a.quartier_txt) texte += ", " + a.quartier_txt;
    if (a.cause && a.cause.type === "retard_robot") texte += " · retard au robot" + (/\(\d+ h\)/.test(a.cause.texte) ? " (" + a.cause.heures + " h)" : "");
    source = "regles";
    autres = susp.filter(function (m) { return santeAttentionBas_(m).indexOf(santeAttentionBas_(a.maladie)) < 0; });
  } else if (susp.length) { texte = susp[0]; source = "horizon"; autres = susp.slice(1); }
  else {
    var l = (signes === null || signes === undefined ? (v.pourquoi || []).filter(function (x) { return !PREDIAG_RE.test(String(x)); }) : signes.map(txt))
      .map(function (x) { return String(x).replace(/[\s.]+$/, ""); }).filter(String).slice(0, 2);
    var milieu = l.length ? l.join(", ") : "";
    if (milieu) milieu = milieu.charAt(0).toUpperCase() + milieu.slice(1) + ". ";
    if (("Pas de maladie reconnue. " + milieu + "À examiner.").length > 120) milieu = milieu.slice(0, 82).trim() + "… ";
    texte = "Pas de maladie reconnue. " + milieu + "À examiner."; source = "signes";
  }
  /* piste boiterie : T° du lait et ingestion, rumination normale, rien à la mamelle */
  var codes = (signes || []).map(function (s) { return String((s && s.code) || ""); });
  var il = function (re) { return codes.some(function (c) { return re.test(c); }); };
  if (il(/^temp_lait/) && il(/^ingestion/) && !il(/^rumination/) && !il(/^(quartier|cellules|mammite)/) && a.maladie !== "mammite" && a.maladie !== "boiterie") autres.unshift("boiterie : la faire marcher");
  /* jamais « guérie » ou « va mieux » si le lait ou l'ingestion n'est pas revenu (ou inconnu) */
  var dit = function (t) { return PREDIAG_GUERIE.test(santeAttentionBas_(t)); };
  if (!santeRevenue_(v, a)) {
    if (dit(texte)) texte = PREDIAG_REVOIR;
    autres = autres.filter(function (t) { return !dit(t); });
  }
  var vu = {}; vu[santeAttentionBas_(texte)] = 1;
  return { texte: santePrediagCoupe_(texte), source: source, autres: autres.map(santePrediagCoupe_).filter(function (t) { var k = santeAttentionBas_(t); if (!t || vu[k]) return false; vu[k] = 1; return true; }).slice(0, 2) };
}
/* les 2 écarts les plus forts : [{nom, texte}] ; une donnée absente ne donne rien. cacheHeures : les heures ne sont plus vraies */
function santeAttentionChiffres_(v, a, cacheHeures) {
  var d = ((v.mesures || {}).dernieres_24h) || {}, no = v.normale || {}, nb = santeAttentionNb_, l = [];
  var aj = function (force, nom, texte) { if (force >= 0.5) l.push({ f: force, nom: nom, texte: nom + " : " + texte }); };
  var h = a.retard_h === undefined ? null : a.retard_h;
  [["lait", "Lait", 15], ["ingestion", "Ingestion", 20], ["rumination", "Rumination", 30]].forEach(function (c) {
    var x = nb(d[c[0]]), n = nb(no[c[0]]);
    if (x === null || !(n > 0) || (c[0] === "lait" && (a.fraiche || (h !== null && h > 24)))) return;
    var p = Math.round(santeAttentionArrondi_(x / n * 100));
    aj((100 - p) / c[2], c[1], p + " % de sa normale");
  });
  var t = nb(d.temp_lait_max), nt = nb(no.temp_lait_max);
  if (t !== null && nt !== null) { var dt = santeAttentionArrondi_(t - nt, 2); aj(dt, "T° du lait", "+ " + santeAttentionFr_(dt) + " °C"); }
  var q = (v.v6 && v.v6.quartiers) || {}, K = Object.keys(ATTENTION_QUARTIERS).filter(function (k) { return nb(q[k] && q[k].conductivite) !== null; });
  if (K.length >= 3) {
    var tri = K.slice().sort(function (x, y) { return nb(q[x].conductivite) - nb(q[y].conductivite); }), haut = tri[tri.length - 1], med = nb(q[tri[Math.floor((tri.length - 1) / 2)]].conductivite);
    var plus = med > 0 ? Math.round((nb(q[haut].conductivite) - med) / med * 100) : 0;
    aj(plus / 15, "Conductivité " + ATTENTION_QUARTIERS[haut], "+ " + plus + " % sur les autres quartiers");
  }
  var cel = typeof santeSignesCellules_ === "function" ? santeSignesCellules_(v) : nb(v.v6 && v.v6.cellules);
  if (cel !== null && cel >= 200) aj(cel / 400, "Cellules", typeof santeSignesMilliers_ === "function" ? santeSignesMilliers_(cel) : Math.round(cel) + " 000");
  if (!cacheHeures && h !== null && h >= 12) aj(h / 12, "Sans traite", Math.round(h) + " h");
  return l.sort(function (x, y) { return y.f - x.f; }).slice(0, 2).map(function (x) { return { nom: x.nom, texte: x.texte }; });
}
/* « réformée » : true, sinon null (jamais false : on ne sait pas qu'elle est gardée) */
function santeAttentionReforme_(v) { return /ne (pas|plus) inseminer/.test(santeAttentionBas_(v.reproduction)) ? true : null; }
/* bloc « attention » d'une vache de la liste : v = vache passée au téléphone (santeApi_), brut = la même vache dans le fichier
   du PC (champs en plus : v6.heures_sans_robot, v6.derniere_traite, v6.quartiers.XX.conductivite_normale,
   v6.ingestion_pct_fraiches), R = santeAttentionReglages_(), genere = heure de la liste */
function santeAttentionCalcul_(v, brut, R, genere) {
  v = v || {}; R = R || santeAttentionReglages_();
  var b6 = brut && brut.v6 && typeof brut.v6 === "object" ? brut.v6 : {};
  var m = v.mesures || {}, d = m.dernieres_24h || {}, no = v.normale || {}, nb = santeAttentionNb_;
  var dim = nb(v.jours), txt = santeAttentionTexte_(v), h = santeAttentionRetardH_(v, b6, genere);
  var a = { v: 1, calcule_le: String(genere || ""), maladie: santeAttentionMaladie_(v, txt), quartier: null, quartier_txt: "", gravite: null,
    grave_si: [], cause: null, fraiche: null, retard_h: h, raison: String((v.pourquoi || [])[0] || "").slice(0, 70) };
  if (a.maladie === "mammite") { a.quartier = santeAttentionQuartier_(v.v6, b6, txt); a.quartier_txt = a.quartier ? ATTENTION_QUARTIERS[a.quartier] : ""; }
  var retard = h !== null && h >= R.retard_robot_h;
  /* une fraîche vêlée passe d'abord par les règles des fraîches : chez elle, ne pas venir au robot est un signe à examiner
     (fièvre de lait, métrite…), pas seulement un retard ; il est écrit dans sa ligne */
  if (dim !== null && dim >= 0 && dim <= R.fraiche_j) {
    a.fraiche = { jours: dim, ingestion_pct: nb(b6.ingestion_pct_fraiches), bhb: santeAttentionBhb_(dim, R.fraiche_bhb), retard_h: retard ? Math.round(h) : null };
    a.cause = { type: "fraiche", jours: dim, texte: "Fraîche vêlée (" + dim + " j) : pas comparée à sa normale ; ingestion comparée aux fraîches saines" + (a.fraiche.bhb ? " ; " + a.fraiche.bhb : "") + "." };
  } else if (retard) {
    var lait = /chute de lait|lait [-\u2212]\s?\d|lait en baisse/.test(txt);   // l'alerte du robot dit que le lait baisse
    a.cause = { type: "retard_robot", heures: Math.round(h), texte: (lait ? "Chute de lait due au retard au robot (" : "Retard au robot (") + Math.round(h) + " h). La ramener." };
  }
  /* gravité : pas pour une fraîche (pas de normale). Retard au robot (santé 2, A2) : seule la chute de lait est expliquée,
     la T° du lait et la rumination comptent ; sans signe grave, pas de gravité écrite. Santé 2 : pas de traite depuis plus
     de 24 h = le lait des 24 h d'Horizon est inconnu */
  if (!a.fraiche) {
    var ev = false, lt = retard || (h !== null && h > 24) ? null : nb(d.lait), nl = nb(no.lait), tl = nb(d.temp_lait_max), ntl = nb(no.temp_lait_max), ru = nb(d.rumination), nru = nb(no.rumination);
    if (lt !== null && nl > 0) { ev = true; var pl = santeAttentionArrondi_(lt / nl * 100); if (pl <= R.grave_lait_pct) a.grave_si.push("lait des 24 h à " + Math.round(pl) + " % de sa normale"); }
    if (tl !== null && ntl !== null) { ev = true; var dt = santeAttentionArrondi_(tl - ntl, 2); if (dt >= R.grave_temp_lait_c) a.grave_si.push("T° du lait +" + santeAttentionFr_(dt) + " °C"); }
    if (ru !== null && nru > 0) { ev = true; var pr = santeAttentionArrondi_(ru / nru * 100); if (pr <= R.grave_rumination_pct) a.grave_si.push("rumination effondrée (" + Math.round(pr) + " % de sa normale)"); }
    a.gravite = a.grave_si.length ? "grave" : ev && !a.cause ? "legere" : null;
  }
  a.ligne = santeAttentionLigne_(a);
  /* APPLI-18 : jamais de carte sans pré-diagnostic ; une panne ici ne fait pas perdre la carte */
  try {
    a.prediag_pc = santePrediagPC_(v, brut);
    if (v.nom) v.nom = santePrediagNom_(v.nom).nom;
    a.reforme = santeAttentionReforme_(v);
    a.chiffres = santeAttentionChiffres_(v, a, false);
    a.prediag = santePrediag_(v, a, null);
  } catch (e) { a.chiffres = a.chiffres || []; a.prediag = { texte: "Pas de maladie reconnue. À examiner.", source: "signes", autres: [] }; }
  return a;
}
/* une vache dont le calcul tombe en panne reste dans la liste, « à examiner » */
function santeAttentionSecours_() {
  return { v: 1, calcule_le: "", maladie: null, quartier: null, quartier_txt: "", gravite: null, grave_si: [], cause: null, fraiche: null, retard_h: null, raison: "",
    ligne: "À examiner", prediag: { texte: "Pas de maladie reconnue. À examiner.", source: "signes", autres: [] }, chiffres: [], reforme: null };
}
/* appelé par santeApi_ (Api.gs) avant de garder la liste en cache : un bloc « attention » par vache */
/* la liste donne deux laits : « dernieres_24h » (peut additionner 2 traites couvrant plus de 24 h) et S057 (lait 24 h d'Horizon).
   Le plus petit des deux est gardé. Un chiffre à 0 ou absent ne remplace rien. */
function santeAttentionLaitPrudent_(v, brut) {
  var d = ((v && v.mesures) || {}).dernieres_24h, s = santeAttentionNb_(brut && brut.valeurs && brut.valeurs.S057);
  var l = d ? santeAttentionNb_(d.lait) : null;
  if (l !== null && s !== null && s > 0 && s < l) d.lait = s;
}
function santeAttentionCalculer_(out, L) {
  if (!out || !out.vaches) return out;
  /* un fichier du PC sans tableau « vaches » ne veut pas dire « aucun bovin » : la liste est illisible, on le dit */
  if (L && Object.prototype.toString.call(L.vaches) !== "[object Array]") { out.erreur = "Liste santé illisible : pas de tableau des vaches."; return out; }
  var R = santeAttentionReglages_(), brut = {};
  ((L && L.vaches) || []).forEach(function (x) { if (x) brut[santeAttentionCle_(x.numero)] = x; });
  out.vaches.forEach(function (v) {
    try { santeAttentionLaitPrudent_(v, brut[santeAttentionCle_(v.numero)]); v.attention = santeAttentionCalcul_(v, brut[santeAttentionCle_(v.numero)] || null, R, out.genere); }
    catch (e) { v.attention = santeAttentionSecours_(); }
  });
  if (typeof santeSignesRecopier_ === "function") santeSignesRecopier_(out, L);   // santé 2 : champs neufs du PC
  return out;
}

/* ---------- 2. instantané pris à la note, et « s'aggrave » au passage suivant (purs) ---------- */
function santeAttentionInstantane_(v, genere) {
  v = v || {};
  var d = ((v.mesures || {}).dernieres_24h) || {}, q = (v.v6 && v.v6.quartiers) || {}, c = {};
  Object.keys(ATTENTION_QUARTIERS).forEach(function (k) { var x = santeAttentionNb_(q[k] && q[k].conductivite); if (x !== null) c[k] = x; });
  var lt = santeAttentionNb_(d.lait), nl = santeAttentionNb_((v.normale || {}).lait), fraiche = !!(v.attention && v.attention.fraiche);
  return { genere: String(genere || ""), cellules: typeof santeSignesCellules_ === "function" ? santeSignesCellules_(v) : null, lait: lt, rumination: santeAttentionNb_(d.rumination), ingestion: santeAttentionNb_(d.ingestion),
    explique: ((v.attention && v.attention.explique) || []).map(function (x) { return x.motif; }), temp_lait: santeAttentionNb_(d.temp_lait_max),
    lait_pct: !fraiche && lt !== null && nl > 0 ? santeAttentionArrondi_(lt / nl * 100) : null,   // v0.6.1 : % de sa normale à la note
    conductivite: c, alertes: santeAttentionAlertes_(v), retard_h: v.attention ? v.attention.retard_h : null, gravite: v.attention ? v.attention.gravite : null };
}
/* raisons pour lesquelles la vache s'aggrave depuis l'instantané (liste vide = elle ne s'aggrave pas).
   expl (santé 2, facultatif) = santeSignesExpliquer_ : ce qui est expliqué ne compte pas, motif par motif. */
function santeAttentionAggrave_(v, snap, R, expl) {
  v = v || {}; snap = snap || {}; R = R || santeAttentionReglages_();
  var r = [], nb = santeAttentionNb_, d = ((v.mesures || {}).dernieres_24h) || {}, no = v.normale || {}, a = v.attention || {};
  var S = typeof santeSignesReglages_ === "function" ? santeSignesReglages_() : null, motifs = (expl && expl.motifs) || {};
  var h = a.retard_h !== undefined ? a.retard_h : null, inconnu = h !== null && h > 24;
  var fraiche = !!a.fraiche, lt = inconnu || motifs.lait ? null : nb(d.lait), nl = nb(no.lait), ru = nb(d.rumination), nru = nb(no.rumination), tl = nb(d.temp_lait_max);
  var moy = expl && (expl.apprend || expl.note_apprend) && S ? santeSignesMoyenne_(santeSignesSerie_(v, "lait", snap.genere_liste).slice(-4)) : null;
  if (moy !== null) nl = moy;   // apprentissage : ses 4 derniers jours contiennent déjà ses retards
  var pl = !fraiche && lt !== null && nl > 0 ? santeAttentionArrondi_(lt / nl * 100) : null;
  var baisse = lt !== null && snap.lait > 0 ? santeAttentionArrondi_((lt - snap.lait) / snap.lait * 100) : null;
  /* lait en % de sa normale au moment de la note (instantané v0.6.1 ; ancien instantané : recalculé avec la normale du jour) */
  var pl0 = Object.prototype.hasOwnProperty.call(snap, "lait_pct") ? nb(snap.lait_pct) : (nb(snap.lait) !== null && nl > 0 ? santeAttentionArrondi_(snap.lait / nl * 100) : null);
  var dejaSous = pl0 !== null && pl0 < R.aggrave_lait_pct;   // déjà sous 70 % à la note : elle ne revient que si le lait BAISSE ENCORE
  if (pl !== null && pl < R.aggrave_lait_pct && !dejaSous) r.push("lait à " + Math.round(pl) + " % de " + (moy !== null ? "sa moyenne des 4 jours" : "sa normale"));
  else if (baisse !== null && baisse <= -R.aggrave_lait_baisse_pct) r.push("lait \u2212" + Math.round(-baisse) + " % depuis la note");
  var pr = !fraiche && ru !== null && nru > 0 ? santeAttentionArrondi_(ru / nru * 100) : null;
  if (pr !== null && pr < R.aggrave_rumination_pct) r.push("rumination à " + Math.round(pr) + " % de sa normale");
  if (S) {
    /* A3 : ingestion seule sous 50 % de sa normale ; fraîche comparée à elle-même depuis le vêlage */
    var ing = nb(d.ingestion), ni = nb(no.ingestion);
    if (!fraiche && !motifs.ingestion && ing !== null && ni > 0) {
      var pi = santeAttentionArrondi_(ing / ni * 100);
      if (pi < S.aggrave_ingestion_pct) r.push("ingestion à " + Math.round(pi) + " % de sa normale");
    }
    if (fraiche) ["rumination", "ingestion"].forEach(function (k) {
      var c = nb(d[k]); if (motifs[k] || c === null) return;
      var moy = santeSignesMoyenne_(santeSignesSerie_(v, k, snap.genere_liste)), depuis = "de sa moyenne depuis le vêlage";
      if (moy === null) { moy = nb(snap[k]); depuis = "de sa valeur à la note"; }
      if (moy > 0 && c / moy * 100 < S.aggrave_fraiche_pct) r.push(k + " à " + Math.round(c / moy * 100) + " % " + depuis);
    });
    /* règle du 16/11 : 2 signes parmi rumination, ingestion, lait baissent de 20 % contre les 4 jours d'avant */
    var baisses = santeSignesBaisses_(v, expl, S, snap.genere_liste);
    if (baisses.length >= 2) r.push("en baisse sur 4 jours : " + baisses.join(", "));
  }
  if (tl !== null && santeAttentionArrondi_(tl, 2) >= R.aggrave_temp_lait_c) r.push("T° du lait " + santeAttentionFr_(tl) + " °C");
  /* conductivité en hausse : +10 % ou plus (réglage) sur un quartier par rapport à sa valeur au moment de la note ; 0 = toute hausse */
  var q = (v.v6 && v.v6.quartiers) || {}, c0 = snap.conductivite || {}, sc = nb(R.aggrave_conductivite_pct);
  if (sc === null || sc < 0) sc = 10;
  /* même pendant un traitement : le PC n'écrit pas quel quartier est soigné */
  Object.keys(ATTENTION_QUARTIERS).forEach(function (k) {
    var c = nb(q[k] && q[k].conductivite), ck = nb(c0[k]);
    if (c === null || ck === null || ck <= 0) return;
    var hausse = santeAttentionArrondi_((c - ck) / ck * 100);
    if (sc > 0 ? hausse >= sc : hausse > 0) r.push("conductivité en hausse (" + ATTENTION_QUARTIERS[k] + ", +" + Math.round(hausse) + " %)");
  });
  /* nouvelle alerte du robot : pas celle dont le motif est expliqué */
  var familles = [[/temps d'absence|inacti|pas venue|retard/, "retard_robot"], [/chute de lait/, "lait"], [/rumination/, "rumination"], [/ingestion/, "ingestion"],
    [/performance fraiche/, "perf_fraiche"], [/inactivite/, "inactivite_fraiche"], [/conductivit|mammite|couleur|^alerte a[vr]/, "quartier"], [/cellules/, "cellules"]];
  /* note « elle apprend le robot » : le critère « Temps d'absence » est le même motif que « pas venue au robot » (pas « inactivité ») */
  var explique = function (x) {
    if (snap.cause_robot && !inconnu && /temps d'absence|pas venue|retard au robot/.test(x)) return true;
    return familles.some(function (f) { return f[1] !== "quartier" && motifs[f[1]] && f[0].test(x); });
  };
  var avant = (snap.alertes || []).map(santeAttentionBas_), nouv = santeAttentionAlertes_(v).filter(function (x) { return avant.indexOf(x) < 0 && !explique(x); });
  if (nouv.length) r.push("nouvelle alerte du robot (" + nouv.slice(0, 2).join(", ") + ")");
  /* le retard (A1) : pas s'il est expliqué ; seulement s'il est nouveau depuis la note, ou nettement pire */
  if (h !== null && h >= R.aggrave_robot_h && !motifs.retard_robot && !(snap.cause_robot && !inconnu)) {
    var h0 = nb(snap.retard_h), plus = S ? S.retard_plus_h : 12;
    /* note « cause expliquée » qui parle du robot : « pas venue au robot » est expliqué (jusqu'à 24 h, test ci-dessus) */
    if (h0 === null || (h0 !== null && (h0 < R.aggrave_robot_h || h >= h0 + plus))) r.push("pas venue au robot depuis " + Math.round(h) + " h");
  }
  return r;
}

/* ---------- 3. les notes : onglet « Sante_attention » ---------- */
function santeAttentionTrouverVache_(L, animal) {
  var k = santeAttentionCle_(animal);
  return [].concat((L && L.vaches) || [], (L && L.a_pousser) || []).filter(function (v) { return santeAttentionCle_(v.numero) === k; })[0] || null;
}
function santeAttentionListe_() { try { return typeof santeApi_ === "function" ? santeApi_() : null; } catch (e) { return null; } }
/* appelé par le serveur de assistant.note (lot e) après sa réponse ; aussi pour une note relue plus tard (même note_id).
   p = {animal, motif: "note"|"autre", texte, source: "texte"|"vocal", _cree} ; rep = la réponse du contrat. */
function santeAttentionNote_(u, p, rep) {
  p = p || {}; rep = rep || {}; u = u || {};
  var animal = String(p.animal || rep.animal || "").replace(/^'/, "").trim().slice(0, 20);
  if (!animal) return { enregistre: false };
  var motif = p.motif === "autre" ? "autre" : "note", id = String(rep.note_id || "").slice(0, 80);
  var deja = id && (propreApi_(santeAttentionEvenements_(true), santeAttentionCle_(animal)) || []).some(function (e) { return e.note_id === id; });
  var L = deja ? null : santeAttentionListe_(), v = L ? santeAttentionTrouverVache_(L, animal) : null;
  var snap = deja ? "" : JSON.stringify(v ? santeAttentionInstantane_(v, L.genere) : { genere: String((L && L.genere) || "") });
  var cree = santeAttentionNb_(p._cree), fait = cree && Math.abs(cree - Date.now()) < 8 * 86400000 ? new Date(cree) : "";
  var t = function (x, n) { return String(x === null || x === undefined ? "" : x).slice(0, n); };
  var dl = rep.delai_viande && typeof rep.delai_viande === "object" ? rep.delai_viande : null;
  santeAttentionEcrire_([new Date(), fait, "'" + animal, t(u.prenom || p.prenom, 40), motif, p.source === "vocal" ? "vocal" : "texte", t(p.texte, 1000),
    t(rep.texte_propre, 1000), t(rep.categorie, 30), rep.statut === "compris" ? "compris" : "en_attente", id, t(rep.date_depart, 10),
    (Array.isArray(rep.actions) ? rep.actions : []).map(function (x) { return t(x, 30); }).join(","),
    t(rep.message, 300) + (dl && dl.bloque_depart ? " [délai viande jusqu'au " + t(dl.fin, 16) + "]" : ""), t(L ? L.genere : "", 25), snap]);
  /* santé 2 (A6) : la note parle de plusieurs vaches → règle proposée à Kevin. Jamais bloquant pour la note. */
  try { if (typeof santeRegleProposer_ === "function") santeRegleProposer_(u, p, rep); } catch (e) { /* note gardée quand même */ }
  return { enregistre: true };
}
function santeAttentionEcrire_(ligne) {
  var sh = typeof ongletApi_ === "function" ? ongletApi_(ATTENTION_ONGLET, ATTENTION_ENTETES) : null;
  if (!sh) { var ss = SpreadsheetApp.getActive(); sh = ss.getSheetByName(ATTENTION_ONGLET) || ss.insertSheet(ATTENTION_ONGLET); if (sh.getLastRow() < 1) sh.appendRow(ATTENTION_ENTETES); }
  sh.appendRow(ligne.map(caseApi_));
  try { CacheService.getScriptCache().remove(ATTENTION_CACHE); } catch (e) { /* rien */ }
}
/* T° rectale ET vaginale d'une vache qui s'aggrave (ou d'une note « grave »), avant le diagnostic complet.
   Écriture (file hors réseau) : {animal, temperature_rectale, temperature_vaginale, raison} → {enregistre}.
   Elle termine la « vue avec une note » : ensuite la vache suit le chemin normal. */
function mod_vaches_voir_temperatures_(u, p) {
  p = p || {};
  var animal = String(p.animal || "").replace(/^'/, "").trim().slice(0, 20);
  if (!animal) throw new Error("Numéro de la vache manquant.");
  var tr = santeAttentionNb_(p.temperature_rectale), tv = santeAttentionNb_(p.temperature_vaginale);
  if (tr === null || tv === null || tr < 35 || tr > 43 || tv < 35 || tv > 43) throw new Error("Les deux températures, rectale et vaginale, entre 35 et 43 °C.");
  if (p._id && typeof dejaFaitApi_ === "function" && dejaFaitApi_(p._id)) return { enregistre: true, deja: true };
  var L = santeAttentionListe_(), v = L ? santeAttentionTrouverVache_(L, animal) : null;
  var cree = santeAttentionNb_(p._cree), fait = cree && Math.abs(cree - Date.now()) < 8 * 86400000 ? new Date(cree) : "";
  var raison = ["aggrave", "grave"].indexOf(String(p.raison || "")) >= 0 ? String(p.raison) : "";
  santeAttentionEcrire_([new Date(), fait, "'" + animal, String(u.prenom || "").slice(0, 40), "temperatures", "mesure", "",
    "T° rectale " + santeAttentionFr_(tr) + " °C · T° vaginale " + santeAttentionFr_(tv) + " °C", "", "compris", "", "", "", raison,
    String((L && L.genere) || "").slice(0, 25), JSON.stringify(v ? santeAttentionInstantane_(v, L.genere) : { genere: String((L && L.genere) || "") })]);
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "températures " + animal + " : rectale " + santeAttentionFr_(tr) + ", vaginale " + santeAttentionFr_(tv) + (raison ? " (" + raison + ")" : "")); } catch (e) { /* rien */ }
  return { enregistre: true };
}
/* événements par animal : {cle: [{quand, fait_le, prenom, motif, source, texte, texte_propre, categorie, statut, note_id,
   date_depart, actions, message, genere, snap}]} dans l'ordre ; les lignes d'une même note (note_id) sont réunies */
function santeAttentionEvenements_(frais) {
  var c = CacheService.getScriptCache();
  if (!frais) { var s = c.get(ATTENTION_CACHE); if (s) { try { return JSON.parse(s); } catch (e) { /* relu */ } } }
  var sh = SpreadsheetApp.getActive().getSheetByName(ATTENTION_ONGLET), out = Object.create(null);
  if (!sh || sh.getLastRow() < 2) return out;
  var n = Math.min(sh.getLastRow() - 1, 600), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, ATTENTION_ENTETES.length).getValues();
  var lim = Date.now() - ATTENTION_JOURS_LUS * 86400000, parId = Object.create(null);
  var iso = function (x) { var d = santeAttentionDate_(x); return d ? d.toISOString() : ""; }, s = function (x) { return String(x === null || x === undefined ? "" : x).replace(/^'/, ""); };
  v.forEach(function (r) {
    var h = santeAttentionDate_(r[0]); if (!h || h.getTime() < lim) return;
    var k = santeAttentionCle_(r[2]); if (!k) return;
    var id = s(r[10]), e = id ? parId[k + "|" + id] : null;
    var maj = { categorie: s(r[8]), statut: s(r[9]) || "en_attente", date_depart: s(r[11]), actions: s(r[12]).split(",").filter(String), message: s(r[13]) };
    if (s(r[7])) maj.texte_propre = s(r[7]);
    if (e) { Object.keys(maj).forEach(function (x) { e[x] = maj[x]; }); e.maj = h.toISOString(); return; }
    var snap = null; try { snap = s(r[15]) ? JSON.parse(s(r[15])) : null; } catch (x) { snap = null; }
    e = { quand: h.toISOString(), fait_le: iso(r[1]), prenom: s(r[3]), motif: s(r[4]), source: s(r[5]), texte: s(r[6]), texte_propre: s(r[7]), note_id: id,
      genere: s(r[14]), snap: snap };
    Object.keys(maj).forEach(function (x) { e[x] = maj[x]; });
    if (id) parId[k + "|" + id] = e;
    (out[k] = out[k] || []).push(e);
  });
  try { var txt = JSON.stringify(out); if (txt.length < 90000) c.put(ATTENTION_CACHE, txt, 120); } catch (e2) { /* pas gardé */ }
  return out;
}

/* ---------- 4. par personne : vues avec une note, s'aggrave, grave, sorties, trace ---------- */
function santeAttentionDirection_(u) {
  u = u || {};
  if (String(u.role || "").toLowerCase() === "kevin") return true;
  try { if (typeof sante6Direction_ === "function") return !!sante6Direction_(u); } catch (e) { /* repli */ }
  var l = String(typeof reglageApi_ === "function" ? reglageApi_("sante.v6.direction", "Xavier") : "Xavier").split(/\s*;\s*/).map(santeAttentionBas_);
  return l.indexOf(santeAttentionBas_(u.prenom)) >= 0;
}
/* bovins signalés « couchée » ou « abattue » (3 derniers jours, pas encore vus) : {cle: {prenom, motif}} */
function santeAttentionSignales_() {
  var out = {}, c = CacheService.getScriptCache(), s = c.get("sante_attention_sig");
  if (s) { try { return JSON.parse(s); } catch (e) { /* relu */ } }
  try {
    if (typeof mod_sante_signales_ !== "function") return out;
    (mod_sante_signales_({}, {}).signales || []).forEach(function (x) {
      var m = (x.motifs || []).filter(function (y) { return y === "couchee" || y === "abattue"; })[0];
      if (m) out[santeAttentionCle_(x.animal)] = { prenom: x.prenom || "", motif: m === "couchee" ? "couchée" : "abattue" };
    });
  } catch (e) { /* pas de signalements */ }
  try { c.put("sante_attention_sig", JSON.stringify(out), 60); } catch (e) { /* rien */ }
  return out;
}
/* une ligne de trace (pour Kevin et la direction) ; resume = ce que voient les autres */
function santeAttentionTrace_(e, direction) {
  var o = { quand: e.quand, fait_le: e.fait_le || "", prenom: e.prenom, motif: e.motif, statut: e.statut, categorie: e.categorie || null,
    texte_propre: e.texte_propre || "", date_depart: e.date_depart || "" };
  if (direction) { o.texte = e.texte || ""; o.source = e.source || ""; o.message = e.message || ""; o.actions = e.actions || []; }
  return o;
}
/* la note « cause expliquée » parle-t-elle du robot, et vaut-elle encore ? Plus si le PC dit que l'apprentissage est fini,
   ni si la règle de groupe tirée de cette note est finie ou annulée. */
function santeAttentionCauseRobot_(v, e) {
  if (!santeAttentionNoteApprentissage_(e)) return false;
  var x = v.v6 || {};
  if (x.apprend_robot === false || x.apprentissage_fini_le) return false;
  var l = e.note_id && typeof santeReglesLire_ === "function" ? santeReglesLire_().filter(function (r) { return r.id_note === e.note_id; }) : [];
  return !l.some(function (r) { return /^(finie|annulee)$/.test(santeRegleStatut_(r)); });
}
/* note « elle apprend le robot » sans règle de groupe validée : au-delà de N jours, elle ne compte plus */
function santeAttentionNoteRobotPassee_(e) {
  if (!santeAttentionNoteApprentissage_(e)) return false;
  if (typeof santeSignesReglages_ !== "function") return false;
  var q = santeAttentionDate_(e.quand), j = Number(santeSignesReglages_().note_robot_j);
  if (!q || !(j > 0) || Date.now() - q.getTime() <= j * 86400000) return false;
  var l = e.note_id && typeof santeReglesLire_ === "function" ? santeReglesLire_().filter(function (r) { return r.id_note === e.note_id; }) : [];
  return !l.some(function (r) { return santeRegleStatut_(r) === "active"; });
}
/* la dernière note (hors températures) dit-elle qu'elle apprend le robot, et vaut-elle encore ? */
function santeAttentionNoteApprend_(v, evs) {
  var l = (evs || []).filter(function (e) { return e.motif === "note" || e.motif === "autre"; }), e = l[l.length - 1];
  return !!e && e.statut === "compris" && santeAttentionCauseRobot_(v, e) && !santeAttentionNoteRobotPassee_(e);
}
/* l'état d'une vache de la liste d'après son dernier événement (note, autre, températures) */
function santeAttentionEtat_(v, a, evs, R, genere, expl) {
  var l = (evs || []).filter(function (e) { return ["note", "autre", "temperatures"].indexOf(e.motif) >= 0; });
  var e = l.length ? l[l.length - 1] : null, out = { etat: "liste", derniere: e, aggrave: null };
  if (!e || e.motif === "temperatures") return out;
  if (santeAttentionNoteRobotPassee_(e)) return out;                            // elle revient dans la liste, comme sans note
  if (e.categorie === "grave") { out.etat = "grave_note"; return out; }        // même « en_attente » : le serveur du lot e a vu les mots graves
  if (e.statut !== "compris") { out.etat = "en_attente"; return out; }
  var sortie = e.categorie === "reforme_depart" || (e.actions || []).indexOf("couper_alertes") >= 0;   // réformée : alertes coupées
  var grave = !sortie && !!a && a.gravite === "grave";                          // un signe grave : la note ne la sort pas
  if (grave && e.snap && e.snap.gravite === "grave") return out;                // grave dès le départ (santé 2 : devenue grave après la note = « s'aggrave »)
  /* « au passage suivant » : la liste est plus récente que celle de la note (sans liste notée : plus récente que la note).
     Une réformée aussi : ses alertes ne reviennent QUE si elle s'aggrave (Kevin, 20/12 à 21 h). */
  var g0 = santeAttentionDate_(e.snap && e.snap.genere ? e.snap.genere : e.genere) || santeAttentionDate_(e.quand), g1 = santeAttentionDate_(genere);
  if (g1 && g0 && g1.getTime() > g0.getTime()) {
    var snap = Object.assign({}, e.snap || {}, { genere_liste: String(genere || ""),
      cause_robot: santeAttentionCauseRobot_(v, e) });
    var r = santeAttentionAggrave_(v, snap, R, expl);
    if (r.length) { out.etat = "aggrave"; out.reformee = sortie; out.aggrave = { raisons: r, depuis: { quand: e.quand, prenom: e.prenom } }; return out; }
  }
  out.etat = grave ? "liste" : sortie ? "sortie" : "vue";
  return out;
}
/* « 20/12 07:12 » (forme du champ « assistant » du lot e) → Date (année en cours ; plus d'un jour dans le futur → l'année d'avant) */
function santeAttentionDateCourte_(x) {
  var m = /^(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})$/.exec(String(x === null || x === undefined ? "" : x).trim());
  if (!m) return santeAttentionDate_(x);
  var now = new Date(), d = new Date(now.getFullYear(), Number(m[2]) - 1, Number(m[1]), Number(m[3]), Number(m[4]));
  if (d.getTime() > now.getTime() + 86400000) d.setFullYear(d.getFullYear() - 1);
  return d;
}
/* ce que le serveur de l'assistant (lot e, champ « assistant » de la vache : {reformee, depart, alertes_coupees,
   diagnostic_obligatoire, depuis, note}) a posé fait foi pour la réforme (alertes coupées sans date de retour ; réforme annulée)
   et pour le diagnostic obligatoire après une note grave (jusqu'à ce que le diagnostic soit fait). Sans ce champ : nos notes.
   Une réformée qui s'aggrave revient (températures puis diagnostic) ; ses températures prises, elle reste dans la liste. */
function santeAttentionAssistant_(st, as, evs) {
  var d = st.derniere;
  if (!as || typeof as !== "object") return st;
  if (as.alertes_coupees) {
    st.depart = as.depart || (d && d.date_depart) || "";
    if (st.etat === "aggrave") { st.reformee = true; return st; }                  // réformée qui s'aggrave : elle revient
    /* températures prises après la note de réforme (elle s'était aggravée) : elle reste dans la liste, chemin normal */
    var noteR = (evs || []).filter(function (e) { return e.motif !== "temperatures" && (e.categorie === "reforme_depart" || (e.actions || []).indexOf("couper_alertes") >= 0); }).pop();
    if (d && d.motif === "temperatures" && noteR && new Date(d.quand).getTime() >= new Date(noteR.quand).getTime()) { st.etat = "liste"; st.reformee = true; return st; }
    st.etat = "sortie"; return st;
  }
  if (st.etat === "sortie") st.etat = "liste";                                     // réforme annulée
  if (st.etat === "aggrave" && st.reformee) { st.etat = "liste"; st.aggrave = null; st.reformee = false; }   // réforme annulée : carte normale
  if (as.diagnostic_obligatoire) {
    var dep2 = santeAttentionDateCourte_(as.depuis);
    var tempsApres = (evs || []).some(function (e) { return e.motif === "temperatures" && (!dep2 || new Date(e.quand).getTime() >= dep2.getTime()); });
    if (st.etat !== "aggrave") st.etat = tempsApres ? "liste" : "grave_note";
    st.diagnostic_obligatoire = true;
  } else if (st.etat === "grave_note") st.etat = "liste";                          // le diagnostic a été fait (lot e)
  return st;
}
/* dernière note vue par le lot e, à la forme d'une ligne de trace (si nos notes ne l'ont pas) */
function santeAttentionNoteAssistant_(as) {
  var n = as && as.note; if (!n) return null;
  var q = santeAttentionDateCourte_(n.quand);
  return { quand: q ? q.toISOString() : "", fait_le: "", prenom: n.par || "", motif: "note", statut: n.statut === "compris" ? "compris" : "en_attente",
    categorie: n.categorie || null, texte_propre: n.texte || "", date_depart: as.depart || "" };
}
/* appelé par jourApi_ (Api.gs) : la liste santé pour cette personne. Ne modifie jamais la liste gardée en cache. */
function santeAttentionPour_(L, u) {
  if (!L || L.erreur || Object.prototype.toString.call(L.vaches) !== "[object Array]") return santeAttentionAnnexes_(L, u);
  var out = JSON.parse(JSON.stringify(L)), R = santeAttentionReglages_(), dir = santeAttentionDirection_(u);
  /* santé 2 : liste périmée, règles de groupe, soins, prélèvements ; vaches « à pousser » hors liste */
  var sg = typeof santeSignesReglages_ === "function";   // fichier SanteSignes pas encore collé : comme avant
  var S = sg ? santeSignesReglages_() : null, perime = sg ? santeSignesPerime_(out, S) : null, regles = typeof santeReglesActives_ === "function" ? santeReglesActives_() : [];
  var soins = sg ? santeSignesSoins_() : {}, preleves = typeof santePrelevementsDerniers_ === "function" ? santePrelevementsDerniers_() : {};
  if (out.a_pousser) { out.vaches = out.vaches.concat(out.a_pousser); delete out.a_pousser; }
  var ev = {}; try { ev = santeAttentionEvenements_(); } catch (e) { ev = {}; }
  var sig = santeAttentionSignales_(), garde = [], vues = [], dans = Object.create(null);
  out.vaches.forEach(function (v) {
    var k = santeAttentionCle_(v.numero), a;
    dans[k] = true;
    try {
    a = v.attention || santeAttentionCalcul_(v, null, R, out.genere);
    if (sig[k]) { a.grave_si = (a.grave_si || []).concat(["signalée " + sig[k].motif + (sig[k].prenom ? " par " + sig[k].prenom : "")]); a.gravite = "grave"; }
    var as = v.assistant && typeof v.assistant === "object" ? v.assistant : null, evk = ev[k] || [];
    /* une note en attente que le lot e a relue depuis (même note_id, « compris ») : sa relecture compte */
    if (as && as.note && as.note.id && as.note.statut === "compris") evk = evk.map(function (e) {
      return e.note_id === String(as.note.id) && e.statut !== "compris" ? Object.assign({}, e, { statut: "compris", categorie: as.note.categorie || e.categorie, texte_propre: as.note.texte || e.texte_propre }) : e;
    });
    v.attention = a;
    var expl = sg ? santeSignesExpliquer_(v, a, { R: S, RA: R, regles: regles, soins: soins, perime: perime, genere: out.genere,
      couchee: sig[k] ? "signalée " + sig[k].motif : "", note_apprend: santeAttentionNoteApprend_(v, evk) }) : null;
    if (expl) santeSignesGraver_(a, expl);
    var st = santeAttentionAssistant_(santeAttentionEtat_(v, a, evk, R, out.genere, expl), as, evk), d = st.derniere;
    a.etat = st.etat;
    a.aggrave = st.aggrave;
    var dn = d && d.motif !== "temperatures" ? santeAttentionTrace_(d, false) : santeAttentionNoteAssistant_(as);
    if (st.etat === "grave_note") { a.grave_si = (a.grave_si || []).concat(["note de " + ((dn && dn.prenom) || "?") + " : grave"]); a.gravite = "grave"; }
    a.temperatures_obligatoires = st.etat === "aggrave" || st.etat === "grave_note";
    a.diagnostic_obligatoire = a.temperatures_obligatoires || a.gravite === "grave" || !!st.diagnostic_obligatoire;
    a.note_possible = !a.temperatures_obligatoires;
    a.derniere_note = dn;
    a.temperatures = d && d.motif === "temperatures" ? { quand: d.quand, prenom: d.prenom, texte: d.texte_propre } : null;
    a.notes = dir ? evk.slice(-10).map(function (e) { return santeAttentionTrace_(e, true); }) : [];
    if (!sg) a.ligne = santeAttentionLigne_(a);
    else santeSignesAppliquer_(v, a, { st: st, expl: expl, R: S, perime: perime, preleve: preleves[k], direction: dir, genere: out.genere, signale: !!sig[k] });
    if ((as && (as.reformee || as.alertes_coupees)) || evk.some(function (e) { return e.categorie === "reforme_depart" || (e.actions || []).indexOf("couper_alertes") >= 0; })) a.reforme = true;
    v.attention = a;
    /* santé 2 : la note n'enlève pas « à pousser » : la vache qui apprend le robot reste sur la liste des vaches à ramener */
    /* … ni une vache qui a un signe grave ou plus de 24 h sans traite : elle ne sort jamais sans message */
    if ((st.etat === "vue" && a.bloc !== "a_pousser" && !a.sans_traite_long && !(sg && a.nb_graves > 0 && a.bloc !== "a_prelever")) || st.etat === "sortie") {
      var der = dn || {}; if (st.etat === "sortie" && st.depart) der.date_depart = st.depart;
      vues.push({ numero: String(v.numero), etat: st.etat, derniere: der, notes: a.notes });
    }
    else garde.push(v);
    } catch (e) {   // panne sur une vache : elle reste affichée, à examiner
      v.attention = a = a && a.prediag ? a : santeAttentionSecours_();
      if (!a.bloc) a.bloc = "a_examiner";
      if (a.nb_graves === undefined) { a.nb_graves = 0; a.nb_signes = 0; a.signes = []; a.explique = []; }
      garde.push(v);
    }
  });
  /* Kevin et la direction : la trace des notes des 3 derniers jours, aussi pour les vaches qui ne sont plus dans la liste */
  if (dir) {
    var lim = Date.now() - 3 * 86400000;
    Object.keys(ev).forEach(function (k) {
      if (dans[k]) return;
      var l = (ev[k] || []).filter(function (e) { return new Date(e.quand).getTime() >= lim; });
      if (!l.length) return;
      var d = l[l.length - 1];
      vues.push({ numero: k, etat: "hors_liste", derniere: santeAttentionTrace_(d, false), notes: l.slice(-10).map(function (e) { return santeAttentionTrace_(e, true); }) });
    });
  }
  if (sg) { garde.sort(santeSignesOrdre_); out.perime = perime; }
  out.vaches = garde;
  out.attention_vues = vues;
  if (dir && typeof santeReglesLire_ === "function") {
    var toutes = santeReglesLire_().map(santeReglePublique_);
    out.regles = toutes.filter(function (r) { return r.statut === "active"; });
    out.regles_proposees = toutes.filter(function (r) { return r.statut === "proposee"; });
  }
  santeAttentionAnnexes_(out, u);
  try { santeAttentionCompleter_(out, u, sig); } catch (e) { /* la liste est servie quand même */ }
  return out;
}

/* ---------- APPLI-18 : fait aujourd'hui, déjà donné, rang, échantillons en pause, cause de lot (K8) ---------- */
var ATTENTION_PAUSE_DEBUT = "2027-01-01";   // la pause des gestes a été décidée début janvier 2027 : rien avant
function santeReglageLu_(cle, defaut) { try { if (typeof reglageApi_ === "function") return reglageApi_(cle, defaut); } catch (e) { /* défaut */ } return defaut; }
function santeAttentionJourLocal_(d) {
  var x = santeAttentionDate_(d); if (!x) return "";
  var p = function (n) { return (n < 10 ? "0" : "") + n; };
  return x.getFullYear() + "-" + p(x.getMonth() + 1) + "-" + p(x.getDate());
}
function santeAttentionAujourdhui_() { return santeAttentionJourLocal_(typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date()); }
function santeEchantillonEnPause_(numero) {
  var j = santeAttentionAujourdhui_(), fin = santeReglageLu_("sante.gestes.pause_fin", "2027-01-16");
  fin = fin instanceof Date ? santeAttentionJourLocal_(fin) : String(fin || "").slice(0, 10);
  if (!(j >= ATTENTION_PAUSE_DEBUT && j < fin)) return false;
  if (!/echantillon/.test(santeAttentionBas_(santeReglageLu_("sante.gestes.pause", "echantillon ; flancs ; respirations")))) return false;
  var k = santeAttentionCle_(numero);
  return !String(santeReglageLu_("sante.echantillon.pour", "") || "").split(/\s*;\s*/).some(function (x) { var m = /^\s*(\d+)/.exec(x); return !!m && santeAttentionCle_(m[1]) === k; });
}
/* génisses d'un même lot (ou robot) qui mangent moins : la cause est d'abord à chercher dans le lot */
function santeAttentionLots_(out) {
  var n = santeAttentionNb_(santeReglageLu_("sante.lot.genisses_n", 2)), g = Object.create(null), lots = [];
  if (!(n >= 2)) n = 2;
  (out.vaches || []).forEach(function (v) {
    var a = v.attention;
    if (!a || !/genisse/.test(santeAttentionBas_(v.categorie))) return;
    if (!(a.signes || []).some(function (s) { return !s.neutralise && /^ingestion/.test(s.code); })) return;
    var lot = (v.v6 && v.v6.lot) || v.robot; if (!lot) return;
    (g[lot] = g[lot] || []).push(v);
  });
  Object.keys(g).forEach(function (lot) {
    if (g[lot].length < n) return;
    g[lot].forEach(function (v) { v.attention.lot_cause = String(lot); });
    var nom = (g[lot][0].v6 && g[lot][0].v6.lot) ? "du lot " + lot : "du robot " + lot;
    lots.push({ lot: String(lot), animaux: g[lot].map(function (v) { return String(v.numero); }),
      texte: "Génisses " + nom + " : " + g[lot].length + " mangent moins. Regarde d'abord la ration, l'eau et l'auge. Après, chaque génisse." });
  });
  return lots;
}
/* où va la carte. x = {fait, attente, suivi: ""|degradee|a_revoir, appelUrgent, signale, retour} */
function santeAttentionRang_(v, a, x, genere) {
  var grave = a.gravite === "grave", couchee = !!x.signale, monte = a.etat === "aggrave" || a.etat === "grave_note" || x.suivi === "degradee";
  var f = x.fait;
  if (f && !couchee && !(x.appelUrgent && f.reponse === "APPELE")) {
    var quand = santeAttentionDate_(f.quand), g = santeAttentionDate_(genere), n = a.derniere_note && santeAttentionDate_(a.derniere_note.quand);
    var revenue = monte && quand && ((g && g.getTime() > quand.getTime()) || (n && n.getTime() > quand.getTime()));
    if (!revenue) return "faite";
  }
  if (monte || grave || couchee || x.appelUrgent) return "urgence";
  if (a.bloc === "a_prelever" && x.pause) return x.attente || x.suivi === "a_revoir" || x.signale ? "voir" : "suivie";
  if (!a.bloc || a.bloc === "a_examiner" || a.bloc === "a_prelever" || x.attente || x.suivi === "a_revoir" || x.nommee || a.sans_traite_long || v.revoir) return "voir";
  if (x.retour) return "controle";
  return "suivie";
}
function santeAttentionCompleter_(out, u, sig) {
  var droit = true; try { if (typeof droitModuleApi_ === "function") droit = !!droitModuleApi_(u, "sante"); } catch (e) { droit = true; }
  var src = null, donnes = {}, faits = {};
  try { if (typeof santeFaitsSources_ === "function") src = santeFaitsSources_(); } catch (e) { src = null; }
  try { if (droit && typeof santeDonnes_ === "function") donnes = santeDonnes_(undefined, src) || {}; } catch (e) { donnes = {}; }
  try { if (typeof santeFaitsJour_ === "function") faits = santeFaitsJour_(src) || {}; } catch (e) { faits = {}; }
  var cles = function (l, champ) { var o = {}; (l || []).forEach(function (x) { if (x) o[santeAttentionCle_(x[champ || "animal"])] = x; }); return o; };
  var SH = out.suivi_horizon || {}, attentes = cles(out.attentes), degr = cles(SH.degradees), revoir = cles(SH.a_revoir), retours = cles(out.retours && out.retours.dus);
  var urgents = cles((out.appels || []).filter(function (p) { return p && p.urgent && p.etat !== "clos"; }));
  sig = sig || {};
  /* une vache que le « mot du PC » nomme (« Demain matin : 9801 (échantillon) ») n'est jamais repliée ni mise en pause */
  var nommees = {};
  (String(out.probleme || "").match(/\b\d{4,}\b/g) || []).forEach(function (n) { nommees[santeAttentionCle_(n)] = 1; });
  (out.vaches || []).forEach(function (v) {
    var a = v.attention; if (!a) return;
    var k = santeAttentionCle_(v.numero);
    try {
      var d = donnes[k] || {};
      a.donnes = d.donnes || [];
      a.aimants = (d.aimants || []).slice();
      var le = v.v6 && v.v6.aimant_le ? santeSignesJour_(v.v6.aimant_le) : "";
      if (droit && le && a.aimants.indexOf(le) < 0) a.aimants.push(le);
      a.fait = faits[k] || null;
      var pause = a.bloc === "a_prelever" && !nommees[k] && santeEchantillonEnPause_(v.numero);
      if (pause) { a.tache = null; a.ligne = santeSignesMilliers_(santeSignesCellules_(v)) + " cellules, sans autre signe. Suivie par Horizon."; }
      a.rang = santeAttentionRang_(v, a, { fait: a.fait, attente: attentes[k], suivi: degr[k] ? "degradee" : revoir[k] ? "a_revoir" : "",
        appelUrgent: !!urgents[k], signale: !!sig[k], retour: retours[k], pause: pause, nommee: !!nommees[k] }, out.genere);
    } catch (e) { a.donnes = a.donnes || []; a.aimants = a.aimants || []; a.fait = null; a.rang = a.gravite === "grave" ? "urgence" : "voir"; }
  });
  try { out.lots = santeAttentionLots_(out); } catch (e) { out.lots = []; }
}

/* santé 2 : prélèvements et retours à J+3, pour ceux qui ont l'écran Santé (même si la liste est illisible).
   APPLI-18 (K8) : attentes, suivi, appels, injections et lait à séparer, quand leurs fichiers sont là ; heure de lecture d'Horizon. */
function santeAttentionAnnexes_(out, u) {
  if (!out) return out;
  try { if (typeof droitModuleApi_ === "function" && !droitModuleApi_(u, "sante")) return out; } catch (e) { return out; }
  try { if (typeof santePrelevementsJour_ === "function") out.prelevements = santePrelevementsJour_(u); } catch (e) { /* liste servie sans */ }
  try { if (typeof santeRetoursDus_ === "function") out.retours = { dus: santeRetoursDus_() }; } catch (e) { /* liste servie sans */ }
  try { if (typeof santeAttentesDues_ === "function") out.attentes = santeAttentesDues_() || []; } catch (e) { /* liste servie sans */ }
  try { if (typeof santeSuiviPour_ === "function") out.suivi_horizon = santeSuiviPour_(out) || {}; } catch (e) { /* liste servie sans */ }
  try { if (typeof santeAppelsOuverts_ === "function") out.appels = santeAppelsOuverts_() || []; } catch (e) { /* liste servie sans */ }
  try { if (typeof santeAppelsDus_ === "function") out.injections_avis = santeAppelsDus_() || []; } catch (e) { /* liste servie sans */ }
  try { if (typeof santeAppelsLait_ === "function") out.lait_separe_avis = santeAppelsLait_() || []; } catch (e) { /* liste servie sans */ }
  try {
    var g = santeAttentionDate_(out.genere);
    if (g) {
      var j = santeAttentionJourLocal_(g), auj = santeAttentionAujourdhui_(), hier = santeAttentionJourLocal_(new Date(santeAttentionDate_(auj + "T12:00:00").getTime() - 86400000));
      out.horizon_lu = { texte: "Horizon lu " + (j === auj ? "" : j === hier ? "hier " : "le " + j.slice(8, 10) + "/" + j.slice(5, 7) + " ") + "à " + g.getHours() + " h " + (g.getMinutes() < 10 ? "0" : "") + g.getMinutes(),
        le: String(out.genere), vieille: !!(out.perime && out.perime.oui) };
    }
  } catch (e) { /* liste servie sans */ }
  return out;
}

/* ---------- 5. relevé de 10 min (Rapports.gs) : une vache vue avec une note qui s'aggrave → message URGENT, une fois par liste ---------- */
function santeAttentionPrevenir_(s) {
  s = s || {};
  if (typeof santeApi_ !== "function" || typeof santeListeFichier_ !== "function" || !santeListeFichier_()) return s;
  var L = santeAttentionPour_(santeApi_(), { prenom: "Appli", role: "salarie" });
  if (!L || L.erreur || !L.genere || (L.perime && L.perime.oui)) return s;   // santé 2 : liste périmée, aucun message
  var deja = s.genere === L.genere ? (s.prevenues || []) : [];
  var nouv = (L.vaches || []).filter(function (v) { return v.attention && v.attention.etat === "aggrave" && deja.indexOf(String(v.numero)) < 0; });
  if (nouv.length && typeof messageApi_ === "function") {
    messageApi_("Appli", "salarie", "URGENT : vache qui se dégrade. " + (nouv.length > 1 ? nouv.length + " vaches vues avec une note s'aggravent : " : "Une vache vue avec une note s'aggrave : ") +
      nouv.slice(0, 6).map(function (v) { return v.numero + " (" + v.attention.aggrave.raisons.slice(0, 2).join(", ") + ")"; }).join(" ; ") +
      ". Températures rectale et vaginale, puis diagnostic complet. Dans « Bovins à consulter ».", "vaches_voir", "sante");
  }
  return { genere: L.genere, prevenues: deja.concat(nouv.map(function (v) { return String(v.numero); })), quand: typeof quandApi_ === "function" ? quandApi_(new Date()) : "" };
}
