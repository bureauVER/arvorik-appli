/* Arvorik v0.6.0 – santé v6 – DOSES ET DÉLAIS : dose au poids, points d'injection, plan des administrations, dates de fin
   des délais lait et viande, quantité à sortir du stock.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Contrat : docs/sante_v6.md § 6 (PLAN D.5). Fichier du lot 2. Il lit sante6/contrat.js (S6.outils), chargé avant lui.
   Ce fichier ne décide jamais d'un interdit (c'est S6.controles) et ne lit aucun réglage QK (déjà appliqués par S6.paquet.preparer).
   Aucune donnée de la ferme ici : les doses viennent du paquet (lignes vérifiées sur le PDF v6). Aucune date cachée : « maintenant »
   est toujours donné (contexte.maintenant, argument de delais).

   RÈGLES DE CALCUL (figées par le contrat ; ne pas les changer sans le chef d'orchestre)
   1. Dose au poids = mL/kg × poids (fourchette si ml_par_kg_max). Arrondi (S6.outils.arrondi) : au pas du réglage
      sante.v6.arrondi_ml (0,5 mL) à partir de 5 mL, au 0,05 mL en dessous (le PDF écrit « 1,25 mL pour 50 kg »). Au plus proche,
      moitié vers le haut ; vers le bas si la ligne porte arrondi: "bas" (produit à marge étroite, S-12 « jamais plus que la
      dose »). Jamais au-dessus d'un plafond écrit (dose_max_ml) : on descend au pas inférieur. Fourchette écrite (ml_par_kg +
      ml_par_kg_max) : « de … à … mL », l'appli ne choisit pas (quantité notée au moment du geste).
      Exemple du PDF (exemple : poids → dose) : la dose calculée pour ce poids, avec la règle d'arrondi du contrat (0,5 mL), doit
      être IDENTIQUE à celle du PDF. Sinon la ligne est douteuse : aucune dose, le texte du PDF à la place (etat « texte »).
   2. Points d'injection (seulement si un maximum par point est écrit) : n = plafond(dose / max) ; volumes égaux = dose / n,
      arrondi au 0,1 mL, jamais au-dessus du maximum. Pas de maximum écrit : pas de nombre de points (rien d'inventé : le PDF dit
      parfois « en plusieurs points » sans volume).
   3. Poids : la réponse de l'écran (reponses_securite « animal.poids_kg ») d'abord, sinon animal.poids_kg ; entre 20 et 1 200 kg
      (S6.C.MESURES.poids_kg) ; un poids Horizon daté (animal.poids_date) de plus de sante.v6.poids_age_max_j jours (60) ne compte
      pas. Sinon manque « poids » et aucune dose au poids.
   4. Lignes : catégorie de l'animal + condition.si (S6.outils.conditions). Fait inconnu → la ligne attend, manque reçoit le fait.
      2e choix seulement si demandé (options.choix). Lignes à compléter, non vérifiées, en mode texte ou illisibles : aucun chiffre.
      Qui : salarié formé (réglage sante.v6.formes, par geste), Kevin ou Xavier (direction), vétérinaire ; un geste réservé garde
      le produit et « Réservé à … » ; le salarié ne voit pas la dose (choix G3) sauf réglage sante.v6.dose_reservee_visible.
      Voies (« IV ou IM ou SC ») : le salarié n'a que les voies de voies_salarie (donnée du paquet) ; sans ce champ, toutes sauf
      la veine (décision de Kevin du 20/12 : aucune IV par un salarié) ; aucune voie permise → geste réservé.
   5. Délai retenu (règle fixe 4, S-03) = le plus long entre : h du paquet, minimum_h, ordonnance_h, et le minimum recalculé ici
      (notice ; hors notice : 1,5 × notice arrondi au jour supérieur comme le PDF, 7,5 → 8 j ; notice 0 → 24 h ; produit non
      autorisé (delai.non_autorise) : 7 j de lait, 28 j de viande). Jamais moins que la notice. Ordonnance plus courte que le
      minimum : on garde le minimum et on cite les deux.
   6. Fin d'un délai = DERNIÈRE administration de la ligne + délai, puis heure pleine suivante (inchangée si déjà pile).
      Aux changements d'heure, on garde le plus tard de deux calculs (heures réellement écoulées ; même heure au calendrier) :
      le délai n'est jamais raccourci, quelle que soit la façon de compter. Pour la carte : la fin la plus tardive des lignes
      retenues ; « interdit » → « jamais » ; « à compléter » → pas de date (seulement « au moins jusqu'au … » et la consigne
      d'appel) ; délai 0 partout → « aucun délai ». Avant la dernière administration, la fin est « prévue » sur le plan (une
      administration pas encore notée compte au plus tôt à « maintenant ») ; elle devient définitive quand toutes les
      administrations prévues sont notées (ou la ligne arrêtée). Heure d'une administration inconnue → pas de date inventée :
      « x j après la dernière administration » (+ « au moins jusqu'au … » si une partie est connue).
   7. Plusieurs lignes du même produit sans ordre écrit (debut_h / plan_h absents : « J1 » puis « J2 et J3 », ou deux lignes au
      choix) : seule la 1re garde des heures prévues ; les heures des suivantes ne sont pas devinées (fin non datée tant
      qu'elles ne sont pas notées) ; un avertissement le dit. Lignes « au choix » (même condition « A ou B », sans ordre) :
      avertissement, l'écran fait choisir (options.lignes).
   8. Jamais NaN, jamais un nombre négatif : une valeur illisible ne donne aucun nombre (texte du PDF ou « à compléter »).
   9. Dose fixe pour toute vache (ligne en mode « fixe » avec poids_notice_min_kg ; décision de Kevin du 20/12 : « aucune vache
      n'est plus légère, dose fixe ») : la dose reste celle écrite. Si le poids connu (règle 3) est SOUS poids_notice_min_kg, la
      dose dépasse la notice : délais « hors notice » (au moins 1,5 fois la notice, notice 0 → 1 j ; règle 5), sans alerte ni
      question pour le salarié (lignePrescrite.hors_notice_poids le garde pour Kevin). Poids inconnu ou au moins égal : la notice.
   Piqûres (règle 2) : texte « 4 piqûres de 5 mL » (mots de Kevin, QK-02), une ligne discrète sur la carte.

   Champs de ligne facultatifs lus ici (contrat § 6) : dose_max_ml (plafond écrit ; dose_max accepté en repli), debut_h (décalage
   du début de la ligne, ex. « J2 et J3 » = 24), plan_h (heures de chaque administration depuis le début de la ligne),
   delai.lait.depart / delai.viande.depart = « velage » (+ options.velage), arrondi: "bas", voies / voies_salarie / voie_texte.
   En plus du contrat (demandé au chef, rapport du lot 2) : delai.<sorte>.non_autorise (plancher S-03), kevin_seul, masquee
   (écrits par l'outil ou le filtre du paquet) ; poids_notice_min_kg (règle 9, contrat § 15). */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var H = 3600000;                       // une heure en ms
  var PAS_BAS = 0.05, SEUIL_PAS = 5;     // sous 5 mL : au 0,05 mL (contrat : S6.outils.arrondi)
  var PAS_DEFAUT = 0.5;                  // à partir de 5 mL (réglage sante.v6.arrondi_ml)
  var PAS_POINT = 0.1;                   // volume par point d'injection
  var PLANCHER_NOTICE_0 = 24;            // S-03 : notice 0, au-delà de la notice → au moins 1 j
  var PLANCHER_NON_AUTORISE = {lait: 168, viande: 672};   // S-03 : non autorisé vache laitière 7 j ; boucherie 28 j
  var JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var TYPES_DELAI = ['notice', 'hors_notice', 'ordonnance', 'sans_objet', 'interdit', 'a_completer'];
  var MODES = ['par_poids', 'fixe', 'par_quartier', 'par_onglon', 'texte'];
  var UNITES_INVARIABLES = ['ml', 'l', 'kg', 'g', 'mg', 'ui', 'bolus', 'cc'];
  var ETATS_DONNES = {ok: 1, texte: 1, reserve: 1, a_completer: 1};   // lignes retenues (pas « hors_condition »)
  /* bornes de lecture (au-delà : valeur illisible, jamais un calcul absurde) */
  var NB_MAX = 100, PLAN_MAX_H = 24 * 366, DELAI_MAX_H = 24 * 3660;

  function O() {
    if (!S6.outils || typeof S6.outils.conditions !== 'function') throw new Error('sante6/contrat.js doit être chargé avant sante6/doses.js');
    return S6.outils;
  }

  /* ---------- nombres ---------- */
  function num(v) { return O().num(v); }                                       // nombre fini ou null (« 12,5 » accepté)
  function pos(v) { var x = num(v); return x !== null && x > 0 ? x : null; }    // strictement positif
  function posOuZero(v) { var x = num(v); return x !== null && x >= 0 ? x : null; }
  function entierPos(v) { var x = num(v); return x !== null && x >= 1 && Math.floor(x) === x ? x : null; }
  function nbLisible(v) { var x = entierPos(v); return x !== null && x <= NB_MAX ? x : null; }        // nombre d'administrations
  function heures(v, max) { var x = posOuZero(v); return x !== null && x <= max ? x : null; }       // heures bornées
  function propre(x) { return Math.round(x * 1e6) / 1e6; }                      // enlève le bruit des flottants
  function egal(a, b) { return a !== null && b !== null && Math.abs(a - b) < 1e-9; }
  /* nombre à la française, sans zéro inutile : 17.5 → « 17,5 » ; 1.25 → « 1,25 » ; 70 → « 70 » ; jamais « NaN » */
  function fr(x, maxDec) {
    var n = num(x); if (n === null) return '';
    var d = maxDec === undefined ? 2 : maxDec, f = Math.pow(10, d);
    var s = (Math.round(n * f) / f).toFixed(d);
    if (d > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('.', ',');
  }
  function chaine(v) { return typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : ''; }   // texte affichable
  function liste(v) { return Array.isArray(v) ? v.filter(function (x) { return x !== null && x !== undefined && x !== ''; }) : (v ? [v] : []); }
  function estML(u) { return typeof u === 'string' && O().norm(u) === 'ml'; }
  function uniteDe(u) { return typeof u === 'string' ? u : ''; }
  function unite(u, q) {   // « seringue » → « seringues » au pluriel ; mL, kg, bolus… invariables
    var s = String(u === null || u === undefined ? '' : u);
    if (!(q > 1) || !/^[a-zàâçéèêëîïôûùüÿœ]+$/i.test(s) || /[sx]$/i.test(s) || UNITES_INVARIABLES.indexOf(s.toLowerCase()) >= 0) return s;
    return s + 's';
  }
  function avecUnite(q, u) { var s = unite(u, q); return fr(q) + (s ? ' ' + s : ''); }
  function duree(h) {   // 120 → « 5 j » ; 108 → « 108 h » ; 36 → « 36 h »
    var x = num(h); if (x === null) return '';
    return x % 24 === 0 ? fr(x / 24) + ' j' : fr(x) + ' h';
  }
  function reglage(ctx, cle) {
    var r = ctx && ctx.reglages;
    return r && typeof r === 'object' && Object.prototype.hasOwnProperty.call(r, cle) ? r[cle] : undefined;
  }
  function vrai(v) { return v === true || v === 1 || /^(oui|vrai|true|1)$/i.test(String(v === undefined || v === null ? '' : v).trim()); }

  /* ---------- 1. arrondi d'une dose (mL) ---------- */
  /* même règle que S6.outils.arrondi (au pas à partir de 5 mL, au 0,05 mL en dessous, moitié vers le haut) ; en plus :
     plafond écrit jamais dépassé (on descend au pas inférieur) ; arrondi vers le bas si la ligne le demande.
     null si la valeur n'est pas un nombre positif ou nul. */
  function pasPour(x, pas) { return x < SEUIL_PAS ? PAS_BAS : (pos(pas) || PAS_DEFAUT); }
  /* bas = true (champ de ligne arrondi: "bas", produit à marge étroite, ex. S-12 « jamais plus que la dose ») : vers le bas */
  function arrondir(ml, pas, plafond, bas) {
    var x = num(ml); if (x === null || x < 0) return null;
    var p = pasPour(x, pas), r;
    if (bas === true) { var qb = Math.round(p * 1e6); r = Math.floor(Math.round(x * 1e6) / qb) * qb / 1e6; }
    else r = num(O().arrondi(x, p));
    if (r === null || r < 0) return null;
    var c = posOuZero(plafond);
    if (c !== null && r > c + 1e-9) {
      var q = Math.round(pasPour(c, pas) * 1e6);
      r = Math.floor(Math.round(c * 1e6) / q) * q / 1e6;
    }
    return propre(r);
  }

  /* ---------- 2. points d'injection ---------- */
  /* dose et maximum par point (mL) → {n, ml_par_point, max_ml, volumes, texte} ; sans maximum écrit : n = null (rien d'inventé) */
  function points(doseMl, maxMl) {
    var d = num(doseMl), m = pos(maxMl), vide = {n: null, ml_par_point: null, max_ml: m, volumes: [], texte: ''};
    if (d === null || d <= 0 || m === null) return vide;
    var c = Math.round(d * 100), cm = Math.round(m * 100);                      // centièmes de mL (entiers exacts)
    if (c <= 0 || cm <= 0) return vide;
    var n = Math.floor((c + cm - 1) / cm), v;                                   // n = plafond(dose / max)
    if (n === 1) v = c;                                                         // un seul point : la dose telle quelle
    else {
      v = Math.floor((2 * c + 10 * n) / (20 * n)) * 10;                         // dose / n au 0,1 mL, moitié vers le haut
      if (v > cm) v = Math.floor(cm / 10) * 10;                                 // jamais au-dessus du maximum
      if (v <= 0) return vide;
    }
    var vol = propre(v / 100), volumes = [];
    for (var k = 0; k < n; k++) volumes.push(vol);
    /* mots de Kevin (20/12) : « 4 piqûres de 5 mL » ; le maximum n'est rappelé que si les piqûres sont plus petites que lui */
    var texte = n === 1 ? '1 piqûre' : n + ' piqûres de ' + fr(vol) + ' mL' + (v === cm ? '' : ' (' + fr(m) + ' mL au plus par piqûre)');
    return {n: n, ml_par_point: vol, max_ml: m, volumes: volumes, texte: texte};
  }

  /* ---------- dates (heure locale de l'appareil ; Europe/Paris côté serveur) ---------- */
  function estDate(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
  function lireDate(v) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
    var d;
    if (estDate(v)) d = new Date(v.getTime());
    else if (typeof v === 'number') d = new Date(v);
    else {
      var s = String(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(s);
      if (m) {                                                                  // sans décalage : heure locale
        d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3] || +(m[4] || 0) > 23 || +(m[5] || 0) > 59) return null;   // « 2026-13-45 »
      } else d = new Date(s);
    }
    return isNaN(d.getTime()) ? null : d;
  }
  function deux(n) { return (n < 10 ? '0' : '') + n; }
  /* instant → ISO avec le décalage local : « 2026-12-28T08:00:00+01:00 » */
  function iso(d) {
    if (!d) return null;
    var o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-'; o = Math.abs(o);
    return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()) + 'T' + deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' +
      deux(d.getSeconds()) + s + deux(Math.floor(o / 60)) + ':' + deux(o % 60);
  }
  /* « mar. 29/12 à 8 h » ; l'année est ajoutée si elle n'est pas celle de la date de référence */
  function dateTexte(d, ref) {
    if (!d) return '';
    var s = JOURS[d.getDay()] + ' ' + deux(d.getDate()) + '/' + deux(d.getMonth() + 1);
    if (!ref || ref.getFullYear() !== d.getFullYear()) s += '/' + d.getFullYear();
    return s + ' à ' + d.getHours() + ' h' + (d.getMinutes() ? ' ' + deux(d.getMinutes()) : '');
  }
  /* heure pleine suivante (inchangée si déjà pile) ; jamais avant l'instant donné (heure en double du passage à l'heure d'hiver) */
  function heurePleine(d) {
    if (!d.getMinutes() && !d.getSeconds() && !d.getMilliseconds()) return d;
    var t = new Date(d.getTime()); t.setMinutes(0, 0, 0);
    t = new Date(t.getTime() + H);
    for (var i = 0; i < 3 && t.getTime() <= d.getTime(); i++) t = new Date(t.getTime() + H);
    return t;
  }
  /* instant + délai : le plus tard entre les heures réellement écoulées et la même heure au calendrier (changement d'heure) */
  function ajouterDelai(d, h) {
    var abs = d.getTime() + h * H, j = Math.floor(h / 24), reste = h - j * 24;
    var c = new Date(d.getTime()); c.setDate(c.getDate() + j);
    return new Date(Math.max(abs, c.getTime() + reste * H));
  }
  function finInstant(derniere, h) { return heurePleine(ajouterDelai(derniere, h)); }

  /* ---------- 5. délai retenu d'une ligne (lait ou viande) ---------- */
  /* → {h, type, notice_h, minimum_h, ordonnance_h, texte, cite, depart, ecart} ; h = null si sans objet, interdit ou à compléter
     horsNotice = true : la dose donnée dépasse la notice pour cet animal (dose fixe, poids sous poids_notice_min_kg, règle 9) :
     au moins 1,5 fois la notice (notice 0 → 24 h), quel que soit le type écrit dans le paquet ; notice inconnue → à compléter. */
  function delaiRetenu(d, departDefaut, sorte, horsNotice) {
    var r = {h: null, type: 'a_completer', notice_h: null, minimum_h: null, ordonnance_h: null, texte: '', cite: '',
      depart: departDefaut || 'derniere_administration', ecart: ''};
    if (!d || typeof d !== 'object') { r.ecart = 'aucun délai écrit'; return r; }      // jamais « 0 » par défaut
    r.texte = String(d.texte || ''); r.cite = String(d.cite || '');
    if (d.depart) r.depart = String(d.depart);
    r.type = TYPES_DELAI.indexOf(d.type) >= 0 ? d.type : 'a_completer';
    if (r.type === 'sans_objet' || r.type === 'interdit' || r.type === 'a_completer') {
      if (TYPES_DELAI.indexOf(d.type) < 0) r.ecart = chaine(d.type) ? 'type de délai inconnu : ' + chaine(d.type) : 'type de délai absent';
      return r;
    }
    /* deux départs (défaut P1) : « la plus tardive de X après le vêlage et Y après le traitement ». Illisible → à compléter,
       jamais une date trop courte */
    if (d.et !== undefined && d.et !== null) {
      var et = Array.isArray(d.et) && d.et.length === 2 ? d.et.map(function (e) {
        return e && (e.depart === 'velage' || e.depart === 'derniere_administration') && heures(e.h, DELAI_MAX_H) !== null
          ? {depart: e.depart, h: heures(e.h, DELAI_MAX_H)} : null;
      }) : [];
      if (et.length !== 2 || !et[0] || !et[1] || et[0].depart === et[1].depart) { r.type = 'a_completer'; r.ecart = 'délai à deux départs illisible'; return r; }
      if (horsNotice === true) et.forEach(function (e) { e.h = Math.max(e.h, e.h === 0 ? PLANCHER_NOTICE_0 : Math.ceil(1.5 * e.h / 24 - 1e-9) * 24); });
      r.et = et; r.regle = 'la_plus_tardive';
    }
    var h = heures(d.h, DELAI_MAX_H), notice = heures(d.notice_h, DELAI_MAX_H), mini = heures(d.minimum_h, DELAI_MAX_H), ord = heures(d.ordonnance_h, DELAI_MAX_H);
    if (horsNotice === true && notice === null && r.type === 'notice') notice = h;     // délai de type « notice » : h est la notice
    r.notice_h = notice; r.ordonnance_h = ord;
    if (h === null && notice === null && mini === null && ord === null) { r.type = 'a_completer'; r.ecart = 'délai sans nombre lisible'; return r; }
    /* 1,5 × la notice impossible à calculer : rien d'inventé ; un délai déjà « hors notice » dans le paquet (calculé par l'outil
       avec la règle de la mission) reste tel quel */
    if (horsNotice === true && notice === null && !(r.type === 'hors_notice' && h !== null)) {
      r.type = 'a_completer'; r.ecart = 'dose au-dessus de la notice pour ce poids, délai de la notice absent'; return r;
    }
    // minimum légal recalculé (S-03) : jamais moins que la notice ; hors notice 1,5 × notice au jour supérieur ; notice 0 → 24 h
    var plancher = 0, hn = r.type === 'hors_notice' || horsNotice === true;
    if (notice !== null) plancher = hn ? (notice === 0 ? PLANCHER_NOTICE_0 : Math.ceil(1.5 * notice / 24 - 1e-9) * 24) : notice;
    if (d.non_autorise === true && PLANCHER_NON_AUTORISE[sorte]) plancher = Math.max(plancher, PLANCHER_NON_AUTORISE[sorte]);
    if (mini !== null && mini > plancher) plancher = mini;
    r.minimum_h = plancher;
    var retenu = Math.max(h === null ? 0 : h, plancher, ord === null ? 0 : ord);
    if (horsNotice === true) {
      /* pas un écart du paquet : le paquet donne la notice, la règle 9 l'allonge pour cet animal (sans bruit pour le salarié) */
      if (r.type === 'notice') r.type = 'hors_notice';
      r.hors_notice_poids = true;
      if (r.type === 'hors_notice' && notice !== null)
        r.texte = duree(retenu) + ' (dose au-dessus de la notice pour ce poids : ' + (notice === 0 ? 'notice 0 j, au moins 1 j' : 'au moins 1,5 fois la notice de ' + duree(notice)) + ')';
    } else if (h === null || h < retenu) r.ecart = 'délai du paquet ' + (h === null ? 'absent' : duree(h)) + ' : retenu ' + duree(retenu) + ' (notice, minimum légal ou ordonnance)';
    r.h = retenu;
    if (ord !== null && ord < retenu && !r.cite) r.cite = "L'ordonnance dit " + duree(ord) + ' ; le minimum légal est ' + duree(retenu) + ' : on garde ' + duree(retenu) + '.';
    return r;
  }

  /* ---------- plan des administrations ---------- */
  function nombreAdministrations(l) {
    var a = nbLisible(l.nb_max), b = nbLisible(l.nb);
    return a !== null && (b === null || a >= b) ? a : b;
  }
  /* heures de chaque administration depuis la 1re de la ligne (null = heure pas écrite) ; null si le nombre est inconnu */
  function relatifs(l) {
    var N = nombreAdministrations(l); if (N === null) return null;
    var plan = Array.isArray(l.plan_h) && l.plan_h.length ? l.plan_h : null, iv = heures(l.intervalle_h, PLAN_MAX_H), out = [], k;
    if (iv === 0) iv = null;
    if (plan) {                                                                 // plan écrit : heures depuis le début de la ligne
      var p0 = heures(plan[0], PLAN_MAX_H), prec = -1;
      for (k = 0; k < N; k++) {
        var o = k < plan.length ? heures(plan[k], PLAN_MAX_H) : null;
        if (o !== null && (p0 === null || o < prec)) o = null;                  // plan illisible : heure inconnue
        if (o !== null) prec = o;
        out.push(o === null ? null : o - p0);
      }
      return out;
    }
    for (k = 0; k < N; k++) out.push(k === 0 ? 0 : iv !== null ? k * iv : null);   // rythme régulier, sinon heure pas écrite
    return out;
  }
  /* instant de la 1re administration de la ligne : début du traitement + debut_h (+ 1re heure du plan) ; null si inconnu */
  function debutLigne(l, debut) {
    if (!debut || l.plan_inconnu) return null;
    var d0 = heures(l.debut_h, PLAN_MAX_H), p0 = Array.isArray(l.plan_h) && l.plan_h.length ? heures(l.plan_h[0], PLAN_MAX_H) : 0;
    if (p0 === null || (d0 === null && l.debut_h !== null && l.debut_h !== undefined)) return null;
    d0 = d0 || 0;
    return new Date(debut.getTime() + (d0 + p0) * H);
  }
  /* S6.doses.planifier(lignePrescrite, debutISO) → [{n, prevu}] (prevu = null si l'heure n'est pas écrite) */
  function planifier(l, debutISO) {
    var rel = relatifs(l || {}), d1 = debutLigne(l || {}, lireDate(debutISO));
    if (!rel) return [];
    return rel.map(function (o, i) { return {n: i + 1, prevu: d1 && o !== null ? iso(new Date(d1.getTime() + o * H)) : null}; });
  }

  /* ---------- « Fait » touché trop tôt ----------
     S6.doses.tropTot(ligne, n, faites, quand) → null (on peut noter) | {motif: 'jour'|'double', prevu, texte, encore}
     Même règle au téléphone et au serveur, tirée du seul plan de la carte (ligne.administrations) :
       jour  : la prise n est prévue un autre jour, plus tard (jour du calendrier) ;
       double : la prise d'avant (même ligne) a été notée il y a moins de 2 minutes (DOUBLE_TOUCHER).
     Une prise en retard ou en avance le jour prévu passe sans question, même si celle d'avant, oubliée, vient d'être rattrapée. */
  var DOUBLE_TOUCHER = 2 * 60000;   // garde technique contre le doigt, pas un rythme de traitement
  function tropTot(l, n, faites, quand) {
    var t = lireDate(quand), plan = liste(l && l.administrations); n = Number(n);
    if (!t) return null;
    function prevue(k) { var a = plan.filter(function (x) { return Number(x.n) === k; })[0]; return a ? lireDate(a.prevu) : null; }
    var pv = prevue(n), jourDe = function (d) { return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
    if (pv && jourDe(pv) > jourDe(t)) return {motif: 'jour', prevu: iso(pv), texte: 'Trop tôt : cette prise est prévue ' + dateTexte(pv, t) + '.'};
    var avant = null;
    lireAdmins(faites).forEach(function (a) { if (a.ligne === String(l.ligne) && Number(a.n) !== n && a.t <= t && (!avant || a.t > avant)) avant = a.t; });
    if (!avant) return null;
    var encore = DOUBLE_TOUCHER - (t.getTime() - avant.getTime());   // ms avant de pouvoir noter
    if (encore <= 0) return null;
    return {motif: 'double', prevu: iso(pv), encore: encore, texte: 'Trop tôt : la prise d\'avant vient d\'être notée' + (pv && pv > t ? ', celle-ci est prévue ' + dateTexte(pv, t) : '. Attends 2 minutes pour noter celle-ci') + '.'};
  }

  /* ---------- fins de délai (prescription ou administrations notées) ---------- */
  function retenue(lp) { return !!lp && !!ETATS_DONNES[lp.etat]; }
  /* dernière administration d'une ligne : notée, ou prévue sur le plan (pas encore notée → au plus tôt maintenant)
     → {t, definitive, connue} | {rien: true} (ligne arrêtée sans rien de donné) */
  function derniere(lp, admins, debut, maintenant, arretee) {
    var faites = admins.filter(function (a) { return a.ligne === lp.ligne; }).map(function (a) { return a.t; }).sort(function (a, b) { return a - b; });
    var close = arretee || admins.some(function (a) { return a.ligne === lp.ligne && a.derniere; });
    var der = faites.length ? faites[faites.length - 1] : null, N = nombreAdministrations(lp);
    if (close) return der ? {t: der, definitive: true, connue: true} : {rien: true};
    if (N !== null && faites.length >= N) return {t: der, definitive: true, connue: true};
    var rel = relatifs(lp), d1 = debutLigne(lp, debut);
    if (!rel) return {t: der, definitive: false, connue: false};
    var prev = der;
    for (var k = faites.length; k < N; k++) {
      var t = null;
      if (d1 && rel[k] !== null) t = d1.getTime() + rel[k] * H;
      if (prev && k > 0 && rel[k] !== null && rel[k - 1] !== null) t = Math.max(t === null ? -Infinity : t, prev.getTime() + (rel[k] - rel[k - 1]) * H);
      if (t === null || !isFinite(t)) return {t: der, definitive: false, connue: false};
      if (maintenant && t < maintenant.getTime()) t = maintenant.getTime();      // pas encore faite : au plus tôt maintenant
      prev = new Date(t);
    }
    return {t: prev, definitive: false, connue: true};
  }
  function formuleAppel(p) {
    var f = String((p && p.formule_appel) || '').trim();
    return f ? ' ' + f.charAt(0).toUpperCase() + f.slice(1) + '.' : '';
  }
  /* fin pour « lait » ou « viande » sur toute la carte → Fin | null (sans objet) */
  function finCarte(P, sorte, admins, maintenant) {
    var debut = lireDate(P.debut), ref = lireDate(P.calcule_le) || debut || maintenant, velage = lireDate(P.velage);
    var fins = [], aCompleter = [], nonDatees = [], zero = [], interdit = null, toutesDefinitives = true, arretee = !!(P.arrete || P.arret);
    var attentes = [];   // délais à deux départs dont le vêlage n'est pas encore connu (P1)
    (P.lignes || []).forEach(function (lp) {
      if (!retenue(lp)) return;
      var R = lp.delai && lp.delai[sorte]; if (!R) R = {type: 'a_completer', h: null};
      if (R.type === 'sans_objet') return;
      if (R.type === 'interdit') { if (!interdit) interdit = lp; return; }
      var h = posOuZero(R.h);
      if (R.type === 'a_completer' || h === null || lp.etat === 'a_completer') { aCompleter.push(lp.ligne); return; }
      var der = derniere(lp, admins, debut, maintenant, arretee);
      if (der.rien) return;                                                       // arrêtée avant toute administration
      if (!der.definitive) toutesDefinitives = false;
      if (R.et) {                                                                 // P1 : deux dates, on garde la plus tardive
        var hv = R.et.filter(function (e) { return e.depart === 'velage'; })[0].h;
        var hTr = R.et.filter(function (e) { return e.depart !== 'velage'; })[0].h;
        var a = der.t ? finInstant(der.t, hTr) : null;
        if (velage && der.t && velage >= der.t) {
          var b = finInstant(velage, hv);
          fins.push({lp: lp, R: R, h: a > b ? hTr : hv, t: a > b ? a : b, definitive: der.definitive});
        } else attentes.push({lp: lp, R: R, t: a});
        return;
      }
      if (R.depart === 'velage') {                                                // délai compté depuis le vêlage (tarissement)
        if (velage && (!der.t || velage >= der.t)) fins.push({lp: lp, R: R, h: h, t: finInstant(velage, h), definitive: der.definitive});
        else nonDatees.push({lp: lp, R: R, h: h, apres: 'le vêlage'});
        return;
      }
      if (h === 0) { zero.push(lp); return; }                                     // délai 0 : rien à attendre après le geste
      if (!der.connue) {                                                          // dernière administration pas encore datable
        nonDatees.push({lp: lp, R: R, h: h, apres: 'la dernière administration'});
        if (der.t) fins.push({lp: lp, R: R, h: h, t: finInstant(der.t, h), definitive: false, partielle: true});
        return;
      }
      fins.push({lp: lp, R: R, h: h, t: finInstant(der.t, h), definitive: der.definitive});
    });
    if (interdit) return {h: null, ligne: interdit.ligne, prevue: null, texte: 'jamais', type: 'interdit', cite: '', definitive: true, au_moins: null,
      regle: (interdit.delai[sorte] || {}).texte || ''};
    if (attentes.length) {                                                        // aucune date de fin tant qu'elle n'a pas vêlé
      var plancher = null;
      attentes.concat(fins).forEach(function (f) { if (f.t && (!plancher || f.t > plancher)) plancher = f.t; });
      return {h: null, ligne: attentes[0].lp.ligne, type: aCompleter.length ? 'a_completer' : attentes[0].R.type, prevue: null, au_moins: null,
        attend: 'velage', plancher: iso(plancher), texte: attentes[0].R.texte, cite: attentes[0].R.cite || '', definitive: false};
    }
    if (!fins.length && !aCompleter.length && !nonDatees.length) {
      if (!zero.length) return null;
      return {h: 0, ligne: zero[0].ligne, prevue: null, texte: 'aucun délai', type: (zero[0].delai[sorte] || {}).type || 'notice', cite: '',
        definitive: toutesDefinitives, au_moins: null};
    }
    var max = null;
    fins.forEach(function (f) { if (!max || f.t > max.t) max = f; });
    if (aCompleter.length) return {h: null, ligne: aCompleter[0], prevue: null, type: 'a_completer', cite: '', definitive: false,
      au_moins: max ? iso(max.t) : null, lignes_a_completer: aCompleter,
      texte: '[À COMPLÉTER]' + (max ? ' : au moins jusqu\'au ' + dateTexte(max.t, ref) : '') + '.' + formuleAppel(P)};
    if (nonDatees.length) {
      var nd = nonDatees[0];
      nonDatees.forEach(function (x) { if (x.h > nd.h) nd = x; });
      return {h: nd.h, ligne: nd.lp.ligne, prevue: null, type: nd.R.type, cite: nd.R.cite || '', definitive: false,
        au_moins: max ? iso(max.t) : null, non_datees: nonDatees.map(function (x) { return x.lp.ligne; }),
        texte: (nd.h === 0 ? 'dès ' + nd.apres : duree(nd.h) + ' après ' + nd.apres) + (nd.lp.produit_nom ? ' (' + nd.lp.produit_nom + ')' : '') +
          (max ? ' ; au moins jusqu\'au ' + dateTexte(max.t, ref) : '')};
    }
    return {h: max.h, ligne: max.lp.ligne, prevue: iso(max.t), type: max.R.type, cite: max.R.cite || '',
      definitive: toutesDefinitives, au_moins: null, texte: dateTexte(max.t, ref)};
  }
  function lireAdmins(administrations) {
    return liste(administrations).map(function (a) {
      if (!a || typeof a !== 'object' || a.annule) return null;
      var t = lireDate(a.fait_le !== undefined && a.fait_le !== null ? a.fait_le : a.quand);
      return t && a.ligne !== undefined && a.ligne !== null ? {ligne: String(a.ligne), n: a.n, t: t, derniere: a.derniere === true} : null;
    }).filter(Boolean);
  }
  /* S6.doses.delais(prescription, administrations, maintenant) → {lait: Fin, viande: Fin}
     administrations : [{ligne, n, fait_le (ou quand), annule?, derniere?}] (derniere : la ligne s'arrête là) ;
     prescription.arrete (ou .arret) : tout s'arrête (seules les administrations notées comptent) */
  function delais(P, administrations, maintenant) {
    if (!P || !Array.isArray(P.lignes)) return {lait: null, viande: null};
    var a = lireAdmins(administrations), m = lireDate(maintenant);
    return {lait: finCarte(P, 'lait', a, m), viande: finCarte(P, 'viande', a, m)};
  }

  /* ---------- calcul de la dose d'une ligne ---------- */
  function lireExemple(l) {
    var e = l.exemple, p = null, d = null, dmax = null;
    if (e && typeof e === 'object') {
      p = pos(e.poids_kg);
      if (typeof e.dose_ml === 'number') d = pos(e.dose_ml);
      else if (typeof e.dose === 'number') d = pos(e.dose);
      if (typeof e.dose === 'string') {
        var m = /^\s*(\d+(?:[.,]\d+)?)(?:\s*(?:à|-|–)\s*(\d+(?:[.,]\d+)?))?/.exec(e.dose);
        if (m) { if (d === null) d = pos(m[1]); if (m[2]) dmax = pos(m[2]); }
      }
      if (e.dose_max !== undefined && e.dose_max !== null) dmax = pos(e.dose_max);
    }
    return p !== null && d !== null ? {poids: p, dose: d, dose_max: dmax} : null;
  }
  function plafondLigne(l) {
    var v = l.dose_max_ml !== undefined && l.dose_max_ml !== null ? l.dose_max_ml : (l.dose_max !== undefined && l.dose_max !== null ? l.dose_max : l.plafond_ml);
    return v === null || v === undefined ? null : posOuZero(v);
  }
  function nbUnites(v) {   // quartiers ou onglons : nombre, ou liste (['AVG', 'ARD'])
    if (Array.isArray(v)) return v.length ? v.length : null;
    return entierPos(v);
  }
  /* dose d'une ligne vérifiée → {etat, dose_ml, dose_ml_max, quantite, unite, dose_texte, detail, points, points_max, attend, anomalie, avert, …} */
  function calculerDose(l, poids, pas, opts) {
    var r = {etat: 'ok', dose_ml: null, dose_ml_max: null, quantite: null, unite: uniteDe(l.unite), dose_texte: '', detail: '',
      points: points(null, null), points_max: null, attend: [], anomalie: '', avert: '', par: null, quantite_par_unite: null, nb_unites: null};
    var mode = MODES.indexOf(l.mode) >= 0 ? l.mode : 'texte';
    function texte(anomalie) {
      /* dose_texte de la ligne (ex. « spray sur la plaie », décision de Kevin du 20/12) : montré tel quel, sans chiffre calculé ;
         le texte du PDF reste dans texte_source (« Voir le texte de la carte ») ; en cas d'anomalie, toujours le texte du PDF */
      r.etat = 'texte'; r.anomalie = anomalie || ''; r.dose_texte = !anomalie && chaine(l.dose_texte) ? chaine(l.dose_texte) : chaine(l.texte_source); r.unite = uniteDe(l.unite);
      r.dose_ml = null; r.dose_ml_max = null; r.quantite = null; r.points = points(null, null); r.points_max = null; r.detail = '';
      return r;
    }
    if (mode === 'texte') return texte(MODES.indexOf(l.mode) < 0 && l.mode ? 'mode de dose inconnu : ' + l.mode : '');
    var plaf = plafondLigne(l), maxPt = pos(l.max_par_point_ml);
    if (l.max_par_point_ml !== null && l.max_par_point_ml !== undefined && maxPt === null) return texte('maximum par point illisible');
    if (mode === 'par_poids') {
      var k = pos(l.ml_par_kg), hasMax = l.ml_par_kg_max !== null && l.ml_par_kg_max !== undefined, kmax = hasMax ? pos(l.ml_par_kg_max) : null;
      if (k === null) return texte('dose au kg absente ou illisible');
      if (hasMax && (kmax === null || kmax < k)) return texte('fourchette de dose au kg illisible');
      if (!estML(l.unite)) return texte('dose au poids dans une autre unité que le mL : ' + (uniteDe(l.unite) || '?'));
      // l'exemple du PDF doit être retrouvé à l'identique (règle d'arrondi du contrat, pas le réglage)
      var ex = lireExemple(l), bas = l.arrondi === 'bas';
      if (ex) {
        var exc = arrondir(plaf !== null ? Math.min(k * ex.poids, plaf) : k * ex.poids, PAS_DEFAUT, plaf, bas);
        if (!egal(exc, ex.dose)) return texte('exemple du PDF non retrouvé : ' + fr(k, 4) + ' mL/kg × ' + fr(ex.poids) + ' kg donne ' + fr(exc) + ' mL, le PDF dit ' + fr(ex.dose) + ' mL');
        if (kmax !== null && ex.dose_max !== null) {
          var excM = arrondir(plaf !== null ? Math.min(kmax * ex.poids, plaf) : kmax * ex.poids, PAS_DEFAUT, plaf, bas);
          if (!egal(excM, ex.dose_max)) return texte('exemple du PDF non retrouvé (haut de la fourchette) : ' + fr(excM) + ' mL, le PDF dit ' + fr(ex.dose_max) + ' mL');
        }
      }
      r.unite = 'mL';
      if (poids === null) { r.attend = ['poids']; r.dose_texte = 'poids à saisir'; return r; }
      var exact = k * poids, exactMax = kmax !== null ? kmax * poids : null, brut = exact, brutMax = exactMax;
      if (plaf !== null && exact > plaf) { r.avert = 'plafond écrit atteint : ' + fr(plaf) + ' mL au plus'; exact = plaf; }
      if (plaf !== null && exactMax !== null && exactMax > plaf) exactMax = plaf;
      r.dose_ml = arrondir(exact, pas, plaf, bas);
      if (r.dose_ml === null || !(r.dose_ml > 0)) return texte('dose calculée nulle ou illisible');
      if (exactMax !== null) { r.dose_ml_max = arrondir(exactMax, pas, plaf, bas); if (r.dose_ml_max === r.dose_ml) r.dose_ml_max = null; }
      // fourchette écrite : « de … à … mL », l'appli ne choisit pas à la place de Kevin ; la quantité donnée sera notée
      r.quantite = r.dose_ml_max === null ? r.dose_ml : null;
      r.dose_texte = r.dose_ml_max !== null ? 'de ' + fr(r.dose_ml) + ' à ' + fr(r.dose_ml_max) + ' mL' : fr(r.dose_ml) + ' mL';
      var arrondie = !egal(propre(brut), r.dose_ml) || (brutMax !== null && r.dose_ml_max !== null && !egal(propre(brutMax), r.dose_ml_max));
      r.detail = (kmax !== null ? 'de ' + fr(k, 4) + ' à ' + fr(kmax, 4) : fr(k, 4)) + ' mL/kg × ' + fr(poids, 1) + ' kg' +
        (arrondie ? ' = ' + (brutMax !== null ? fr(brut, 3) + ' à ' + fr(brutMax, 3) : fr(brut, 3)) + ' mL, arrondi' + (bas ? ' vers le bas' : '') + ' : ' + r.dose_texte
          : ' = ' + r.dose_texte) + (r.avert ? ' (' + r.avert + ')' : '');
      r.points = points(r.dose_ml, maxPt);
      if (r.dose_ml_max !== null) r.points_max = points(r.dose_ml_max, maxPt);
      return r;
    }
    var q = pos(l.dose_fixe);
    if (q === null) return texte('dose écrite absente ou illisible');
    if (plaf !== null && q > plaf + 1e-9) return texte('dose écrite au-dessus du plafond écrit');
    if (mode === 'fixe') {
      r.quantite = q; r.dose_ml = estML(l.unite) ? q : null;
      r.dose_texte = avecUnite(q, uniteDe(l.unite));
      r.points = r.dose_ml !== null ? points(r.dose_ml, maxPt) : points(null, null);
      return r;
    }
    // par quartier atteint ou par onglon : la quantité dépend du nombre de quartiers (onglons) donné par l'écran
    var parQ = mode === 'par_quartier', tous = parQ && l.quartiers_tous === true, n = tous ? 4 : nbUnites(parQ ? opts.quartiers : opts.onglons), mot = parQ ? 'quartier' : 'onglon';
    r.par = mot; r.quantite_par_unite = q; r.nb_unites = n;
    if (tous) {                                                                  // tarissement : toujours les 4 quartiers, sans question
      r.quantite = propre(q * 4); if (estML(l.unite)) r.dose_ml = r.quantite;
      r.dose_texte = avecUnite(r.quantite, uniteDe(l.unite)) + ' : ' + fr(q) + ' dans chacun des 4 quartiers';
      return r;
    }
    r.dose_texte = avecUnite(q, uniteDe(l.unite)) + ' par ' + mot + (parQ ? ' atteint' : '');
    if (n !== null) {
      r.quantite = propre(q * n); if (estML(l.unite)) r.dose_ml = r.quantite;
      r.dose_texte += ' (' + n + ' ' + mot + (n > 1 ? 's' : '') + ' : ' + avecUnite(r.quantite, uniteDe(l.unite)) + ')';
    }
    return r;
  }
  /* geste de la ligne (injection, intramammaire, voie_orale) ; voies multiples (« IM ou SC ») : le geste commun, sinon null */
  function gesteDe(vs) {
    var V = (S6.C && S6.C.VOIES) || {};
    if (!vs.length) return null;
    var g = vs.map(function (v) { v = S6.C.codeVoie(v); return Object.prototype.hasOwnProperty.call(V, v) ? V[v] : null; });
    return g.every(function (x) { return x && x === g[0]; }) ? g[0] : null;
  }
  function estVeine(v) { return S6.C.estVeine(v); }   // toutes les écritures : contrat.js
  /* voies de la ligne (« IV ou IM ou SC » → voies: [..]) et voies permises à cette personne : la direction toutes ;
     un salarié celles de voies_salarie (donnée du paquet), sinon toutes, et JAMAIS la veine, quel que soit le paquet
     (« aucune injection en veine par un salarié », Kevin, 20/12), ni une voie inconnue (S6.C.voiesSalarie). Aucune voie ouverte →
     interdite : la ligne est réservée. */
  function voiesDe(l, direction) {
    var toutes = (Array.isArray(l.voies) && l.voies.length ? l.voies : [l.voie]).filter(function (v) { return typeof v === 'string' && v && v !== 'autre'; });
    if (!toutes.length && typeof l.voie === 'string' && l.voie) toutes = [l.voie];
    if (direction) return {toutes: toutes, permises: toutes, interdite: false};
    var sal = S6.C.voiesSalarie(l), ouvertes = sal ? sal.ouvertes : toutes;
    if (sal && sal.toutes.length) toutes = sal.toutes;                         // voies écrites seulement en texte (« IV ou IM »)
    var ecrites = Array.isArray(l.voies_salarie) ? l.voies_salarie.filter(function (v) { return toutes.indexOf(v) >= 0; }) : null;
    /* voies_salarie ne contient que la veine : la donnée reste lisible (voies_permises), mais la ligne est réservée */
    return {toutes: toutes, permises: ouvertes.length || !ecrites ? ouvertes : ecrites, interdite: !!sal && !ouvertes.length};
  }
  function texteReserve(qui, kevinSeul, nonForme, voies) {
    if (voies && voies.interdite) return voies.toutes.some(estVeine) ? 'En veine : pas par un salarié' : voies.toutes.some(function (v) { return !S6.C.voiePermise(v); }) ? 'Voie pas claire sur la carte : appelle Xavier ou Kevin' : 'Voie réservée à Kevin ou Xavier';
    if (kevinSeul) return 'Réservé à Kevin';
    if (nonForme) return 'Geste réservé : salarié formé, Kevin ou Xavier';
    if (qui.indexOf('direction') >= 0 || !qui.length) return 'Réservé à Kevin ou Xavier';
    if (qui.indexOf('veterinaire') >= 0) return 'Geste du vétérinaire';
    return 'Réservé à Kevin ou Xavier';
  }

  /* règle 9 : une dose fixe (mode « fixe ») écrite pour toute vache (« aucune vache n'est plus légère », Kevin, 20/12) dépasse la
     notice chez un animal plus léger que poids_notice_min_kg (dose de la notice au kg × ce poids = la dose fixe). Poids connu
     (règle 3) et strictement sous le minimum → hors notice ; poids inconnu ou au moins égal → délais de la notice. La dose ne
     change jamais. Minimum écrit mais illisible → hors notice par prudence (et une anomalie pour Kevin). → {hors, min, illisible} */
  function horsNoticePoids(l, poids) {
    var brut = l.poids_notice_min_kg, r = {hors: false, min: null, illisible: false};
    if (brut === null || brut === undefined || brut === '' || l.mode !== 'fixe') return r;
    r.min = pos(brut);
    if (r.min === null) { r.illisible = true; r.hors = true; return r; }
    r.hors = poids !== null && poids < r.min;
    return r;
  }

  /* options rendues avec la prescription : le serveur refait le même calcul avec les mêmes options (choix, lignes, début) */
  function copieOptions(opts) {
    var c = {}, ch = {};
    if (opts.choix && typeof opts.choix === 'object') Object.keys(opts.choix).forEach(function (k) { var v = Number(opts.choix[k]); if (v === 1 || v === 2) ch[k] = v; });
    if (Object.keys(ch).length) c.choix = ch;
    if (Array.isArray(opts.lignes)) c.lignes = opts.lignes.map(chaine).filter(Boolean);
    ['debut', 'velage'].forEach(function (k) { var d = lireDate(opts[k]); if (d) c[k] = iso(d); });
    ['quartiers', 'onglons'].forEach(function (k) {
      var v = opts[k];
      if (Array.isArray(v)) { var a = v.map(chaine).filter(Boolean); if (a.length) c[k] = a; }
      else if (nbUnites(v) !== null) c[k] = nbUnites(v);
    });
    /* encyclopédie v7 : ce qui change le choix du produit (le stock, lui, n'est pas recopié) */
    if (Array.isArray(opts.passe)) {
      var passe = opts.passe.filter(function (x) { return x && x.produit; }).map(function (x) { return {produit: String(x.produit), raison: x.raison === 'perime' ? 'perime' : 'pas_trouve'}; });
      if (passe.length) c.passe = passe;
    }
    if (opts.force && typeof opts.force === 'object') {
      var fo = {}; Object.keys(opts.force).forEach(function (k) { var v = chaine(opts.force[k]); if (v) fo[k] = v; });
      if (Object.keys(fo).length) c.force = fo;
    }
    if (Array.isArray(opts.exclues)) { var ex = opts.exclues.map(chaine).filter(Boolean); if (ex.length) c.exclues = ex; }
    return c;
  }

  /* ligne incomplète lue par un salarié : rien de ce qui dit quoi donner, combien, quand, ni les délais (même chose que le filtre du
     paquet ; ici pour un paquet gardé sans filtre). « condition.si » reste : elle décide si la ligne concerne l'animal. */
  function sansTraitement(l) {
    var d = {h: 0, type: 'a_completer', texte: '[À COMPLÉTER]'};
    return {id: l.id, produit: l.produit, produit_nom: l.produit_nom, choix: l.choix, groupe: l.groupe, categorie: l.categorie, condition: {texte: '', si: (l.condition && l.condition.si) || []},
      voie: 'autre', mode: 'texte', unite: l.unite, qui: l.qui, qui_texte: l.qui_texte, kevin_seul: l.kevin_seul, masquee: l.masquee, page_pdf: l.page_pdf, verifie_pdf: l.verifie_pdf, a_completer: true,
      delai: {lait: d, viande: d}};
  }

  /* ---------- S6.doses.prescrire ---------- */
  /* options : {choix: {<produit ou id de ligne du 1er choix impossible, ou groupe>: 2}, lignes: [ids retenus à la main], debut: ISO,
                quartiers: n | ['AVG', …], onglons: n, velage: ISO (délais comptés depuis le vêlage)} */
  /* consignes de la carte ; salarié, carte incomplète : pas de phrase libre (S6.paquet.phrases) */
  function consignesDe(carte, ctx) {
    var u = ctx.utilisateur || {};
    return u.direction === true || u.role === 'kevin' || u.role === 'admin' || !(S6.paquet && S6.paquet.phrases) ? carte.consignes : S6.paquet.phrases(carte, false).consignes;
  }
  /* Carte avec des « besoins » (format 2) : un seul produit par besoin, choisi par S6.choix, même si l'appelant n'a rien choisi.
     options.lignes ne peut qu'enlever des lignes à ce choix, jamais en ajouter. */
  function prescrire(paquet, code, contexte, options) {
    var o = O(), ctx = o.contexteSur(contexte), opts = options && typeof options === 'object' ? options : {};
    var cartes = paquet && paquet.cartes ? paquet.cartes : {}, carte = Object.prototype.hasOwnProperty.call(cartes, code) ? cartes[code] : null;
    if (!carte || opts.brut || !Array.isArray(carte.besoins) || !carte.besoins.length) return calculer(paquet, code, ctx, opts);
    function base(extra) {                                                       // options du calcul des seules lignes choisies
      var b = {}; Object.keys(opts).forEach(function (k) { b[k] = opts[k]; });
      b.brut = true; b.lignes = extra; return b;
    }
    if (!S6.choix || typeof S6.choix.choisir !== 'function') {
      var vide = calculer(paquet, code, ctx, base([]));
      vide.erreur = 'noyau santé incomplet'; vide.complet = false; vide.lignes = []; delete vide.options.lignes;
      return vide;
    }
    var R = S6.choix.choisir(paquet, code, ctx, opts.stock || null, opts), ids = R.lignes;
    if (Array.isArray(opts.lignes) && opts.lignes.length) { var voulues = opts.lignes.map(String); ids = ids.filter(function (id) { return voulues.indexOf(id) >= 0; }); }
    if (Array.isArray(opts.exclues)) ids = ids.filter(function (id) { return opts.exclues.indexOf(id) < 0; });
    /* une liste à la main qui enlève l'antibiotique enlève aussi ce qui l'exige : jamais d'anti-inflammatoire seul */
    R.besoins.forEach(function (rb) {
      var b = carte.besoins.filter(function (x) { return x.id === rb.id; })[0];
      if (!b || !b.exige) return;
      var reste = R.besoins.some(function (x) { return x.id === b.exige && x.lignes.some(function (id) { return ids.indexOf(id) >= 0; }); });
      if (!reste) ids = ids.filter(function (id) { return rb.lignes.indexOf(id) < 0; });
    });
    var c2 = {}, k; for (k in ctx) if (Object.prototype.hasOwnProperty.call(ctx, k)) c2[k] = ctx[k];
    c2.reponses_securite = {}; for (k in ctx.reponses_securite) c2.reponses_securite[k] = ctx.reponses_securite[k];
    c2.etat = {}; for (k in ctx.etat || {}) c2.etat[k] = ctx.etat[k];
    for (k in R.faits) { c2.reponses_securite[k] = R.faits[k]; c2.etat[k.replace(/^etat\./, '')] = R.faits[k]; }
    var P = calculer(paquet, code, c2, base(ids));
    delete P.options.lignes;                                                     // le serveur refait le choix, il ne reprend pas la liste
    P.choix_v7 = R;
    R.a_demander.forEach(function (f) { var m = f === 'animal.poids_kg' ? 'poids' : f; if (P.manque.indexOf(m) < 0) P.manque.push(m); });
    if (R.questions.length) P.complet = false;
    return P;
  }
  function calculer(paquet, code, ctx, opts) {
    var o = O();
    var cartes = paquet && paquet.cartes ? paquet.cartes : {}, carte = Object.prototype.hasOwnProperty.call(cartes, code) ? cartes[code] : null;
    var maintenant = lireDate(ctx.maintenant), debut = lireDate(opts.debut) || maintenant;
    var P = {carte: code, nom: carte ? carte.nom || '' : '', statut_carte: carte ? carte.statut || '' : '', paquet: (paquet && paquet.version) || null,
      animal: o.fait(ctx, 'animal.numero'), categorie: o.fait(ctx, 'animal.categorie'), poids_kg: null, poids_source: null,
      calcule_le: iso(maintenant), debut: iso(debut), velage: iso(lireDate(opts.velage)), complet: false, manque: [], lignes: [],
      consignes: carte ? liste(consignesDe(carte, ctx)).slice() : [], fin: {lait: null, viande: null}, avertissements: [], anomalies: [],
      formule_appel: (paquet && paquet.formule_appel) || '', options: copieOptions(opts)};
    if (!carte) { P.erreur = 'carte inconnue : ' + code; return P; }
    if (!maintenant) P.avertissements.push({type: 'date', texte: 'date du calcul absente : pas de date de fin'});

    // réglages (typés ici : un réglage illisible garde le défaut du contrat)
    var pasR = num(reglage(ctx, 'sante.v6.arrondi_ml')), pas = pasR !== null && pasR >= 0.05 && pasR <= 1 ? pasR : PAS_DEFAUT;
    if (pasR !== null && pas !== pasR) P.avertissements.push({type: 'reglage', texte: 'réglage sante.v6.arrondi_ml hors bornes (' + fr(pasR) + ') : 0,5 mL'});
    var ageMax = pos(reglage(ctx, 'sante.v6.poids_age_max_j')) || 60;
    var visible = vrai(reglage(ctx, 'sante.v6.dose_reservee_visible'));
    var u = ctx.utilisateur || {}, kevin = u.role === 'kevin' || u.role === 'admin', direction = u.direction === true || kevin;
    var forme = u.forme && typeof u.forme === 'object' ? u.forme : {};

    // poids (règle 3)
    var bornes = (S6.C && S6.C.MESURES && S6.C.MESURES.poids_kg) || {min: 20, max: 1200};
    var rs = ctx.reponses_securite || {}, brutPoids = o.fait(ctx, 'animal.poids_kg'), pk = num(brutPoids);
    var repondu = rs['animal.poids_kg'] !== undefined && rs['animal.poids_kg'] !== null;
    var src = repondu && !rs['animal.poids_source'] ? 'estime' : (o.fait(ctx, 'animal.poids_source') || null);
    var pd = repondu ? null : lireDate(o.fait(ctx, 'animal.poids_date')), poids = null, avertPoids = null;
    if (pk !== null && pk >= bornes.min && pk <= bornes.max) {
      if (src === 'horizon' && pd && maintenant && maintenant.getTime() - pd.getTime() > ageMax * 24 * H)
        avertPoids = {type: 'poids', texte: 'poids Horizon du ' + dateTexte(pd, maintenant) + ' : plus de ' + fr(ageMax) + ' jours, à peser ou estimer'};
      else poids = pk;
    } else if (brutPoids !== null) avertPoids = {type: 'poids', texte: 'poids illisible ou hors des bornes (' + bornes.min + ' à ' + bornes.max + ' kg)'};
    P.poids_kg = poids; P.poids_source = poids !== null ? (src || 'inconnue') : null;

    // 2e choix demandé ? (clé = produit ou id de ligne du 1er choix impossible, ou groupe)
    var choix = opts.choix && typeof opts.choix === 'object' ? opts.choix : {};
    var deuxDemande = Object.keys(choix).some(function (k) { return Number(choix[k]) === 2; });
    function veut2(k) { return k !== undefined && k !== null && k !== '' && Object.prototype.hasOwnProperty.call(choix, k) && Number(choix[k]) === 2; }
    var aLaMain = Array.isArray(opts.lignes) && (opts.lignes.length || opts.brut) ? opts.lignes.map(String) : opts.brut ? [] : null;   // brut : liste vide = aucune ligne
    var acat = o.norm(o.fait(ctx, 'animal.categorie') || '');
    var sources = {};

    liste(carte.lignes).forEach(function (l, i) {
      if (!l || typeof l !== 'object') return;
      var inc = !direction && S6.C.ligneIncomplete(l, carte);                    // salarié : ligne à compléter, pas vérifiée, ou carte entière à compléter
      if (inc) l = sansTraitement(l);
      var id = String(l.id || code + '#' + (i + 1)), quiL = liste(l.qui).filter(function (x) { return typeof x === 'string'; });
      var qui = quiL.length ? quiL : liste(carte.qui).filter(function (x) { return typeof x === 'string'; });
      var ch = Number(l.choix) === 2 ? 2 : Number(l.choix) === 1 ? 1 : null;
      var lp = {ligne: id, produit: chaine(l.produit) || null, produit_nom: chaine(l.produit_nom), choix: ch, voie: chaine(l.voie), voie_texte: chaine(l.voie_texte),
        voies: [], voies_permises: [], categorie: chaine(l.categorie) || 'tous', condition: chaine(l.condition && l.condition.texte), etat: 'ok', raison: '',
        attend: [], reserve: false, dose_ml: null, dose_ml_max: null, dose_texte: '', unite: uniteDe(l.unite), quantite: null, par: null,
        quantite_par_unite: null, nb_unites: null, points: points(null, null), points_max: null, administrations: [], rythme_texte: chaine(l.rythme_texte),
        nb: nbLisible(l.nb), nb_max: nbLisible(l.nb_max), intervalle_h: heures(l.intervalle_h, PLAN_MAX_H) || null, duree_j: nbLisible(l.duree_j),
        debut_h: heures(l.debut_h, PLAN_MAX_H), plan_h: Array.isArray(l.plan_h) ? l.plan_h.map(function (x) { return heures(x, PLAN_MAX_H); }) : null, plan_inconnu: false,
        qui: qui, qui_texte: chaine(l.qui_texte), detail: '', texte_source: chaine(l.texte_source), page_pdf: posOuZero(l.page_pdf),
        mode: MODES.indexOf(l.mode) >= 0 ? l.mode : 'texte', delai: null};
      var dl = l.delai && typeof l.delai === 'object' ? l.delai : {}, dep = dl.depart || 'derniere_administration';
      // 9. dose fixe au-dessus de la notice pour un animal léger : délais hors notice, sans alerte (décision de Kevin du 20/12)
      var hn = horsNoticePoids(l, poids);
      if (hn.hors) lp.hors_notice_poids = {poids_kg: poids, poids_notice_min_kg: hn.min};
      lp.delai = {lait: delaiRetenu(dl.lait, dep, 'lait', hn.hors), viande: delaiRetenu(dl.viande, dep, 'viande', hn.hors)};
      P.lignes.push(lp);
      sources[id] = l;

      // 4. la ligne s'applique-t-elle ?
      function hors(raison) { lp.etat = 'hors_condition'; lp.raison = raison; }
      if (aLaMain) { if (aLaMain.indexOf(id) < 0) return hors('non retenue'); }
      else if (ch === 2 && !(l.groupe ? veut2(l.groupe) || veut2(id) : deuxDemande)) return hors('2e choix : seulement si le 1er est impossible');
      else if (ch === 1 && (veut2(l.produit) || veut2(id) || veut2(l.groupe))) return hors('remplacé par le 2e choix');
      var cat = o.norm(chaine(l.categorie) || 'tous');
      if (cat && cat !== 'tous') {
        if (!acat) lp.attend.push('animal.categorie');
        else if (cat !== acat) return hors('pas pour cette catégorie (' + l.categorie + ')');
      }
      var si = (l.condition && Array.isArray(l.condition.si)) ? l.condition.si.filter(function (f) { return f && typeof f === 'object' && f.fait; }) : [];
      var c = o.conditions(ctx, si);
      if (c === false) return hors('condition non remplie : ' + lp.condition);
      if (c === null) si.forEach(function (f) { if (o.condition(ctx, f) === null && lp.attend.indexOf(f.fait) < 0) lp.attend.push(f.fait); });
      if (lp.attend.length) { hors('à demander : ' + lp.attend.join(', ')); lp.attend.forEach(function (f) { if (P.manque.indexOf(f) < 0) P.manque.push(f); }); return; }

      ['lait', 'viande'].forEach(function (s) { if (lp.delai[s].ecart && !l.a_completer) P.anomalies.push({ligne: id, texte: s + ' : ' + lp.delai[s].ecart}); });
      if (hn.illisible) P.anomalies.push({ligne: id, texte: 'poids minimum de la notice illisible : délais hors notice par prudence'});

      // qui le fait ? (salarié formé pour ce geste et cette voie ; Kevin ou Xavier ; vétérinaire seulement ; personne d'écrit : direction)
      var vx = voiesDe(l, direction);
      lp.voies = vx.toutes.slice(); lp.voies_permises = vx.permises.slice();
      if (vx.permises.length === 1) lp.voie = vx.permises[0];
      else if (!direction && vx.permises.length && lp.voie && !S6.C.voiePermise(lp.voie)) lp.voie = 'autre';   // plusieurs voies permises : jamais la veine d'office
      if (!direction && vx.permises.length && vx.permises.length < vx.toutes.length) lp.voie_texte = vx.permises.join(' ou ');
      else if (!lp.voie_texte && vx.toutes.length > 1) lp.voie_texte = vx.toutes.join(' ou ');
      var geste = gesteDe(vx.permises.length ? vx.permises : vx.toutes), nonForme = !direction && qui.indexOf('salarie_forme') >= 0 && !!geste && forme[geste] === false;
      var permis = l.kevin_seul === true ? kevin : !qui.length ? direction
        : direction ? (qui.indexOf('direction') >= 0 || qui.indexOf('salarie_forme') >= 0)
        : (qui.indexOf('salarie_forme') >= 0 && !nonForme && !vx.interdite);
      lp.reserve = !permis || l.masquee === 'reserve';
      var txtReserve = texteReserve(qui, l.kevin_seul === true, nonForme, !direction && qui.indexOf('salarie_forme') >= 0 ? vx : null);

      // la dose
      /* salarié : une ligne pas vérifiée, ou d'une carte à compléter, vaut « à compléter » (comme dans le filtre du paquet) */
      if (l.a_completer || inc) { lp.etat = 'a_completer'; lp.raison = 'à compléter'; lp.dose_texte = '[À COMPLÉTER]'; }
      else if (l.verifie_pdf !== true) { lp.etat = 'texte'; lp.raison = 'ligne non vérifiée sur le PDF'; lp.dose_texte = lp.texte_source; }
      else {
        var r = calculerDose(l, poids, pas, opts);
        ['dose_ml', 'dose_ml_max', 'quantite', 'unite', 'dose_texte', 'detail', 'points', 'points_max', 'par', 'quantite_par_unite', 'nb_unites'].forEach(function (k) { lp[k] = r[k]; });
        lp.etat = r.etat;
        if (r.anomalie) { lp.raison = r.anomalie; P.anomalies.push({ligne: id, texte: r.anomalie}); }
        if (r.avert) P.avertissements.push({type: 'plafond', ligne: id, texte: r.avert});
        r.attend.forEach(function (f) { lp.attend.push(f); if (P.manque.indexOf(f) < 0) P.manque.push(f); });
      }
      if (lp.reserve && (lp.etat === 'ok' || lp.etat === 'texte')) {
        lp.etat = 'reserve'; lp.raison = txtReserve;
        if (!direction && !visible) {   // choix G3 : le salarié voit le produit et « Réservé à … », pas la dose
          lp.dose_ml = null; lp.dose_ml_max = null; lp.quantite = null; lp.points = points(null, null); lp.points_max = null; lp.detail = '';
          lp.dose_texte = txtReserve;
          var ip = lp.attend.indexOf('poids'); if (ip >= 0) lp.attend.splice(ip, 1);
        }
      }
    });
    // un « poids » demandé seulement par des lignes cachées au salarié ne se demande pas ; l'avertissement « poids » (trop vieux,
    // illisible) n'est dit que si une ligne a besoin du poids (une carte à dose fixe reste sans bruit : règle 9)
    if (P.manque.indexOf('poids') >= 0 && !P.lignes.some(function (lp) { return lp.attend.indexOf('poids') >= 0; })) P.manque.splice(P.manque.indexOf('poids'), 1);
    if (avertPoids && P.manque.indexOf('poids') >= 0)                          // même place qu'avant : après « date » et « reglage »
      P.avertissements.splice(P.avertissements.filter(function (a) { return a.type === 'date' || a.type === 'reglage'; }).length, 0, avertPoids);
    P.manque.sort(function (a, b) { return (a === 'poids' ? 0 : 1) - (b === 'poids' ? 0 : 1); });

    // 7. même produit sur plusieurs lignes retenues sans ordre écrit : heures des suivantes non devinées
    var parProduit = {}, ordre = [];
    P.lignes.forEach(function (lp) { if (retenue(lp) && lp.produit) { if (!parProduit[lp.produit]) { parProduit[lp.produit] = []; ordre.push(lp.produit); } parProduit[lp.produit].push(lp); } });
    ordre.forEach(function (p) {
      var ls = parProduit[p];
      if (ls.length < 2 || ls.some(function (x) { return x.debut_h || (x.plan_h && x.plan_h.length); })) return;
      ls.slice(1).forEach(function (x) { x.plan_inconnu = true; });
      P.avertissements.push({type: 'lignes_meme_produit', produit: p, lignes: ls.map(function (x) { return x.ligne; }),
        texte: (ls[0].produit_nom || p) + ' : ' + ls.length + ' lignes sur la carte (' + ls.map(function (x) { return x.condition || x.ligne; }).join(' ; ') +
          '). L\'heure des suivantes se note à chaque « Fait ».'});
    });
    // lignes « au choix » : même condition « A ou B », sans ordre écrit, produits différents → l'écran fait choisir (options.lignes)
    if (!aLaMain) {
      var parCond = {};
      P.lignes.forEach(function (lp) { if (retenue(lp) && lp.choix === null && / ou /.test(lp.condition)) (parCond[lp.condition] = parCond[lp.condition] || []).push(lp); });
      Object.keys(parCond).forEach(function (t) {
        var ls = parCond[t], prods = {};
        ls.forEach(function (x) { prods[x.produit || x.ligne] = 1; });
        if (ls.length > 1 && Object.keys(prods).length > 1) P.avertissements.push({type: 'lignes_a_choisir', lignes: ls.map(function (x) { return x.ligne; }),
          texte: 'Un seul produit : la carte dit « ' + t + ' ».'});
      });
    }

    // plan des administrations (règle 6)
    P.lignes.forEach(function (lp) { if (retenue(lp) && lp.etat !== 'a_completer') lp.administrations = planifier(lp, P.debut); });

    P.complet = P.manque.length === 0 && carte.statut !== 'a_completer' && !P.lignes.some(function (lp) { return retenue(lp) && lp.etat === 'a_completer'; });
    var f = delais(P, [], null);   // à la prescription : le plan seul (le retard ne compte qu'avec les administrations notées)
    P.fin = {lait: f.lait, viande: f.viande};
    return P;
  }

  /* ---------- quantité à sortir du stock (déstockage) ---------- */
  var VOLUME = {ml: 1, cc: 1, cl: 10, l: 1000, litre: 1000}, MASSE = {mg: 0.001, g: 1, gr: 1, kg: 1000};
  var PIECES = ['seringue', 'tube', 'injecteur', 'injection', 'applicateur'];
  function singulier(m) { m = O().norm(m).replace(/[^a-z0-9]/g, ''); return m.length > 3 ? m.replace(/(s|x)$/, '') : m; }
  function famille(u) { return VOLUME[u] ? 'volume' : MASSE[u] ? 'masse' : u ? 'compte' : ''; }
  function facteur(u) { return VOLUME[u] || MASSE[u] || 1; }
  function memeCompte(a, b) { return !!a && !!b && (a === b || (PIECES.indexOf(a) >= 0 && PIECES.indexOf(b) >= 0)); }
  /* S6.doses.quantiteStock(lignePrescrite, produit, extra?) → {quantite, unite, texte} | null (null = pas de décompte inventé)
     quantité d'UNE administration, dans l'unité de stock du produit (conditionnement.unite : « 17,5 mL = 0,07 flacon ») ;
     extra : nombre de quartiers (onglons), ou {unites, quantite, unite} (quantité réellement donnée) ; sinon lignePrescrite.quantite
     (calculée, ou notée par l'écran) ; une ligne à fourchette, en texte ou à compléter sans quantité notée : null. */
  function quantiteStock(lp, produit, extra) {
    if (!lp || typeof lp !== 'object' || !produit || typeof produit !== 'object' || lp.etat === 'hors_condition') return null;
    var ex = extra && typeof extra === 'object' ? extra : {unites: extra};
    var q = pos(ex.quantite), uLigne = q !== null && ex.unite ? ex.unite : lp.unite;
    if (q === null) q = pos(lp.quantite);
    if (q === null && lp.par && (lp.etat === 'ok' || lp.etat === 'reserve')) {
      var n = nbUnites(ex.unites) || entierPos(lp.nb_unites), qu = pos(lp.quantite_par_unite);
      q = n !== null && qu !== null ? qu * n : null;
    }
    if (q === null) return null;
    var c = produit.conditionnement || {}, u = singulier(uLigne), us = singulier(c.unite), uc = singulier(c.unite_contenance), cont = pos(c.contenance);
    var f = famille(u), fs = famille(us), fc = famille(uc), r = null;
    if (f === 'volume' || f === 'masse') {
      if (fs === f) r = q * facteur(u) / facteur(us);
      else if (fs === 'compte' && fc === f && cont !== null) r = q * facteur(u) / (cont * facteur(uc));
    } else if (f === 'compte') {
      if (memeCompte(u, us)) r = q;
      else if (fs === 'compte' && cont !== null && memeCompte(u, uc)) r = q / cont;
    }
    if (r === null || !(r > 0) || !isFinite(r)) return null;
    r = Math.round(r * 1000) / 1000;
    if (!(r > 0)) return null;
    return {quantite: r, unite: String(c.unite || ''), texte: avecUnite(q, uLigne) + ' = ' + fr(r, 3) + ' ' + String(c.unite || '') +
      (fs === 'compte' && cont !== null && c.unite_contenance ? ' de ' + fr(cont) + ' ' + c.unite_contenance : '')};
  }

  S6.doses = {
    prescrire: prescrire, delais: delais, planifier: planifier, tropTot: tropTot, quantiteStock: quantiteStock,
    /* outils exposés pour les écrans et les tests */
    arrondir: arrondir, points: points, delaiRetenu: delaiRetenu, dateTexte: dateTexte, iso: iso, lireDate: lireDate,
    estVeine: estVeine, ajouterDelai: ajouterDelai, finInstant: finInstant, heurePleine: heurePleine, duree: duree, fr: fr,
    PAS: {bas: PAS_BAS, seuil: SEUIL_PAS, defaut: PAS_DEFAUT, point: PAS_POINT}
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
