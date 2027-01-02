/* Santé – LA RÉPONSE (tâche 22) : chaque diagnostic finit par TRAITER, ATTENDRE ou APPELER. JS pur : navigateur et Node.
   Les règles propres à la ferme viennent de P.reponses (ajouté au paquet par la surcouche, hors du dépôt) ; sans P.reponses
   (ancien paquet, démo) les règles par défaut suffisent. Aucune dose, voie ni délai écrit ici : tout vient du paquet.
   Lit S6.contrat (S6.outils, S6.C) ; sert S6.moteur, S6.doses et S6.paquet quand ils sont chargés.

     S6.reponse.conclure(P, session, fin, contexte) → Res, toujours rempli
     conclureCarte(P, code, {pr, verdict, direction, contexte}) · gardes(P, code, contexte) · garderRepondre(choix, contexte)
     neSaitPas(P, caseId, contexte) · pause(P, caseId, contexte) · notePause(P, caseId, contexte)
     propylene(P, contexte) · dejaFait(P, ligne, donnes, maintenant) · seuilBhb(P) · signesAppel(P, cat)

   Res = {reponse, raison, carte, cartes, urgent, direct, revoir_h, geste, test, signes, source, case} (+ si_absents ; + demander = faits du choix du produit à demander AVANT de montrer cette réponse). */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var R = S6.reponse = {};

  var REGLAGES = {'sante.gestes.pause': 'echantillon ; flancs ; respirations', 'sante.gestes.pause_fin': '2027-01-16', 'sante.echantillon.pour': '',
    'sante.attendre.revoir_h': 24};
  var URGENCES_VITALES = ['A-0/02', 'A-0/07', 'A-0/08'];
  var GUERIE = 'Va mieux. Horizon la suit.';
  var CAILLETTE = 'Il reste la caillette : appelle le vétérinaire directement.';
  var REFORME = 'Elle part en réforme : pas de médicament avant l\'avis de Kevin ou Xavier.';
  var COUCHEE = 'Elle est couchée : appelle avant tout médicament.';
  var INCOMPLET = 'Carte incomplète : pas de dose. Appelle Xavier ou le vétérinaire.';
  var DITS = {echantillon: 'Pas de prélèvement de lait avant le {fin}.', flancs: 'On n\'écoute pas les flancs avant le {fin}.',
    respirations: 'On ne compte pas les respirations avant le {fin}.'};

  /* ---------- petits outils ---------- */
  function O() { return S6.outils; }
  function C() { return S6.C || {}; }
  function liste(x) { return Array.isArray(x) ? x : []; }
  function norm(s) { return O().norm(s).replace(/[’`]/g, '\''); }
  function num(v) { return O().num(v); }
  function reg(ctx, cle) {
    var r = (ctx && ctx.reglages) || {};
    return Object.prototype.hasOwnProperty.call(r, cle) && r[cle] !== undefined && r[cle] !== null && r[cle] !== '' ? r[cle] : REGLAGES[cle];
  }
  function reponses(P) { return (P && P.reponses) || {}; }
  function table(P, nom, cle) { var t = reponses(P)[nom]; return t && Object.prototype.hasOwnProperty.call(t, cle) ? t[cle] : null; }
  function caseDe(P, id) {
    var aid = String(id || '').split('/')[0], a = P && P.arbres && P.arbres[aid];
    return (a && a.cases && a.cases[id]) || null;
  }
  function direction(ctx, dit) {
    if (dit !== undefined && dit !== null) return !!dit;
    var u = (ctx && ctx.utilisateur) || {};
    return u.direction === true || u.role === 'kevin' || u.role === 'admin';
  }
  function ligne1(t) { return String(t || '').split('\n')[0].trim(); }
  function jourDe(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  function deux(n) { return (n < 10 ? '0' : '') + n; }
  function jourIso(d) { return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()); }
  function date(v) {
    if (v instanceof Date) return isFinite(v.getTime()) ? v : null;
    if (!v) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
    var d = m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date(v);
    return isFinite(d.getTime()) ? d : null;
  }
  function maintenant(ctx) { return date(ctx && ctx.maintenant) || new Date(); }
  function categorie(ctx, session) {
    var c = (ctx && ctx.animal && ctx.animal.categorie) || (session && session.animal && session.animal.categorie) || '';
    return norm(c);
  }

  /* ---------- la réponse ---------- */
  function res(reponse, raison, o) {
    var r = {reponse: reponse, raison: raison, carte: null, cartes: [], urgent: false, direct: false, revoir_h: null, geste: '', test: null, signes: [], source: 'defaut', case: ''};
    Object.keys(o || {}).forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; });
    return r;
  }
  function appeler(raison, o) { return res('APPELER', raison, o); }
  function attendre(P, ctx, raison, o) {
    o = o || {};
    var r = res('ATTENDRE', raison, o);
    r.revoir_h = num(o.revoir_h) > 0 ? num(o.revoir_h) : num(reg(ctx, 'sante.attendre.revoir_h')) > 0 ? num(reg(ctx, 'sante.attendre.revoir_h')) : 24;
    if (!o.signes || !o.signes.length) r.signes = R.signesAppel(P, categorie(ctx));
    return r;
  }
  /* une entrée de la surcouche ({reponse, raison, …}) → Res */
  function depuis(P, ctx, e, o) {
    var x = {};
    ['revoir_h', 'geste', 'test', 'urgent', 'direct'].forEach(function (k) { if (e[k] !== undefined) x[k] = e[k]; });
    Object.keys(o).forEach(function (k) { x[k] = o[k]; });
    if (e.reponse === 'ATTENDRE') return attendre(P, ctx, e.raison || 'La revoir.', x);
    return res(e.reponse === 'TRAITER' ? 'TRAITER' : 'APPELER', e.raison || 'Appelle Kevin ou Xavier.', x);
  }

  R.signesAppel = function (P, cat) {
    var c = caseDe(P, norm(cat) === 'genisse' || norm(cat) === 'veau' ? 'A-0/07' : 'A-0/02');
    return c ? String(c.texte || '').split('\n').filter(function (l) { return /^\s*•/.test(l); }).slice(0, 5).map(function (l) { return l.replace(/^\s*•\s*/, '').trim(); }) : [];
  };

  R.seuilBhb = function (P) {
    var c = P && P.cartes && P.cartes['C-03'], min = null;
    liste(c && c.lignes).forEach(function (l) {
      liste(l.condition && l.condition.si).forEach(function (f) {
        if (f.fait === 'etat.bhb' && f.op === '>=' && num(f.valeur) !== null && (min === null || num(f.valeur) < min)) min = num(f.valeur);
      });
    });
    return min;
  };

  /* ---------- gestes en pause (échantillon de lait, écoute des flancs, comptage des respirations) ---------- */
  function enPause(geste, ctx) {
    if (O().liste(reg(ctx, 'sante.gestes.pause')).map(norm).indexOf(norm(geste)) < 0) return false;
    return jourIso(maintenant(ctx)) < String(reg(ctx, 'sante.gestes.pause_fin'));
  }
  /* Kevin a-t-il demandé un échantillon de cette vache pour aujourd'hui ou demain ? « numéro@AAAA-MM-JJ ; … » */
  function echantillonDemande(ctx) {
    var n = String((ctx && ctx.animal && ctx.animal.numero) || '').replace(/^'/, '').trim();
    if (!n) return false;
    var d = maintenant(ctx), demain = new Date(d.getTime()); demain.setDate(demain.getDate() + 1);
    var jours = [jourIso(d), jourIso(demain)];
    return String(reg(ctx, 'sante.echantillon.pour')).split(';').some(function (x) {
      var p = x.split('@');
      return p.length === 2 && p[0].trim() === n && jours.indexOf(p[1].trim()) >= 0;
    });
  }
  function active(e, ctx) { return !!e && enPause(e.geste, ctx) && !(e.geste === 'echantillon' && echantillonDemande(ctx)); }
  function dit(P, geste, ctx) {
    var f = String(reg(ctx, 'sante.gestes.pause_fin'));
    return String(DITS[geste] || '').replace('{fin}', f.slice(8, 10) + '/' + f.slice(5, 7));
  }
  R.pause = function (P, caseId, ctx) {
    var e = table(P, 'pause', caseId);
    if (!active(e, ctx) || e.note) return null;
    if (e.vers) return {vers: e.vers, dit: dit(P, e.geste, ctx)};
    return {res: depuis(P, ctx, e, {source: 'pause', case: caseId})};
  };
  /* case qui mêle un geste en pause à d'autres signes : elle reste posée, avec cette phrase dessous */
  R.notePause = function (P, caseId, ctx) {
    var e = table(P, 'pause', caseId);
    return active(e, ctx) && e.note ? e.note : '';
  };

  /* ---------- « je ne sais pas » ---------- */
  function urgenceVitale(P, c) {
    if (c.urgent || URGENCES_VITALES.indexOf(c.id) >= 0) return true;
    return liste(c.sorties).some(function (s) {
      var v = caseDe(P, s.vers), a = P.arbres && P.arbres[s.vers];
      if (!v && a) v = a.cases[a.depart];
      return !!(v && v.urgent);
    });
  }
  R.neSaitPas = function (P, caseId, ctx) {
    var c = caseDe(P, caseId), o = {source: 'ne_sait_pas', case: caseId || ''};
    if (!c) return {res: appeler('Question introuvable : appelle Kevin ou Xavier.', o)};
    var e = table(P, 'ne_sait_pas', caseId);
    if (e) {
      if (e.vers) return {vers: e.vers};
      if (e.test) return {res: attendre(P, ctx, e.raison || 'Fais le test en la revoyant.', {source: 'ne_sait_pas', case: caseId, test: e.test})};
      o.urgent = e.urgent === true || urgenceVitale(P, c);
      return {res: depuis(P, ctx, e, o)};
    }
    var s = liste(c.sorties).filter(function (x) { return /je ne sais pas/.test(norm(x.r)); })[0];
    if (s) return {vers: s.vers};
    var quoi = 'Tu ne peux pas répondre à : ' + ligne1(c.texte);
    if (urgenceVitale(P, c)) { o.urgent = true; return {res: appeler(quoi, o)}; }
    var texte = String(c.texte || '');
    if (liste(c.mesures).indexOf('bhb') >= 0 || (c.t === 'question' && /\bBHB\b/.test(texte)))
      return {res: attendre(P, ctx, 'BHB à faire en la revoyant.', {source: 'ne_sait_pas', case: caseId, test: 'bhb', geste: 'Mesurer le BHB'})};
    if ((c.t === 'question' || c.t === 'observation') && /\bCMT\b/.test(texte))
      return {res: attendre(P, ctx, 'CMT à faire en la revoyant.', {source: 'ne_sait_pas', case: caseId, test: 'cmt', geste: 'Faire le CMT'})};
    return {res: appeler(quoi, o)};
  };

  /* ---------- garde-fous avant un médicament ---------- */
  function reforme(ctx) { return !!ctx && (ctx.reforme === true || !!(ctx.animal && ctx.animal.reforme === true)); }
  R.gardes = function (P, code, ctx) {
    ctx = ctx || {};
    if (direction(ctx)) return null;                      // Kevin et Xavier décident : l'écran montre la raison en avertissement
    var o = {source: 'garde', carte: code || null};
    if (reforme(ctx)) return {res: appeler(REFORME, o)};
    if (ctx.etat && ctx.etat.couchee === true) return {res: appeler(COUCHEE, o)};
    var deja = ctx.garde_repondue === true || !!(ctx.reponses_securite && ctx.reponses_securite.garde === 'aucune');
    return deja ? null : {demander: true};
  };
  R.garderRepondre = function (choix, ctx) {
    if (choix === 'aucune') return null;
    var raisons = {abattue: 'Elle est abattue : appelle avant tout médicament.', couchee: COUCHEE, reforme: REFORME,
      ne_sait_pas: 'Tu ne sais pas : appelle avant tout médicament.'};
    return appeler(raisons[choix] || raisons.ne_sait_pas, {source: 'garde'});
  };

  /* ---------- ce qui a déjà été donné ---------- */
  function ains(P, idProduit, classes) {
    var p = P && P.produits && P.produits[idProduit];
    return liste(classes).indexOf('ains') >= 0 || liste(p && p.classes).indexOf('ains') >= 0;
  }
  function produitDe(P, x) {
    var ps = (P && P.produits) || {};
    if (ps[x]) return x;
    var k = norm(x);
    return Object.keys(ps).filter(function (id) {
      var p = ps[id];
      return [p.nom, p.code].concat(liste(p.noms_horizon)).some(function (n) { return n && norm(n) === k; });
    })[0] || null;
  }
  /* donnes (K4) et traitements en cours du téléphone, sous une seule forme : {produit (id ou null), nom, classes, quand, avecHeure} */
  function donnees(P, donnes, enCours) {
    var out = [];
    liste(donnes).forEach(function (d) {
      if (!d) return;
      var q = d.heure ? date(String(d.date) + 'T' + d.heure) : date(d.date);
      out.push({produit: produitDe(P, d.produit), nom: d.produit, classes: d.classes, quand: q, avecHeure: !!d.heure});
    });
    liste(enCours).forEach(function (d) {
      if (!d || !d.quand) return;
      out.push({produit: produitDe(P, d.produit), nom: d.produit, classes: d.classes, quand: date(d.quand), avecHeure: String(d.quand).length > 10});
    });
    return out.filter(function (d) { return d.quand; });
  }
  function ains24h(P, ctx) {
    var m = maintenant(ctx);
    return donnees(P, ctx && ctx.donnes, ctx && ctx.en_cours).some(function (d) {
      if (!ains(P, d.produit, d.classes)) return false;
      if (d.avecHeure) return m - d.quand < 24 * 3600000;
      return (m - d.quand) / 3600000 < 36 && jourIso(m) >= jourIso(d.quand);   // heure inconnue : aujourd'hui ou hier
    });
  }
  function moment(q, m, avecHeure) {
    var hier = new Date(m.getTime()); hier.setDate(hier.getDate() - 1);
    var h = avecHeure ? ' à ' + q.getHours() + ' h' + (q.getMinutes() ? ' ' + deux(q.getMinutes()) : '') : '';
    if (jourDe(q) === jourDe(m)) return (!avecHeure ? 'aujourd\'hui' : q.getHours() < 12 ? 'ce matin' : q.getHours() < 18 ? 'cet après-midi' : 'ce soir') + h;
    if (jourDe(q) === jourDe(hier)) return 'hier' + h;
    return 'le ' + deux(q.getDate()) + '/' + deux(q.getMonth() + 1) + h;
  }
  R.dejaFait = function (P, l, donnes, quand) {
    if (!l) return null;
    var m = date(quand) || new Date(), id = produitDe(P, l.produit) || produitDe(P, l.produit_nom), estAins = ains(P, id, l.classes);
    var memes = donnees(P, donnes).filter(function (d) {
      return (id && d.produit === id) || (l.produit_nom && norm(d.nom) === norm(l.produit_nom)) || (estAins && ains(P, d.produit, d.classes));
    }).sort(function (a, b) { return b.quand - a.quand; });
    var d = memes[0];
    if (!d) return null;
    var iv = num(l.intervalle_h), nom = (d.produit && P.produits[d.produit].nom) || d.nom, des = null;
    var debut = nom + ' déjà fait ' + moment(d.quand, m, d.avecHeure) + '.';
    if (!(iv > 0)) return jourDe(d.quand) === jourDe(m) ? {bloque: true, texte: nom + ' déjà fait aujourd\'hui. Appelle avant d\'en refaire.', des: null} : null;
    des = new Date(d.quand.getTime() + iv * 3600000);
    /* tolérance de S6.doses.tropTot : la prise prévue un autre jour que le dernier geste se fait dès le début de ce jour */
    var bloque = d.avecHeure ? jourDe(des) > jourDe(m) || (jourDe(d.quand) === jourDe(m) && m < des) : jourDe(des) > jourDe(m) || jourDe(d.quand) === jourDe(m);
    return bloque ? {bloque: true, texte: debut, des: d.avecHeure ? des.toISOString() : jourIso(des)} : null;
  };

  /* ---------- le propylène à donner en attendant ---------- */
  R.propylene = function (P, ctx) {
    ctx = ctx || {};
    var o = {source: 'carte', carte: 'C-03'}, carte = P && P.cartes && P.cartes['C-03'];
    var refus = function (raison) { return {res: appeler(raison, o)}; };
    if (!carte) return refus('Carte de la cétose absente : appelle Kevin ou Xavier.');
    if (reforme(ctx) && !direction(ctx)) return refus(REFORME);
    var cat = categorie(ctx);
    var lignes = liste(carte.lignes).filter(function (l) {
      return liste(l.condition && l.condition.si).some(function (f) { return f.fait === 'animal.propylene_robot'; }) &&
        (!cat || norm(l.categorie || 'tous') === 'tous' || norm(l.categorie) === cat);
    });
    if (!lignes.length) return refus('Pas de dose pour elle : appelle Kevin ou Xavier.');
    if (lignes.some(function (l) { return C().ligneIncomplete(l, carte) || !(num(l.dose_fixe) > 0); })) return refus(INCOMPLET);
    var debout = O().fait(ctx, 'etat.debout_avale'), robot = O().fait(ctx, 'animal.propylene_robot');
    if ((ctx.etat && ctx.etat.couchee === true) || debout === false || norm(debout) === 'non' || norm(debout) === 'ne_sait_pas' || norm(debout) === 'je ne sais pas')
      return refus('Pas de drench si elle n\'est pas debout ou n\'avale pas bien : appelle Kevin ou Xavier.');
    var demander = [];
    if (robot === null || robot === '') demander.push('animal.propylene_robot');
    if (debout === null) demander.push('etat.debout_avale');
    if (demander.length) return {demander: demander};
    var inconnu = robot !== true && robot !== false && norm(robot) !== 'oui' && norm(robot) !== 'non';
    if (!inconnu) {
      var oui = robot === true || norm(robot) === 'oui';
      lignes = lignes.filter(function (l) {
        return liste(l.condition.si).some(function (f) { return f.fait === 'animal.propylene_robot' && (f.valeur === true) === oui; });
      });
      if (!lignes.length) return refus('Pas de dose pour elle : appelle Kevin ou Xavier.');
      if (lignes.some(function (l) { return num(l.dose_fixe) !== num(lignes[0].dose_fixe) || l.unite !== lignes[0].unite; }))
        return refus('La dose dépend du BHB : appelle Kevin ou Xavier.');
    }
    var l = lignes.slice().sort(function (a, b) { return num(a.dose_fixe) - num(b.dose_fixe); })[0];   // inconnu : la plus petite
    var voies = C().voiesSalarie(l);
    if (!direction(ctx) && (liste(l.qui).indexOf('salarie_forme') < 0 || (voies && !voies.ouvertes.length))) return refus('Ce geste est réservé : appelle Kevin ou Xavier.');
    var s = ctx.stock && ctx.stock.produits && ctx.stock.produits[l.produit];
    if (s && (s.introuvable || (num(s.stock) !== null && num(s.stock) - (num(s.stock_perime) || 0) <= 0)))
      return refus(l.produit_nom + ' : il n\'y en a plus de bon. Appelle Kevin ou Xavier.');
    var aujourdhui = jourDe(maintenant(ctx));
    var dejaJour = donnees(P, ctx.donnes, ctx.en_cours).some(function (d) {
      return jourDe(d.quand) === aujourdhui && (d.produit === l.produit || liste(d.classes).indexOf('propylene') >= 0 ||
        liste(((P.produits || {})[d.produit] || {}).classes).indexOf('propylene') >= 0);
    });
    if (dejaJour) return {res: attendre(P, ctx, 'Propylène déjà donné aujourd\'hui : pas de 2e dose. BHB à faire.', {source: 'carte', carte: 'C-03', test: 'bhb', geste: 'Mesurer le BHB'})};
    return {ok: true, ligne: l.id, produit: l.produit, produit_nom: l.produit_nom, quantite: num(l.dose_fixe), unite: l.unite, voie: l.voie || 'drench',
      texte: O().fr(l.dose_fixe) + ' ' + l.unite + ' de ' + l.produit_nom + ', une seule fois.'};
  };

  /* ---------- une carte ---------- */
  function applique(P, e, ctx) {
    if (!e.si || !e.si.length) return true;
    var etat = {};
    Object.keys(ctx.etat || {}).forEach(function (k) { etat[k] = ctx.etat[k]; });
    etat.ains_24h = ains24h(P, ctx);
    var c2 = {animal: ctx.animal || {}, etat: etat, utilisateur: ctx.utilisateur, reglages: ctx.reglages, reponses_securite: ctx.reponses_securite};
    return O().conditions(c2, e.si) !== false;                // fait inconnu : la prudence s'applique
  }
  /* une ligne qui porte un vrai traitement (pas un test, pas un prélèvement) */
  function traitement(l) { return norm(l.unite) !== 'test' && !/^prelevement|^aucun |^\[a completer\]/.test(norm(l.produit_nom)); }
  function lignesDeCarte(P, carte, dir, ctx) {
    var cat = categorie(ctx);
    return liste(carte.lignes).filter(function (l) {
      if (!traitement(l) || C().ligneIncomplete(l, carte) || l.masquee) return false;
      if (cat && norm(l.categorie || 'tous') !== 'tous' && norm(l.categorie) !== cat) return false;
      var qui = liste(l.qui);
      if (!dir) {
        var v = C().voiesSalarie(l);
        if (qui.indexOf('salarie_forme') < 0 || (v && !v.ouvertes.length)) return false;
      } else if (qui.indexOf('direction') < 0 && qui.indexOf('salarie_forme') < 0) return false;
      return O().conditions(ctx, (l.condition && l.condition.si) || []) !== false;
    });
  }
  R.conclureCarte = function (P, code, o) {
    o = o || {};
    var ctx = o.contexte || {}, dir = direction(ctx, o.direction), carte = P && P.cartes && P.cartes[code];
    var x = {source: 'carte', carte: code || null};
    var e = table(P, 'cartes', code);
    if (e && applique(P, e, ctx)) {
      var ouverte = ctx.etat && ctx.etat.direction_dit_traiter === true;
      if (e.avant === 'appeler_direct') return appeler(e.raison, {source: 'carte', carte: code, direct: true, urgent: e.urgent === true});
      if (e.avant === 'attendre') {
        if (!e.geste || (enPause(e.geste, ctx) && !(e.geste === 'echantillon' && echantillonDemande(ctx))))
          return attendre(P, ctx, e.raison, {source: 'carte', carte: code, test: e.test || null, geste: e.geste_texte || ''});
      } else if (!dir && !(e.avant === 'appeler_puis' && ouverte)) {
        var r = appeler(e.raison, {source: 'carte', carte: code, urgent: e.urgent === true});
        if (e.avant === 'appeler_puis') r.si_absents = true;
        return r;
      }
    }
    if (!dir && reforme(ctx)) return appeler(REFORME, {source: 'garde', carte: code});
    if (!dir && ctx.etat && ctx.etat.couchee === true) return appeler(COUCHEE, {source: 'garde', carte: code});
    if (!carte) return appeler('Pas de carte pour ce cas : appelle Kevin ou Xavier.', {carte: code || null});
    if (carte.statut === 'appel_seul') return appeler('Pour ce cas, on appelle : pas de médicament de la ferme.', x);

    var pr = o.pr || null, lignes, donnes = liste(ctx.donnes).concat(liste(ctx.en_cours).map(function (d) {
      return {produit: d.produit, classes: d.classes, date: String(d.quand || '').slice(0, 10), heure: String(d.quand || '').slice(11, 16)};
    }));
    var ch = pr && pr.choix_v7;
    if (ch) {
      if (ch.bloque) return appeler(ch.bloque.texte || INCOMPLET, x);
      var av = liste(ch.besoins).filter(function (b) { return b.etat === 'appeler_avant'; })[0];
      if (av && !dir && !(ctx.etat && ctx.etat.direction_absente === true)) {
        var ra = appeler((av.appel && av.appel.texte) || 'Appelle Kevin ou Xavier avant.', x);
        ra.si_absents = true;
        return ra;
      }
    }
    if (pr && pr.erreur) return appeler('Le calcul n\'a pas pu se faire : appelle Kevin ou Xavier.', x);
    var bloquants = liste(o.verdict && o.verdict.bloquants), general = bloquants.filter(function (b) { return !b.ligne; })[0];
    if (general) return appeler(general.message || 'Interdit pour elle : appelle Kevin ou Xavier.', x);
    if (pr) {
      var parId = {};
      liste(carte.lignes).forEach(function (l) { parId[l.id] = l; });
      lignes = liste(pr.lignes).filter(function (l) {
        return (l.etat === 'ok' || l.etat === 'texte') && !l.reserve && traitement(l) &&
          !bloquants.some(function (b) { return String(b.ligne) === String(l.ligne); });
      });
    } else lignes = lignesDeCarte(P, carte, dir, ctx);
    if (pr && liste(pr.manque).indexOf('poids') >= 0 && !dir) return appeler('Il manque son poids : pas de dose. Appelle Kevin ou Xavier.', x);
    /* un traitement bloqué ou qui attend une réponse, sans remplaçant libre de la même famille : pas de demi-traitement */
    if (pr && !dir) {
      var classes = function (l) { return liste((P.produits && P.produits[l.produit] || {}).classes); };
      var perdue = liste(pr.lignes).filter(function (l) {
        var bloquee = bloquants.some(function (b) { return String(b.ligne) === String(l.ligne); });
        if (!traitement(l) || !(bloquee || liste(l.attend).length || l.etat === 'a_completer')) return false;
        return !lignes.some(function (z) { return classes(z).some(function (k) { return classes(l).indexOf(k) >= 0; }); });
      })[0];
      if (perdue) {
        var b = bloquants.filter(function (z) { return String(z.ligne) === String(perdue.ligne); })[0];
        return appeler((b && b.message) || 'Une partie du traitement ne peut pas se calculer : appelle Kevin ou Xavier.', x);
      }
    }
    var blocage = null;
    var libres = lignes.filter(function (l) {
      var id = l.ligne || l.id;
      var brute = liste(carte.lignes).filter(function (z) { return z.id === id; })[0] || l;
      var d = R.dejaFait(P, {produit: brute.produit, produit_nom: brute.produit_nom, intervalle_h: brute.intervalle_h}, donnes, ctx.maintenant);
      if (d) blocage = d;
      return !d;
    });
    /* questions du choix du produit encore sans réponse : à poser d'abord, puis conclure de nouveau */
    var dem = ch ? liste(ch.questions).map(function (q) { return q.fait; }).filter(Boolean) : [];
    if (dem.length) x.demander = dem;
    if (libres.length) return res('TRAITER', 'Traiter avec la carte ' + code + ' : ' + (carte.nom || '') + '.', x);
    if (blocage) return appeler(blocage.texte + (/Appelle/.test(blocage.texte) ? '' : ' Appelle avant d\'en refaire.'), x);
    if (bloquants.length) return appeler(bloquants[0].message || 'Interdit pour elle : appelle Kevin ou Xavier.', x);
    if (ch) {
      var ap = liste(ch.besoins).filter(function (b) { return b.appel && b.appel.texte; })[0];
      if (ap) return appeler(ap.appel.texte, x);
      if (dem.length) return appeler('Il manque une réponse pour choisir le produit : appelle Kevin ou Xavier.', x);
    }
    var inc = S6.paquet && S6.paquet.incomplete ? S6.paquet.incomplete(carte, dir) : '';
    return appeler(inc || (liste(carte.lignes).some(function (l) { return !C().ligneIncomplete(l, carte); })
      ? 'Aucune dose permise pour elle : appelle Kevin ou Xavier.' : INCOMPLET), x);
  };

  /* ---------- la fin d'un diagnostic ---------- */
  function etapes(s) { return liste(s && s.etapes).filter(function (e) { return !e.annule; }); }
  /* une écoute des flancs a été sautée et aucune guérison n'a été vue depuis : la caillette n'est pas écartée */
  function caillette(P, s, ctx) {
    var saut = etapes(s).filter(function (e) {
      var p = table(P, 'pause', e.case);
      return e.src === 'pause' && p && p.geste === 'flancs';
    }).length > 0;
    return saut && !etapes(s).some(function (e) { var c = caseDe(P, e.vers); return c && c.t === 'fin' && /guerie/.test(norm(c.texte)); });
  }
  function conclureFin(P, session, fin, ctx) {
    var id = (fin && fin.case) || (session && session.case) || '', c = caseDe(P, id), o = {source: 'arbre', case: id};
    var ecrit = table(P, 'fins', id);
    if (ecrit) return depuis(P, ctx, ecrit, o);
    if (!fin || !c) return appeler('Pas de consigne ici : appelle Kevin ou Xavier.', {case: id});
    if (fin.type === 'carte' && liste(fin.cartes).length) {
      var r = R.conclureCarte(P, fin.cartes[0], {contexte: ctx});
      r.case = id; r.cartes = fin.cartes.slice(1);
      return r;
    }
    if (fin.type === 'appel') {
      o.urgent = !!c.urgent; o.direct = fin.appel === 'direct' || c.appel === 'direct';
      return appeler(ligne1(c.texte), o);
    }
    if (fin.type === 'renvoi_T' && !fin.suite) return appeler('Plusieurs animaux touchés : appelle Kevin ou Xavier.', o);
    if (fin.type === 'fin') {
      if (/appel/.test(norm(c.texte))) return appeler(ligne1(c.texte), o);
      return attendre(P, ctx, /guerie/.test(norm(c.texte)) ? GUERIE : ligne1(c.texte), o);
    }
    return appeler('Pas de consigne ici : appelle Kevin ou Xavier.', {case: id});
  }
  R.conclure = function (P, session, fin, contexte) {
    var ctx = {};
    Object.keys(contexte || {}).forEach(function (k) { ctx[k] = contexte[k]; });
    if (!ctx.animal && session && session.animal) ctx.animal = session.animal;
    try {
      var r = conclureFin(P, session, fin, ctx);
      if (!r.raison) r.raison = 'Appelle Kevin ou Xavier.';
      if (r.reponse === 'ATTENDRE' && r.raison !== GUERIE && fin && fin.type === 'fin' && caillette(P, session, ctx))
        return appeler(CAILLETTE, {source: 'pause', case: r.case, direct: true});
      return r;
    } catch (e) {
      return appeler('Un problème dans l\'appli : appelle Kevin ou Xavier.', {case: (fin && fin.case) || ''});
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
