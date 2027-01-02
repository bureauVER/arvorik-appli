/* Santé v6 – compléments du paquet (25/12/2026) : hypothèses classées, source de chaque branche, prélèvement proposé.
   Les DONNÉES sont dans le fichier de compléments (Drive, rien ici) : {format, version, paquet, ouvrages, sources,
   differentiels: {tableaux}, prelevement: {procedure, champs}}. Fonctions pures, sauf le chargement (réseau, IndexedDB).
     S6.complements(ctx) → compléments déjà chargés | null      S6.complements.charger(ctx) → Promise
     S6.hypotheses.choisir(compl, animal, attention, o) → tableau | null
     S6.hypotheses.lire(tableau, iExamen, iQuestion) → où on en est après les réponses
     S6.sources.pour(compl, paquet, case) → source de chaque réponse
     S6.prelevement.proposer(session, animal) → {motif, quartier} | null */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var FORMAT = 'arvorik-sante6-complements-1';
  function liste(x) { return Array.isArray(x) ? x : []; }
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function valide(c) { return !!(c && c.format === FORMAT && c.sources && c.differentiels); }

  /* ---------- chargement : gardé sur le téléphone, à part du paquet ---------- */
  var BASE = 'arvorik_sante6_complements', MAGASIN = 'complements', MEM = {prenom: null, complements: null, promesse: null};
  function prenomDe(ctx) { return String((ctx && ctx.utilisateur && ctx.utilisateur.prenom) || ''); }
  function idbFaire(mode, fn) {
    return new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined' || !indexedDB) return rej(new Error('IndexedDB absent'));
      var r = indexedDB.open(BASE, 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(MAGASIN)) r.result.createObjectStore(MAGASIN); };
      r.onerror = function () { rej(r.error); };
      r.onsuccess = function () {
        var db = r.result, t = db.transaction(MAGASIN, mode), req = fn(t.objectStore(MAGASIN)), out;
        if (req) req.onsuccess = function () { out = req.result; };
        t.oncomplete = function () { db.close(); res(out); };
        t.onerror = t.onabort = function () { db.close(); rej(t.error); };
      };
    });
  }
  var C = S6.complements = function (ctx) { return MEM.prenom === prenomDe(ctx) ? MEM.complements : null; };
  C.poser = function (ctx, c) { MEM.prenom = prenomDe(ctx); MEM.complements = valide(c) ? c : null; return MEM.complements; };
  /* copie du téléphone d'abord, puis le serveur ({inchange} ou le nouveau fichier) ; sans réseau ni action : la copie */
  C.charger = function (ctx) {
    var prenom = prenomDe(ctx);
    if (MEM.promesse && MEM.prenom === prenom) return MEM.promesse;
    if (MEM.prenom !== prenom) { MEM.prenom = prenom; MEM.complements = null; }
    MEM.promesse = idbFaire('readonly', function (s) { return s.get(prenom); }).catch(function () { return null; }).then(function (garde) {
      if (!MEM.complements && valide(garde)) MEM.complements = garde;
      var action = (S6.C && S6.C.ACTIONS && S6.C.ACTIONS.COMPLEMENTS) || 'sante.v6_complements';
      return Promise.resolve().then(function () { return ctx.api(action, {version: MEM.complements ? MEM.complements.version : ''}); }).then(function (r) {
        if (r && valide(r.complements)) {
          MEM.complements = r.complements;
          return idbFaire('readwrite', function (s) { s.clear(); return s.put(r.complements, prenom); }).catch(function () { return null; });
        }
        return null;
      }).catch(function () { return null; });
    }).then(function () { MEM.promesse = null; return MEM.complements; });
    return MEM.promesse;
  };

  /* ---------- hypothèses ---------- */
  var H = S6.hypotheses = {};
  /* ordre de choix quand plusieurs tableaux collent (les plus urgents d'abord) */
  H.ORDRE = ['DX-M5', 'DX-M2', 'DX-F8', 'DX-F3', 'DX-F4', 'DX-F6', 'DX-F2', 'DX-F7', 'DX-M1', 'DX-M4', 'DX-M3', 'DX-F1', 'DX-F5', 'DX-B1', 'DX-B2', 'DX-B3', 'DX-B4', 'DX-B5', 'DX-B6'];
  /* code d'un signe de la liste → signes des tableaux. Les signes vus par le salarié seulement (couchée, lait anormal,
     quartier froid, boiterie…) ne sont JAMAIS supposés : ces tableaux se choisissent à la main. */
  var MAMELLE = ['conductivite_quartier_en_hausse', 'conductivite_haute', 'alerte_mamelle'];
  var CODES = {quartier: MAMELLE, temp_lait: ['temperature_lait_haute'], temp_lait_fraiche: ['temperature_lait_haute'], temp_lait_1: ['temperature_lait_haute'],
    temp_lait_40: ['temperature_lait_haute'], rumination: ['rumination_basse'], rumination_65: ['rumination_basse'], ingestion: ['mange_moins'],
    ingestion_fraiche: ['mange_moins'], lait: ['lait_bas'], lait_50: ['lait_bas'], cellules: [], cellules_1m: []};
  H.signes = function (animal, attention) {
    var a = animal || {}, at = attention || {}, vus = {}, codes = [], familles = {};
    liste(at.signes).forEach(function (s) { if (s && s.code && !s.neutralise) codes.push(String(s.code)); });
    if ((at.maladie === 'mammite' && at.quartier) || a.quartier_alerte) codes.push('quartier');
    codes.forEach(function (c) {
      liste(CODES[c]).forEach(function (x) { vus[x] = 1; familles[CODES[c][0]] = 1; });
    });
    return {vus: vus, codes: codes, nombre: Object.keys(familles).length};
  };
  function colle(t, a, sg, o) {
    var q = t.quand || {}, jours = num(a.jours_lactation), temp = num(o.temperature), cel = num(a.cellules);
    var vu = function (x) { return !!sg.vus[x]; };
    if (q.vache_en_forme !== undefined && !liste(q.signes).some(vu)) return false;
    if (q.parage_recent || q.vaches_boiteuses_min) return false;
    if (q.jours_en_lait_max !== undefined && (jours === null || jours > q.jours_en_lait_max)) return false;
    if (q.temperature_rectale_min !== undefined && (temp === null || temp < q.temperature_rectale_min)) return false;
    if (q.temperature_rectale_max !== undefined && temp !== null && temp > q.temperature_rectale_max) return false;
    if (q.cellules_min !== undefined && !(cel !== null && cel * 1000 > q.cellules_min)) return false;
    if (q.sans_signe && sg.codes.some(function (c) { return c !== 'cellules' && c !== 'cellules_1m'; })) return false;
    if (q.signes && !q.signes.every(vu)) return false;
    if (q.signes_un_parmi && !q.signes_un_parmi.some(vu)) return false;
    if (q.signes_min !== undefined && sg.nombre < q.signes_min) return false;
    if (q.sans_mammite_soignee_depuis_jours !== undefined && a.derniere_mammite) {
      var d = new Date(a.derniere_mammite).getTime(), m = new Date(o.maintenant || Date.now()).getTime();
      if (isFinite(d) && isFinite(m) && m - d < q.sans_mammite_soignee_depuis_jours * 86400000) return false;
    }
    return true;
  }
  /* 1 tableau ou null. Vaches seulement ; jamais pour une vache « à surveiller » ; o = {temperature, maintenant} */
  H.choisir = function (compl, animal, attention, o) {
    var a = animal || {};
    if (!compl || !compl.differentiels || a.categorie !== 'vache') return null;
    if (attention && attention.niveau_alerte === 'a_surveiller') return null;
    var sg = H.signes(a, attention), par = {};
    liste(compl.differentiels.tableaux).forEach(function (t) { par[t.id] = t; });
    for (var i = 0; i < H.ORDRE.length; i++) if (par[H.ORDRE[i]] && colle(par[H.ORDRE[i]], a, sg, o || {})) return par[H.ORDRE[i]];
    return null;
  };
  H.tableau = function (compl, id) { return liste(compl && compl.differentiels && compl.differentiels.tableaux).filter(function (t) { return t.id === id; })[0] || null; };
  /* toutes les cibles d'un tableau (pour vérifier qu'elles sont dans le paquet) */
  H.cibles = function (t) {
    var out = [];
    [t && t.examen, t && t.question_en_plus].forEach(function (e) { liste(e && e.si).forEach(function (x) { if (x.vers) out.push(x.vers); }); });
    return out;
  };
  /* les réponses de LA question compatibles avec la réponse à l'examen (si_examen) → [{i, x}], i = rang dans la question */
  H.reponses = function (q, iEx) {
    return liste(q && q.si).map(function (x, i) { return {i: i, x: x}; })
      .filter(function (r) { return !r.x.si_examen || r.x.si_examen.indexOf(iEx) >= 0; });
  };
  /* après la réponse à l'examen (iEx) et, s'il le faut, à LA question (iQ). Jamais plus d'une question.
     → {question: …} : la poser ; sinon {vers|null, rang, resultat, note, tranche, appeler} */
  H.lire = function (t, iEx, iQ) {
    var ex = liste(t.examen && t.examen.si)[iEx], x = ex;
    if (!ex) return null;
    if (!ex.vers && ex.hypothese == null && t.question_en_plus) {
      x = iQ === null || iQ === undefined ? null : (H.reponses(t.question_en_plus, iEx).filter(function (r) { return r.i === iQ; })[0] || {}).x;
      if (!x) return {question: t.question_en_plus};
    }
    var tranche = t.tranche !== false && !!x.vers;
    return {vers: x.vers || null, rang: x.hypothese == null ? null : x.hypothese, resultat: x.resultat || x.reponse || '', note: x.note || ex.note || '',
      tranche: tranche, appeler: !tranche || !!t.urgence_immediate};
  };

  /* ---------- la source de chaque branche ---------- */
  S6.sources = {};
  /* → {etat: 'pas_chargees' | 'autre_version' | 'ok', reponses: [{r, etat: 'source'|'non_trouvee'|'manquante', heritee, liste}]} */
  S6.sources.pour = function (compl, paquet, c) {
    if (!compl || !c) return {etat: 'pas_chargees', reponses: []};
    if (paquet && compl.paquet && compl.paquet !== paquet.version) return {etat: 'autre_version', reponses: []};
    var labs = [];
    liste(c.sorties).forEach(function (s) { if (s.r && labs.indexOf(s.r) < 0) labs.push(s.r); });   // réponses (question, ou « Sang » / « Pus »)
    if (!labs.length || (c.t !== 'question' && labs.length < 2)) labs = ['*'];
    var e = (compl.sources || {})[c.id] || {};
    return {etat: 'ok', reponses: labs.map(function (r) {
      var propre = Object.prototype.hasOwnProperty.call(e, r), v = propre ? e[r] : e['*'];
      var l = liste(v).map(function (s) {
        var ouv = (compl.ouvrages || {})[s.o];
        return {code: s.o, ouvrage: (ouv && ouv.titre) || s.o, connu: !!ouv, page: s.p === undefined ? '' : String(s.p), extrait: s.x || '', partiel: !!s.pa, seconde: s.main === 2};
      });
      return {r: r === '*' ? '' : r, heritee: !propre && r !== '*', etat: l.length ? 'source' : v === 'non_trouvee' ? 'non_trouvee' : 'manquante', liste: l};
    })};
  };

  /* ---------- prélèvement de lait à proposer (écran : lot T, ctx.aller('prelevements', {animal, quartier, motif})) ---------- */
  S6.prelevement = {};
  var CARTES_MAMMITE = ['M-01A', 'M-01B', 'M-01C', 'M-02A', 'M-02B', 'M-03', 'M-04', 'M-10', 'M-11'];
  S6.prelevement.proposer = function (session, animal, carte) {
    var a = animal || {};
    if (a.categorie && a.categorie !== 'vache') return null;
    if (a.resultat_labo === 'attente' || a.resultat_labo === 'germe') return null;       // déjà prélevée
    var etapes = liste(session && session.etapes).filter(function (e) { return !e.annule; });
    var a1 = function (id, r) { return etapes.some(function (e) { return e.case === id && (r === undefined || e.r === r); }); };
    var va = function (re) { return etapes.some(function (e) { return re.test(String(e.case)) || re.test(String(e.vers)); }); };
    var cartes = liste(session && session.cartes).concat(carte ? [carte] : []);
    var aCarte = function (l) { return cartes.some(function (k) { return l.indexOf(k) >= 0; }); };
    var cellules = num(a.cellules) !== null && num(a.cellules) > 1000;                      // la liste les donne en milliers
    var mammite = aCarte(CARTES_MAMMITE) || va(/^A-1\.(2|10)\//) || va(/^A-1\.1\/(07|08|S5|S6|S7)$/) || va(/^A-1\.3\/(07|S2)$/);
    if (!mammite && !cellules) return null;
    var motif = aCarte(['M-02A', 'M-10']) || a1('A-1.1/07', 'Oui') || a1('A-1.10/01', 'Oui') || va(/^A-1\.10\/02$/) || va(/^A-1\.1\/08$/) ? 'cas_grave'
      : aCarte(['M-03']) || a1('A-1.1/09', 'Oui') ? 'rechute'
      : a1('A-1.2/06', 'Non') || a1('A-1.3/01', 'Oui') ? 'echec'
      : cellules && !va(/^A-1\.1\/(06|07|08|09|10)$/) ? 'cellules_1m' : 'clinique';
    return {motif: motif, quartier: a.quartier_alerte || null};
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
