/* Arvorik v0.6.0 – santé v6 – PAQUET : règles en attente (QK) appliquées, index, filtre par rôle, produit retiré → remplaçant,
   chargement et garde sur le téléphone. JS pur : navigateur, Node (tests) et Apps Script V8.
   Les fonctions pures (preparer, completer, compacter, index, filtrer, remplacant, cles, reglagesDe) sont recopiées dans
   apps-script/Sante6Noyau.gs :
   le serveur filtre et prépare avec le même code que le téléphone. charger / effacer ne servent que dans le navigateur
   (protégées par typeof indexedDB). Voir docs/sante_v6.md § 3 et § 12. Aucune donnée de la ferme ici. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6;
  else if (typeof window !== 'undefined') { window.ARVORIK = window.ARVORIK || {modules: {}}; window.ARVORIK.sante6 = S6; }

  var P = S6.paquet = S6.paquet || {};
  var FORMATS = ['arvorik-sante6-1', 'arvorik-sante6-2'];   // mêmes noms que S6.C.FORMATS_PAQUET

  /* ---------- petits outils (sans dépendre de l'ordre de chargement) ---------- */
  function norm(s) {
    if (S6.outils && S6.outils.norm) return S6.outils.norm(s);
    return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function copie(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  function vrai(v) { return v === true || /^(oui|vrai|true|1|x|yes)$/i.test(String(v === null || v === undefined ? '' : v).trim()); }
  function cachee(o, cle, v) { try { Object.defineProperty(o, cle, {value: v, enumerable: false, configurable: true, writable: true}); } catch (e) { o[cle] = v; } }

  /* Toutes les clés de réglage dont le paquet dépend (QK + variantes des lignes) : le serveur et le téléphone lisent ces clés. */
  P.cles = function (paquet) {
    var vues = {}, out = [];
    function ajoute(c) { if (c && !vues[c]) { vues[c] = 1; out.push(c); } }
    ((paquet && paquet.reglages) || []).forEach(function (r) { ajoute(r.cle); ajoute(r.alias); });
    Object.keys((paquet && paquet.cartes) || {}).forEach(function (code) {
      (paquet.cartes[code].lignes || []).forEach(function (l) { (l.variantes || []).forEach(function (v) { ajoute(v.reglage); }); });
    });
    return out;
  };
  /* Réglages utiles lus par une fonction lire(cle, defaut) (ctx.reglage côté téléphone, reglageApi_ côté serveur). */
  P.reglagesDe = function (paquet, lire) {
    var o = {};
    P.cles(paquet).concat(['sante.v6.dose_reservee_visible']).forEach(function (c) {
      var v = null; try { v = lire(c, ''); } catch (e) { v = null; }
      if (v !== null && v !== undefined && v !== '') o[c] = v;
    });
    return o;
  };

  /* ---------- forme compacte (fichier du Drive, envoi au téléphone) ----------
     Pour tenir sous 600 ko, le fichier n'écrit pas les valeurs par défaut :
     - des cases : id (= sa clé), n (= le numéro de l'id, « A-1.2/04 » → « 4 », « …/S1 » → null), sorties [], cartes [],
       arbres [], cases_cibles [], appel null, urgent false, photo false, photos [] ;
     - des lignes de dose : les chiffres absents (null), variantes [], a_completer false ; dans delai.lait / delai.viande :
       notice_h null, ordonnance_h null, cite '' ; delai.depart 'derniere_administration'.
     completer() les remet (preparer le fait toujours en premier) : tout code qui lit un paquet préparé voit la forme entière du
     contrat. compacter() fait l'inverse (filtrer rend la forme compacte, prête à envoyer). Aucune valeur n'est perdue. */
  var DEFAUTS_CASE = {sorties: [], cartes: [], arbres: [], cases_cibles: [], appel: null, urgent: false, photo: false, photos: []};
  var DEFAUTS_LIGNE = {ml_par_kg: null, ml_par_kg_max: null, dose_fixe: null, dose_max_ml: null, unite: null, max_par_point_ml: null,
    nb: null, nb_max: null, intervalle_h: null, duree_j: null, duree_j_max: null, exemple: null, variantes: [], a_completer: false};
  var DEFAUTS_DELAI = {notice_h: null, ordonnance_h: null, cite: ''};
  function numeroDe(id) { var m = /\/(\d+)$/.exec(String(id)); return m ? String(Number(m[1])) : null; }
  function remettre(o, defauts) {
    Object.keys(defauts).forEach(function (k) { if (o[k] === undefined) { var d = defauts[k]; o[k] = Array.isArray(d) ? [] : d; } });
  }
  function enlever(o, defauts) {
    Object.keys(defauts).forEach(function (k) { var d = defauts[k], v = o[k]; if (Array.isArray(d) ? Array.isArray(v) && !v.length : v === d) delete o[k]; });
  }
  /* chaque ligne de chaque carte (fn(ligne)) */
  function chaqueLigne(paquet, fn) {
    Object.keys((paquet && paquet.cartes) || {}).forEach(function (code) { ((paquet.cartes[code] || {}).lignes || []).forEach(function (l) { if (l && typeof l === 'object') fn(l); }); });
  }
  P.completer = function (paquet) {
    if (!paquet || !paquet.arbres) return paquet;
    Object.keys(paquet.arbres).forEach(function (a) {
      var ar = paquet.arbres[a]; if (!ar || typeof ar !== 'object') return;
      if (!ar.id) ar.id = a;
      var cs = ar.cases || (ar.cases = {});
      Object.keys(cs).forEach(function (id) {
        var c = cs[id]; if (!c || typeof c !== 'object') return;
        if (!c.id) c.id = id;
        if (!('n' in c)) c.n = numeroDe(id);
        remettre(c, DEFAUTS_CASE);
      });
    });
    chaqueLigne(paquet, function (l) {
      remettre(l, DEFAUTS_LIGNE);
      if (l.delai && typeof l.delai === 'object') {
        if (l.delai.depart === undefined) l.delai.depart = 'derniere_administration';
        ['lait', 'viande'].forEach(function (k) { if (l.delai[k] && typeof l.delai[k] === 'object') remettre(l.delai[k], DEFAUTS_DELAI); });
      }
    });
    return paquet;
  };
  P.compacter = function (paquet) {
    if (!paquet) return paquet;
    var p = copie(paquet);
    Object.keys(p.arbres || {}).forEach(function (a) {
      var cs = (p.arbres[a] || {}).cases || {};
      Object.keys(cs).forEach(function (id) {
        var c = cs[id]; if (!c || typeof c !== 'object') return;
        if (c.id === id) delete c.id;
        if ('n' in c && c.n === numeroDe(id)) delete c.n;
        enlever(c, DEFAUTS_CASE);
      });
    });
    chaqueLigne(p, function (l) {
      enlever(l, DEFAUTS_LIGNE);
      if (l.delai && typeof l.delai === 'object') {
        if (l.delai.depart === 'derniere_administration') delete l.delai.depart;
        ['lait', 'viande'].forEach(function (k) { if (l.delai[k] && typeof l.delai[k] === 'object') enlever(l.delai[k], DEFAUTS_DELAI); });
      }
    });
    return p;
  };

  /* ---------- index (construit une fois, non énumérable : JSON.stringify ne le recopie pas) ---------- */
  P.index = function (paquet) {
    if (!paquet) return null;
    if (paquet._index) return paquet._index;
    var ix = {cases: {}, arbreDe: {}, lignes: {}, carteDe: {}, regles: {}, produitsNom: {}};
    Object.keys(paquet.arbres || {}).forEach(function (a) {
      var cs = paquet.arbres[a].cases || {};
      Object.keys(cs).forEach(function (id) { ix.cases[id] = cs[id]; ix.arbreDe[id] = a; });
    });
    Object.keys(paquet.cartes || {}).forEach(function (code) {
      (paquet.cartes[code].lignes || []).forEach(function (l) { ix.lignes[l.id] = l; ix.carteDe[l.id] = code; });
    });
    (paquet.regles || []).forEach(function (r) { ix.regles[r.id] = r; });
    Object.keys(paquet.produits || {}).forEach(function (id) {
      var p = paquet.produits[id];
      [p.nom, p.code].concat(p.noms_horizon || []).forEach(function (n) { var k = norm(n); if (k) ix.produitsNom[k] = id; });
    });
    cachee(paquet, '_index', ix);
    return ix;
  };

  /* cible d'un effet QK : {cible, id} → l'objet à modifier (ou null) */
  function cibleEffet(paquet, ix, e) {
    switch (e.cible) {
      case 'ligne': return ix.lignes[e.id] || null;
      case 'carte': return (paquet.cartes || {})[e.id] || null;
      case 'regle': return ix.regles[e.id] || null;
      case 'case': return ix.cases[e.id] || null;
      case 'produit': return (paquet.produits || {})[e.id] || null;
      default: return null;
    }
  }
  function appliquerChamps(obj, champs) { Object.keys(champs || {}).forEach(function (k) { obj[k] = copie(champs[k]); }); }

  /* Paquet prêt à l'emploi : copie, effets de l'option choisie pour chaque QK (aucun réglage = option en vigueur, dont les
     effets remettent les valeurs d'origine : le résultat ne dépend que des réglages, jamais d'une préparation d'avant),
     puis variantes des lignes ({reglage, valeur, remplace, base}). Ne modifie jamais le paquet reçu. */
  P.preparer = function (paquet, reglages) {
    if (!paquet) return null;
    var p = P.completer(copie(paquet)), r = reglages || {}, ix = P.index(p), trace = {qk: {}, ignores: []}, choisie = {};
    (p.reglages || []).forEach(function (q) {
      var voulu = r[q.cle];
      if ((voulu === undefined || voulu === null || voulu === '') && q.alias) voulu = r[q.alias];
      var code = voulu === undefined || voulu === null || voulu === '' ? q.en_vigueur : String(voulu).trim();
      /* le réglage peut porter le code de l'option ou sa lettre (A, B, C : celle du formulaire de Kevin), casse ignorée */
      var opt = (q.options || []).filter(function (o) { return String(o.code) === code; })[0] ||
        (q.options || []).filter(function (o) { return o.lettre && norm(o.lettre) === norm(code); })[0];
      if (opt) code = String(opt.code);
      if (!opt) { if (code !== q.en_vigueur) trace.ignores.push(q.id + ' : option « ' + code + ' » inconnue, règle en vigueur gardée'); code = q.en_vigueur; opt = (q.options || []).filter(function (o) { return String(o.code) === code; })[0]; }
      trace.qk[q.id] = code;
      if (!opt) return;
      choisie[q.cle] = opt;
      (opt.effets || []).forEach(function (e) {
        var o = cibleEffet(p, ix, e);
        if (!o) { trace.ignores.push(q.id + ' : cible absente ' + e.cible + ' ' + e.id); return; }
        if (o.masquee) return;                       // ligne masquée par le filtre (salarié) : jamais de chiffre remis
        appliquerChamps(o, e.champs);
      });
    });
    Object.keys(p.cartes || {}).forEach(function (code) {
      (p.cartes[code].lignes || []).forEach(function (l) {
        if (l.masquee || !(l.variantes || []).length) return;
        l.variantes.forEach(function (v) { if (v.base) appliquerChamps(l, v.base); });
        l.variantes.forEach(function (v) {
          /* une variante tenue par une règle QK suit l'option retenue (son code ou sa lettre) ; sinon la valeur brute du réglage */
          var o = choisie[v.reglage], brut = String(r[v.reglage] === undefined ? '' : r[v.reglage]);
          var vaut = o ? (String(o.code) === String(v.valeur) || (o.lettre && norm(o.lettre) === norm(v.valeur))) : brut === String(v.valeur);
          if (vaut) appliquerChamps(l, v.remplace);
        });
      });
    });
    cachee(p, '_prepare', trace);
    P.index(p);
    return p;
  };

  /* ---------- filtre par rôle (fait par le serveur ; pur) ----------
     direction : tout. salarié : pas de bloc direction, pas de bandeaux, pas de champs internes ; une ligne réservée (qui sans
     « salarie_forme ») garde le produit et « réservé à … » sans la dose (sauf réglage sante.v6.dose_reservee_visible) ;
     une ligne non vérifiée contre le PDF ou à compléter est servie « à compléter » (jamais de dose non vérifiée). */
  var CHAMPS_INTERNES = {decision: 1, en_attente: 1, fournisseur: 1, conso: 1, note_direction: 1, bandeaux: 1, statut_texte: 1};
  var CHIFFRES_LIGNE = ['ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml', 'exemple'];
  /* encyclopédie v7 : notes, sources et doutes que le salarié ne reçoit pas */
  var INTERNES_V7 = {v7: 1, note_dose: 1, mention: 1, exception_s03: 1, ordonnance_statut: 1, ouverte_par: 1, source_lien: 1, source_lu_le: 1, cas_douteux: 1};
  function nettoyer(o) {
    if (Array.isArray(o)) { o.forEach(nettoyer); return; }
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach(function (k) { if (CHAMPS_INTERNES[k] || INTERNES_V7[k] || /^conso/.test(k)) delete o[k]; else nettoyer(o[k]); });
  }
  /* « Réservé à Kevin ou Xavier. », « Réservé au vétérinaire. »… d'après la liste qui (jamais un nom de vétérinaire) */
  function reserveA(l) {
    var q = l.qui || [], d = q.indexOf('direction') >= 0, v = q.indexOf('veterinaire') >= 0;
    var qui = d ? (l.kevin_seul ? 'Kevin' : 'Kevin ou Xavier') : '';
    var t = d && v ? 'Réservé à ' + qui + ', ou au vétérinaire.' : v ? 'Réservé au vétérinaire.' : 'Réservé à ' + (qui || 'Kevin ou Xavier') + '.';
    if (/avis du v[ée]t[ée]rinaire/i.test(String(l.qui_texte || ''))) t = t.replace(/\.$/, ' (sur avis du vétérinaire).');
    return t;
  }
  /* voies ouvertes au salarié (S6.C.voiesSalarie) : celles de voies_salarie (sinon toutes), jamais la veine ni une voie inconnue */
  function estVeine(v) { return S6.C.estVeine(v); }
  /* ---------- carte incomplète : ni dose, ni rythme, ni délai ----------
     Une carte est incomplète si son statut le dit ou si une de ses lignes est « à compléter » (pour un salarié : ou pas vérifiée).
     Pour un salarié, le statut de la carte vaut pour TOUTES ses lignes, marquées ou non (S6.C.ligneIncomplete).
     P.incomplete(carte, direction) → '' ou la phrase à montrer À LA PLACE du texte brut de la carte (qui mélange toutes les lignes :
     on ne peut pas en garder une partie). Les lignes complètes de la carte gardent leur dose calculée. */
  P.FILTRE = 5;   // à augmenter à CHAQUE changement de P.filtrer : il entre dans la version servie, tous les téléphones redemandent le paquet
  function aBesoins(c) { return !!(c && Array.isArray(c.besoins) && c.besoins.length); }
  /* Carte v7 (avec des besoins) et « complet » : jugée seulement sur les lignes retenues « ids » (défaut A5 : une ligne sans dose
     ne ferme pas toute la carte) ; sans ids : ''. */
  P.incomplete = function (carte, direction, ids) {
    var ls = (carte && carte.lignes) || [];
    if (aBesoins(carte) && carte.statut === 'complet') {
      if (!ids) return '';
      ls = ls.filter(function (l) { return l && ids.indexOf(l.id) >= 0; });
    }
    var inc = ls.filter(function (l) { return l && (direction ? l.a_completer : S6.C.ligneIncomplete(l, carte)); });
    if (!inc.length && !(carte && (carte.statut === 'a_completer' || (!direction && S6.C.carteIncomplete(carte))))) return '';
    var noms = [];
    if (inc.length && inc.length < ls.length) inc.forEach(function (l) { var n = String(l.produit_nom || '').replace(/^\s*\[À COMPLÉTER\]\s*/i, ''); if (n && noms.indexOf(n) < 0 && !P.chiffree(n)) noms.push(n); });
    return 'Carte incomplète : pas de dose' + (noms.length ? ' pour ' + noms.join(', ') : '') + '. Appelle ' + (direction ? '' : 'Xavier ou ') + 'le vétérinaire.';
  };
  /* Une phrase libre d'une carte incomplète peut-elle donner une dose, un rythme ou un délai ? Volontairement large (mieux vaut retirer
     trop) : tout chiffre, tout nombre en lettres (« un » et « une » compris), toute unité, tout mot de rythme, de durée ou de délai. */
  var MOTS_CHIFFRES = ('zero|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|' +
    'septante|huitante|octante|nonante|cents?|milles?|millions?|milliards?|[a-z]*(?:aine|ieme)s?|demie?s?|moities?|tiers|quarts?|doubles?|doubler|triples?|tripler|premiere?s?|seconde?s?|' +
    'ml|cl|dl|cc|cm3|mg|mcg|kg|ui|litres?|millilitres?|centilitres?|decilitres?|grammes?|milligrammes?|kilos?|kilogrammes?|unites?|seringues?|tubes?|injecteurs?|bolus|flacons?|doses?|doser|dosages?|' +
    'comprimes?|sachets?|ampoules?|injections?|piqures?|cachets?|pilules?|gouttes?|cuilleres?|cuillerees?|pots?|bouteilles?|poches?|implants?|oblets?|pulverisations?|gelules?|bouffees?|pressions?|volumes?|verres?|' +
    'fois|quotidien[a-z]*|journalier[a-z]*|hebdomadaire[a-z]*|mensuel[a-z]*|matins?|midis?|soirs?|nuits?|pendant|durant|renouvel[a-z]*|repet[a-z]*|redonner|reinjecter|recommencer|poursuivre|prolonger|chaque|' +
    'jours?|journees?|semaines?|mois|ans?|annees?|heures?|minutes?|lendemain|demain|surlendemain|traites?|laits?|laitiers?|laitieres?|viandes?|abattoirs?|abattages?|abattre|abattue?s?|delais?|attentes?|attendre|' +
    /* mots de l'autre filtre (ancienne base, bloc MASQUE de modules/sante.js) : tests/sante1_regle_forte_test.js vérifie que les deux en refusent autant */
    'quelques|plusieurs|quintuples?|mesures?|posologies?|capsules?|sprays?|microgrammes?|durees?|refaire|tous les|toutes les|inject[a-z]*|perfus[a-z]*|intramusculaires?|sous[- ]cutane[a-z]*|im|sc|i\\.m|s\\.c|i\\.v').split('|');
  var CHIFFREE = new RegExp('(^|[^a-z])(' + MOTS_CHIFFRES.join('|') + ')(?![a-z])|[0-9%\\u00b5\\u03bc\\u2030\\u00bc-\\u00be\\u00b2\\u00b3]|tou(?:te)?s les ');
  P.chiffree = function (t) {
    t = String(t || '').replace(/œ/g, 'oe').toLowerCase();
    if (/[\u00bc-\u00be\u2150-\u215e\u2160-\u2188\u2460-\u24ff]/.test(t)) return true;                  // ½, ⅓, Ⅳ, ②
    return CHIFFREE.test(t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  };
  /* consignes, interdits et autres textes libres d'une carte incomplète : sans les phrases chiffrées. D'une phrase d'interdit, le début sans
     chiffre est gardé (« … interdit chez la vache pleine (…) » → sans la parenthèse) : on ne tait pas un interdit qu'on peut dire. */
  P.sansChiffres = function (t) {
    return String(t || '').replace(/;|\n|\.\s/g, '$&\u0001').split('\u0001').map(function (x) {
      var non = /interdit|jamais|ne (pas|plus) /i;
      if (!P.chiffree(x) && (!estVeine(x) || non.test(x))) return x;            // « en veine lente » : retirée ; « jamais en veine » : gardée
      var debut = x.replace(/\s*[:(][\s\S]*$/, '');
      return debut !== x && non.test(debut) && !P.chiffree(debut) ? debut + ' ; ' : '';
    }).join('').replace(/[\s;]+$/, '');
  };
  /* phrases libres d'une carte, telles que la personne les lit → {consignes, interdits, retirees}
     Direction : la règle de P.sansChiffres sur une carte incomplète. Salarié, carte incomplète : AUCUNE phrase libre, car elle peut parler de
     la ligne à compléter. Seule exception : s'il reste une ligne complète à faire, ses interdictions (« interdit… », « jamais… », « ne pas… »),
     sans leur partie chiffrée : taire un interdit pendant qu'on montre une dose serait pire. */
  P.phrases = function (carte, direction, ids) {
    var c = carte || {}, cons = c.consignes || [], brut = String((c.texte || {}).interdits || ''), inc = P.incomplete(c, direction, ids), r = {consignes: cons, interdits: brut, retirees: false};
    if (!inc) return r;
    r.interdits = P.sansChiffres(brut);
    if (direction) r.consignes = cons.map(P.sansChiffres).filter(Boolean);
    else {
      var reste = (c.lignes || []).some(function (l) { return l && !S6.C.ligneIncomplete(l, c); });
      r.consignes = [];
      var non = /interdit|jamais|ne (pas|plus) /i;
      r.interdits = !reste ? '' : r.interdits.replace(/;|\n|\.\s/g, '$&\u0001').split('\u0001').map(function (x) {
        var debut = x.replace(/\s*[:(][\s\S]*$/, '');                             // ce qui suit « ( » ou « : » n'est jamais gardé, chiffré ou non
        return non.test(debut) ? debut : non.test(x) ? x.replace(/\s*\([\s\S]*$/, '') : '';
      }).map(function (x) { return x.replace(/[\s;.]+$/, '').trim(); }).filter(Boolean).join(' ; ');
    }
    r.retirees = !!c.phrases_retirees || r.interdits !== brut || r.consignes.join() !== cons.join();
    return r;
  };
  /* tous les textes libres d'un objet (détail, citation, ce qui manque…), sauf les champs « garde » */
  function sansChiffresPartout(o, garde) {
    Object.keys(o || {}).forEach(function (k) {
      if (garde[k] || o[k] === null) return;
      if (typeof o[k] === 'string') o[k] = P.sansChiffres(o[k]); else if (typeof o[k] === 'object') sansChiffresPartout(o[k], k === 'lait' || k === 'viande' || k === 'delai' ? GARDE_DELAI : GARDE_DEDANS);
    });
  }
  function champs(l) { var o = {}; l.split(' ').forEach(function (k) { o[k] = 1; }); return o; }
  var GARDE_LIGNE = champs('id produit produit_nom choix groupe condition categorie voie voie_texte voies voies_salarie mode unite qui qui_texte qui_pdf masquee arrondi rythme_texte dose_texte texte_source exemple variantes plan_h'),
    GARDE_DELAI = champs('texte type depart'), GARDE_DEDANS = champs('date'),
    /* ligne incomplète : ce qui reste (le reste des textes est vidé) */
    GARDE_MASQUEE = champs('id produit produit_nom choix groupe categorie voie mode unite qui qui_texte qui_pdf masquee texte_source condition delai'),
    GARDE_INCOMPLETE = champs('code nom appareil statut qui qui_texte qui_pdf ordonnance texte lignes consignes controles photos');
  function viderTextes(o, garde) {
    Object.keys(o || {}).forEach(function (k) { var v = o[k]; if (!garde[k] && v !== null) { if (typeof v === 'string') o[k] = ''; else if (Array.isArray(v)) o[k] = []; else if (typeof v === 'object') delete o[k]; } });
  }
  function masquer(l, raison, appel) {
    CHIFFRES_LIGNE.forEach(function (k) { l[k] = null; });
    if (l.dose_texte) l.dose_texte = '';
    l.variantes = [];
    l.masquee = raison;
    if (raison === 'reserve') {
      l.mode = 'texte';
      l.texte_source = reserveA(l);
    } else {
      l.a_completer = true; l.mode = 'texte';
      ['nb', 'nb_max', 'intervalle_h', 'duree_j', 'duree_j_max', 'debut_h', 'plan_h', 'poids_notice_min_kg'].forEach(function (k) { if (l[k] !== undefined) l[k] = null; });
      /* « sans objet » veut dire « aucun délai » : pas affirmé non plus */
      ['lait', 'viande'].forEach(function (k) { if (l.delai && l.delai[k]) l.delai[k] = {h: 0, type: 'a_completer', notice_h: null, minimum_h: null, ordonnance_h: null, texte: '[À COMPLÉTER]', cite: ''}; });
      /* la condition dit quand donner le produit : son texte n'est pas servi ; « si » reste (elle décide si la ligne concerne l'animal) */
      l.condition = {texte: '', si: (l.condition && l.condition.si) || []};
      l.voie = 'autre'; delete l.voies; delete l.voies_salarie; delete l.voie_texte;
      viderTextes(l, GARDE_MASQUEE);
      l.texte_source = '[À COMPLÉTER] : ' + (appel || '');
    }
  }
  P.filtrer = function (paquet, role, reglages) {
    if (!paquet) return null;
    var p = P.preparer(paquet, reglages);
    if (role === 'direction' || role === 'kevin') return P.compacter(p);
    var r = reglages || {}, voirReserve = vrai(r['sante.v6.dose_reservee_visible']);
    delete p.direction;
    nettoyer(p);
    var appel = p.formule_appel || '';
    Object.keys(p.cartes || {}).forEach(function (code) {
      var c = p.cartes[code], reserveMasquee = false;
      (c.lignes || []).forEach(function (l) {
        /* voie en veine fermée au salarié (« IV ou IM ou SC » → « IM ou SC ») : décision de Kevin du 20/12, même si le paquet
           oublie voies_salarie ou y laisse la veine ; aucune autre voie → geste réservé */
        var vs = S6.C.voiesSalarie(l), ouvertes = vs && vs.ouvertes, fermee = !!vs && !ouvertes.length;
        if (ouvertes && ouvertes.length && (Array.isArray(l.voies_salarie) || ouvertes.length < vs.toutes.length || [l.voie, l.voie_texte].concat(l.voies || []).some(estVeine))) {
          l.voies = ouvertes; l.voies_salarie = ouvertes.slice(); l.voie = ouvertes.length === 1 ? ouvertes[0] : 'autre';
          l.voie_texte = ouvertes.join(' ou ') + ' (jamais en veine)';
        }
        if (S6.C.ligneIncomplete(l, c)) { masquer(l, 'non_verifiee', appel); return; }
        var qui = l.qui || [];
        if ((qui.indexOf('salarie_forme') < 0 || fermee) && !voirReserve) { masquer(l, 'reserve'); reserveMasquee = true; }
      });
      /* carte incomplète : son texte brut (dose, rythme, délais) n'est pas servi, qu'elle ait ou non un geste réservé */
      var inc = P.incomplete(c, false);
      if (inc) {
        if (c.texte) Object.keys(c.texte).forEach(function (k) { if (k !== 'interdits' && c.texte[k]) c.texte[k] = inc; });
        /* phrases libres : P.phrases ; « phrases_retirees » : l'écran dit qu'il en manque */
        var ph = P.phrases(c, false);
        if (c.texte) c.texte.interdits = ph.interdits;
        c.consignes = ph.consignes;
        if (ph.retirees) c.phrases_retirees = true;
        viderTextes(c, GARDE_INCOMPLETE);
        if (S6.C.carteIncomplete(c)) (c.controles || []).forEach(function (x) { if (x && x.texte) x.texte = ''; });
        (c.lignes || []).forEach(function (l) { if (l.masquee !== 'non_verifiee') sansChiffresPartout(l, GARDE_LIGNE); });
        return;
      }
      /* le texte de la carte cite aussi la dose des gestes réservés : remplacé pour le salarié (choix G3) */
      /* carte v7 : le texte ne porte pas de dose (« Voir la ligne du produit choisi ») et il dit quand appeler : gardé */
      if (reserveMasquee && c.texte && !(aBesoins(c) && String(c.texte.dose_et_consigne || '').indexOf('Voir la ligne du produit choisi') >= 0)) c.texte.dose_et_consigne = 'Gestes réservés (Kevin ou Xavier, ou le vétérinaire) : la dose n\'est pas affichée ici.';
    });
    /* règles en attente : le salarié garde ce qu'il faut pour préparer (codes et effets), pas les textes de la direction */
    /* effets sur une ligne masquée ou une carte incomplète : pas servis (ils portent la dose ou le texte) ; ils sont déjà appliqués, et un
       réglage changé refait servir le paquet */
    var ix2 = P.index(p), servi = function (e) {
      return e.cible === 'ligne' ? !(ix2.lignes[e.id] || {}).masquee : e.cible === 'carte' ? !P.incomplete((p.cartes || {})[e.id], false) : true;
    };
    p.reglages = (p.reglages || []).map(function (q) {
      var x = {id: q.id, cle: q.cle, en_vigueur: q.en_vigueur, options: (q.options || []).map(function (o) { var y = {code: o.code, effets: (o.effets || []).filter(servi)}; if (o.lettre) y.lettre = o.lettre; return y; })};
      if (q.alias) x.alias = q.alias;
      return x;
    });
    /* forme compacte (cases sans leurs valeurs par défaut) : c'est ce que le serveur envoie ; le téléphone la repasse par
       preparer (S6.paquet.charger), qui remet la forme entière */
    return P.compacter(p);
  };

  /* ---------- produit retiré → remplaçant ----------
     texte : id (« P-087 »), nom, code ou nom Horizon. Rend {retire, par, texte} pour un produit retiré, null sinon. */
  P.remplacant = function (paquet, texte) {
    if (!paquet || !paquet.produits) return null;
    var q = norm(texte); if (!q) return null;
    var prods = paquet.produits, trouve = null;
    if (prods[String(texte).trim().toUpperCase()]) trouve = prods[String(texte).trim().toUpperCase()];
    if (!trouve) { var ix = P.index(paquet); if (ix.produitsNom[q]) trouve = prods[ix.produitsNom[q]]; }
    if (!trouve) {
      /* nom partiel, du plus sûr au moins sûr : nom entier (sans ce qui est entre parenthèses) contenu dans le texte, puis texte
         qui commence un nom (4 lettres au moins), puis premier mot du nom (5 lettres au moins) ; à égalité, le nom le plus long */
      var meilleur = 0;
      Object.keys(prods).forEach(function (id) {
        var p = prods[id];
        [p.nom, String(p.nom || '').replace(/\(.*?\)/g, ''), p.code].concat(p.noms_horizon || []).forEach(function (n) {
          var k = norm(n); if (k.length < 4) return;
          var mot = k.split(' ')[0], score = 0;
          if ((' ' + q + ' ').indexOf(' ' + k + ' ') >= 0 || q.indexOf(k) >= 0) score = 3000 + k.length;
          else if (q.length >= 4 && k.indexOf(q) === 0) score = 2000 + k.length;
          else if (mot.length >= 5 && (' ' + q + ' ').indexOf(' ' + mot + ' ') >= 0) score = 1000 + k.length;
          if (score > meilleur) { meilleur = score; trouve = p; }
        });
      });
    }
    if (!trouve || trouve.statut !== 'retire') return null;
    var par = trouve.remplace_par ? prods[trouve.remplace_par] || null : null, t;
    if (par && par.statut === 'retire') {
      t = trouve.nom + ' est retiré. Remplaçant écrit : ' + par.nom + ', lui-même retiré : à confirmer par Kevin.';
    } else if (par && (trouve.remplace_par_liste || []).length > 1) {
      t = trouve.nom + ' est retiré. À la place : ' + trouve.remplace_par_liste.map(function (id) { return prods[id] ? prods[id].nom : id; }).join(' ou ') + '.';
    } else if (par) {
      t = trouve.nom + ' est retiré. À la place : ' + par.nom + '.';
    } else {
      t = trouve.nom + ' est retiré. ' + (trouve.remplace_texte ? 'À la place : ' + trouve.remplace_texte + '.' : 'Pas de remplaçant écrit : ' + (paquet.formule_appel || 'appeler Kevin ou Xavier') + '.');
    }
    if (trouve.remplace_a_confirmer && t.indexOf('à confirmer') < 0) t += ' (à confirmer par Kevin)';
    return {retire: trouve, par: par, texte: t};
  };

  /* ---------- téléphone : IndexedDB « arvorik_sante6 › paquet » {prenom, version, role, recu, paquet} ---------- */
  var BASE = 'arvorik_sante6', MAGASIN = 'paquet';
  function idb() {
    return new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined' || !indexedDB) return rej(new Error('IndexedDB absent'));
      var r = indexedDB.open(BASE, 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(MAGASIN)) r.result.createObjectStore(MAGASIN); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbFaire(mode, fn) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(MAGASIN, mode), req = fn(t.objectStore(MAGASIN)), out;
        if (req) req.onsuccess = function () { out = req.result; };
        t.oncomplete = function () { db.close(); res(out); };
        t.onerror = t.onabort = function () { db.close(); rej(t.error); };
      });
    });
  }
  P.lireStocke = function (prenom) {
    return idbFaire('readonly', function (s) { return s.get(String(prenom || '')); }).catch(function () { return null; });
  };
  function ecrireStocke(entree) {
    /* une seule entrée : celle de la personne connectée (les autres prénoms sont effacés) */
    return idbFaire('readwrite', function (s) { s.clear(); return s.put(entree, entree.prenom); }).catch(function () { return null; });
  }
  P.courant = null;
  P.effacer = function () {
    P.courant = null; P._entree = null; P._prenom = null;
    return new Promise(function (res) {
      if (typeof indexedDB === 'undefined' || !indexedDB) return res(false);
      try { var r = indexedDB.deleteDatabase(BASE); r.onsuccess = r.onerror = r.onblocked = function () { res(true); }; } catch (e) { res(false); }
    });
  };
  function valide(paquet) { return !!(paquet && FORMATS.indexOf(paquet.format) >= 0 && paquet.arbres && paquet.cartes); }

  /* charger(ctx, opts) → Promise<paquet préparé | null>.
     Paquet déjà gardé : rendu tout de suite (hors réseau, en moins de 0,2 s), puis la version est vérifiée en fond
     (sante.v6_paquet {version} → {inchange} ou le nouveau paquet ; opts.nouveau(paquet) est appelé s'il change).
     Rien de gardé : attend le serveur ; sans réseau → null (écran « il faut du réseau une première fois »). */
  P.charger = function (ctx, opts) {
    opts = opts || {};
    var u = (ctx && ctx.utilisateur) || {}, prenom = String(u.prenom || '');
    var lire = function (c, d) { return ctx && typeof ctx.reglage === 'function' ? ctx.reglage(c, d) : d; };
    function finir(entree) {
      if (!entree || !valide(entree.paquet)) return null;
      var pr = P.preparer(entree.paquet, P.reglagesDe(entree.paquet, lire));
      cachee(pr, '_recu', {version: entree.version, role: entree.role, recu: entree.recu});
      P.courant = pr; P._entree = entree; P._prenom = prenom;
      return pr;
    }
    function demander(stocke) {
      if (!ctx || typeof ctx.api !== 'function') return Promise.resolve(stocke ? finir(stocke) : null);
      return Promise.resolve().then(function () { return ctx.api('sante.v6_paquet', {version: stocke ? stocke.version : ''}); })
        .then(function (rep) {
          if (rep && rep.inchange && stocke) return {pr: finir(stocke), change: false};
          if (rep && valide(rep.paquet)) {
            /* paquet_version : la version servie (le socle remplace « version » par celle de l'API dans chaque réponse) ; sans elle,
               le paquet serait retéléchargé à chaque ouverture */
            var entree = {prenom: prenom, version: String(rep.paquet_version || (rep.paquet && rep.paquet.version) || rep.version || ''), role: rep.role || 'salarie', recu: new Date().toISOString(), paquet: rep.paquet};
            return ecrireStocke(entree).then(function () { return {pr: finir(entree), change: true}; });
          }
          return {pr: stocke ? finir(stocke) : null, change: false};
        }, function () { return {pr: stocke ? finir(stocke) : null, change: false}; });
    }
    /* déjà en mémoire pour cette personne : rendu tout de suite (réglages relus), vérification de la version en fond */
    if (P._entree && !opts.frais && P._prenom === prenom) {
      var pr0 = finir(P._entree);
      if (!opts.sansVerifier) demander(P._entree).then(function (x) { if (x && x.change && typeof opts.nouveau === 'function') opts.nouveau(x.pr); }).catch(function () {});
      return Promise.resolve(pr0);
    }
    return P.lireStocke(prenom).then(function (stocke) {
      if (stocke && stocke.prenom !== prenom) stocke = null;
      if (stocke && valide(stocke.paquet) && !opts.frais) {
        var pr = finir(stocke);
        demander(stocke).then(function (x) { if (x && x.change && typeof opts.nouveau === 'function') opts.nouveau(x.pr); }).catch(function () {});
        return pr;
      }
      return demander(stocke).then(function (x) { return x ? x.pr : null; });
    });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
