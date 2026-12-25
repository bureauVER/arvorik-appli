/* Arvorik v0.6.0 – santé v6 – HORIZON (lot 1) : l'animal lu dans la liste santé, les réponses que les données connaissent déjà
   (« Le robot dit… ») et la piste. JS pur : navigateur, Node (tests) et Apps Script V8. Contrat : docs/sante_v6.md § 4 et § 5.

     animal(ligne, extra?) → Animal         ligne de la liste santé (jour().sante.vaches, bloc « v6 » compris), bovin signalé,
                                             veau, ou Animal déjà fait ; extra = {categorie, source, maintenant, genere|donnees_le, age_j…}
     propose(paquet, idCase, contexte) → {r, dit, + origine, genre, frais, donnee_le, valeur, confirmer, robot_seul} | null
     indice(paquet, idCase, contexte) → {dit, origine, frais, donnee_le} | null   ce que le robot sait, sans répondre à la place
     regle(paquet, idCase, contexte) → {r, dit, origine: 'regle', reglage, liste, prenom} | null   réponse d'office selon la personne
     piste(paquet, animal, {maintenant}?) → {arbre, titre, dit: [..], case, depuis} | null
     evaluer(expression, contexte) → true | false | null           (null = inconnu)

   Règles (rien d'inventé) :
   - Une réponse n'est proposée que si la table de pré-remplissage du paquet (paquet.preremplissage, faite par le lot 1 à partir
     des seuils ÉCRITS dans le texte de la case) dit quelle donnée répond et avec quel seuil. Pas d'entrée → pas de proposition.
   - Un fait inconnu (null) ne propose rien. Deux températures qui ne disent pas la même chose (« accord ») : rien.
   - « frais » : la donnée a moins de 24 h (Horizon : heure de la liste santé, animal.donnees_le ; mesure : heure de la saisie).
     Le moteur s'en sert pour sauter la question (décision de Kevin du 20/12, réglage sante.v6.prerempli).
   - Exceptions écrites dans les DONNÉES (pas dans ce code) : « usage: jamais » (le robot ne répond jamais : urgence, températures),
     « confirmer: true » (proposé, jamais sauté), « robot_seul: [réponses] » (le robot ne répond seul que dans le sens qui bloque,
     ex. « pleine » ; l'autre sens est seulement proposé), « usage: piste » (sert à la piste et à l'indice, jamais de réponse),
     « usage: regle » (pas une donnée : réponse d'office selon la personne et un réglage, voir H.regle ; jamais proposée ici).
   Forme d'une entrée (paquet.preremplissage["A-0.1/03"]) :
     {donnee, op, valeur} ou {si: Expr}, {si_non: Expr}?, oui, non?, cas?: [{si: Expr, r, dit?, confirmer?}], dit, dit_oui?, dit_non?,
     origine: horizon|mesure|fiche, genre: calendrier|etat|categorie|historique|mesure, confirmer?, robot_seul?, usage?, texte_case,
     seuil_ecrit.  Expr = Fait {fait, op, valeur} | [Expr…] (toutes) | {tous: [..]} | {un: [..]} | {accord: [..]} (toutes vraies ou
     toutes fausses, sinon inconnu).
   « dit » : phrase courte lue après « Le robot dit : » ; {animal.x} ou {etat.x} = la valeur ; {v} = la 1re valeur ; {s} = pluriel. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var H = S6.horizon = {};
  function C() { return S6.C || {}; }
  function O() { return S6.outils || {}; }
  var JOUR_MS = 24 * 3600000;
  var QUARTIERS = {AVG: 'avant gauche', AVD: 'avant droit', ARG: 'arrière gauche', ARD: 'arrière droit'};

  function liste(x) { return Array.isArray(x) ? x : []; }
  function num(v) {
    if (O().num) return O().num(v);
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null;
  }
  function norm(s) { return O().norm ? O().norm(s) : String(s === null || s === undefined ? '' : s).toLowerCase().trim(); }
  function msDe(iso) { if (!iso) return null; var n = new Date(iso).getTime(); return isFinite(n) ? n : null; }
  function bool(v) {
    if (v === true || v === false) return v;
    var t = norm(v); return /^(oui|vrai|true|1)$/.test(t) ? true : /^(non|faux|false|0)$/.test(t) ? false : null;
  }
  function fait(ctx, ch) {
    if (O().fait) return O().fait(ctx, ch);
    var o = ctx, p = String(ch).split('.');
    for (var i = 0; i < p.length; i++) { if (o === null || o === undefined || typeof o !== 'object') return null; o = o[p[i]]; }
    return o === undefined ? null : o;
  }

  /* ---------- expressions à trois valeurs (vrai, faux, inconnu) ---------- */
  H.evaluer = function evaluer(x, ctx) {
    if (x === null || x === undefined) return null;
    if (Array.isArray(x)) return evaluer({tous: x}, ctx);
    if (x.tous || x.un || x.accord) {
      var l = liste(x.tous || x.un || x.accord).map(function (y) { return evaluer(y, ctx); });
      var vrai = 0, faux = 0;
      l.forEach(function (v) { if (v === true) vrai++; else if (v === false) faux++; });
      if (!l.length) return null;
      if (x.tous) return faux ? false : (vrai === l.length ? true : null);
      if (x.un) return vrai ? true : (faux === l.length ? false : null);
      return vrai === l.length ? true : (faux === l.length ? false : null);          // accord
    }
    var ch = x.fait || x.donnee;
    if (ch && O().condition) return O().condition(ctx, {fait: ch, op: x.op || '=', valeur: x.valeur});
    return null;
  };
  /* chemins des faits lus par une expression ou une entrée */
  function faitsDe(x, out) {
    out = out || [];
    if (Array.isArray(x)) { x.forEach(function (y) { faitsDe(y, out); }); return out; }
    if (!x || typeof x !== 'object') return out;
    var ch = x.fait || x.donnee;
    if (typeof ch === 'string' && out.indexOf(ch) < 0) out.push(ch);
    ['tous', 'un', 'accord', 'si', 'si_non'].forEach(function (k) { if (x[k]) faitsDe(x[k], out); });
    liste(x.cas).forEach(function (k) { if (k) faitsDe(k.si !== undefined ? k.si : exprDe(k), out); });
    return out;
  }
  function exprDe(e) { return e.si !== undefined ? e.si : (e.donnee || e.fait ? {fait: e.donnee || e.fait, op: e.op, valeur: e.valeur} : null); }

  /* ---------- « dit » : la phrase lue après « Le robot dit : » ---------- */
  function joli(ch, v) {
    if (v === null || v === undefined) return '?';
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    if (/quartier/.test(ch) && QUARTIERS[String(v).toUpperCase()]) return QUARTIERS[String(v).toUpperCase()];
    if (typeof v === 'number') {
      if (Math.abs(v) >= 10000 && Math.round(v) === v) return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      return O().fr ? O().fr(v) : String(v).replace('.', ',');
    }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    if (m) return m[3] + '/' + m[2];
    return String(v);
  }
  function remplir(modele, ctx, faits) {
    if (!modele) return '';
    var premier = faits.length ? fait(ctx, faits[0]) : null;
    return String(modele)
      .replace(/\{((?:animal|etat|utilisateur)(?:\.[a-z0-9_]+)+)\}/gi, function (m, ch) { return joli(ch, fait(ctx, ch)); })
      .replace(/\{v\}/g, function () { return joli(faits[0] || '', premier); })
      .replace(/\{s\}/g, function () { var n = num(premier); return n !== null && Math.abs(n) >= 2 ? 's' : ''; });
  }

  /* ---------- fraîcheur des données (moins de 24 h) ---------- */
  function fraicheur(ctx, faits) {
    var t = msDe(ctx && ctx.maintenant), frais = true, le = null, lus = 0;
    faits.forEach(function (ch) {
      var v = fait(ctx, ch);
      if (v === null || v === undefined) return;
      lus++;
      var quand;
      if (/^animal\./.test(ch)) quand = ctx.animal && ctx.animal.donnees_le;
      else if (/^etat\./.test(ch)) { var k = ch.split('.')[1]; quand = ctx.mesures_le && ctx.mesures_le[k] ? ctx.mesures_le[k] : (ctx.maintenant || null); }
      else quand = ctx.maintenant || null;
      var q = msDe(quand);
      /* moins de 24 h ; une heure de donnée plus de 2 h dans le futur (horloge fausse) n'est pas crue */
      if (t === null || q === null || t - q >= JOUR_MS || q - t > 2 * 3600000) frais = false;
      if (q !== null && (le === null || q > msDe(le))) le = quand;
    });
    return {frais: lus > 0 && frais, le: le};
  }

  /* ---------- la réponse d'une entrée ---------- */
  function reponseDe(e, ctx) {
    if (!e || typeof e !== 'object' || e.usage === 'jamais' || e.usage === 'regle') return null;
    var faits = faitsDe(e), r = null, dit = null, confirmer = !!e.confirmer;
    if (Array.isArray(e.cas)) {
      var bons = e.cas.filter(function (k) { return k && H.evaluer(k.si !== undefined ? k.si : exprDe(k), ctx) === true; });
      var rs = []; bons.forEach(function (k) { if (rs.indexOf(k.r) < 0) rs.push(k.r); });
      if (rs.length !== 1) return null;                       // aucune, ou plusieurs (limite écrite des deux côtés) : rien
      r = rs[0]; dit = bons[0].dit || e.dit; confirmer = confirmer || bons.some(function (k) { return !!k.confirmer; });
    } else {
      var v = H.evaluer(exprDe(e), ctx);
      if (v === true && e.oui) { r = e.oui; dit = e.dit_oui || e.dit; }
      else if (e.non && (e.si_non !== undefined ? H.evaluer(e.si_non, ctx) === true : v === false)) { r = e.non; dit = e.dit_non || e.dit; }
      else return null;
    }
    var connus = faits.filter(function (ch) { var w = fait(ctx, ch); return w !== null && w !== undefined; });
    var valeur = null;
    if (connus.length === 1) valeur = fait(ctx, connus[0]);
    else if (connus.length > 1) { valeur = {}; connus.forEach(function (ch) { valeur[ch] = fait(ctx, ch); }); }
    var f = fraicheur(ctx, connus);
    var seul = Array.isArray(e.robot_seul) ? e.robot_seul.slice() : null;
    return {r: r, dit: remplir(dit, ctx, connus), origine: e.origine || 'horizon', genre: e.genre || '',
      confirmer: confirmer || (seul !== null && seul.indexOf(r) < 0), robot_seul: seul,
      frais: f.frais, donnee_le: f.le, valeur: valeur, faits: connus};
  }
  function casePaquet(P, id) {
    var a = P && P.arbres && P.arbres[String(id).split('/')[0]];
    return a && a.cases ? a.cases[id] || null : null;
  }

  H.propose = function (P, id, ctx) {
    var e = P && P.preremplissage && P.preremplissage[id];
    if (!e || e.usage === 'piste' || e.usage === 'jamais' || e.usage === 'regle') return null;
    var p = reponseDe(e, ctx || {});
    if (!p) return null;
    var c = casePaquet(P, id);
    if (c && liste(c.sorties).map(function (s) { return s.r; }).indexOf(p.r) < 0) return null;
    return p;
  };
  /* réponse donnée d'office par une règle de Kevin selon la PERSONNE (pas une donnée du robot) : entrée « usage: regle »
       {usage: 'regle', reglage: <clé d'un réglage « prénoms »>, non: <réponse d'office>, dit: '… {liste} …', source}
     La personne (ctx.utilisateur.prenom) n'est pas dans la liste du réglage (ctx.reglages[reglage], vide → défaut du contrat,
     S6.C.pour) → {r, dit, origine: 'regle', reglage, liste, prenom}. Dans la liste, ou personne inconnue → null : la question
     est posée. Ex. Mastigram+ : seulement Xavier (décision de Kevin du 20/12, QK-09) → « Test possible ? » = « Non » (sans test). */
  H.regle = function (P, id, ctx) {
    var e = P && P.preremplissage && P.preremplissage[id], c = ctx || {};
    if (!e || e.usage !== 'regle' || typeof e.reglage !== 'string' || !e.reglage || e.non === undefined || e.non === null) return null;
    var regl = c.reglages && typeof c.reglages === 'object' ? c.reglages : {};
    var v = Object.prototype.hasOwnProperty.call(regl, e.reglage) ? regl[e.reglage] : undefined;
    var prenom = c.utilisateur && c.utilisateur.prenom ? String(c.utilisateur.prenom) : null;
    var dans = C().pour ? C().pour(v, prenom, e.reglage) : null;
    if (dans !== false) return null;
    var cs = casePaquet(P, id);
    if (cs && liste(cs.sorties).map(function (s) { return s.r; }).indexOf(e.non) < 0) return null;
    var brut = v === undefined || v === null || String(v).trim() === '' ? ((C().REGLAGES || {})[e.reglage] || '') : v;
    var noms = O().liste ? O().liste(brut) : String(brut).split(/\s*;\s*/);
    if (noms.length === 1 && /^(non|personne)$/i.test(noms[0])) noms = [];
    var lib = noms.length ? noms.join(' ou ') : 'personne';
    return {r: e.non, dit: String(e.dit || '').replace(/\{liste\}/g, lib), origine: 'regle', reglage: e.reglage, liste: lib, prenom: prenom};
  };
  H.indice = function (P, id, ctx) {
    var e = P && P.preremplissage && P.preremplissage[id];
    if (!e || e.usage !== 'piste') return null;
    var p = reponseDe(e, ctx || {});
    return p ? {dit: p.dit, origine: p.origine, frais: p.frais, donnee_le: p.donnee_le} : null;
  };

  /* ---------- la piste (« Piste : Mamelle (A-1.1) ») ----------
     On parcourt l'arbre d'entrée puis l'examen d'entrée de l'animal avec les seules réponses que les données connaissent ; une
     question sans réponse connue suit « Non » (on cherche plus loin, rien n'est conclu) ; la première réponse connue qui mène à
     un renvoi hors de l'arbre d'entrée donne la piste. Ce n'est qu'une piste : le diagnostic pose toutes ses questions. */
  function suivante(P, vers) {
    if (P.arbres[vers]) { var a = P.arbres[vers]; return a.cases[a.depart] || null; }
    return casePaquet(P, vers);
  }
  H.piste = function (P, animal, o) {
    if (!P || !P.arbres || !animal) return null;
    var ent = C().ARBRE_ENTREE || 'A-0', a0 = P.arbres[ent];
    if (!a0) return null;
    var ctx = {animal: animal, etat: {}, maintenant: (o && o.maintenant) || null, reponses_securite: {}};
    var c = a0.cases[a0.depart], via = null;
    for (var n = 0; n < 300 && c; n++) {
      var sorties = liste(c.sorties), arbreIci = String(c.id).split('/')[0];
      if (c.t === 'question') {
        var e = P.preremplissage && P.preremplissage[c.id], p = e ? reponseDe(e, ctx) : null;
        var s = p ? sorties.filter(function (x) { return x.r === p.r; })[0] : null;
        if (s) via = {case: c.id, dit: p.dit};
        else { s = sorties.filter(function (x) { return norm(x.r) === 'non'; })[0]; via = null; }
        if (!s) return null;
        c = suivante(P, s.vers);
      } else if (c.t === 'renvoi') {
        var cibles = liste(c.arbres).filter(function (x) { return P.arbres[x]; });
        /* sans réponse connue on s'arrête, sauf au passage « Quel animal ? » → examen d'entrée dans l'arbre d'entrée
           (depuis le 25/12, une vache va de « couchée ? » → « Non » au renvoi sans qu'une donnée ait répondu) */
        if (!cibles.length || (!via && arbreIci !== ent)) return null;
        if (arbreIci === ent) {                                  // « Quel animal ? » : on entre dans l'examen de l'animal
          if (cibles.length !== 1) return null;
          c = suivante(P, cibles[0]); via = null; continue;
        }
        var cible = P.arbres[cibles[0]];
        return {arbre: cible.id || cibles[0], titre: cible.titre || cibles[0], dit: via.dit ? [via.dit] : [], case: c.id, depuis: via.case};
      } else if ((c.t === 'observation' || c.t === 'action') && sorties.length) {
        c = suivante(P, sorties[sorties.length - 1].vers);
      } else return null;
    }
    return null;
  };

  /* ---------- l'animal ---------- */
  function categorieDe(texte, lactation) {
    var t = norm(texte);
    if (/veau|velle|taurillon/.test(t)) return 'veau';
    if (/genisse/.test(t)) return 'genisse';
    if (/vache|tarie|lactation|\bvl\b|primipare|multipare/.test(t)) return 'vache';
    if (!t && num(lactation) !== null && num(lactation) >= 1) return 'vache';
    return null;
  }
  /* quartier en alerte écrit dans un critère ou une raison Horizon : « Conductivité AvG », « conductivité avant gauche » */
  function quartiersDe(textes) {
    var out = [];
    liste(textes).forEach(function (x) {
      var t = norm(x);
      if (!/conductivit/.test(t)) return;
      var m = /\b(av|ar)\s*([gd])\b/.exec(t) || /\b(avant|arriere)\s+(gauche|droit)/.exec(t);
      if (!m) return;
      var code = (m[1].slice(0, 2) === 'av' ? 'AV' : 'AR') + (m[2].charAt(0) === 'g' ? 'G' : 'D');
      if (out.indexOf(code) < 0) out.push(code);
    });
    return out;
  }
  function baisse(d24, normale) {
    var a = num(d24), b = num(normale);
    if (a === null || b === null || !(b > 0)) return null;
    return Math.round((1 - a / b) * 100);
  }
  /* dernières 24 h en % de la normale (médiane J-14 à J-7 écrite chaque matin par le PC des robots) ; pas arrondie à l'entier
     (74,6 % reste sous 75 %) : seulement débarrassée du bruit des flottants */
  function pctNormale(d24, normale) {
    var a = num(d24), b = num(normale);
    if (a === null || b === null || !(b > 0) || a < 0) return null;
    return Math.round(a / b * 100 * 1e4) / 1e4;
  }
  var CHAMPS = ['numero', 'nom', 'sexe', 'age_j', 'lactation', 'jours_lactation', 'tarie', 'gestante', 'gestation_j', 'inseminee', 'poids_kg',
    'poids_source', 'poids_date', 'au_robot', 'propylene_robot', 'lot', 'cellules', 'quartier_alerte', 'quartiers', 'alertes_robot', 'mesures',
    'normale', 'source', 'donnees_le', 'mammites_lactation', 'derniere_mammite', 'activite', 'rumination_pct_normale', 'ingestion_pct_normale',
    'derniere_traite', 'traite_recente', 'resultat_labo', 'resultat_labo_recu', 'prelevement_le'];
  /* la dernière traite RÉELLE date de moins de n heures (réglage sante.v6.traite_recente_h) : elle était debout au robot.
     Jamais « faux » : une traite ancienne ou inconnue ne dit pas qu'elle est couchée ; une heure dans le futur n'est pas crue. */
  function traiteRecente(derniere, maintenant, heures) {
    var d = msDe(derniere), t = msDe(maintenant), n = num(heures);
    if (n === null) n = num((C().REGLAGES || {})['sante.v6.traite_recente_h']);
    if (d === null || t === null || n === null || d > t) return null;
    return t - d < n * 3600000 ? true : null;
  }
  H.animal = function (ligne, extra) {
    var L = ligne || {}, X = extra || {}, v6 = (L.v6 && typeof L.v6 === 'object') ? L.v6 : {};
    var g = function (k) { return v6[k] !== undefined && v6[k] !== null ? v6[k] : (L[k] !== undefined ? L[k] : null); };
    var lact = num(L.lactation), cat = categorieDe(L.categorie || L.cat || '', lact);
    var jours = num(L.jours_lactation !== undefined ? L.jours_lactation : L.jours);
    var catTexte = norm(L.categorie || '');
    var tarie = bool(g('tarie'));
    if (tarie === null && /tarie/.test(catTexte)) tarie = true;
    else if (tarie === null && /lactation/.test(catTexte)) tarie = false;
    /* quartiers : bloc v6 d'abord (alerte du robot), sinon critères et raisons d'Horizon */
    var q = v6.quartiers && typeof v6.quartiers === 'object' ? v6.quartiers : (L.quartiers && typeof L.quartiers === 'object' ? L.quartiers : null);
    var enAlerte = [];
    if (q) Object.keys(QUARTIERS).forEach(function (k) { var x = q[k]; if (x && (x.alerte === true || (typeof x.alerte === 'string' && x.alerte && bool(x.alerte) !== false))) enAlerte.push(k); });
    if (!enAlerte.length) enAlerte = quartiersDe(liste(L.criteres).concat(liste(L.pourquoi)));
    if (!enAlerte.length && L.quartier_alerte) enAlerte = [String(L.quartier_alerte).toUpperCase()];
    /* inséminée (décision de Kevin du 20/12 : inséminée = gestante possible) : bloc v6, sinon l'état de reproduction d'Horizon ;
       une vache confirmée gestante a été inséminée ; sinon inconnu (null) */
    var inseminee = bool(g('inseminee'));
    if (inseminee === null && /ins[eé]min/i.test(String(L.reproduction || ''))) inseminee = true;
    if (inseminee === null && bool(g('gestante')) === true) inseminee = true;
    var poids = num(g('poids_kg'));
    var m = L.mesures || null, nm = L.normale || null, d24 = (m && m.dernieres_24h) || {};
    var a = {
      numero: L.numero !== undefined && L.numero !== null ? String(L.numero) : (L.animal !== undefined && L.animal !== null ? String(L.animal) : ''),
      nom: L.nom || '', categorie: cat, sexe: L.sexe || null, age_j: num(L.age_j),
      lactation: lact, jours_lactation: jours, tarie: tarie,
      gestante: bool(g('gestante')), gestation_j: num(g('gestation_j')), inseminee: inseminee,
      poids_kg: poids, poids_source: poids !== null ? (L.poids_source || 'horizon') : null, poids_date: g('poids_date'),
      au_robot: bool(g('au_robot')), propylene_robot: g('propylene_robot'), lot: g('lot') || '', cellules: num(g('cellules')),
      quartier_alerte: enAlerte[0] || null, quartiers_alerte: enAlerte, quartiers: q || {},
      alertes_robot: liste(v6.alertes_robot || L.alertes_robot).slice(), criteres: liste(L.criteres).slice(),
      mesures: m, normale: nm, activite: g('activite'), mammites_lactation: num(g('mammites_lactation')), derniere_mammite: g('derniere_mammite'),
      rumination_baisse_pct: baisse(d24.rumination, nm && nm.rumination), lait_baisse_pct: baisse(d24.lait, nm && nm.lait),
      ingestion_baisse_pct: baisse(d24.ingestion, nm && nm.ingestion),
      rumination_pct_normale: pctNormale(d24.rumination, nm && nm.rumination), ingestion_pct_normale: pctNormale(d24.ingestion, nm && nm.ingestion),
      traitement: L.traitement || null, reproduction: L.reproduction || '',
      derniere_traite: g('derniere_traite'), traite_recente: null, resultat_labo: g('resultat_labo'), resultat_labo_recu: bool(g('resultat_labo_recu')),
      prelevement_le: g('prelevement_le'),
      source: X.source || L.source || (L.signale || L.motifs ? 'signale' : (L.v6 || L.mesures || L.criteres ? 'horizon' : 'manuel')),
      donnees_le: X.donnees_le || X.genere || L.donnees_le || L.genere || null
    };
    if (a.au_robot === null && L.robot !== undefined && L.robot !== null && String(L.robot).trim()) a.au_robot = true;
    /* âge d'un veau : donné, ou calculé depuis la naissance avec l'heure donnée (jamais l'horloge cachée) */
    var naissance = X.naissance || L.naissance || L.date_naissance || null, quand = msDe(X.maintenant);
    if (a.age_j === null && naissance && quand !== null && msDe(naissance) !== null) a.age_j = Math.floor((quand - msDe(naissance)) / JOUR_MS);
    /* ce que l'appelant sait mieux (fiche du veau, réponse de sante.v6_animal…) passe devant */
    Object.keys(X).forEach(function (k) { if (CHAMPS.indexOf(k) >= 0 && X[k] !== undefined) a[k] = X[k]; });
    if (X.categorie) a.categorie = categorieDe(X.categorie, a.lactation) || a.categorie;
    if (X.quartier_alerte && a.quartiers_alerte.indexOf(X.quartier_alerte) < 0) a.quartiers_alerte.unshift(X.quartier_alerte);
    if (a.au_robot === null && (a.categorie === 'veau' || a.categorie === 'genisse')) a.au_robot = false;
    a.traite_recente = a.categorie === 'vache' && a.tarie !== true ? traiteRecente(a.derniere_traite, X.maintenant, X.traite_recente_h) : null;
    return a;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
