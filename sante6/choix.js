/* Arvorik – santé v7 – CHOIX DU PRODUIT : sur une carte avec des « besoins » (paquet format 2), UN SEUL produit par besoin :
   celui qui convient à l'animal, qui est en stock, dans l'ordre de Kevin, puis celui qui périme en premier.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Contrat : docs/sante_v6.md, section « Format 2 (encyclopédie v7) ». Il lit contrat.js, puis (à l'appel) doses.js et controles.js.
   Aucun nom de produit, aucune carte, aucune dose ici : tout vient du paquet. Aucune date cachée : « aujourd'hui » vient de
   contexte.maintenant. Dans le doute : « appeler », jamais une dose. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var ANTIBIOTIQUE = 'antibiotique', PREVU = 'etat.antibiotique_prevu';
  var RETENUES = {ok: 1, texte: 1, reserve: 1, a_completer: 1};
  var RAISONS = {categorie: 'Pas pour cette catégorie.', condition: 'Ne convient pas à cet animal.', pas_trouve: 'Pas trouvé.', perime: 'Périmé.',
    zero: 'Plus en stock.', introuvable: 'Noté introuvable.', ouvert_vieux: 'Flacon ouvert depuis trop longtemps, pas de neuf.', incomplet: 'Pas de dose écrite pour ce produit.'};
  var UNITES_MESURE = {ml: 1, cc: 1, cl: 10, l: 1000, litre: 1000, litres: 1000, mg: 0.001, g: 1, gr: 1, kg: 1000};

  function O() { return S6.outils; }
  function liste(v) { return Array.isArray(v) ? v.filter(function (x) { return x !== null && x !== undefined; }) : []; }
  function copie(o) { var c = {}, k; for (k in o || {}) if (Object.prototype.hasOwnProperty.call(o, k)) c[k] = o[k]; return c; }
  function a(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function txt(v) { return v === null || v === undefined ? '' : String(v); }
  function oui(v) { return v === true || v === 'oui'; }
  function non(v) { return v === false || v === 'non'; }
  function carteDe(paquet, code) { return paquet && a(paquet.cartes, code) ? paquet.cartes[code] : null; }
  function besoinsDe(carte) { return carte ? liste(carte.besoins) : []; }
  function siDe(x) { return liste(x && x.condition && x.condition.si).filter(function (f) { return f && f.fait; }); }
  function formule(paquet) { var f = txt(paquet && paquet.formule_appel).trim() || "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone"; return f.charAt(0).toUpperCase() + f.slice(1) + '.'; }
  function lignesDeCarte(carte) { var m = {}; liste(carte && carte.lignes).forEach(function (l) { m[l.id] = l; }); return m; }

  /* ---------- le contexte de travail : réponses évidentes, « inséminée » = pleine (comme les contrôles), personne connue ---------- */
  function contexteDeTravail(contexte) {
    var o = O(), c = o.contexteSur(contexte), u = copie(c.utilisateur);
    u.direction = u.direction === true || u.role === 'kevin' || u.role === 'admin';
    c.utilisateur = u; c.animal = copie(c.animal); c.etat = copie(c.etat);
    var ins = o.fait(c, 'animal.inseminee');
    if (oui(ins)) { c.animal.gestante = true; c.reponses_securite['animal.gestante'] = true; }
    else if (o.fait(c, 'animal.gestante') === null && o.num(o.fait(c, 'animal.gestation_j')) > 0) c.animal.gestante = true;
    return c;
  }
  function poserFait(c, fait, v) { c.reponses_securite[fait] = v; if (fait.indexOf('etat.') === 0) c.etat[fait.slice(5)] = v; }
  function jourDe(maintenant) {                                                // « aaaa-mm-jj » de contexte.maintenant
    var s = txt(maintenant);
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+[+-]\d{2}:?\d{2}$/.test(s) || /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(s)) return s.slice(0, 10);
    var d = S6.doses.lireDate(maintenant);
    return d ? S6.doses.iso(d).slice(0, 10) : '';
  }
  function plusJours(jour, n) { var d = new Date(jour + 'T00:00:00Z'); if (isNaN(d.getTime())) return ''; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  /* ---------- questions ---------- */
  function demanderDePaquet(paquet, fait) {
    var d = null;
    liste(paquet && paquet.regles).some(function (r) { d = liste(r && r.demander).filter(function (x) { return x && x.fait === fait; })[0] || null; return !!d; });
    return d;
  }
  /* texte du paquet d'abord (celui du choix ou de la demande, puis d'une règle), celui du code ensuite */
  function question(paquet, fait, texte, cond, extra) {
    var d = demanderDePaquet(paquet, fait) || {}, def = (S6.controles && S6.controles.QUESTIONS && S6.controles.QUESTIONS[fait]) || {};
    var op = cond && cond.op, numerique = ['<', '<=', '>', '>='].indexOf(op) >= 0;
    var q = {fait: fait, question: texte || d.question || def.question || 'Réponse pour « ' + fait + ' » ?', type: d.type || def.type || (numerique ? 'nombre' : 'oui_non'), regle: null};
    var opts = d.options || def.options || null;
    if (cond && op === '=' && typeof cond.valeur === 'string' && !opts) { q.type = 'choix'; opts = [{v: cond.valeur, texte: 'Oui'}, {v: 'non', texte: 'Non'}]; }
    if (opts) q.options = opts;
    if (d.unite || def.unite) q.unite = d.unite || def.unite;
    Object.keys(extra || {}).forEach(function (k) { q[k] = extra[k]; });
    return q;
  }
  function inconnue(ctx, conds) { for (var i = 0; i < conds.length; i++) if (O().condition(ctx, conds[i]) === null) return conds[i]; return null; }

  /* ---------- ordre des choix : ordre de Kevin, puis stock à finir (péremption la plus proche), puis la liste v6 ---------- */
  function ordonner(choix, stock, force) {
    var o = O();
    function groupe(c) { return o.num(c.rang_kevin) !== null ? 0 : c.source === 'stock' ? 1 : 2; }
    function peremption(c) { var e = entree(stock, c.produit); return (e && e.perime_le) || '9999-99-99'; }
    function rang(c) { var r = o.num(c.rang); return r === null ? 999 : r; }
    var l = liste(choix).slice().sort(function (x, y) {
      var g = groupe(x) - groupe(y); if (g) return g;
      if (groupe(x) === 0) return (o.num(x.rang_kevin) - o.num(y.rang_kevin)) || (rang(x) - rang(y));
      if (groupe(x) === 1) { var px = peremption(x), py = peremption(y); if (px !== py) return px < py ? -1 : 1; }
      return rang(x) - rang(y);
    });
    if (force) l.sort(function (x, y) { return (x.id === force ? 0 : 1) - (y.id === force ? 0 : 1); });
    return l;
  }

  /* ---------- stock ---------- */
  function entree(stock, produit) { return stock && produit && a(stock.produits, produit) ? stock.produits[produit] : null; }
  function produitDe(paquet, id) { return paquet && id && a(paquet.produits, id) ? paquet.produits[id] : null; }
  /* reste-t-il un flacon entier (bon) à côté de celui qui est ouvert trop longtemps ? */
  function flaconNeuf(e) {
    var o = O(), reste = o.num(e.stock) - (o.num(e.stock_perime) || 0), f = UNITES_MESURE[o.norm(e.unite)];
    if (!f) return Math.floor(reste + 1e-9) >= 1;
    var cont = o.num(e.contenance), fc = UNITES_MESURE[o.norm(e.unite_contenance)];
    return cont > 0 && !!fc && Math.floor(reste * f / (cont * fc) + 1e-9) >= 1;
  }
  function ouvertTropVieux(e, produit, jour) {
    var j = O().num(produit && produit.conservation && produit.conservation.apres_ouverture_j);
    return !!(e && e.ouvert_le && j > 0 && jour && plusJours(String(e.ouvert_le).slice(0, 10), j) < jour) ? j : null;
  }
  function filtreStock(T, ch) {
    var o = O(), e = entree(T.stock, ch.produit);
    if (ch.suivi_stock === false || !e) return null;
    if (e.introuvable) return 'introuvable';
    var s = o.num(e.stock), perime = o.num(e.stock_perime) || 0;
    if (s !== null && s <= 0) return 'zero';
    if (s !== null && s - perime <= 0) return 'perime';
    if (e.perime_le && T.jour && String(e.perime_le).slice(0, 10) < T.jour) return 'perime';   // stock gardé trop longtemps : prudence
    if (s !== null && ouvertTropVieux(e, produitDe(T.paquet, ch.produit), T.jour) && !flaconNeuf(e)) return 'ouvert_vieux';
    return null;
  }

  /* ---------- plusieurs lignes dans un même choix ---------- */
  function signature(l) {
    var d = l.delai || {}, lait = d.lait || {}, viande = d.viande || {};
    return JSON.stringify([l.produit, l.mode, l.ml_par_kg, l.ml_par_kg_max, l.dose_fixe, l.unite, l.voie, l.voies || null, lait.et || null,
      lait.et ? null : [lait.h, lait.type, d.depart || 'derniere_administration'], viande.h, viande.type]);
  }
  function estSuite(ls) {
    var o = O(), premieres = ls.filter(function (l) { return !(o.num(l.debut_h) > 0); });
    return premieres.length === 1;
  }

  /* ---------- un choix : filtres 1 à 10 → {code, raison} | {question} | {avant} | {lignes} ---------- */
  function examiner(T, besoin, ch) {
    var o = O(), c = T.ctx, id = ch.id;
    function ecarte(code, raison) { return {code: code, raison: raison || RAISONS[code]}; }
    var ls = liste(ch.lignes).map(function (x) { return T.lignes[x]; }).filter(Boolean);
    if (ch.usage === 'appeler' || !ls.length) return ecarte('sans_dose', ch.appel_texte || 'Pas de dose écrite : appeler.');
    var cat = o.norm(o.fait(c, 'animal.categorie') || '');
    if (!cat && ls.some(function (l) { return l.categorie && o.norm(l.categorie) !== 'tous'; }))
      return {question: question(T.paquet, 'animal.categorie', '', null, {besoin: besoin.id, choix: id})};
    ls = ls.filter(function (l) { var k = o.norm(l.categorie || 'tous'); return k === 'tous' || k === cat; });
    if (!ls.length) return ecarte('categorie');
    ls = ls.filter(function (l) { return T.exclues.indexOf(l.id) < 0; });
    if (!ls.length) return ecarte('condition', 'Ligne écartée.');
    var condTexte = (ch.condition && ch.condition.texte) || '';
    if (o.conditions(c, siDe(ch)) === false) return ecarte('condition', condTexte);
    var restantes = ls.filter(function (l) { return o.conditions(c, siDe(l)) !== false; });
    if (!restantes.length) return ecarte('condition', (ls[0].condition && ls[0].condition.texte) || condTexte);
    ls = restantes;
    var passe = T.passe.filter(function (x) { return x && x.produit === ch.produit; })[0];
    if (passe) return ecarte(passe.raison === 'perime' ? 'perime' : 'pas_trouve');
    var st = filtreStock(T, ch);
    if (st) return ecarte(st);
    var duChoix = siDe(ch), cond = inconnue(c, duChoix);
    ls.forEach(function (l) { if (!cond) cond = inconnue(c, siDe(l)); });
    if (cond) {
      var memeFait = duChoix.some(function (x) { return x.fait === cond.fait; });
      return {question: question(T.paquet, cond.fait, memeFait ? ch.condition.question : '', cond, {besoin: besoin.id, choix: id})};
    }
    if (ch.demande && ch.demande.fait) {
      var rep = o.fait(c, ch.demande.fait);
      if (rep === null) return {question: question(T.paquet, ch.demande.fait, ch.demande.question, null, {besoin: besoin.id, choix: id})};
      if (!oui(rep)) return ecarte('condition', condTexte);
    }
    if (ch.appeler_avant && !T.direction && !oui(o.fait(c, 'etat.direction_absente'))) return {avant: ch.appeler_avant.texte || formule(T.paquet)};
    if (ls.length > 1 && !estSuite(ls)) {
      if (ls.every(function (l) { return signature(l) === signature(ls[0]); })) ls = [ls[0]];       // doublon : la première seule
      else {
        var fait = 'ligne.' + id, voulue = c.reponses_securite[fait];
        var prise = ls.filter(function (l) { return l.id === voulue; });
        if (!prise.length) return {question: {fait: fait, question: 'Laquelle de ces situations ?', type: 'choix', regle: null, besoin: besoin.id, choix: id,
          options: ls.map(function (l) { return {v: l.id, texte: (l.condition && l.condition.texte) || l.rythme_texte || l.id}; })}};
        ls = prise;
      }
    }
    ls = ls.filter(function (l) { return T.direction ? !l.a_completer : !S6.C.ligneIncomplete(l, T.carte); });
    if (!ls.length) return ecarte('incomplet');
    return {lignes: ls.map(function (l) { return l.id; })};
  }

  /* ---------- calcul et règles de sécurité sur une liste de lignes ---------- */
  function calcul(T, ids) {
    var o = T.options;
    return S6.doses.prescrire(T.paquet, T.code, T.ctx, {brut: true, lignes: ids, debut: o.debut, velage: o.velage, quartiers: o.quartiers, onglons: o.onglons});
  }
  var AILLEURS = {reserve: 1, plafond: 1, calcul: 1};     // gérées par l'écran comme aujourd'hui
  function regles(T, ids) {
    var P = calcul(T, ids), V = S6.controles.evaluer(T.paquet, P, T.ctx), types = {};
    liste(T.paquet.regles).forEach(function (r) { types[r.id] = r.type; });
    var bloquants = {};
    liste(V.bloquants).forEach(function (b) {
      if (b.regle_id === 'QUI' || b.regle_id === 'A_COMPLETER' || AILLEURS[types[b.regle_id]]) return;
      bloquants[b.regle_id + '|' + b.ligne] = b;
    });
    var questions = S6.controles.questions(T.paquet, P, T.ctx).filter(function (q) { return q.regle && !AILLEURS[types[q.regle]]; });
    return {P: P, bloquants: bloquants, questions: questions};
  }

  /* ---------- alertes du produit retenu ---------- */
  function alertes(T, ch, ids) {
    var o = O(), out = [], e = entree(T.stock, ch.produit), pr = produitDe(T.paquet, ch.produit), ps = (pr && pr.stock) || {};
    function dire(code, niveau, texte) { out.push({code: code, niveau: niveau, texte: texte}); }
    if (ch.ordonnance_statut === 'declaree_non_vue' && T.direction) dire('ordonnance_non_vue', 'info', 'Ordonnance déclarée, pas encore vue.');
    if (ch.suivi_stock === false) return out;
    var s = e ? o.num(e.stock) : null;
    if (s === null && !(e ? e.suppose_present : ps.suppose_present)) dire('jamais_compte', 'info', "Vérifie qu'il y en a.");
    var vieux = ouvertTropVieux(e, pr, T.jour);
    if (vieux) dire('ouvert_vieux', 'orange', 'Le flacon ouvert a plus de ' + vieux + ' jours : jette-le, prends-en un neuf.');
    else if (e && e.ouvert_le && !(o.num(pr && pr.conservation && pr.conservation.apres_ouverture_j) > 0)) dire('ouverture_inconnue', 'info', 'Durée après ouverture : inconnue.');
    if (s === null) return out;
    var cond = o.num(e.contenance) > 0 ? {unite: e.unite, contenance: e.contenance, unite_contenance: e.unite_contenance}
      : ps.meme_unite && pr.conditionnement ? pr.conditionnement : {unite: e.unite};
    var total = 0, calculable = true;
    calcul(T, ids).lignes.filter(function (lp) { return ids.indexOf(lp.ligne) >= 0; }).forEach(function (lp) {
      var q = S6.doses.quantiteStock(lp, {conditionnement: cond});
      if (!q || !lp.nb) calculable = false; else total += q.quantite * lp.nb;
    });
    if (!calculable) dire('cure_inconnue', 'info', 'Quantité pour tout le traitement : à vérifier.');
    else if (total > s - (o.num(e.stock_perime) || 0) + 1e-9) dire('cure_courte', 'orange', "Il n'y en a pas assez pour tout le traitement : en commander.");
    return out;
  }

  /* ---------- S6.choix.choisir ---------- */
  function choisir(paquet, code, contexte, stock, options) {
    var o = O(), carte = carteDe(paquet, code), besoins = besoinsDe(carte);
    if (!besoins.length) return {v7: false};
    var opts = options || {}, ctx = contexteDeTravail(contexte);
    var T = {paquet: paquet, code: code, carte: carte, lignes: lignesDeCarte(carte), ctx: ctx, stock: stock || null, options: opts,
      direction: ctx.utilisateur.direction, jour: jourDe(ctx.maintenant), passe: liste(opts.passe), exclues: liste(opts.exclues), force: opts.force || {}};
    poserFait(ctx, PREVU, false);
    /* un poids Horizon trop vieux ne décide d'aucun produit : il est redemandé (même règle que le calcul de la dose) */
    if (o.fait(ctx, 'animal.poids_kg') !== null && calcul(T, []).poids_kg === null) {
      ctx.animal.poids_kg = null; delete ctx.reponses_securite['animal.poids_kg'];
    }
    var questions = [], resultats = {}, retenues = [];
    function ajouterQuestion(q) { if (!questions.some(function (x) { return x.fait === q.fait; })) questions.push(q); }

    /* lignes hors besoin (aucun choix ne les cite) */
    var citees = {};
    besoins.forEach(function (b) { liste(b.choix).forEach(function (ch) { liste(ch.lignes).forEach(function (id) { citees[id] = 1; }); }); });
    function horsBesoin() {
      var ids = [], sans = [], qs = [], cat = o.norm(o.fait(ctx, 'animal.categorie') || '');
      liste(carte.lignes).forEach(function (l) {
        if (citees[l.id] || Number(l.choix) === 2 || T.exclues.indexOf(l.id) >= 0) return;
        var k = o.norm(l.categorie || 'tous');
        if (k !== 'tous' && cat && k !== cat) return;
        var c = o.conditions(ctx, siDe(l));
        if (c === false) return;
        var incomplete = T.direction ? !!l.a_completer : S6.C.ligneIncomplete(l, carte);
        if (k !== 'tous' && !cat) { if (!incomplete) qs.push(question(paquet, 'animal.categorie', '', null, {besoin: null})); return; }
        if (c === null) { if (!incomplete) { var x = inconnue(ctx, siDe(l)); qs.push(question(paquet, x.fait, '', x, {besoin: null, ligne: l.id})); } return; }
        if (incomplete) sans.push({ligne: l.id, produit_nom: l.produit_nom || ''}); else ids.push(l.id);
      });
      return {ids: ids, sans: sans, questions: qs};
    }
    var hors = horsBesoin();

    var exiges = {};
    besoins.forEach(function (b) { if (b.exige) exiges[b.exige] = 1; });
    var premiers = function (b) { return exiges[b.id] || b.id === ANTIBIOTIQUE; };
    var ordre = besoins.filter(premiers).concat(besoins.filter(function (b) { return !premiers(b); }));

    ordre.forEach(function (b) {
      var R = {id: b.id, titre: b.titre || '', etat: '', retenu: null, produit: null, produit_nom: '', pourquoi: '', lignes: [], ecartes: [], autres: [], alertes: [], appel: null};
      resultats[b.id] = R;
      var rien = b.si_rien || {type: 'appeler', texte: ''};
      function appeler(texte, cite) { R.etat = 'appeler'; R.appel = {texte: texte || formule(paquet), cite: cite || []}; }
      function enAttente(q) { R.etat = 'question'; ajouterQuestion(q); }

      if (b.exige) {
        var x = resultats[b.exige];
        if (x && (x.etat === 'question' || x.etat === 'attente' || x.etat === 'appeler_avant')) { R.etat = 'attente'; return; }
        if (x && x.etat === 'sans' && x.refus) { R.etat = 'sans'; return; }
        if (!x || x.etat !== 'retenu' || (b.exige === ANTIBIOTIQUE && !oui(o.fait(ctx, PREVU)))) { appeler(b.exige_texte); return; }
      }
      /* conditions sur « antibiotique prévu » : tant que l'antibiotique n'est pas décidé, on ne choisit rien d'autre à sa place */
      var ab = resultats[ANTIBIOTIQUE];
      var depend = liste(b.choix).some(function (ch) {
        return [ch].concat(liste(ch.lignes).map(function (id) { return T.lignes[id]; })).some(function (y) { return siDe(y).some(function (f) { return f.fait === PREVU; }); });
      });
      if (b.id !== ANTIBIOTIQUE && depend && ab && (ab.etat === 'question' || ab.etat === 'attente' || ab.etat === 'appeler_avant')) { R.etat = 'attente'; return; }

      if (b.demande && b.demande.fait) {
        var rep = o.fait(ctx, b.demande.fait);
        if (rep === null) { enAttente(question(paquet, b.demande.fait, b.demande.question, null, {besoin: b.id})); return; }
        if (!oui(rep)) { R.etat = 'sans'; R.refus = true; return; }
      }
      /* gravité (S6.C.FAITS_APPEL) : « non » ferme le besoin en entier, sans réponse on demande avant toute dose */
      var graves = [];
      liste(b.choix).forEach(function (ch) {
        [ch].concat(liste(ch.lignes).map(function (id) { return T.lignes[id]; })).forEach(function (y) {
          siDe(y).forEach(function (f) { if (liste(S6.C.FAITS_APPEL).indexOf(f.fait) >= 0) graves.push({cond: f, ch: ch}); });
        });
      });
      for (var g = 0; g < graves.length; g++) {
        var v = o.condition(ctx, graves[g].cond);
        if (v === false) { appeler(rien.texte); return; }
        if (v === null) { enAttente(question(paquet, graves[g].cond.fait, graves[g].ch.condition && graves[g].ch.condition.question, graves[g].cond, {besoin: b.id})); return; }
      }

      var choix = ordonner(b.choix, T.stock, T.force[b.id]), cite = [], avant = null, retenu = null;
      for (var i = 0; i < choix.length; i++) {
        var ch = choix[i], ex = examiner(T, b, ch);
        var ecarter = function (code2, raison) { R.ecartes.push({choix: ch.id, produit: ch.produit, produit_nom: ch.produit_nom || '', code: code2, raison: raison}); };
        if (ex.code) { ecarter(ex.code, ex.raison); if (ex.code === 'sans_dose' && ch.appel_texte) cite.push(ch.appel_texte); continue; }
        if (ex.question) { enAttente(ex.question); return; }
        if (ex.avant) { avant = ex.avant; retenu = ch; break; }
        var deja = hors.ids.concat(retenues), base = regles(T, deja), avec = regles(T, deja.concat(ex.lignes));
        var nouveau = Object.keys(avec.bloquants).filter(function (k) { return !base.bloquants[k]; })[0];
        if (nouveau) { ecarter('regle', avec.bloquants[nouveau].message); continue; }
        var connus = base.questions.map(function (q) { return q.fait; });
        var q = avec.questions.filter(function (y) { return connus.indexOf(y.fait) < 0; })[0];
        if (q) { q.besoin = b.id; q.choix = ch.id; enAttente(q); return; }
        retenu = ch; R.lignes = ex.lignes; break;
      }
      if (!retenu) {
        if (rien.type === 'sans') { R.etat = 'sans'; R.pourquoi = rien.texte || ''; } else appeler(rien.texte, cite);
        return;
      }
      R.retenu = retenu.id; R.produit = retenu.produit || null; R.produit_nom = retenu.produit_nom || ''; R.pourquoi = retenu.pourquoi || '';
      if (avant) { R.etat = 'appeler_avant'; R.appel = {texte: avant, cite: []}; }
      else {
        R.etat = 'retenu';
        retenues = retenues.concat(R.lignes);
        R.alertes = alertes(T, retenu, R.lignes);
      }
      /* les autres choix possibles sans nouvelle question (« Choisir un autre » ; la veine, pour Kevin et Xavier) */
      R.autres = choix.filter(function (ch2) {
        if (ch2.id === retenu.id || R.ecartes.some(function (e) { return e.choix === ch2.id; })) return false;
        var e2 = examiner(T, b, ch2);
        if (!e2.lignes) return false;
        return T.direction || calcul(T, e2.lignes).lignes.some(function (lp) { return e2.lignes.indexOf(lp.ligne) >= 0 && !lp.reserve; });
      }).map(function (ch2) { return {choix: ch2.id, produit: ch2.produit, produit_nom: ch2.produit_nom || '', texte: ch2.pourquoi || (ch2.condition && ch2.condition.texte) || ''}; });

      if (b.id === ANTIBIOTIQUE && R.etat === 'retenu') {
        var prevu = calcul(T, R.lignes).lignes.some(function (lp) { return R.lignes.indexOf(lp.ligne) >= 0 && !lp.reserve && lp.etat !== 'a_completer' && RETENUES[lp.etat]; });
        poserFait(ctx, PREVU, prevu);
      }
    });

    /* pas d'antibiotique possible : un salarié ne valide rien d'autre (ni anti-inflammatoire, ni bouchon seul) */
    var bloque = null, ab = resultats[ANTIBIOTIQUE];
    if (ab && !T.direction && (ab.etat === 'appeler' || ab.etat === 'appeler_avant' || ab.etat === 'question')) {
      if (ab.etat !== 'question') bloque = {besoin: ANTIBIOTIQUE, texte: (ab.appel && ab.appel.texte) || formule(paquet)};
      besoins.forEach(function (b) {
        var R = resultats[b.id];
        if (b.id !== ANTIBIOTIQUE && (R.etat === 'retenu' || (R.etat === 'question' && bloque))) {
          if (R.etat === 'question') questions = questions.filter(function (q) { return q.besoin !== b.id; });
          R.etat = 'attente'; R.retenu = null; R.produit = null; R.produit_nom = ''; R.pourquoi = ''; R.lignes = []; R.autres = []; R.alertes = [];
        }
      });
    }
    hors = horsBesoin();
    hors.questions.forEach(ajouterQuestion);
    var ids = hors.ids.slice();
    besoins.forEach(function (b) { delete resultats[b.id].refus; ids = ids.concat(resultats[b.id].lignes); });
    var faits = {}; faits[PREVU] = oui(o.fait(ctx, PREVU));
    return {v7: true, besoins: besoins.map(function (b) { return resultats[b.id]; }),
      lignes: liste(carte.lignes).map(function (l) { return l.id; }).filter(function (id) { return ids.indexOf(id) >= 0; }),
      a_demander: questions.map(function (q) { return q.fait; }), questions: questions, bloque: bloque, sans_dose: hors.sans, faits: faits};
  }

  /* ---------- S6.choix.choixDeLigne → {carte: code, besoin: objet, choix: objet} | null ---------- */
  function choixDeLigne(paquet, idLigne) {
    var codes = Object.keys((paquet && paquet.cartes) || {});
    for (var i = 0; i < codes.length; i++) {
      var bs = besoinsDe(paquet.cartes[codes[i]]);
      for (var j = 0; j < bs.length; j++) {
        var ch = liste(bs[j].choix).filter(function (c) { return liste(c.lignes).indexOf(idLigne) >= 0; })[0];
        if (ch) return {carte: codes[i], besoin: bs[j], choix: ch};
      }
    }
    return null;
  }

  /* ---------- S6.choix.verifier : ce qui est interdit dans une prescription déjà faite ---------- */
  function verifier(paquet, code, prescription, contexte, stock) {
    var o = O(), carte = carteDe(paquet, code), besoins = besoinsDe(carte), out = [];
    if (!besoins.length) return out;
    var ctx = contexteDeTravail(contexte), dir = ctx.utilisateur.direction, jour = jourDe(ctx.maintenant), src = lignesDeCarte(carte);
    var lignes = liste(prescription && prescription.lignes).filter(function (lp) { return RETENUES[lp.etat]; });
    var infos = lignes.map(function (lp) {
      var x = null;
      besoins.forEach(function (b) { liste(b.choix).forEach(function (ch) { if (!x && liste(ch.lignes).indexOf(lp.ligne) >= 0) x = {besoin: b, choix: ch}; }); });
      return {lp: lp, l: src[lp.ligne] || null, besoin: x && x.besoin, choix: x && x.choix};
    });
    function dire(codeE, i, message) { out.push({code: codeE, ligne: i.lp.ligne, produit: i.lp.produit || (i.choix && i.choix.produit) || null, message: message}); }
    function faisable(i) { return i.lp.etat === 'ok' || i.lp.etat === 'texte' || (dir && i.lp.etat === 'reserve'); }
    poserFait(ctx, PREVU, infos.some(function (i) { return i.besoin && i.besoin.id === ANTIBIOTIQUE && faisable(i); }));

    besoins.forEach(function (b) {
      var du = infos.filter(function (i) { return i.besoin === b; });
      if (!du.length) return;
      du.forEach(function (i) { if (i.choix !== du[0].choix) dire('DEUX_CHOIX', i, 'Deux produits pour un même besoin (' + (b.titre || b.id) + ') : un seul.'); });
      if (b.exige && !infos.some(function (i) { return i.besoin && i.besoin.id === b.exige && faisable(i); }))
        du.forEach(function (i) { dire('EXIGE', i, b.exige_texte || formule(paquet)); });
    });
    var premieres = {};
    infos.forEach(function (i) {
      var l = i.l, ch = i.choix, b = i.besoin, cibles = [l, ch].filter(Boolean);
      var faux = cibles.some(function (y) { return o.conditions(ctx, siDe(y)) === false; }) ||
        [ch && ch.demande, b && b.demande].some(function (d) { return d && d.fait && non(o.fait(ctx, d.fait)); });
      if (faux) dire('CONDITION', i, 'La condition de cette ligne n\'est pas remplie : ' + txt((l && l.condition && l.condition.texte) || (ch && ch.condition && ch.condition.texte)));
      if (!ch) return;
      var e = entree(stock, ch.produit);
      if (e) {
        var s = o.num(e.stock), perime = o.num(e.stock_perime) || 0;
        if ((perime > 0 && s !== null && s - perime <= 0) || (e.perime_le && jour && String(e.perime_le).slice(0, 10) < jour)) dire('PERIME', i, 'Produit périmé : ne pas l\'utiliser.');
      }
      if (l && !(o.num(l.debut_h) > 0)) {
        if (premieres[ch.id]) dire('PLUSIEURS_LIGNES', i, 'Deux lignes « au choix » du même produit : une seule.');
        premieres[ch.id] = 1;
      }
      if (ch.appeler_avant && !dir && !oui(o.fait(ctx, 'etat.direction_absente'))) dire('APPELER_AVANT', i, ch.appeler_avant.texte || formule(paquet));
    });
    return out;
  }

  S6.choix = {choisir: choisir, verifier: verifier, choixDeLigne: choixDeLigne};
  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
