/* Arvorik v0.6.0 – santé v6 – CONTRÔLES DE SÉCURITÉ (règles S-01 à S-12 et interdits écrits) avant de valider un traitement.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Contrat : docs/sante_v6.md § 7 (PLAN D.6 et D.7). Fichier du lot 3. Il lit sante6/contrat.js (S6.outils), chargé avant lui.

   L'évaluateur est GÉNÉRIQUE : aucun nom de produit, aucune dose, aucun seuil ici. Les règles sont des données du paquet
   (paquet.regles, construites depuis donnees/regles_S.json) et les classes des produits aussi (paquet.produits[id].classes).
   La date est toujours donnée (contexte.maintenant) : jamais d'heure lue en cachette.

   S6.controles.evaluer(paquet, prescription, contexte) → Verdict
     {ok, bloquants: [{regle, regle_id, ligne, produit, produit_nom, message, texte_regle, appel, appel_texte, levee}],
      avertissements: [{regle, regle_id, ligne?, produit?, message, levee?}], rappels: [{regle, regle_id, message}],
      ajuste: [{ligne, dose_ml, raison}], a_demander: [faits]}
     ok est faux tant qu'il reste un bloquant OU un fait à demander. Un fait inconnu n'est JAMAIS « ça passe » : il est demandé.
   S6.controles.questions(paquet, prescription, contexte) → [{fait, question, type: oui_non|nombre|choix, options?, regle, ligne?, propose?}]
     les questions de sécurité de CETTE prescription que les données ne savent pas (même liste que verdict.a_demander).

   COMMENT UNE RÈGLE JOUE (Regle du contrat D.7 ; champs facultatifs en plus marqués +)
   - quand {produits, classes, voies, cartes} : les lignes retenues qui correspondent (OU entre les listes non vides) ; tout vide =
     la règle regarde la prescription entière. Une ligne à plusieurs voies (« IV ou IM ou SC ») dont une voie seulement est visée
     n'est pas bloquée : le salarié lit + message_alternative (« en IM ou en SC seulement »).
   - si [Fait] : toutes vraies → la règle joue ; une fausse → non ; sinon le 1er fait inconnu est demandé (une question à la fois
     par règle : la réponse peut rendre les suivantes inutiles).
   - + sauf [Fait] : une condition vraie → la règle ne joue pas (ex. génisse connue « pas pleine »).
   - + reponse_obligatoire : les faits de si / si_levee / sauf sont lus SEULEMENT dans contexte.reponses_securite (réponses données
     à l'écran pour CE soin) : jamais déduits, jamais répondus par le robot ni par l'arbre (garde-fou de Kevin pour S-04).
   - + demander[].confirmer : une donnée du robot qui laisserait passer le produit (ex. « pas pleine », « 90 j de gestation ») doit
     être confirmée à l'écran (réponse du robot proposée, une touche) ; une donnée qui bloque compte toute seule. Décision de Kevin
     du 20/12 (10 h 15, n° 3) : « le robot ne répond jamais seul dans le sens qui débloque ». Réglage sante.v6.securite_robot :
     vide ou « confirmer » (défaut) ; « sauter » seulement si Kevin change d'avis (v7).
   - Gestation : « inséminée » (animal.inseminee, donnée du robot) = gestante possible → animal.gestante vaut vrai tant que
     toujours (décision de Kevin n° 3 : seul un nouveau constat dans Horizon la remet « vide ») ; des jours de gestation (> 0) aussi.
   - interdit, fenetre : bloquant (ou avertissement selon niveau).
   - reserve : comme interdit ; levee "direction" : Kevin ou Xavier passent si + si_levee est vrai (ex. calée sur le sternum ET avale),
     sinon bloqué pour eux aussi (+ message_refus). Pour eux, une règle levée devient un avertissement (+ message_direction).
   - association : la ligne d'un côté (quand) avec un produit de l'autre côté (avec {produits+, classes}) dans la même prescription,
     ou dans les traitements en cours (contexte.en_cours) donnés dans + avec.fenetre_h heures ou le même jour (avec.meme_jour).
     fenetre_h = heures GLISSANTES avant ou après « maintenant » (23 h 59 → compte, 24 h 01 → ne compte plus), quel que soit le jour
     du calendrier : « un seul anti-inflammatoire à la fois » est compté ainsi (décision de Kevin du 20/12 : sur 24 h).
     Les deux sens sont regardés. Sans en_cours (hors réseau), on demande + avec.faits (l'autre côté a-t-il été donné ?) et
     + avec.faits_quand (pour le sens inverse). Une réponse « oui » compte toujours, même en ligne.
   - ordonnance : produit de la ligne dont ordonnance.statut n'est pas dans + statuts_ok (défaut : recue, protocole_de_soins).
   - plafond {classe, max_ml_jour, si_robot_ml, reglage, + fait_robot, + fait_au_robot, + fait_deja} : total par jour (prescription
     + déjà donné aujourd'hui) ; vache qui reçoit l'additif du robot : max − (max_ml_jour − si_robot_ml) ; le réglage remplace
     max_ml_jour. Dépassement → bloquant + ajuste (dose ramenée). Le message peut citer {limite}, {deja}, {reste}.
   - rappel / niveau rappel : repris sur la fiche de soin quand la prescription a un médicament ; calcul : pas d'évaluation (S-03 est
     appliquée par le calcul des délais).
   - groupe (+) : le numéro affiché (ex. "S-05") quand une règle S est écrite en plusieurs morceaux (ids "S-05b"…).

   CONTRÔLES DE BASE (toujours, avant les règles du paquet ; ils ne dépendent d'aucun produit) :
   - PRODUIT : ligne dont le produit est absent du paquet, ou retiré (le remplaçant est dit) → bloquant.
   - A_COMPLETER : ligne retenue sans dose écrite ([À COMPLÉTER]) → bloquant + consigne d'appel ; levée par Kevin ou Xavier
     (ils notent la quantité donnée à l'administration).
   - QUI : ligne réservée (prescription.lignes[].reserve, calculé par S6.doses selon carte.qui) → bloquant ; un salarié : levée par la
     direction ; réservée au vétérinaire : personne de la ferme.
   Tout bloquant porte le pourquoi (message + texte de la règle) et la consigne d'appel exacte (appel + appel_texte du paquet). */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var H = 3600000;
  /* formule de la mission (règle fixe 3) : seulement si le paquet n'en donne pas (le paquet fait foi) */
  var FORMULE_SECOURS = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
  var APPEL_DIRECT = 'appeler directement le vétérinaire';
  var STATUTS_OK = ['recue', 'protocole_de_soins'];
  var OPS_NOMBRE = ['<', '<=', '>', '>='];
  /* textes des questions de sécurité quand la règle n'en donne pas (faits du contrat D.3) : de l'écran, pas des données de la ferme */
  var QUESTIONS = {
    'animal.gestante': {question: 'Elle est pleine ?', type: 'oui_non'},
    'animal.gestation_j': {question: 'Combien de jours de gestation ? (0 si elle n\'est pas pleine)', type: 'nombre', unite: 'j'},
    'animal.age_j': {question: 'Quel âge a-t-il (en jours) ?', type: 'nombre', unite: 'j'},
    'animal.poids_kg': {question: 'Quel poids (kg) ?', type: 'nombre', unite: 'kg'},
    'animal.poids_source': {question: 'Le poids a été pesé ?', type: 'choix', options: [{v: 'pese', texte: 'Oui, pesé'}, {v: 'estime', texte: 'Non, estimé'}]},
    'animal.categorie': {question: "C'est quel animal ?", type: 'choix', options: [{v: 'vache', texte: 'Vache'}, {v: 'genisse', texte: 'Génisse'}, {v: 'veau', texte: 'Veau'}]},
    'animal.jours_lactation': {question: 'Vêlée depuis combien de jours ?', type: 'nombre', unite: 'j'},
    'animal.tarie': {question: 'Elle est tarie ?', type: 'oui_non'},
    'animal.au_robot': {question: 'Elle est traite au robot ?', type: 'oui_non'},
    'animal.propylene_robot': {question: 'Elle reçoit le propylène du robot ?', type: 'oui_non'},
    'etat.couchee': {question: 'Elle est couchée ?', type: 'oui_non'},
    'etat.debout_avale': {question: 'Elle est debout et elle avale bien ?', type: 'oui_non'},
    'etat.sur_sternum': {question: 'Elle est calée sur le sternum ?', type: 'oui_non'},
    'etat.avale': {question: 'Elle avale bien ?', type: 'oui_non'},
    'etat.deshydrate': {question: "L'animal est déshydraté ?", type: 'oui_non'},
    'etat.faible': {question: "L'animal est faible ?", type: 'oui_non'},
    'etat.a_jeun': {question: "L'animal est à jeun (pas encore mangé ou bu son repas) ?", type: 'oui_non'},
    'etat.diarrhee_depuis_h': {question: 'La diarrhée a commencé il y a combien d\'heures ?', type: 'nombre', unite: 'h'},
    'etat.choc': {question: 'Elle est en choc ?', type: 'oui_non'},
    'etat.ains_aujourdhui': {question: 'Elle a déjà reçu un anti-inflammatoire aujourd\'hui ou dans les dernières 24 h ?', type: 'oui_non'},
    'etat.corticoide_aujourdhui': {question: 'Elle a déjà reçu un corticoïde aujourd\'hui ou dans les dernières 24 h ?', type: 'oui_non'},
    'etat.mammite_tres_legere': {question: 'Lait peu modifié, quartier PAS gonflé, et vache qui mange et rumine bien ?', type: 'oui_non'},
    'etat.velage_plus_47j': {question: 'Le vêlage est prévu dans plus de 47 jours ?', type: 'oui_non'},
    'etat.mal_delivre': {question: 'Elle a mal délivré après ce vêlage ?', type: 'oui_non'},
    'etat.mammite_clinique': {question: 'Elle a une mammite en ce moment (lait anormal ou quartier malade) ?', type: 'oui_non'},
    'etat.velage_48h': {question: 'Le vêlage est prévu dans les 48 h ?', type: 'oui_non'},
    'etat.direction_absente': {question: 'Kevin et Xavier sont absents ?', type: 'oui_non'},
    'etat.bhb': {question: 'BHB mesuré (mmol/L) ?', type: 'nombre', unite: 'mmol/L'},
    'animal.resultat_labo': {question: 'Le laboratoire a trouvé un germe ?', type: 'oui_non'}
  };

  function O() {
    if (!S6.outils || typeof S6.outils.conditions !== 'function') throw new Error('sante6/contrat.js doit être chargé avant sante6/controles.js');
    return S6.outils;
  }
  function liste(v) { return Array.isArray(v) ? v.filter(function (x) { return x !== null && x !== undefined && x !== ''; }) : (v === null || v === undefined || v === '' ? [] : [v]); }
  function a(v, x) { return liste(v).indexOf(x) >= 0; }
  function croise(l1, l2) { var b = liste(l2); return liste(l1).some(function (x) { return b.indexOf(x) >= 0; }); }
  function propre(x) { return Math.round(x * 1e6) / 1e6; }
  function texte(v) { return v === null || v === undefined ? '' : String(v); }

  /* ---------- consigne d'appel ---------- */
  function formule(paquet) { var f = texte(paquet && paquet.formule_appel).trim(); return f || FORMULE_SECOURS; }
  function texteAppel(paquet, appel) { return appel === 'direct' ? APPEL_DIRECT : formule(paquet); }

  /* ---------- dates : « même jour » au fuseau donné par contexte.maintenant (identique sur le téléphone et le serveur) ---------- */
  function lireT(v) {
    if (v === null || v === undefined || v === '') return null;
    var t = Object.prototype.toString.call(v) === '[object Date]' ? v.getTime() : typeof v === 'number' ? v : new Date(String(v)).getTime();
    return isFinite(t) ? t : null;
  }
  function decalageMin(iso, t) {
    var m = /([+-])(\d{2}):?(\d{2})$/.exec(texte(iso).trim());
    if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
    if (/Z$/i.test(texte(iso).trim())) return 0;
    return t === null ? 0 : -new Date(t).getTimezoneOffset();            // pas de décalage écrit : heure de l'appareil
  }
  function cleJour(t, off) { if (t === null) return null; var d = new Date(t + off * 60000); return d.toISOString().slice(0, 10); }

  /* ---------- le contexte : faits sûrs déduits (jamais pour laisser passer : seulement des faits qui bloquent plus) ---------- */
  function contexteEvalue(ctx) {
    var o = O(), c = {}, k;
    for (k in ctx) if (Object.prototype.hasOwnProperty.call(ctx, k)) c[k] = ctx[k];
    c.animal = {}; var an = ctx.animal || {};
    for (k in an) if (Object.prototype.hasOwnProperty.call(an, k)) c.animal[k] = an[k];
    c.etat = ctx.etat || {}; c.reponses_securite = ctx.reponses_securite || {};
    /* des jours de gestation connus (plus de 0) disent qu'elle est pleine ; « inséminée » = gestante possible (décision de Kevin) :
       elle compte comme pleine, même si le robot ou une réponse dit « pas gestante » (les interdits de gestation s'appliquent) */
    var gj = o.num(o.fait(c, 'animal.gestation_j')), ins = o.fait(c, 'animal.inseminee');
    if (ins === true || ins === 'oui') {
      c.animal.gestante = true; c.reponses_securite = {};
      for (k in ctx.reponses_securite || {}) if (Object.prototype.hasOwnProperty.call(ctx.reponses_securite, k)) c.reponses_securite[k] = ctx.reponses_securite[k];
      c.reponses_securite['animal.gestante'] = true;
    } else if (o.fait(c, 'animal.gestante') === null && gj !== null && gj > 0) c.animal.gestante = true;
    return c;
  }
  function estDirection(ctx) {
    var u = (ctx && ctx.utilisateur) || {};
    return u.direction === true || u.role === 'kevin' || u.role === 'admin';
  }

  /* ---------- lignes, produits, voies ---------- */
  function retenue(lp) { return !!lp && lp.etat !== 'hors_condition'; }
  function enAttente(lp) { return !!lp && lp.etat === 'hors_condition' && liste(lp.attend).length > 0; }
  function produitDe(paquet, id) { var p = paquet && paquet.produits; return id && p && Object.prototype.hasOwnProperty.call(p, id) ? p[id] : null; }
  function classesDe(paquet, produit, extra) {
    var p = produitDe(paquet, produit), c = liste(p && p.classes).slice();
    liste(extra).forEach(function (x) { if (c.indexOf(x) < 0) c.push(x); });
    return c;
  }
  var VOIES_TEXTE = {im: 'IM', sc: 'SC', iv: 'IV', 'iv lente': 'IV', intramammaire: 'intramammaire', orale: 'orale', bolus: 'bolus', drench: 'drench'};
  function ligneSource(paquet, P, id) {
    var c = paquet && paquet.cartes && P && paquet.cartes[P.carte];
    return c ? liste(c.lignes).filter(function (l) { return l && l.id === id; })[0] || null : null;
  }
  /* voies possibles d'une ligne : la voie choisie à l'écran d'abord ; « IV ou IM ou SC » → ['IV', 'IM', 'SC'] */
  function voiesDe(paquet, P, lp) { return voiesBrutes(paquet, P, lp).map(function (v) { return S6.C.estVeine(v) ? 'IV' : v; }); }   // « I.V. », « IVL »… : la veine
  function voiesBrutes(paquet, P, lp) {
    if (lp.voie_choisie) return [lp.voie_choisie];
    if (lp.voie && lp.voie !== 'autre') return [lp.voie];
    var src = ligneSource(paquet, P, lp.ligne) || {};
    var vs = liste(lp.voies).length ? liste(lp.voies) : liste(src.voies);
    if (vs.length) return vs;
    var t = texte(lp.voie_texte || src.voie_texte);
    if (t) {
      var parts = t.split(/\s+ou\s+|\s*,\s*/).map(function (x) { return VOIES_TEXTE[O().norm(x)] || null; });
      if (parts.length && parts.every(Boolean)) return parts;
    }
    return lp.voie ? [lp.voie] : [];
  }
  /* un « élément » = ce qu'une règle regarde : une ligne de la prescription ou un traitement en cours */
  function elementLigne(paquet, P, lp) {
    return {ligne: lp.ligne, produit: lp.produit || null, classes: classesDe(paquet, lp.produit, lp.classes), voies: voiesDe(paquet, P, lp), lp: lp};
  }
  function vide(q) { return !q || (!liste(q.produits).length && !liste(q.classes).length && !liste(q.voies).length && !liste(q.cartes).length); }
  /* 'oui' | 'alternative' (une seule des voies possibles est visée) | 'non' */
  function correspond(q, el, carte) {
    if (!q) return 'non';
    if (el.produit && a(q.produits, el.produit)) return 'oui';
    if (croise(el.classes, q.classes)) return 'oui';
    if (carte && a(q.cartes, carte)) return 'oui';
    if (liste(q.voies).length && el.voies && el.voies.length) {
      var dans = el.voies.filter(function (v) { return a(q.voies, v); });
      if (dans.length === el.voies.length) return 'oui';
      if (dans.length) return 'alternative';
    }
    return 'non';
  }
  function correspondAvec(avec, el) { return !!avec && ((el.produit && a(avec.produits, el.produit)) || croise(el.classes, avec.classes)); }

  /* ---------- le verdict ---------- */
  function Verdict() { return {ok: false, bloquants: [], avertissements: [], rappels: [], ajuste: [], a_demander: []}; }

  function evaluerInterne(paquet, P, contexte) {
    var o = O(), V = Verdict(), ctx = contexteEvalue(o.contexteSur(contexte)), dir = estDirection(ctx);
    var vus = {}, origines = {}, rs = ctx.reponses_securite || {};
    var ctxR = {reponses_securite: rs, animal: {}, etat: {}, utilisateur: ctx.utilisateur || {}};   // réponses de l'écran seulement
    /* réglage absent ou vide (serveur compris) → défaut du contrat S6.C.REGLAGES (« confirmer ») */
    var regl = ctx.reglages || {}, cleSR = 'sante.v6.securite_robot';
    var vSR = Object.prototype.hasOwnProperty.call(regl, cleSR) && regl[cleSR] !== null && regl[cleSR] !== undefined && String(regl[cleSR]).trim() !== ''
      ? regl[cleSR] : ((S6.C && S6.C.REGLAGES && S6.C.REGLAGES[cleSR]) || 'confirmer');
    var confirmer = o.norm(vSR) !== 'sauter';
    function repondu(f) { return Object.prototype.hasOwnProperty.call(rs, f) && rs[f] !== null && rs[f] !== undefined; }
    function ctxRegle(r) { return r && r.reponse_obligatoire ? ctxR : ctx; }
    function aConfirmer(r, f) { return confirmer && !repondu(f) && liste(r.demander).some(function (d) { return d && d.fait === f && d.confirmer === true; }); }
    /* conditions d'une règle → {c: true | false | null, inconnu: 1re condition à demander} */
    function evalConds(r, conds) {
      var cx = ctxRegle(r), faux = false, premier = null;
      liste(conds).forEach(function (cond) {
        if (faux || !cond) return;
        var v = o.condition(cx, cond);
        if (v === false && aConfirmer(r, cond.fait)) v = null;                       // le robot ne débloque pas seul
        if (v === false) faux = true; else if (v === null && !premier) premier = cond;
      });
      return faux ? {c: false, inconnu: null} : premier ? {c: null, inconnu: premier} : {c: true, inconnu: null};
    }
    /* une exception connue (et vraie) écarte la règle */
    function excepte(r) {
      var cx = ctxRegle(r);
      return liste(r.sauf).some(function (cond) { return cond && o.condition(cx, cond) === true && !aConfirmer(r, cond.fait); });
    }
    var maintenant = lireT(ctx.maintenant), off = decalageMin(ctx.maintenant, maintenant), jour = cleJour(maintenant, off);
    var carte = P && P.carte;

    function demander(fait, regle, ligne, cond) {
      if (!fait) return;
      if (V.a_demander.indexOf(fait) < 0) V.a_demander.push(fait);
      if (!origines[fait]) origines[fait] = {regle: regle || null, ligne: ligne || null, cond: cond || null};
    }
    function nomRegle(r) { return r.groupe || r.id; }
    function bloquer(r, el, message, extra) {
      var cle = (r.id || '') + '|' + (el ? el.ligne : '') + '|' + (extra && extra.cle || '');
      if (vus[cle]) return; vus[cle] = 1;
      var p = el && el.produit ? produitDe(paquet, el.produit) : null;
      var levee = r.levee === 'direction' ? 'direction' : null;
      if (extra && extra.levee !== undefined) levee = extra.levee;
      if (levee === 'direction' && dir) {
        var sl = liste(r.si_levee);
        if (sl.length) {
          var ev = evalConds(r, sl);
          if (ev.c === null) { demander(ev.inconnu.fait, r.id, el && el.ligne, ev.inconnu); return; }
          if (ev.c === false) { levee = null; message = r.message_refus || message; }
        }
        if (levee) {
          if (r.avertir_direction === false) return;                                  // levée sans rien à lire (ex. voie IV pour la direction)
          V.avertissements.push({regle: nomRegle(r), regle_id: r.id, ligne: el ? el.ligne : null, produit: el ? el.produit : null,
            message: r.message_direction || message, levee: 'direction'});
          return;
        }
      }
      var appel = r.appel === 'direct' ? 'direct' : 'formule';
      V.bloquants.push({regle: nomRegle(r), regle_id: r.id, ligne: el ? el.ligne : null, produit: el ? el.produit : null,
        produit_nom: el && el.lp && el.lp.produit_nom || (p && p.nom) || '', message: message || r.message || r.texte || '',
        texte_regle: r.texte || r.message || '', appel: appel, appel_texte: texteAppel(paquet, appel), levee: levee});
    }
    function avertir(r, el, message) {
      var cle = 'a|' + r.id + '|' + (el ? el.ligne : '');
      if (vus[cle]) return; vus[cle] = 1;
      V.avertissements.push({regle: nomRegle(r), regle_id: r.id, ligne: el ? el.ligne : null, produit: el ? el.produit : null,
        message: message || r.message || r.texte || '', texte_regle: r.texte || ''});
    }

    if (!P || typeof P !== 'object') {
      bloquer({id: 'PRESCRIPTION', texte: 'Pas de prescription.', levee: null}, null, 'Pas de prescription à contrôler.');
      return {V: V, origines: origines};
    }
    if (P.erreur) bloquer({id: 'CARTE', texte: texte(P.erreur), levee: null}, null, 'Carte inconnue : ' + texte(P.carte) + '.');

    /* la source du poids est celle que le calcul a vraiment utilisée (un poids tapé à l'écran sans « pesé » = estimé) */
    if (P.poids_source && !repondu('animal.poids_source')) ctx.animal.poids_source = P.poids_source;
    var lignes = liste(P.lignes);
    var elements = lignes.filter(retenue).map(function (lp) { return elementLigne(paquet, P, lp); });
    var attente = lignes.filter(enAttente).map(function (lp) { return elementLigne(paquet, P, lp); });
    var medicament = elements.some(function (el) { return !!el.produit; });

    /* 0. ce que la prescription attend encore (poids, faits des conditions de lignes). Carte v7 : les questions du choix du
       produit gardent leur texte et leurs réponses possibles */
    var v7 = P.choix_v7;
    liste(v7 && v7.questions).forEach(function (q) {
      if (q.fait === 'animal.poids_kg' || !q.fait) return;
      if (V.a_demander.indexOf(q.fait) < 0) V.a_demander.push(q.fait);
      if (!origines[q.fait]) origines[q.fait] = {v7: q, regle: q.regle || null, ligne: q.ligne || null};
    });
    liste(P.manque).forEach(function (f) { demander(f === 'poids' ? 'animal.poids_kg' : f, null, null, null); });

    /* 1. contrôles de base */
    elements.forEach(function (el) {
      var lp = el.lp, p = el.produit ? produitDe(paquet, el.produit) : null;
      if (el.produit && !p) bloquer({id: 'PRODUIT', texte: 'Produit absent de la pharmacie de la ferme.', levee: null}, el,
        'Produit inconnu de la pharmacie : ' + (lp.produit_nom || el.produit) + '. Pas de traitement hors des cartes.');
      else if (p && p.statut === 'retire') {
        var par = p.remplace_par ? produitDe(paquet, p.remplace_par) : null;
        bloquer({id: 'PRODUIT', texte: 'Produit retiré de la pharmacie.', levee: null}, el,
          (p.nom || el.produit) + ' est retiré.' + (par ? ' À la place : ' + par.nom + '.' : p.remplace_texte ? ' À la place : ' + p.remplace_texte + '.' : ''));
      }
      if (lp.etat === 'a_completer') bloquer({id: 'A_COMPLETER', texte: '[À COMPLÉTER] : dose pas encore écrite (ordonnance à recopier).', levee: 'direction',
        message_direction: (lp.produit_nom || 'Produit') + ' : dose pas écrite dans l\'appli. Note la quantité donnée.'}, el,
        (lp.produit_nom || 'Produit') + ' : dose pas encore écrite [À COMPLÉTER].');
      if (lp.reserve === true || lp.etat === 'reserve') {
        var qui = liste(lp.qui), parFerme = a(qui, 'direction') || a(qui, 'salarie_forme');
        var qt = texte(lp.qui_texte).trim() || (parFerme ? 'Kevin ou Xavier' : 'le vétérinaire');
        bloquer({id: 'QUI', texte: 'Qui fait ce geste : ' + qt + '.', levee: null}, el, 'Geste réservé : ' + qt + '.', {levee: !dir && parFerme ? 'direction' : null});
      }
    });
    if (P.statut_carte === 'a_completer' && !elements.some(function (el) { return el.lp.etat === 'a_completer'; }))
      bloquer({id: 'A_COMPLETER', texte: '[À COMPLÉTER] : carte pas encore complète (ordonnance à recopier).', levee: 'direction',
        message_direction: 'Carte pas encore complète [À COMPLÉTER] : suivre les consignes, noter ce qui est donné.'}, null, 'Cette carte n\'est pas encore complète [À COMPLÉTER].');

    /* carte v7 : rien à donner et il faut appeler → on ne valide pas un soin vide */
    if (v7 && !elements.length && !V.a_demander.length) {
      var appels = liste(v7.besoins).filter(function (b) { return b.etat === 'appeler' || b.etat === 'appeler_avant' || (b.etat === 'attente' && v7.bloque); });
      if (appels.length || v7.bloque) {
        var tx = (v7.bloque && v7.bloque.texte) || (appels[0] && appels[0].appel && appels[0].appel.texte) || formule(paquet);
        bloquer({id: 'V7_APPEL', texte: tx, levee: null}, null, tx);
      }
    }

    /* 2. règles du paquet */
    liste(paquet && paquet.regles).forEach(function (r) {
      if (!r || !r.id || r.type === 'calcul') return;
      var niveau = r.niveau || (r.type === 'rappel' ? 'rappel' : 'bloquant');
      var q = r.quand || {}, global = vide(q);
      var concernes = global ? [] : elements.map(function (el) { return {el: el, m: correspond(q, el, carte)}; }).filter(function (x) { return x.m !== 'non'; });

      if (niveau === 'rappel' || r.type === 'rappel') {
        if ((global && medicament) || concernes.length) {
          if (o.conditions(ctx, r.si) !== false && !vus['r|' + r.id]) { vus['r|' + r.id] = 1; V.rappels.push({regle: nomRegle(r), regle_id: r.id, message: r.message || r.texte || ''}); }
        }
        return;
      }
      if (excepte(r)) return;
      if (r.type === 'plafond') return plafond(r, concernes.filter(function (x) { return x.m === 'oui'; }).map(function (x) { return x.el; }));
      if (r.type === 'association') return association(r, niveau);

      /* les faits d'une ligne qui attend une réponse (condition inconnue) sont demandés d'un coup avec ceux des règles */
      if (!global && niveau === 'bloquant') attente.forEach(function (el) {
        if (correspond(q, el, carte) !== 'oui') return;
        var ev = evalConds(r, r.si);
        if (ev.c === null) demander(ev.inconnu.fait, r.id, el.ligne, ev.inconnu);
      });

      var cibles = global ? [null] : concernes;
      cibles.forEach(function (x) {
        var el = x && x.el, m = x ? x.m : 'oui';
        if (r.type === 'ordonnance') {
          if (!el || !el.produit) return;
          var p = produitDe(paquet, el.produit); if (!p) return;                    // produit inconnu : contrôle de base
          var st = p.ordonnance && p.ordonnance.statut, okS = liste(r.statuts_ok).length ? liste(r.statuts_ok) : STATUTS_OK;
          if (evalConds(r, r.si).c === false) return;
          if (okS.indexOf(st) < 0) { if (niveau === 'avertissement') avertir(r, el); else bloquer(r, el, r.message); }
          return;
        }
        var ev = evalConds(r, r.si), c = ev.c;
        if (c === false) return;
        if (m === 'alternative') {                                                   // une autre voie reste possible : on prévient seulement
          if (c === true && !(r.levee === 'direction' && dir) && r.message_alternative) avertir(r, el, r.message_alternative);
          return;
        }
        if (niveau === 'avertissement') { avertir(r, el); return; }                 // à lire (connu ou pas)
        if (c === null) { demander(ev.inconnu.fait, r.id, el && el.ligne, ev.inconnu); return; }
        bloquer(r, el, r.message);
      });
    });

    /* association : quand ↔ avec, dans la prescription ou les traitements en cours */
    function association(r, niveau) {
      var q = r.quand || {}, avec = r.avec || {}, enCoursConnu = Array.isArray(ctx.en_cours);
      var fen = o.num(avec.fenetre_h), memeJour = avec.meme_jour === true;
      var soinCourant = P.soin || (ctx.soin || null);
      var cotes = function (el) { return {q: correspond(q, el, carte) === 'oui', a: correspondAvec(avec, el)}; };
      var enCours = enCoursConnu ? ctx.en_cours.filter(function (e) {
        if (!e || (soinCourant && e.soin === soinCourant)) return false;
        if (fen === null && !memeJour) return false;                                   // pas de durée écrite : la prescription seule
        var t = lireT(e.quand);
        if (t === null || maintenant === null) return true;                            // date inconnue : on le compte (prudence)
        return (fen !== null && Math.abs(t - maintenant) <= fen * H) || (memeJour && cleJour(t, off) === jour);
      }).map(function (e) { return {ligne: null, produit: e.produit || null, classes: classesDe(paquet, e.produit, e.classes), voies: []}; }) : [];
      function faits(liste_) {                                                        // réponses « déjà donné » : vrai, faux, ou inconnu
        var fs = liste(liste_), inconnu = null;
        for (var i = 0; i < fs.length; i++) {
          var v = o.fait(ctx, fs[i]);
          if (v === true || v === 'oui') return {vrai: true};
          if (v === null && !inconnu) inconnu = fs[i];
        }
        return {vrai: false, inconnu: enCoursConnu ? null : inconnu};
      }
      elements.forEach(function (el) {
        var c = cotes(el); if (!c.q && !c.a) return;
        if (evalConds(r, r.si).c === false) return;
        var trouve = elements.some(function (m) {
          if (m === el || (m.produit && m.produit === el.produit)) return false;
          var cm = cotes(m); return (c.q && cm.a) || (c.a && cm.q);
        }) || enCours.some(function (e) { return (c.q && correspondAvec(avec, e)) || (c.a && correspond(q, e, null) === 'oui'); });
        var inconnu = null;
        if (!trouve) {
          var f1 = c.q ? faits(avec.faits) : {vrai: false}, f2 = c.a ? faits(avec.faits_quand) : {vrai: false};
          trouve = f1.vrai || f2.vrai;
          inconnu = trouve ? null : (f1.inconnu || f2.inconnu || null);
        }
        if (trouve) { if (niveau === 'avertissement') avertir(r, el); else bloquer(r, el, r.message); }
        else if (inconnu && niveau === 'bloquant') demander(inconnu, r.id, el.ligne, null);
      });
    }

    /* plafond par jour (ex. propylène) */
    function plafond(r, els) {
      if (!els.length) return;
      var pf = r.plafond || {}, regl = ctx.reglages || {};
      var maxP = o.num(pf.max_ml_jour), maxR = pf.reglage && Object.prototype.hasOwnProperty.call(regl, pf.reglage) ? o.num(regl[pf.reglage]) : null;
      var max = maxR !== null && maxR > 0 ? maxR : maxP;
      if (max === null) { avertir(r, els[0], r.message_sans_chiffre || r.texte); return; }
      var siR = o.num(pf.si_robot_ml), partRobot = siR !== null && maxP !== null ? Math.max(0, maxP - siR) : null;
      var limiteRobot = partRobot === null ? max : Math.max(0, max - partRobot);
      /* quantités par jour de la prescription */
      var parJour = {}, inconnues = [], jourDe = function (iso) { var t = lireT(iso); return t === null ? jour : cleJour(t, off); };
      els.forEach(function (el) {
        var lp = el.lp, qml = mlDe(lp);
        if (qml === null) { var src = ligneSource(paquet, P, lp.ligne); if (src && src.mode === 'fixe' && src.verifie_pdf === true && !src.a_completer) qml = mlQuantite(src.dose_fixe, src.unite); }
        if (qml === null) { inconnues.push(el); return; }
        var adm = liste(lp.administrations).filter(function (x) { return x && x.prevu; });
        if (adm.length) adm.forEach(function (x) { var k = jourDe(x.prevu); (parJour[k] = parJour[k] || []).push({el: el, q: qml}); });
        else { var n = parJourMax(lp); for (var i = 0; i < n; i++) (parJour[jour] = parJour[jour] || []).push({el: el, q: qml}); }
      });
      inconnues.forEach(function (el) { avertir(r, el, r.message_sans_chiffre || r.texte); });
      var jours = Object.keys(parJour); if (!jours.length) return;
      /* déjà donné aujourd'hui (hors robot) : la réponse à la question d'abord (total du jour), sinon les traitements en cours */
      var fd = pf.fait_deja || 'etat.propylene_aujourdhui_ml', deja = 0, dejaInconnu = null, dv = o.num(o.fait(ctx, fd));
      if (dv !== null) deja = Math.max(0, dv);
      else if (Array.isArray(ctx.en_cours)) ctx.en_cours.forEach(function (e) {
        if (!e || !croise(classesDe(paquet, e.produit, e.classes), [pf.classe])) return;
        var t = lireT(e.quand); if (t !== null && maintenant !== null && cleJour(t, off) !== jour) return;
        var qe = mlQuantite(e.quantite, e.unite);
        if (qe === null) dejaInconnu = fd; else deja += qe;
      });
      else dejaInconnu = fd;
      var pire = 0;
      jours.forEach(function (k) { var s = parJour[k].reduce(function (t, x) { return t + x.q; }, 0) + (k === jour ? deja : 0); if (s > pire) pire = s; });
      if (dejaInconnu) demander(dejaInconnu, r.id, els[0].ligne, null);
      if (pire <= limiteRobot + 1e-9 && !dejaInconnu) return;                         // sous la limite la plus basse : rien à demander
      /* reçoit-elle l'additif du robot ? */
      var fr = pf.fait_robot || 'animal.propylene_robot', fa = pf.fait_au_robot || 'animal.au_robot';
      var vr = o.fait(ctx, fr), robot = vr === true || vr === 'oui' || (o.num(vr) !== null && o.num(vr) > 0) ? true
        : vr === false || vr === 'non' || o.num(vr) === 0 ? false : null;
      if (robot === null) { var va = o.fait(ctx, fa); if (va === false || va === 'non') robot = false; }
      if (robot === null) { if (pire > limiteRobot + 1e-9) demander(fr, r.id, els[0].ligne, null); return; }
      if (dejaInconnu) return;
      var limite = robot ? limiteRobot : max;
      jours.forEach(function (k) {
        var reste = Math.max(0, limite - (k === jour ? deja : 0)), items = parJour[k], total = items.reduce(function (t, x) { return t + x.q; }, 0);
        if (total <= reste + 1e-9) return;
        /* on garde les lignes dans l'ordre de la carte ; celle qui dépasse est ramenée au reste du jour */
        var parLigne = {}, ordre = [];
        items.forEach(function (x) { if (!parLigne[x.el.ligne]) { parLigne[x.el.ligne] = {el: x.el, q: x.q, n: 0}; ordre.push(x.el.ligne); } parLigne[x.el.ligne].n++; });
        var r0 = reste;
        ordre.forEach(function (id) {
          var it = parLigne[id], jourL = it.q * it.n;
          if (jourL <= r0 + 1e-9) { r0 -= jourL; return; }
          var dose = Math.max(0, Math.floor(propre(r0 / it.n)));                       // au mL entier, jamais au-dessus
          r0 = Math.max(0, r0 - dose * it.n);
          var msg = texte(r.message).replace(/\{limite\}/g, fmt(limite)).replace(/\{deja\}/g, fmt(k === jour ? deja : 0)).replace(/\{reste\}/g, fmt(dose * it.n));
          if (!V.ajuste.some(function (x) { return x.ligne === id; })) V.ajuste.push({ligne: id, dose_ml: dose, jour: k, raison: nomRegle(r) + ' : ' + msg});
          bloquer(r, it.el, msg, {cle: 'plafond'});
        });
      });
    }

    V.ok = V.bloquants.length === 0 && V.a_demander.length === 0;
    return {V: V, origines: origines};
  }
  function fmt(x) { return O().fr(x, Math.round(x) === x ? 0 : 1); }
  function mlQuantite(q, u) {
    var x = O().num(q); if (x === null || x < 0) return null;
    var n = O().norm(u || 'mL');
    return n === 'ml' ? x : n === 'l' || n === 'litre' || n === 'litres' ? x * 1000 : n === 'cl' ? x * 10 : null;
  }
  /* mL d'une administration (le haut d'une fourchette) ; null si aucun chiffre sûr */
  function mlDe(lp) {
    var o = O();
    if (o.num(lp.dose_ml_max) !== null) return o.num(lp.dose_ml_max);
    if (o.num(lp.dose_ml) !== null) return o.num(lp.dose_ml);
    return mlQuantite(lp.quantite, lp.unite);
  }
  /* nombre d'administrations au plus dans un même jour quand le plan n'est pas daté */
  function parJourMax(lp) {
    var o = O(), nb = o.num(lp.nb_max) || o.num(lp.nb), iv = o.num(lp.intervalle_h);
    if (nb === null || nb < 1) return 1;
    if (iv !== null && iv > 0) return Math.max(1, Math.min(nb, Math.ceil(24 / iv - 1e-9)));
    return nb;                                                                         // rythme non écrit : toutes le même jour (prudence)
  }

  /* ---------- API ---------- */
  function evaluer(paquet, prescription, contexte) { return evaluerInterne(paquet, prescription, contexte).V; }

  /* texte et forme de la question d'un fait : la règle qui le demande d'abord, puis le texte par défaut, puis la condition */
  function questionDe(paquet, fait, origine) {
    if (origine && origine.v7) { var cop = {}; Object.keys(origine.v7).forEach(function (k) { cop[k] = origine.v7[k]; }); return cop; }
    var regles = liste(paquet && paquet.regles), d = null;
    var r0 = origine && origine.regle ? regles.filter(function (r) { return r && r.id === origine.regle; })[0] : null;
    [r0].concat(regles).some(function (r) {
      if (!r) return false;
      d = liste(r.demander).filter(function (x) { return x && x.fait === fait; })[0] || null;
      return !!d;
    });
    var def = QUESTIONS[fait] || {}, cond = origine && origine.cond;
    var type = (d && d.type) || def.type || (cond && OPS_NOMBRE.indexOf(cond.op) >= 0 ? 'nombre' : cond && cond.op === 'dans' ? 'choix' : 'oui_non');
    var q = {fait: fait, question: (d && d.question) || def.question || ('Réponse pour « ' + fait + ' » ?'), type: type,
      regle: origine && origine.regle || null};
    var opts = (d && d.options) || def.options || (cond && cond.op === 'dans' ? liste(cond.valeur).map(function (v) { return {v: v, texte: String(v)}; }) : null);
    if (opts) q.options = opts;
    if ((d && d.unite) || def.unite) q.unite = (d && d.unite) || def.unite;
    if (origine && origine.ligne) q.ligne = origine.ligne;
    return q;
  }
  /* réponse proposée par les données déjà connues (une touche pour confirmer) */
  function propose(fait, contexte) {
    var o = O(), ctx = contexte || {}, an = ctx.animal || {};
    if (fait === 'animal.poids_kg') {
      var p = o.num(an.poids_kg);
      if (p !== null && p >= 20 && p <= 1200) return {v: p, dit: 'dernier poids connu : ' + o.fr(p) + ' kg' + (an.poids_date ? ' (' + String(an.poids_date).slice(0, 10) + ')' : '')};
      var regl = (ctx.reglages || {})['sante.v6.poids_defaut'], obj = null;
      if (regl && typeof regl === 'object') obj = regl; else if (regl) { try { obj = JSON.parse(String(regl)); } catch (e) { obj = null; } }
      var v = obj && an.categorie ? o.num(obj[an.categorie]) : null;
      if (v !== null) return {v: v, dit: 'poids habituel d\'un' + (an.categorie === 'genisse' ? 'e génisse' : an.categorie === 'veau' ? ' veau' : 'e vache') + ' (réglage)'};
    }
    if (fait === 'animal.categorie' && an.categorie) return {v: an.categorie, dit: 'fiche de l\'animal'};
    /* donnée du robot à confirmer (le robot ne débloque jamais seul) : « Le robot dit : … » */
    if (/^animal\./.test(fait)) {
      var sans = {}, k; for (k in ctx) if (k !== 'reponses_securite') sans[k] = ctx[k];
      var v0 = o.fait(sans, fait);
      if (v0 !== null && typeof v0 !== 'object') return {v: v0, dit: 'le robot dit : ' + (v0 === true ? 'oui' : v0 === false ? 'non' : String(v0))};
    }
    return null;
  }
  function questions(paquet, prescription, contexte) {
    var r = evaluerInterne(paquet, prescription, contexte), regles = liste(paquet && paquet.regles);
    return r.V.a_demander.map(function (f) {
      var org = r.origines[f], q = questionDe(paquet, f, org);
      var r0 = org && org.regle ? regles.filter(function (x) { return x && x.id === org.regle; })[0] : null;
      var p = r0 && r0.reponse_obligatoire ? null : propose(f, O().contexteSur(contexte));
      if (p) q.propose = p;
      return q;
    });
  }

  S6.controles = {
    evaluer: evaluer, questions: questions,
    /* outils pour les écrans, le serveur et les tests */
    formule: formule, texteAppel: texteAppel, voies: voiesDe, QUESTIONS: QUESTIONS, STATUTS_ORDONNANCE_OK: STATUTS_OK
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
