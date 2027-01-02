/* Arvorik v0.6.0 – santé v6 – MOTEUR D'ARBRE (lot 1). JS pur : navigateur, Node (tests) et Apps Script V8.
   Joue un arbre A (diagnostic d'un animal) ou une fiche T (troupeau, lot, routine) case par case, sans aucun appel serveur.
   Contrat : docs/sante_v6.md § 5 (PLAN § D.4). Aucune donnée de la ferme ici : les arbres viennent du paquet santé v6.

   Fonctions (noms du contrat) :
     demarrer(paquet, {arbre, animal, mode: 'A'|'T', alerte?, maintenant?, prerempli?, id?, utilisateur?, reglages?}) → Session
     courant(paquet, session, contexte?) → {arbre, case, propose, peutRevenir, profondeur, + options, fin, indice, rang, mesures}
     repondre(paquet, session, {r, src?, v?, t?}) → session      r = libellé de la sortie ('' = « Continuer »)
     choisir(paquet, session, cible, {src?, t?}?) → session        cible = id de case ou d'arbre proposé par la case
     revenir(paquet, session, {t?}?) → session                    case précédente ; rien n'est effacé (étape « annule »)
     sauter(paquet, session, vers, {src, r?, dit?, t?}) → session   passer à une case sans répondre (ne sait pas, pause, vocal)
     fin(paquet, session) → null | {type: 'carte'|'fin'|'appel'|'renvoi_T', cartes, case, appel, suite, + arbres, feuilles}
     aller(paquet, session, vers, {dit, t}) · couchee(paquet, session, {animal, …}) · faits(paquet, session)   (25/12)
     verifier(paquet) → [erreurs]                                 intégrité : cibles, impasses, cases atteignables, boucles
     recalculer(paquet, session) → session                        refait l'état à partir de la trace (retour arrière, reprise)
   La session est modifiée sur place ET rendue. Elle est sérialisable en JSON (c'est aussi le brouillon de reprise).

   Règles du moteur (écrites ici pour qu'elles ne bougent pas) :
   1. Entrée : un diagnostic individuel (mode A) commence TOUJOURS par l'arbre d'entrée S6.C.ARBRE_ENTREE (A-0) : urgence
      d'abord, puis « plusieurs animaux ? », puis « quel animal ? » (ordre de la mission, porté par l'arbre lui-même).
      Une fiche T (mode T) commence à sa case de départ.
   2. Options d'une case : les sorties (réponses d'une question, ou suites sans question), les renvois (arbres, cases cibles),
      et la suite écrite dans le texte d'un renvoi (« Et chaque animal malade : case 5 ») quand elle n'est pas déjà une flèche.
      Une sortie vers un arbre entier mène à sa case de départ, SAUF si une suite de cet arbre est en attente (« puis T-11a » :
      on reprend T-11a là où on l'avait laissé).
   3. Mode A : une cible qui est une fiche T ne s'ouvre pas dans le diagnostic de l'animal : fin().type = 'renvoi_T' (la fiche
      s'ouvre à part) et la session de l'animal est gardée (« Et chaque animal malade : case 5 »).
   4. Une case à plusieurs suites sans question (« Soigner le malade selon la carte » → carte ; et → suite) : une suite qui est
      une feuille (carte sans suite, ou renvoi vers une fiche T en mode A) est montrée SUR la case (fin().cartes, fin().arbres) ;
      « Continuer » suit l'autre. S'il reste plusieurs suites qui avancent, la première proposée est le renvoi (« renvois
      d'abord ») ; celles qu'on ne prend pas sont mises en attente (session.reprises) : aucune n'est perdue. Au bout d'une
      branche, « Continuer » reprend la dernière suite en attente.
   5. Trace : une étape par case passée {case, r, src, v, t, vers, …} ; un retour arrière marque l'étape « annule » et l'état est
      recalculé depuis la trace (retour exact). « src » : salarie, horizon_confirme, horizon_corrige, mesure, auto, robot.
   6. Le robot répond (décision de Kevin du 20/12, choix G1) : si la donnée qui répond à la question a moins de 24 h (Horizon,
      ou mesure prise dans ce diagnostic) et que le réglage sante.v6.prerempli le permet (« sauter » : toutes ; « calendrier » :
      seulement jours de lait, lactation, gestation, âge ; « confirmer » : aucune), la case est passée toute seule et notée dans
      la trace (src « robot », valeur, heure de la donnée, phrase « dit »). Donnée plus vieille ou absente : la question est
      posée. Après un retour arrière, la case sautée est montrée (elle n'est pas resautée tant qu'on ne repart pas en avant).
   7. Le moteur ne lit aucun réglage lui-même : le mode « prerempli » est donné à demarrer (sinon S6.C.REGLAGES).
  10. Règle selon la personne (entrée « usage: regle » du pré-remplissage, S6.horizon.regle ; ex. Mastigram+ : seulement Xavier,
      décision de Kevin du 20/12) : demarrer reçoit {utilisateur: {prenom}, reglages} ; la session garde le prénom (personne) et la
      valeur des réglages lus par ces entrées (regles). Une personne hors de la liste ne voit jamais la question : elle est répondue
      d'office (trace src « regle », phrase « dit », réglage), quel que soit le mode « prerempli » ; après un retour arrière la case
      ne propose que cette réponse et repondre() refuse l'autre. Dans la liste, ou personne inconnue : la question est posée.
   8. Heure : donnée par l'appelant (maintenant, t). Sans heure donnée, l'heure de l'appareil sert seulement à dater la trace.
   9. Les mesures (températures…) sont notées dans session.mesures ; une valeur hors des bornes de saisie (S6.C.MESURES) est
      refusée ; une mesure attendue mais absente est notée dans l'étape (« mesures_manquantes ») : l'écran les demande. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var M = S6.moteur = {};
  function C() { return S6.C || {}; }
  function O() { return S6.outils || {}; }
  function entree() { return C().ARBRE_ENTREE || 'A-0'; }
  function SRC(k, d) { var s = C().SRC || {}; return s[k] || d; }

  /* ---------- petits outils ---------- */
  function liste(x) { return Array.isArray(x) ? x : []; }
  function norm(s) {
    if (O().norm) return O().norm(s);
    return String(s === null || s === undefined ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function pad2(n) { n = String(Number(n)); return n.length < 2 ? '0' + n : n; }
  function horloge(t) {
    if (t instanceof Date) return isFinite(t.getTime()) ? t.toISOString() : null;
    if (t) return String(t);
    return new Date().toISOString();                     // trace seulement (règle 8)
  }
  function copieTab(a) { return liste(a).slice(); }
  function ajouterUnique(l, x) { if (x !== null && x !== undefined && l.indexOf(x) < 0) l.push(x); }
  function estContinuer(r) { var n = norm(r); return n === '' || n === 'continuer' || n === 'suite' || n === "c'est fait" || n === 'cest fait'; }
  function estPuis(r) { var n = norm(r); return n === '' || n === 'puis'; }

  /* ---------- index du paquet (construit une fois par paquet, gardé à part : rien n'est ajouté au paquet) ---------- */
  var CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
  function index(P) {
    var ix = CACHE ? CACHE.get(P) : P.__s6moteur;
    if (ix) return ix;
    ix = {cases: {}, arbreDe: {}, numerotees: {}, pointeurs: {}, faits: null};
    Object.keys((P && P.arbres) || {}).forEach(function (a) {
      var cs = P.arbres[a].cases || {}, n = 0;
      Object.keys(cs).forEach(function (id) {
        ix.cases[id] = cs[id]; ix.arbreDe[id] = a;
        if (cs[id] && cs[id].n !== null && cs[id].n !== undefined && cs[id].n !== '') n++;
      });
      ix.numerotees[a] = n;
    });
    if (CACHE) CACHE.set(P, ix);
    else { try { Object.defineProperty(P, '__s6moteur', {value: ix, enumerable: false, configurable: true, writable: true}); } catch (e) { /* rien */ } }
    return ix;
  }
  function caseDe(P, id) { return index(P).cases[id] || null; }
  function arbreIdDe(P, id) { return index(P).arbreDe[id] || String(id || '').split('/')[0]; }
  function typeArbre(P, aid) { var a = P.arbres && P.arbres[aid]; return a ? a.type : null; }
  function numerotee(c) { return !!(c && c.n !== null && c.n !== undefined && c.n !== ''); }

  /* suites écrites dans le texte d'un renvoi (« Et chaque animal malade : case 5. », « A-2.4, case 5 ») : même lecture que
     l'outil du paquet ; seulement des cases qui existent ; le libellé est ce qui est écrit avant « : » */
  function pointeursEcrits(P, c) {
    if (!c || c.t !== 'renvoi') return [];
    var ix = index(P);
    if (ix.pointeurs[c.id]) return ix.pointeurs[c.id];
    var a = arbreIdDe(P, c.id), out = [];
    String(c.texte || '').split('\n').forEach(function (ligne) {
      var m, vers = null, lib = '', i = ligne.lastIndexOf(':');
      if (i > 0) lib = ligne.slice(0, i).replace(/^[\s•\-–]+/, '').trim();
      if ((m = /\b([AT]-\d+(?:\.\d+)?[a-z]?)\s*,\s*case\s+(\d+)/i.exec(ligne))) vers = m[1] + '/' + pad2(m[2]);
      else if ((m = /\bcase\s+(\d+)\b/i.exec(ligne))) vers = a + '/' + pad2(m[1]);
      if (vers && ix.cases[vers] && vers !== c.id) out.push({r: lib, vers: vers});
    });
    ix.pointeurs[c.id] = out;
    return out;
  }

  /* ---------- options d'une case ---------- */
  /* une case « à réponses » : une question, ou plusieurs sorties qui ont chacune un libellé différent (ex. « Sang » / « Pus ») */
  function aReponses(c) {
    var s = liste(c.sorties);
    if (c.t === 'question') return s.length > 0;
    if (s.length < 2) return false;
    var vus = {};
    for (var i = 0; i < s.length; i++) { var n = norm(s[i].r); if (estPuis(s[i].r) || vus[n]) return false; vus[n] = 1; }
    return true;
  }
  /* où mène une cible (id de case ou d'arbre) : {cas, arbre, type, reprise} ; arbre entier → reprise en attente dans cet arbre,
     sinon sa case de départ */
  function resoudre(P, s, vers) {
    var ix = index(P);
    if (P.arbres && P.arbres[vers]) {
      var ar = P.arbres[vers], rep = null, r = liste(s && s.reprises);
      for (var i = r.length - 1; i >= 0; i--) if (arbreIdDe(P, r[i]) === vers) { rep = r[i]; break; }
      return {cas: rep || ar.depart, arbre: vers, type: ar.type, reprise: !!rep};
    }
    if (!ix.cases[vers]) return null;
    var a = ix.arbreDe[vers];
    return {cas: vers, arbre: a, type: typeArbre(P, a), reprise: false};
  }
  function titreDe(P, o) {
    if (o.genre === 'reponse') return o.r;
    if (P.arbres[o.vers]) return P.arbres[o.vers].titre || o.vers;
    var c = caseDe(P, o.cas);
    return o.r || (c ? String(c.texte || '').split('\n')[0] : o.vers);
  }
  /* toutes les options de la case c dans la session s :
     {genre: reponse|suite|renvoi|fiche_T|reprise, r, vers, cas, arbre, type, action: repondre|choisir|ouvrir, titre, ecrit?, reprise?} */
  function options(P, s, c) {
    var out = [], vus = {}, ql = aReponses(c), mode = (s && s.mode) || 'A', typeIci = typeArbre(P, arbreIdDe(P, c.id));
    function ajoute(genre, r, vers, ecrit) {
      /* une réponse se reconnaît à son libellé (deux réponses peuvent mener à la même case : « Grade 1 » et « Grade 2 ») ;
         une suite ou un renvoi, à sa cible (un renvoi écrit dans le texte qui double une flèche n'est pas proposé deux fois) */
      var cle = genre === 'reponse' ? 'r|' + norm(r) : 'v|' + vers;
      if (vus[cle]) return;
      var d = resoudre(P, s, vers); if (!d) return;
      vus[cle] = 1;
      var o = {genre: genre, r: r || '', vers: vers, cas: d.cas, arbre: d.arbre, type: d.type, action: genre === 'reponse' ? 'repondre' : 'choisir'};
      if (d.reprise) o.reprise = true;
      if (ecrit) o.ecrit = true;
      if (mode === 'A' && d.type === 'T' && typeIci !== 'T') { o.genre = 'fiche_T'; o.action = 'ouvrir'; }
      o.titre = titreDe(P, o);
      out.push(o);
    }
    liste(c.sorties).forEach(function (x) { ajoute(ql ? 'reponse' : 'suite', x.r, x.vers); });
    liste(c.arbres).forEach(function (x) { ajoute('renvoi', '', x); });
    liste(c.cases_cibles).forEach(function (x) { ajoute('renvoi', '', x); });
    pointeursEcrits(P, c).forEach(function (p) { ajoute('suite', p.r, p.vers, true); });
    return out;
  }
  /* une feuille : carte sans suite dans ce mode, ou (mode A) renvoi qui ne mène qu'à des fiches T */
  function estFeuille(P, s, id) {
    var c = caseDe(P, id); if (!c) return false;
    if (c.t !== 'protocole' && !(c.t === 'renvoi' && s.mode === 'A')) return false;
    var o = options(P, s, c);
    if (c.t === 'renvoi' && !o.length) return false;
    for (var i = 0; i < o.length; i++) if (o[i].action !== 'ouvrir') return false;
    return true;
  }
  /* le plan d'une case : ce que l'écran propose et ce que « Continuer » fait */
  function plan(P, s, c) {
    var o = options(P, s, c), rep = [], suites = [], renv = [], ouv = [];
    o.forEach(function (x) {
      if (x.action === 'ouvrir') ouv.push(x);
      else if (x.genre === 'reponse') rep.push(x);
      else if (x.genre === 'suite') suites.push(x);
      else renv.push(x);
    });
    var feuilles = [];
    if (suites.length >= 2) {
      feuilles = suites.filter(function (x) { return estFeuille(P, s, x.cas); });
      if (feuilles.length === suites.length) feuilles = [];
      suites = suites.filter(function (x) { return feuilles.indexOf(x) < 0; });
    }
    /* renvois d'abord : une suite vers une case de renvoi ou de carte (sans numéro) ou vers un autre arbre passe devant */
    if (suites.length >= 2) {
      var avant = suites.filter(function (x) { var k = caseDe(P, x.cas); return !numerotee(k) || x.arbre !== arbreIdDe(P, c.id); });
      suites = avant.concat(suites.filter(function (x) { return avant.indexOf(x) < 0; }));
    }
    /* reprise : au bout d'une branche (plus de suite à soi), « Continuer » reprend la dernière suite en attente */
    var reprise = null, r = liste(s.reprises);
    if (r.length && !rep.length && !suites.length) {
      var top = r[r.length - 1];
      if (caseDe(P, top)) reprise = {genre: 'reprise', r: '', vers: top, cas: top, arbre: arbreIdDe(P, top), type: typeArbre(P, arbreIdDe(P, top)), action: 'choisir', reprise: true};
      if (reprise) reprise.titre = titreDe(P, reprise);
    }
    var mobiles = rep.concat(suites, renv, reprise ? [reprise] : []);
    return {options: rep.concat(suites, feuilles, renv, ouv, reprise ? [reprise] : []), rep: rep, suites: suites, feuilles: feuilles, renv: renv, ouv: ouv, reprise: reprise, mobiles: mobiles};
  }

  /* ---------- état (recalculable depuis la trace) ---------- */
  function caseCourante(P, s) { return s && s.case ? caseDe(P, s.case) : null; }
  /* cartes montrées en arrivant sur une case : la case de carte elle-même + ses feuilles (règle 4) */
  function cartesALArrivee(P, s, id) {
    var c = caseDe(P, id), out = [];
    if (!c) return out;
    if (c.t === 'protocole' || c.t === 'action') liste(c.cartes).forEach(function (k) { ajouterUnique(out, k); });
    plan(P, s, c).feuilles.forEach(function (f) { var fc = caseDe(P, f.cas); if (fc && fc.t === 'protocole') liste(fc.cartes).forEach(function (k) { ajouterUnique(out, k); }); });
    return out;
  }
  function majStatut(P, s) {
    if (s.statut === 'abandonne') return;
    var c = caseCourante(P, s);
    s.statut = c && plan(P, s, c).mobiles.length ? 'en_cours' : 'fini';
  }
  function departDe(P, s) {
    if (s.depart) return s.depart;
    var a = P.arbres && P.arbres[liste(s.pile)[0]];
    return a ? a.depart : null;
  }
  /* refait case, pile, reprises, cartes, mesures, fiches_T et statut depuis les étapes non annulées (retour exact) */
  function recalculer(P, s) {
    var dep = departDe(P, s);
    s.case = dep; s.pile = dep ? [arbreIdDe(P, dep)] : []; s.reprises = []; s.cartes = []; s.mesures = {}; s.mesures_le = {}; s.fiches_T = [];
    if (dep) { s.depart = dep; cartesALArrivee(P, s, dep).forEach(function (k) { ajouterUnique(s.cartes, k); }); }
    liste(s.etapes).forEach(function (e) { if (!e.annule) appliquer(P, s, e); });
    if (s.statut !== 'abandonne') s.statut = 'en_cours';
    majStatut(P, s);
    return s;
  }
  /* applique une étape déjà décidée (même code pour l'avance et pour le recalcul) */
  function appliquer(P, s, e) {
    if (e.vers && e.vers !== s.case) {
      s.case = e.vers;
      var a = arbreIdDe(P, e.vers);
      if (s.pile[s.pile.length - 1] !== a) s.pile.push(a);
    }
    s.reprises = copieTab(e.reprises);
    liste(e.cartes).forEach(function (k) { ajouterUnique(s.cartes, k); });
    if (e.mesures) Object.keys(e.mesures).forEach(function (k) { s.mesures[k] = e.mesures[k]; s.mesures_le[k] = e.t || null; });
    if (e.ouvre) ajouterUnique(s.fiches_T, e.ouvre);
  }
  /* décide et applique un pas : de la case c par l'option o (pousse en attente les autres suites), écrit l'étape */
  function avancer(P, s, c, o, pl, info) {
    var reprises = copieTab(s.reprises), e = {case: c.id, r: info.r === undefined ? (o.r || '') : info.r, src: info.src, v: info.v === undefined ? null : info.v, t: info.t};
    if (o.action === 'ouvrir') {
      e.vers = c.id; e.cible = o.vers; e.ouvre = o.arbre;
    } else {
      if (o.genre === 'reprise') reprises.pop();
      else if (o.genre === 'suite' || o.genre === 'renvoi') {
        /* les autres suites (pas les feuilles, déjà montrées) attendent : la première proposée sera reprise en premier */
        var autres = pl.suites.filter(function (x) { return x !== o; });
        for (var i = autres.length - 1; i >= 0; i--) if (reprises.indexOf(autres[i].cas) < 0 && autres[i].cas !== o.cas) reprises.push(autres[i].cas);
      }
      var k = reprises.indexOf(o.cas);
      while (k >= 0) { reprises.splice(k, 1); k = reprises.indexOf(o.cas); }
      e.vers = o.cas;
      if (o.vers !== o.cas || o.genre !== 'reponse') e.cible = o.vers;
      if (pl.feuilles.length) e.vus = pl.feuilles.map(function (f) { return f.cas; });
    }
    if (reprises.length) e.reprises = reprises;
    if (info.mesures) e.mesures = info.mesures;
    if (info.manquantes && info.manquantes.length) e.mesures_manquantes = info.manquantes;
    ['dit', 'donnee_le', 'origine', 'reglage'].forEach(function (k) { if (info[k] !== undefined && info[k] !== null) e[k] = info[k]; });
    /* cartes vues en arrivant (calculées avec les suites en attente de l'après) */
    if (e.vers !== c.id) {
      var apres = {mode: s.mode, reprises: reprises};
      var ks = cartesALArrivee(P, apres, e.vers).filter(function (x) { return s.cartes.indexOf(x) < 0; });
      if (ks.length) e.cartes = ks;
    }
    s.etapes.push(e);
    appliquer(P, s, e);
    if (info.t) s.maj = info.t;
    if (s.statut !== 'abandonne') s.statut = 'en_cours';
    majStatut(P, s);
    return e;
  }

  /* ---------- mesures saisies (températures…) ---------- */
  function lireMesures(c, v) {
    var attendues = liste(c.mesures), defs = C().MESURES || {}, out = {}, manq = [];
    if (!attendues.length && (!v || typeof v !== 'object')) return {mesures: null, manquantes: []};
    var src = v && typeof v === 'object' ? v : {};
    var cles = attendues.concat(Object.keys(src).filter(function (k) { return attendues.indexOf(k) < 0 && defs[k]; }));
    cles.forEach(function (k) {
      var n = O().num ? O().num(src[k]) : (src[k] === null || src[k] === undefined || src[k] === '' ? null : Number(src[k]));
      if (n === null || n === undefined || !isFinite(n)) { if (attendues.indexOf(k) >= 0) manq.push(k); return; }
      var d = defs[k];
      if (d && ((d.min !== undefined && n < d.min) || (d.max !== undefined && n > d.max))) {
        throw new Error((d.titre || k) + ' : ' + (O().fr ? O().fr(n) : n) + ' ' + (d.unite || '') + ' n\'est pas possible (de ' + d.min + ' à ' + d.max + '). Reprends la mesure.');
      }
      out[k] = n;
    });
    return {mesures: Object.keys(out).length ? out : null, manquantes: manq};
  }

  /* ---------- réponses proposées par les données (S6.horizon) ---------- */
  var MODES_PREREMPLI = {sauter: 1, confirmer: 1, calendrier: 1};
  function modePrerempli(v) {
    var m = norm(v === undefined || v === null || v === '' ? (C().REGLAGES || {})['sante.v6.prerempli'] : v);
    return MODES_PREREMPLI[m] ? m : 'confirmer';
  }
  /* faits « animal.* » lus par la table de pré-remplissage : on n'en garde que ceux-là dans la session (petite, sans détail inutile) */
  function faitsAnimal(P) {
    var ix = index(P);
    if (ix.faits) return ix.faits;
    var f = ['animal.categorie'];
    function voir(x) {
      if (Array.isArray(x)) { x.forEach(voir); return; }
      if (!x || typeof x !== 'object') return;
      var ch = x.fait || x.donnee;
      if (typeof ch === 'string' && /^animal\./.test(ch)) ajouterUnique(f, ch);
      Object.keys(x).forEach(function (k) { if (typeof x[k] === 'object') voir(x[k]); });
    }
    var pr = P.preremplissage || {};
    Object.keys(pr).forEach(function (k) { voir(pr[k]); });
    ix.faits = f;
    return f;
  }
  function instantane(P, animal) {
    var d = {};
    if (!animal) return d;
    faitsAnimal(P).forEach(function (ch) {
      var v = O().fait ? O().fait({animal: animal}, ch) : null;
      if (v !== null && v !== undefined) d[ch] = v;
    });
    return d;
  }
  /* contexte rebâti depuis la session (et complété par celui de l'écran s'il est donné) */
  function contexteDe(s, t, ctx) {
    var animal = {}, d = s.donnees || {};
    Object.keys(d).forEach(function (ch) {
      var parts = ch.split('.').slice(1), o = animal;
      for (var i = 0; i < parts.length - 1; i++) { o = o[parts[i]] = o[parts[i]] || {}; }
      o[parts[parts.length - 1]] = d[ch];
    });
    if (s.animal) { if (animal.numero === undefined) animal.numero = s.animal.numero; if (animal.categorie === undefined && s.animal.categorie) animal.categorie = s.animal.categorie; }
    animal.donnees_le = s.donnees_le || null;
    var etat = {};
    Object.keys(s.mesures || {}).forEach(function (k) { etat[k] = s.mesures[k]; });
    var out = {animal: animal, etat: etat, mesures_le: s.mesures_le || {}, maintenant: t || s.maj || null, reponses_securite: {}};
    if (ctx && typeof ctx === 'object') {
      if (ctx.animal) out.animal = ctx.animal;
      if (ctx.etat) Object.keys(ctx.etat).forEach(function (k) { if (ctx.etat[k] !== null && ctx.etat[k] !== undefined && out.etat[k] === undefined) out.etat[k] = ctx.etat[k]; });
      if (ctx.maintenant) out.maintenant = ctx.maintenant;
      if (ctx.utilisateur) out.utilisateur = ctx.utilisateur;
      if (ctx.reponses_securite) out.reponses_securite = ctx.reponses_securite;
    }
    return out;
  }
  /* ---------- règles selon la personne (règle 10) ---------- */
  function clesRegles(P) {
    var ix = index(P);
    if (ix.clesRegles) return ix.clesRegles;
    var out = [], pr = (P && P.preremplissage) || {};
    Object.keys(pr).forEach(function (k) { var e = pr[k]; if (e && e.usage === 'regle' && typeof e.reglage === 'string') ajouterUnique(out, e.reglage); });
    ix.clesRegles = out;
    return out;
  }
  /* réponse d'office de la case c pour la personne de la session (seulement d'après la session : même résultat sur le
     téléphone, à la reprise et sur le serveur) → {r, dit, reglage, liste, prenom} | null */
  function regleDe(P, s, c) {
    var H = S6.horizon;
    if (!c || !H || typeof H.regle !== 'function' || !aReponses(c)) return null;
    var g = null;
    try { g = H.regle(P, c.id, {utilisateur: s.personne ? {prenom: s.personne} : null, reglages: s.regles || {}}); } catch (e) { g = null; }
    if (!g || !g.r) return null;
    return liste(c.sorties).some(function (x) { return x.r === g.r; }) ? g : null;
  }
  function proposer(P, s, c, t, ctx) {
    var H = S6.horizon;
    if (!H || typeof H.propose !== 'function' || !aReponses(c)) return null;
    var p = null;
    try { p = H.propose(P, c.id, contexteDe(s, t, ctx)); } catch (e) { p = null; }
    if (!p || !p.r) return null;
    var lib = liste(c.sorties).map(function (x) { return x.r; });
    if (lib.indexOf(p.r) < 0) return null;
    var m = modePrerempli(s.prerempli);
    /* jamais seul sur une case d'urgence ou d'appel (filet de sécurité) ; les autres exceptions sont dans les données :
       usage « jamais », confirmer, robot_seul (le robot ne répond seul que dans le sens qui bloque) */
    p.sauter = !!(p.frais && !p.confirmer && !c.urgent && !c.appel && !liste(c.mesures).length &&
      (m === 'sauter' || (m === 'calendrier' && p.genre === 'calendrier')));
    return p;
  }
  /* G1 : tant que la case courante a une réponse sûre et fraîche, le robot répond (trace src « robot ») */
  function sauterRobot(P, s, t) {
    var deja = {};
    for (var n = 0; n < 60; n++) {
      var c = caseCourante(P, s);
      if (!c || deja[c.id]) return;
      deja[c.id] = 1;
      var pl = plan(P, s, c);
      if (!pl.rep.length) return;
      var g = regleDe(P, s, c);
      if (g) {                                               // règle 10 : réponse d'office, la personne ne voit pas la question
        var og = pl.rep.filter(function (x) { return x.r === g.r; })[0];
        if (!og) return;
        avancer(P, s, c, og, pl, {r: g.r, src: SRC('REGLE', 'regle'), v: null, t: t, dit: g.dit, origine: 'regle', reglage: g.reglage});
        continue;
      }
      var p = proposer(P, s, c, t);
      if (!p || !p.sauter) return;
      var o = pl.rep.filter(function (x) { return x.r === p.r; })[0];
      if (!o) return;
      avancer(P, s, c, o, pl, {r: p.r, src: SRC('ROBOT', 'robot'), v: p.valeur === undefined ? null : p.valeur, t: t, dit: p.dit, donnee_le: p.donnee_le, origine: p.origine || 'horizon'});
    }
  }

  /* ---------- API ---------- */
  M.demarrer = function (P, o) {
    o = o || {};
    if (!P || !P.arbres) throw new Error('Paquet santé absent.');
    var mode = o.mode === 'T' || o.mode === 'A' ? o.mode : (o.arbre && typeArbre(P, o.arbre) === 'T' ? 'T' : 'A');
    var aid = o.arbre || (mode === 'A' ? entree() : null);
    if (mode === 'A' && aid !== entree()) throw new Error('Un diagnostic individuel commence toujours par ' + entree() + ' (urgence d\'abord).');
    var ar = P.arbres[aid];
    if (!ar) throw new Error('Arbre ' + aid + ' absent du paquet.');
    if (mode === 'T' && ar.type !== 'T') throw new Error(aid + ' n\'est pas une fiche T.');
    if (!ar.cases || !ar.cases[ar.depart]) throw new Error(aid + ' : case de départ absente.');
    var t = horloge(o.maintenant), an = o.animal || null;
    var s = {id: o.id || (O().uid ? O().uid('d') : 'd_' + String(Math.random()).slice(2, 10)), v: 1, paquet: P.version || '', debut: t, maj: t, mode: mode,
      animal: an ? {numero: an.numero === undefined || an.numero === null ? '' : String(an.numero), categorie: an.categorie || null} : null,
      pile: [aid], case: ar.depart, depart: ar.depart, etapes: [], mesures: {}, mesures_le: {}, cartes: [], statut: 'en_cours',
      reprises: [], fiches_T: [], prerempli: modePrerempli(o.prerempli), donnees: instantane(P, an), donnees_le: (an && an.donnees_le) || null};
    if (o.alerte) s.alerte = o.alerte;
    var pers = o.utilisateur && o.utilisateur.prenom ? String(o.utilisateur.prenom) : null, cles = clesRegles(P);
    if (pers) s.personne = pers;
    if (cles.length) {
      var rg = {}, src = o.reglages && typeof o.reglages === 'object' ? o.reglages : {};
      cles.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined) rg[k] = src[k]; });
      s.regles = rg;                                         // valeur vide ou absente → défaut du contrat (S6.C.pour)
    }
    cartesALArrivee(P, s, ar.depart).forEach(function (k) { ajouterUnique(s.cartes, k); });
    majStatut(P, s);
    sauterRobot(P, s, t);
    return s;
  };

  M.courant = function (P, s, ctx) {
    var c = caseCourante(P, s);
    if (!c) return null;
    var aid = arbreIdDe(P, c.id), pl = plan(P, s, c), t = (ctx && ctx.maintenant) || s.maj;
    var g = regleDe(P, s, c), p = g ? null : proposer(P, s, c, t, ctx), indice = null;
    if (S6.horizon && typeof S6.horizon.indice === 'function') { try { indice = S6.horizon.indice(P, c.id, contexteDe(s, t, ctx)); } catch (e) { indice = null; } }
    var defs = C().MESURES || {};
    var nonAnnulees = liste(s.etapes).filter(function (e) { return !e.annule; }).length;
    return {
      arbre: P.arbres[aid] || null, case: c,
      propose: p ? {r: p.r, dit: p.dit, origine: p.origine || 'horizon', frais: !!p.frais, donnee_le: p.donnee_le || null, valeur: p.valeur === undefined ? null : p.valeur} : null,
      peutRevenir: nonAnnulees > 0, profondeur: nonAnnulees,
      options: g ? pl.options.filter(function (o) { return o.genre !== 'reponse' || o.r === g.r; }) : pl.options, fin: M.fin(P, s), indice: indice,
      regle: g ? {r: g.r, dit: g.dit, reglage: g.reglage} : null,
      rang: {n: c.n === undefined ? null : c.n, sur: index(P).numerotees[aid] || 0},
      mesures: liste(c.mesures).map(function (k) { var d = defs[k] || {}; return {cle: k, titre: d.titre || k, unite: d.unite || '', min: d.min, max: d.max, valeur: s.mesures && s.mesures[k] !== undefined ? s.mesures[k] : null}; }),
      derniere: (s.dernieres && s.dernieres[c.id]) || null
    };
  };

  M.repondre = function (P, s, rep) {
    rep = rep || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    var r = rep.r === undefined || rep.r === null ? '' : String(rep.r), pl = plan(P, s, c), o = null;
    var trouve = function (l) {
      for (var i = 0; i < l.length; i++) if (l[i].r === r) return l[i];
      for (var j = 0; j < l.length; j++) if (norm(l[j].r) === norm(r)) return l[j];
      return null;
    };
    if (!estContinuer(r) || pl.rep.some(function (x) { return norm(x.r) === norm(r); })) {
      o = trouve(pl.rep) || trouve(pl.suites) || trouve(pl.feuilles);
      if (!o) throw new Error('Réponse « ' + r + ' » inconnue pour la case ' + c.id + (pl.rep.length ? ' (réponses : ' + pl.rep.map(function (x) { return x.r; }).join(' / ') + ')' : '') + '.');
    } else {
      if (pl.rep.length) throw new Error('Case ' + c.id + ' : il faut répondre (' + pl.rep.map(function (x) { return x.r; }).join(' / ') + ').');
      if (pl.suites.length) o = pl.suites[0];
      else if (pl.mobiles.length === 1) o = pl.mobiles[0];
      else if (pl.mobiles.length > 1) throw new Error('Case ' + c.id + ' : choisir une des suites proposées.');
      else throw new Error('Case ' + c.id + ' : le diagnostic est fini ici, il n\'y a pas de suite.');
    }
    var g = regleDe(P, s, c);
    if (g && o.genre === 'reponse' && o.r !== g.r) throw new Error((g.dit || 'Règle de Kevin') + ' : réponse « ' + g.r + ' » seulement.');
    var t = horloge(rep.t), lu = lireMesures(c, rep.v);
    var src = rep.src || (g ? SRC('REGLE', 'regle') : lu.mesures ? SRC('MESURE', 'mesure') : SRC('SALARIE', 'salarie'));
    avancer(P, s, c, o, pl, {r: o.r, src: src, v: rep.v === undefined ? null : rep.v, t: t, mesures: lu.mesures, manquantes: lu.manquantes});
    sauterRobot(P, s, t);
    return s;
  };

  M.choisir = function (P, s, cible, opt) {
    opt = opt || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    var pl = plan(P, s, c), o = null, toutes = pl.options;
    for (var i = 0; i < toutes.length && !o; i++) if (toutes[i].vers === cible) o = toutes[i];
    for (var j = 0; j < toutes.length && !o; j++) if (toutes[j].cas === cible && toutes[j].action !== 'ouvrir') o = toutes[j];
    if (!o) throw new Error('Case ' + c.id + ' : « ' + cible + ' » n\'est pas une des suites proposées.');
    var g = regleDe(P, s, c);
    if (g && o.genre === 'reponse' && o.r !== g.r) throw new Error((g.dit || 'Règle de Kevin') + ' : réponse « ' + g.r + ' » seulement.');
    var t = horloge(opt.t);
    avancer(P, s, c, o, pl, {r: o.genre === 'reponse' ? o.r : (o.r || ''), src: opt.src || SRC('SALARIE', 'salarie'), v: null, t: t});
    if (o.action !== 'ouvrir') sauterRobot(P, s, t);
    return s;
  };

  /* aller droit à une case (écran des hypothèses) : seulement APRÈS une urgence répondue « Non » ; une seule étape de trace
     (src « hypothese »), aucune autre suite mise en attente ; une fiche T s'ouvre à part et le diagnostic reste où il est */
  var CASES_URGENCE = ['A-0/02', 'A-0/07', 'A-0/08'];
  M.urgenceEcartee = function (s) {
    return liste(s && s.etapes).some(function (e) { return !e.annule && CASES_URGENCE.indexOf(e.case) >= 0 && norm(e.r) === 'non'; });
  };
  M.aller = function (P, s, vers, opt) {
    opt = opt || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    if (!M.urgenceEcartee(s)) throw new Error("D'abord l'urgence : réponds aux premières questions.");
    var d = resoudre(P, s, vers);
    if (!d || !caseDe(P, d.cas)) throw new Error('Case « ' + vers + ' » absente du paquet.');
    var t = horloge(opt.t), aPart = s.mode === 'A' && d.type === 'T';
    var o = {genre: 'reponse', r: '', vers: vers, cas: d.cas, arbre: d.arbre, type: d.type, action: aPart ? 'ouvrir' : 'repondre'};
    avancer(P, s, c, o, plan(P, s, c), {r: '', src: SRC('HYPOTHESE', 'hypothese'), v: null, t: t, dit: opt.dit});
    if (!aPart) sauterRobot(P, s, t);
    return s;
  };

  /* sauter la case courante (« je ne sais pas » avec une suite écrite, geste en pause, réponse vocale) : permis partout, une seule
     étape de trace (src « ne_sait_pas », « pause » ou « vocal ») ; les suites en attente restent, revenir() marche */
  M.sauter = function (P, s, vers, opt) {
    opt = opt || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    var d = resoudre(P, s, vers);
    if (!d || !caseDe(P, d.cas) || d.cas === c.id) throw new Error('Case « ' + vers + ' » absente du paquet.');
    var t = horloge(opt.t), aPart = s.mode === 'A' && d.type === 'T' && typeArbre(P, arbreIdDe(P, c.id)) !== 'T';
    var o = {genre: 'reponse', r: '', vers: vers, cas: d.cas, arbre: d.arbre, type: d.type, action: aPart ? 'ouvrir' : 'repondre'};
    avancer(P, s, c, o, plan(P, s, c), {r: opt.r === undefined ? '' : opt.r, src: opt.src || SRC('SALARIE', 'salarie'), v: null, t: t, dit: opt.dit});
    if (!aPart) sauterRobot(P, s, t);
    return s;
  };

  /* bouton « Elle est couchée » : le diagnostic en cours est fermé (trace gardée) et un nouveau va droit à la vache couchée ;
     le robot ne répond à rien tout seul (mode « confirmer »). Marche aussi avec un paquet d'avant le 25/12. */
  M.couchee = function (P, s, o) {
    o = o || {};
    var n = M.demarrer(P, {arbre: entree(), mode: 'A', animal: o.animal || (s && s.animal) || null, prerempli: 'confirmer',
      utilisateur: o.utilisateur, reglages: o.reglages, maintenant: o.maintenant});
    for (var i = 0; i < 12 && String(n.case).indexOf('A-0.2/') !== 0; i++) {
      var pl = plan(P, n, caseCourante(P, n));
      var vers = pl.options.filter(function (x) { return x.vers === 'A-0.2'; })[0];
      var par = function (r) { return pl.rep.filter(function (x) { return x.r === r; })[0]; };
      if (vers) M.choisir(P, n, 'A-0.2', {t: o.maintenant});
      else if (par('Vache')) M.repondre(P, n, {r: 'Vache', t: o.maintenant});
      else if (par('Oui')) M.repondre(P, n, {r: 'Oui', t: o.maintenant});
      else M.repondre(P, n, {r: pl.suites[0] ? pl.suites[0].r : '', t: o.maintenant});
    }
    if (String(n.case).indexOf('A-0.2/') !== 0) throw new Error('Vache couchée : ouvre la fiche A-0.2 et appelle.');
    if (s) { s.statut = 'abandonne'; s.remplacee_par = n.id; }
    return n;
  };

  /* faits donnés par les réponses du diagnostic (sortie « faits » du paquet, ex. résultat du laboratoire) */
  M.faits = function (P, s) {
    var out = {};
    liste(s && s.etapes).forEach(function (e) {
      if (e.annule) return;
      var c = caseDe(P, e.case);
      liste(c && c.sorties).forEach(function (x) { if (x.faits && x.r === e.r) Object.keys(x.faits).forEach(function (k) { out[k] = x.faits[k]; }); });
    });
    return out;
  };

  M.revenir = function (P, s, opt) {
    var e = null;
    for (var i = liste(s.etapes).length - 1; i >= 0; i--) if (!s.etapes[i].annule) { e = s.etapes[i]; break; }
    if (!e) return s;
    e.annule = true;
    s.dernieres = s.dernieres || {};
    s.dernieres[e.case] = {r: e.r, src: e.src, v: e.v === undefined ? null : e.v, cible: e.cible || null};
    if (s.statut === 'abandonne') s.statut = 'en_cours';
    recalculer(P, s);
    if (opt && opt.t) s.maj = horloge(opt.t);
    return s;
  };

  M.fin = function (P, s) {
    var c = caseCourante(P, s);
    if (!c) return null;
    var pl = plan(P, s, c), cartes = [], arbres = [], feuilles = [];
    /* une case « action » peut citer une carte par son code (ex. « traitement si positif (carte M-04) ») : la carte est montrée
       sur la case, avec « Continuer » (correction du paquet {case, champs: {cartes}}, 20/12) */
    if (c.t === 'protocole' || c.t === 'action') liste(c.cartes).forEach(function (k) { ajouterUnique(cartes, k); });
    pl.feuilles.forEach(function (f) {
      var fc = caseDe(P, f.cas); feuilles.push(f.cas);
      if (fc.t === 'protocole') liste(fc.cartes).forEach(function (k) { ajouterUnique(cartes, k); });
      plan(P, s, fc).ouv.forEach(function (x) { ajouterUnique(arbres, x.arbre); });
    });
    pl.ouv.forEach(function (x) { ajouterUnique(arbres, x.arbre); });
    var type = null;
    if (c.t === 'protocole') type = 'carte';
    else if (c.t === 'urgence') type = 'appel';
    else if (c.t === 'fin') type = 'fin';
    else if (arbres.length && (c.t === 'renvoi' || !cartes.length)) type = 'renvoi_T';
    else if (cartes.length) type = 'carte';
    if (!type) return null;
    var ap = c.appel || (type === 'appel' ? (C().APPEL || {}).FORMULE || 'formule' : null);
    return {type: type, cartes: cartes, case: c.id, appel: ap, suite: pl.mobiles.length > 0, arbres: arbres, feuilles: feuilles};
  };

  M.recalculer = function (P, s) { return recalculer(P, s); };
  /* ce que le robot a répondu (bouton « Revoir ce que le robot a répondu ») : étapes non annulées de src « robot » */
  M.robot = function (s) { return liste(s && s.etapes).filter(function (e) { return !e.annule && e.src === SRC('ROBOT', 'robot'); }); };

  /* ---------- vérification d'intégrité d'un paquet ---------- */
  M.verifier = function (P) {
    var E = [];
    if (!P || !P.arbres || typeof P.arbres !== 'object') return ['paquet sans arbres.'];
    var ix = index(P), types = C().TYPES_CASE || ['observation', 'question', 'action', 'urgence', 'protocole', 'renvoi', 'fin'];
    var ops = C().OPS || [], defs = C().MESURES || {};
    var ent = P.arbres[entree()];
    if (!ent) E.push('arbre d\'entrée ' + entree() + ' absent.');
    else if (ent.type !== 'A') E.push('arbre d\'entrée ' + entree() + ' : type « ' + ent.type + ' » (attendu A).');
    var existe = function (v) { return !!(ix.cases[v] || P.arbres[v]); };
    var aretes = {}, sTest = {mode: 'T', reprises: []};
    Object.keys(P.arbres).forEach(function (aid) {
      var ar = P.arbres[aid];
      if (ar.id !== undefined && ar.id !== aid) E.push(aid + ' : id « ' + ar.id + ' » différent de sa clé.');
      if (ar.type !== 'A' && ar.type !== 'T') E.push(aid + ' : type « ' + ar.type + ' » (A ou T).');
      if (!ar.cases || !ar.cases[ar.depart]) E.push(aid + ' : case de départ « ' + ar.depart + ' » absente.');
      Object.keys(ar.cases || {}).forEach(function (id) {
        var c = ar.cases[id];
        if (c.id !== id) E.push(id + ' : id « ' + c.id + ' » différent de sa clé.');
        if (String(id).split('/')[0] !== aid) E.push(id + ' : rangée dans ' + aid + '.');
        if (types.indexOf(c.t) < 0) E.push(id + ' : type « ' + c.t + ' » inconnu.');
        liste(c.sorties).forEach(function (x) { if (!existe(x.vers)) E.push(id + ' : sortie « ' + x.r + ' » vers ' + x.vers + ' inexistante.'); });
        liste(c.arbres).forEach(function (x) { if (!P.arbres[x]) E.push(id + ' : renvoi vers l\'arbre ' + x + ' inexistant.'); });
        liste(c.cases_cibles).forEach(function (x) { if (!ix.cases[x]) E.push(id + ' : renvoi vers la case ' + x + ' inexistante.'); });
        if (P.cartes) liste(c.cartes).forEach(function (k) { if (!P.cartes[k]) E.push(id + ' : carte ' + k + ' inexistante.'); });
        if (c.t === 'protocole' && !liste(c.cartes).length) E.push(id + ' : case de carte sans code de carte.');
        if (c.t === 'question') {
          var labs = liste(c.sorties).map(function (x) { return norm(x.r); });
          if (labs.length < 2) E.push(id + ' : question à moins de 2 réponses.');
          labs.forEach(function (l, i) { if (!l) E.push(id + ' : réponse vide dans une question.'); else if (labs.indexOf(l) !== i) E.push(id + ' : réponse « ' + l + ' » en double.'); });
        }
        liste(c.mesures).forEach(function (m) { if (!defs[m]) E.push(id + ' : mesure « ' + m + ' » inconnue.'); });
        if (c.appel !== null && c.appel !== undefined && c.appel !== 'formule' && c.appel !== 'direct') E.push(id + ' : appel « ' + c.appel + ' » inconnu.');
        var o = options(P, sTest, c);
        if (!o.length && ['fin', 'urgence', 'protocole'].indexOf(c.t) < 0) E.push(id + ' : impasse (' + c.t + ' sans suite).');
        aretes[id] = o.map(function (x) { return x.cas; }).filter(function (x) { return !!ix.cases[x]; });
      });
      /* chaque case atteignable depuis le départ de son arbre (par les liens qui restent dans l'arbre) */
      if (ar.cases && ar.cases[ar.depart]) {
        var vus = {}, pile = [ar.depart];
        while (pile.length) {
          var x = pile.pop();
          if (vus[x] || ix.arbreDe[x] !== aid) continue;
          vus[x] = 1;
          (aretes[x] || []).forEach(function (y) { if (!vus[y]) pile.push(y); });
        }
        Object.keys(ar.cases).forEach(function (id) { if (!vus[id]) E.push(id + ' : case inatteignable depuis le départ ' + ar.depart + '.'); });
      }
    });
    /* aucune boucle sans issue : de chaque case, on doit pouvoir arriver à une case sans suite (fin, carte, appel) */
    var inverse = {}, issue = {}, file = [];
    Object.keys(aretes).forEach(function (id) {
      if (!aretes[id].length) { issue[id] = 1; file.push(id); }
      aretes[id].forEach(function (y) { (inverse[y] = inverse[y] || []).push(id); });
    });
    while (file.length) { var z = file.pop(); (inverse[z] || []).forEach(function (w) { if (!issue[w]) { issue[w] = 1; file.push(w); } }); }
    Object.keys(aretes).forEach(function (id) { if (!issue[id]) E.push(id + ' : boucle sans issue (aucune fin atteignable).'); });
    /* table de pré-remplissage : cases, réponses et faits connus */
    var pr = P.preremplissage || {};
    Object.keys(pr).forEach(function (id) {
      var c = ix.cases[id], x = pr[id] || {};
      if (!c) { E.push('pré-remplissage : case ' + id + ' inexistante.'); return; }
      var labs = liste(c.sorties).map(function (y) { return y.r; });
      if (x.usage === 'jamais') return;                     // le robot ne répond jamais à cette case : rien d'autre à vérifier
      if (x.usage === 'regle') {                              // règle selon la personne : un réglage du contrat et une réponse d'office
        if (typeof x.reglage !== 'string' || !Object.prototype.hasOwnProperty.call(C().REGLAGES || {}, x.reglage)) E.push('pré-remplissage ' + id + ' : réglage « ' + x.reglage + ' » hors contrat.');
        if (labs.indexOf(x.non) < 0) E.push('pré-remplissage ' + id + ' : réponse d\'office « ' + x.non + ' » absente des sorties (' + labs.join(' / ') + ').');
        if (c.t !== 'question') E.push('pré-remplissage ' + id + ' : règle sur une case qui n\'est pas une question.');
        return;
      }
      var rs = [x.oui, x.non].concat(liste(x.cas).map(function (k) { return k && k.r; })).filter(function (y) { return y !== undefined && y !== null; });
      if (!rs.length) E.push('pré-remplissage ' + id + ' : aucune réponse (oui, non ou cas).');
      rs.forEach(function (r) { if (labs.indexOf(r) < 0) E.push('pré-remplissage ' + id + ' : réponse « ' + r + ' » absente des sorties (' + labs.join(' / ') + ').'); });
      (function voir(y) {
        if (Array.isArray(y)) { y.forEach(voir); return; }
        if (!y || typeof y !== 'object') return;
        var ch = y.fait || y.donnee;
        if (typeof ch === 'string') {
          if (!/^(animal|etat|utilisateur)\.[a-z_]+/.test(ch)) E.push('pré-remplissage ' + id + ' : fait « ' + ch + ' » hors contrat.');
          if (y.op && ops.length && ops.indexOf(y.op) < 0) E.push('pré-remplissage ' + id + ' : opérateur « ' + y.op + ' » inconnu.');
        }
        Object.keys(y).forEach(function (k) { if (k !== 'valeur' && typeof y[k] === 'object') voir(y[k]); });
      })(x);
    });
    return E;
  };

  /* pour les tests et les écrans : options et plan de la case courante (lecture seule) */
  M._plan = function (P, s) { var c = caseCourante(P, s); return c ? plan(P, s, c) : null; };
  M._index = index;

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
