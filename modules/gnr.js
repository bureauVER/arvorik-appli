/* Module GNR – Arvorik v0.4
   Reprend le « Carnet de suivi GNR » papier de la Ferme d'Arvorik. Le carnet papier RESTE à la cuve (G7) :
   on note sur le carnet ET dans l'appli.
   - Journal des pleins : une ligne = un plein (date, chauffeur, machine, heures, litres, plein complet,
     AdBlue, index TOTAL cuve après, travail avant / après) ; 2 photos presque obligatoires (G2) :
     compteur de la pompe (grand compteur + index TOTAL) et compteur d'heures ; chiffres lus tout seuls,
     le salarié vérifie et corrige (G3).
   - Réceptions à la cuve (G4) : PAS d'écran de saisie dans l'appli. Claude Arvorik les saisit dans la Partie Kevin
     (avec le prix) depuis les factures myKinexo. Kevin voit ici les litres seulement (lus via l'API, sans prix).
   - Contrôle (Kevin) : A = index fin − index début, B = litres notés, écart A − B ; alertes (G6).
   - Réglages (Kevin, G5) : chauffeurs, machines, codes travaux, carnets (index de départ), import des réglages initiaux.
   Onglets de la base : Gnr_pleins, Gnr_machines (voir apps-script/Gnr.gs et docs/gnr.md).
   Aucun prix, montant ou coût dans ce fichier. Aucune donnée réelle : heures et index de départ sont saisis par Kevin
   (fichier hors dépôt « gnr_reglages_initiaux.csv »). */
(function () {
  'use strict';
  var ARV = window.ARVORIK = window.ARVORIK || {};
  ARV.modules = ARV.modules || {};

  /* ---------- listes du carnet n°1 (modifiables par Kevin : onglet Gnr_machines, G5) ----------
     Les immatriculations, noms de famille, heures et index de départ ne sont PAS dans le code (dépôt public) :
     Kevin les saisit dans Réglages (ou importe gnr_reglages_initiaux.csv, gardé hors dépôt). */
  var DEFAUT = {
    chauffeurs: [
      {code: 'KD', prenom: 'Kevin'}, {code: 'KB', prenom: 'Kerian'}, {code: 'GR', prenom: 'Gilbert'},
      {code: 'MG', prenom: 'Mathéo', alias: 'Matteo'}, {code: 'NP', prenom: 'Nathan'}, {code: 'AR', prenom: 'Alexis'},
      {code: 'ET', prenom: 'Élise'}, {code: 'XD', prenom: 'Xavier'}, {code: 'AD', prenom: 'Alexandre'}, {code: 'JH', prenom: 'Juliette'},
      {code: 'BS', prenom: 'Bérenger'}, {code: 'BC', prenom: 'Baptiste'}
    ],
    machines: [
      {code: '6R1', nom: 'John Deere 6R250', immat: '', resGnr: 410, resAdblue: 25, heuresDebut: null},
      {code: '6R2', nom: 'John Deere 6R250', immat: '', resGnr: 410, resAdblue: 25, heuresDebut: null},
      {code: '6R3', nom: 'John Deere 6R250', immat: '', resGnr: 410, resAdblue: 25, heuresDebut: null},
      {code: '155', nom: 'John Deere 6155R', immat: '', resGnr: 270, resAdblue: 16, heuresDebut: null},
      {code: '120', nom: 'John Deere 6120R', immat: '', resGnr: 195, resAdblue: 13, heuresDebut: null},
      {code: 'T7', nom: 'New Holland T7.190', immat: '', resGnr: 330, resAdblue: 48, heuresDebut: null},
      {code: 'T6', nom: 'New Holland T6 (6 cyl.)', immat: '', resGnr: 227, resAdblue: 37, heuresDebut: null},
      {code: 'T5', nom: 'New Holland T5.100', immat: '', resGnr: 174, resAdblue: null, heuresDebut: null},
      {code: '542', nom: 'JCB 542-70 (télescopique)', immat: '', resGnr: 169, resAdblue: 21, heuresDebut: null},
      {code: '525', nom: 'JCB 525-60 (télescopique)', immat: '', resGnr: 75, resAdblue: null, heuresDebut: null},
      {code: '845', nom: 'Case IH 845 XL', immat: '', resGnr: 106, resAdblue: null, heuresDebut: null},
      {code: '633', nom: 'International 633', immat: '', resGnr: 70, resAdblue: null, heuresDebut: null, note: 'réservoir 60-70 L'},
      {code: 'FIAT', nom: 'Fiat 65-66', immat: '', resGnr: 73, resAdblue: null, heuresDebut: null},
      {code: 'CVX', nom: 'Case IH Puma 160 CVX (Bérenger)', immat: '', resGnr: 330, resAdblue: 48, heuresDebut: null},
      {code: 'TAT', nom: 'Mélangeuse automotrice Tatoma 22 m3', immat: '', resGnr: 250, resAdblue: null, heuresDebut: null},
      {code: 'AUT', nom: 'Autre machine (écrire laquelle)', immat: '', resGnr: null, resAdblue: null, heuresDebut: null, sansCompteur: true}
    ],
    travaux: [
      ['ENM', 'Ensilage maïs'], ['ENH', 'Ensilage herbe'], ['FAU', 'Fauche'], ['FAN', 'Fanage / andainage'],
      ['PRE', 'Pressage'], ['PAI', 'Paillage'], ['DIS', 'Désilage / distribution'], ['RAC', 'Raclage / curage'],
      ['LIS', 'Épandage lisier'], ['DIG', 'Épandage digestat'], ['FUM', 'Fumier'], ['MET', 'Chargement méthaniseur'],
      ['LAB', 'Labour'], ['DEC', 'Déchaumage / travail sol'], ['SEM', 'Semis'], ['PUL', 'Pulvérisation'],
      ['ENG', 'Engrais'], ['TRA', 'Transport / route'], ['MAN', 'Manutention'], ['DIV', 'Divers']
    ].map(function (t) { return {code: t[0], nom: t[1]}; }),
    carnets: []   // n°, du, au, index TOTAL cuve au début : saisis par Kevin (Réglages) ou importés (gnr_reglages_initiaux.csv, hors dépôt)
  };

  /* Réglages (ctx.reglage) : valeur « (proposé) » du formulaire de Kevin tant qu'il n'a pas répondu. */
  var REGLAGES = {
    gnr_photos: 'presque',            // G2 : 2 photos presque obligatoires (pompe + heures) ; 'oui' | 'non'
    gnr_lecture_auto: true,           // G3 : chiffres lus sur la photo, le salarié corrige
    gnr_alertes: 'toutes',            // G6 : écart cuve + plein oublié + consommation anormale ; 'ecart' | 'aucune'
    gnr_tolerance_index: 5,           // litres d'écart toléré entre (index − index précédent) et le plein
    gnr_seuil_conso: 40,              // % d'écart toléré sur les L/h d'une machine par rapport à sa moyenne
    gnr_saut_heures: 300,             // heures : au-delà, on demande de confirmer le compteur
    gnr_ecart_important: 50,          // litres : écart A − B affiché en rouge au contrôle
    gnr_carnets: DEFAUT.carnets       // carnets papier (n°, du, au, index total cuve au début) si l'onglet Gnr_machines n'en a pas
  };
  var TITRES = {
    gnr_photos: 'GNR : 2 photos (pompe + heures) : presque / oui / non',
    gnr_lecture_auto: 'GNR : lire les chiffres sur les photos (le salarié corrige)',
    gnr_alertes: 'GNR : alertes : toutes / ecart (sans la consommation) / aucune',
    gnr_tolerance_index: 'GNR : écart toléré entre l\'index cuve et le plein (L)',
    gnr_seuil_conso: 'GNR : écart toléré sur les L/h d\'une machine (%)',
    gnr_saut_heures: 'GNR : saut d\'heures à faire confirmer (h)',
    gnr_ecart_important: 'GNR : écart A − B important au contrôle (L)',
    gnr_carnets: 'GNR : carnets papier (si pas dans l\'onglet Gnr_machines)'
  };

  var CACHE_CLE = 'arvorik_gnr_cache';   // liste des pleins (aucun prix) gardée hors réseau
  var etat = {data: null, onglet: 'journal', voirTout: false, ctx: null, el: null};

  /* ---------- petits outils ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function num(s) {
    if (s == null || s === '') return null;
    if (typeof s === 'number') return isFinite(s) ? s : null;
    var t = String(s).replace(/\s| | /g, '').replace(',', '.').replace(/[^0-9.\-]/g, '');
    if (t === '' || t === '-' || t === '.') return null;
    var n = parseFloat(t);
    return isFinite(n) ? n : null;
  }
  function fr(n, d) {
    if (n == null || n === '' || !isFinite(n)) return '';
    return Number(n).toLocaleString('fr-FR', {minimumFractionDigits: d || 0, maximumFractionDigits: d || 0});
  }
  function frH(n) {   // heures compteur : 1 décimale seulement si besoin
    if (n == null) return '';
    return Math.round(n * 10) % 10 ? fr(n, 1) : fr(n, 0);
  }
  function auj() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dCourt(iso) {   // 2026-10-18 -> 18/10/26 (comme le carnet)
    if (!iso) return '';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1].slice(2) : String(iso);
  }
  function dJM(iso) { var m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[2] + '/' + m[1] : ''; }
  function nouvelId() { return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function simple(s) {   // « Mathéo » = « Matteo » ; « Élise » = « Elise »
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/h/g, '').replace(/(.)\1/g, '$1').trim();
  }
  function reglage(ctx, cle) {
    var d = REGLAGES[cle];
    try { if (ctx && typeof ctx.reglage === 'function') { var v = ctx.reglage(cle, d); return v == null ? d : v; } } catch (e) { /* défaut */ }
    return d;
  }
  function vrai(v) { return v === true || v === 'oui' || v === 'TRUE' || v === 'true' || v === 1 || v === '1' || v === 'x' || v === 'X'; }

  /* ---------- calculs (aussi utilisés par le mode démo) ---------- */
  function normaliserPlein(p) {
    return {
      id: p.id || nouvelId(), horodatage: p.horodatage || '', date: p.date || '', chauffeur: p.chauffeur || '',
      saisi_par: p.saisi_par || '', machine: p.machine || '', machine_autre: p.machine_autre || '',
      heures: num(p.heures), litres_gnr: num(p.litres_gnr), plein_complet: vrai(p.plein_complet),
      adblue_l: num(p.adblue_l), adblue_plein: vrai(p.adblue_plein), index_cuve_apres: num(p.index_cuve_apres),
      travail_avant: p.travail_avant || '', travail_apres: p.travail_apres || '', remarque: p.remarque || '',
      photo_pompe: p.photo_pompe || '', photo_heures: p.photo_heures || '',
      raison_sans_photo_pompe: p.raison_sans_photo_pompe || '', raison_sans_photo_heures: p.raison_sans_photo_heures || '',
      statut: p.statut || 'ok', source: p.source || 'appli', ordre: p.ordre || 0, enAttente: !!p.enAttente
    };
  }
  function trier(pleins) {
    return pleins.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.index_cuve_apres != null && b.index_cuve_apres != null && a.index_cuve_apres !== b.index_cuve_apres) return a.index_cuve_apres - b.index_cuve_apres;
      if ((a.ordre || 0) !== (b.ordre || 0)) return (a.ordre || 0) - (b.ordre || 0);
      return String(a.horodatage) < String(b.horodatage) ? -1 : String(a.horodatage) > String(b.horodatage) ? 1 : 0;
    });
  }
  function valides(pleins) { return pleins.filter(function (p) { return p.statut !== 'annulé'; }); }
  function machineDe(machines, code) { return machines.filter(function (m) { return m.code === code; })[0] || null; }

  /* L/h de plein complet à plein complet : litres du 2e plein / heures entre les deux. */
  function consoListe(pleinsMachineTries) {
    var out = [], prec = null, entre = 0;   // entre : litres des pleins sans heures depuis le précédent
    pleinsMachineTries.forEach(function (p) {
      if (p.heures == null) { entre += p.litres_gnr || 0; return; }
      if (prec && prec.plein_complet && p.plein_complet && p.litres_gnr > 0) {
        var dh = p.heures - prec.heures, l = p.litres_gnr + entre;
        if (dh >= 1) out.push({du: prec.date, au: p.date, dh: dh, litres: l, lh: l / dh, id: p.id});
      }
      prec = p; entre = 0;
    });
    return out;
  }

  /* Contrôle d'un plein par rapport aux pleins notés AVANT lui.
     erreurs : on ne peut pas enregistrer ; confirmer : le salarié doit cocher « je confirme » ; alertes : vues par Kevin. */
  function analyser(p, avant, machines, reg) {
    reg = reg || {};
    var tol = reg.tolerance != null ? reg.tolerance : REGLAGES.gnr_tolerance_index;
    var seuil = (reg.seuil != null ? reg.seuil : REGLAGES.gnr_seuil_conso) / 100;
    var saut = reg.saut != null ? reg.saut : REGLAGES.gnr_saut_heures;
    var quelles = reg.alertes || 'toutes';
    var out = {erreurs: [], confirmer: [], alertes: []};
    var m = machineDe(machines, p.machine);
    if (!p.date) out.erreurs.push('Note la date.');
    if (!p.machine) out.erreurs.push('Choisis la machine.');
    if (p.machine === 'AUT' && !p.machine_autre) out.erreurs.push('Écris quelle machine (autre).');
    if (!(p.litres_gnr > 0)) out.erreurs.push('Note les litres GNR (grand compteur).');
    if (m && m.resGnr && p.litres_gnr > m.resGnr) {
      out.erreurs.push('Un plein ne peut pas dépasser le réservoir : ' + m.resGnr + ' L pour ' + m.code + '. Relis le grand compteur.');
    }
    if (p.adblue_l > 0 && m) {
      if (!m.resAdblue && m.code !== 'AUT') out.erreurs.push(m.code + ' n\'a pas de réservoir AdBlue dans la liste.');
      else if (m.resAdblue && p.adblue_l > m.resAdblue) out.erreurs.push('AdBlue : le réservoir fait ' + m.resAdblue + ' L. Relis le compteur AdBlue.');
    }
    if (p.heures == null && !(m && m.sansCompteur)) out.erreurs.push('Note les heures compteur (avant de remplir).');
    if (p.index_cuve_apres == null) out.erreurs.push('Note l\'index TOTAL de la cuve (petits chiffres du bas).');

    var av = trier(valides(avant).filter(function (x) { return x.id !== p.id; }));
    // index cuve
    if (p.index_cuve_apres != null && p.litres_gnr > 0) {
      var dernier = null, prec = null, posPrec = -1;
      av.forEach(function (x, i) {
        if (x.index_cuve_apres == null) return;
        if (dernier == null || x.index_cuve_apres > dernier) dernier = x.index_cuve_apres;
        if (x.index_cuve_apres < p.index_cuve_apres && (prec == null || x.index_cuve_apres > prec)) { prec = x.index_cuve_apres; posPrec = i; }
      });
      if (prec == null && reg.indexDebut != null && reg.indexDebut < p.index_cuve_apres) prec = reg.indexDebut;
      // pleins notés sans index juste après le précédent (av est trié) : leurs litres comptent dans la sortie de cuve
      var sansIndex = av.slice(posPrec + 1).filter(function (x) { return x.index_cuve_apres == null && x.date <= p.date; })
        .reduce(function (s, x) { return s + (x.litres_gnr || 0); }, 0);
      if (dernier != null && p.index_cuve_apres <= dernier) {
        out.confirmer.push('L\'index (' + fr(p.index_cuve_apres) + ') n\'est pas plus grand que le dernier noté (' + fr(dernier) + '). Relis les petits chiffres du bas.');
      } else if (prec != null && quelles !== 'aucune') {
        var sortie = p.index_cuve_apres - prec, notes = p.litres_gnr + sansIndex, ecart = sortie - notes;
        var plus = sansIndex ? ' (avec ' + fr(sansIndex) + ' L de pleins notés sans index)' : '';
        if (ecart > tol) {
          out.alertes.push({type: 'plein_oublie', texte: 'La cuve a donné ' + fr(sortie) + ' L depuis l\'index ' + fr(prec) + ', on a noté ' + fr(notes) + ' L' + plus + ' : ' + fr(ecart) + ' L non notés. Plein oublié ?'});
        } else if (-ecart > tol) {
          out.alertes.push({type: 'ecart_cuve', texte: 'On a noté ' + fr(notes) + ' L' + plus + ' mais l\'index n\'a avancé que de ' + fr(sortie) + ' L. Relis le grand compteur et l\'index.'});
        }
      }
    }
    // heures de la machine
    var tousM = trier(av.filter(function (x) { return x.machine === p.machine && p.machine !== 'AUT'; }));
    var memes = tousM.filter(function (x) { return x.heures != null; });
    var pm = memes.length ? memes[memes.length - 1] : null;
    if (p.heures != null && pm) {
      var dh = p.heures - pm.heures;
      var litresDepuis = (p.litres_gnr || 0) + tousM.slice(tousM.indexOf(pm) + 1).reduce(function (s, x) { return s + (x.litres_gnr || 0); }, 0);
      if (dh < 0) out.confirmer.push('Les heures (' + frH(p.heures) + ') sont plus petites que le dernier plein de ' + p.machine + ' (' + frH(pm.heures) + ' h le ' + dJM(pm.date) + '). Compteur changé ?');
      else if (dh > saut) out.confirmer.push('Gros saut : ' + frH(dh) + ' h depuis le dernier plein de ' + p.machine + ' (' + frH(pm.heures) + ' h le ' + dJM(pm.date) + '). Relis le compteur d\'heures.');
      else if (quelles === 'toutes' && p.litres_gnr > 0) {
        if (dh < 1 && litresDepuis > 30) {
          out.alertes.push({type: 'conso', texte: 'Seulement ' + frH(dh) + ' h depuis le dernier plein de ' + p.machine + ' pour ' + fr(litresDepuis) + ' L. Compteur d\'heures mal relevé ?'});
        } else if (dh >= 1 && pm.plein_complet && p.plein_complet) {
          var lh = litresDepuis / dh;
          var hist = consoListe(tousM).map(function (c) { return c.lh; });
          if (hist.length >= 2) {
            var moy = hist.reduce(function (s, v) { return s + v; }, 0) / hist.length;
            if (Math.abs(lh - moy) / moy > seuil) {
              out.alertes.push({type: 'conso', texte: 'Consommation anormale de ' + p.machine + ' : ' + fr(lh, 1) + ' L/h (moyenne ' + fr(moy, 1) + ' L/h).'});
            }
          } else if (lh > 60) {
            out.alertes.push({type: 'conso', texte: p.machine + ' : ' + fr(lh, 1) + ' L/h, c\'est beaucoup. Relis les heures et les litres.'});
          }
        }
      }
    }
    return out;
  }

  /* Alertes de chaque ligne du journal (recalculées dans l'ordre du carnet). */
  function alertesJournal(pleins, machines, reg) {
    var tries = trier(valides(pleins)), res = {};
    tries.forEach(function (p, i) {
      var a = analyser(p, tries.slice(0, i), machines, reg);
      var l = a.alertes.slice();
      a.confirmer.forEach(function (t) { l.push({type: 'a_confirmer', texte: t}); });
      a.erreurs.forEach(function (t) { l.push({type: 'manque', texte: t}); });
      res[p.id] = l;
    });
    return res;
  }

  /* Contrôle en fin de carnet : A = index fin − index début ; B = litres notés ; écart A − B. */
  function controle(pleins, receptions, du, au, indexDebutDefaut, machines) {
    var v = valides(pleins), debut = null, fin = null, B = 0, n = 0, sansIndex = 0;
    v.forEach(function (p) {
      if (p.index_cuve_apres != null && p.date < du && (debut == null || p.index_cuve_apres > debut)) debut = p.index_cuve_apres;
    });
    if (debut == null) debut = indexDebutDefaut != null ? indexDebutDefaut : null;
    var dans = trier(v.filter(function (p) { return p.date >= du && p.date <= au; }));
    dans.forEach(function (p) {
      n++; B += p.litres_gnr || 0;
      if (p.index_cuve_apres == null) sansIndex++;
      else if (fin == null || p.index_cuve_apres > fin) fin = p.index_cuve_apres;
    });
    if (debut == null && dans.length) {   // pas d'index de départ : on part du 1er plein
      var p0 = dans.filter(function (p) { return p.index_cuve_apres != null; })[0];
      if (p0) debut = p0.index_cuve_apres - p0.litres_gnr;
    }
    if (fin == null) fin = debut;
    var A = (fin != null && debut != null) ? fin - debut : null;
    var par = {};
    dans.forEach(function (p) {
      var k = p.machine === 'AUT' ? 'AUT' : p.machine;
      var o = par[k] = par[k] || {machine: k, n: 0, litres: 0, hMin: null, hMax: null, lh: null};
      o.n++; o.litres += p.litres_gnr || 0;
      if (p.heures != null) { o.hMin = o.hMin == null ? p.heures : Math.min(o.hMin, p.heures); o.hMax = o.hMax == null ? p.heures : Math.max(o.hMax, p.heures); }
    });
    Object.keys(par).forEach(function (k) {
      if (k === 'AUT') return;
      var c = consoListe(trier(v.filter(function (p) { return p.machine === k; }))).filter(function (x) { return x.au >= du && x.au <= au; });
      var L = c.reduce(function (s, x) { return s + x.litres; }, 0), H = c.reduce(function (s, x) { return s + x.dh; }, 0);
      par[k].lh = H > 0 ? L / H : null;
    });
    var ordre = (machines || DEFAUT.machines).map(function (m) { return m.code; });
    var parMachine = Object.keys(par).map(function (k) { return par[k]; }).sort(function (a, b) { return ordre.indexOf(a.machine) - ordre.indexOf(b.machine); });
    var livres = {GNR: 0, AdBlue: 0};
    (receptions || []).forEach(function (r) {
      if (r.date >= du && r.date <= au && num(r.litres_livres) != null) livres[r.produit === 'AdBlue' ? 'AdBlue' : 'GNR'] += num(r.litres_livres);
    });
    var adblue = dans.reduce(function (s, p) { return s + (p.adblue_l || 0); }, 0);
    return {du: du, au: au, indexDebut: debut, indexFin: fin, A: A, B: B, ecart: A == null ? null : A - B,
      n: n, sansIndex: sansIndex, parMachine: parMachine, livres: livres, adblue: adblue};
  }

  /* Lecture des 2 chiffres de la pompe : grand compteur (litres, 4 chiffres) et TOTAL (7 chiffres). */
  function lirePompe(texte, nombre) {
    var res = {litres: null, index: null};
    var groupes = [];
    String(texte || '').split(/\n+/).forEach(function (ligne) {
      var l = ligne.replace(/(\d)[ .,'](?=\d)/g, '$1');   // « 0 7 8 0 » -> « 0780 »
      (l.match(/\d+/g) || []).forEach(function (g) { groupes.push(g); });
    });
    groupes.sort(function (a, b) { return b.length - a.length; });
    groupes.forEach(function (g) {
      if (g.length >= 6 && res.index == null) res.index = parseInt(g, 10);
      else if (g.length <= 4 && g.length >= 1 && res.litres == null && parseInt(g, 10) > 0) res.litres = parseInt(g, 10);
    });
    if (res.index == null && res.litres == null && nombre != null) {
      if (nombre >= 10000) res.index = Math.round(nombre); else res.litres = nombre;
    }
    return res;
  }

  /* ---------- données ---------- */
  function listes(data) {
    data = data || {};
    return {
      chauffeurs: (data.chauffeurs && data.chauffeurs.length ? data.chauffeurs : DEFAUT.chauffeurs).filter(function (c) { return c.actif !== false; }),
      machines: (data.machines && data.machines.length ? data.machines : DEFAUT.machines).filter(function (m) { return m.actif !== false; }),
      travaux: (data.travaux && data.travaux.length ? data.travaux : DEFAUT.travaux).filter(function (t) { return t.actif !== false; })
    };
  }
  /* carnets papier : onglet Gnr_machines (lignes « carnet ») sinon réglage gnr_carnets ; triés par numéro */
  function carnetsDe(ctx) {
    var c = etat.data && etat.data.carnets && etat.data.carnets.length ? etat.data.carnets : reglage(ctx, 'gnr_carnets');
    return (Array.isArray(c) ? c : []).filter(function (x) { return x && x.du; }).slice().sort(function (a, b) { return (num(a.numero) || 0) - (num(b.numero) || 0); });
  }
  function regCalcul(ctx) {
    var carnets = carnetsDe(ctx);
    return {
      tolerance: num(reglage(ctx, 'gnr_tolerance_index')), seuil: num(reglage(ctx, 'gnr_seuil_conso')),
      saut: num(reglage(ctx, 'gnr_saut_heures')), alertes: reglage(ctx, 'gnr_alertes'),
      indexDebut: carnets && carnets[0] ? num(carnets[0].indexDebut) : null
    };
  }
  function estKevin(ctx) {
    var u = (ctx && ctx.utilisateur) || {};
    return u.role === 'kevin' || (u.droits || []).indexOf('admin') >= 0;
  }
  function codePour(ctx, chauffeurs) {
    var p = simple(((ctx && ctx.utilisateur) || {}).prenom);
    if (!p) return '';
    var c = chauffeurs.filter(function (x) {
      return simple(x.prenom) === p || String(x.alias || '').split(/[,;]/).some(function (a) { return simple(a) === p; });
    })[0];
    return c ? c.code : '';
  }
  function lireCache() { try { return JSON.parse(localStorage.getItem(CACHE_CLE) || 'null'); } catch (e) { return null; } }
  function ecrireCache(d) {
    try {   // jamais de photo ni de prix dans le cache
      localStorage.setItem(CACHE_CLE, JSON.stringify({pleins: d.pleins, chauffeurs: d.chauffeurs, machines: d.machines, travaux: d.travaux, le: Date.now()}));
    } catch (e) { /* plein */ }
  }
  async function appel(ctx, action, donnees) {
    var r = await ctx.api('gnr.' + action, donnees || {});
    if (r && r.ok === false) throw new Error(r.erreur || 'Erreur de l\'API');
    return r || {};
  }
  async function charger(ctx) {
    var r;
    try { r = await appel(ctx, 'donnees', {}); }
    catch (e) {
      var c = lireCache();
      if (!c) throw e;
      r = c; r.horsLigne = true;
    }
    r.pleins = (r.pleins || []).map(normaliserPlein);
    r.receptions = estKevin(ctx) ? (r.receptions || []) : [];
    etat.data = r;
    if (!r.horsLigne) ecrireCache(r);
    return r;
  }

  /* ---------- photos : bloc standard du socle (ctx.photoEtape), avec un secours simple ---------- */
  var RAISONS = ['Appareil en panne', 'Pas de réseau / plus de batterie', 'Compteur illisible (sale, buée, nuit)', 'Urgence'];
  function photoEtape(ctx, el, opts) {
    if (ctx && typeof ctx.photoEtape === 'function') return Promise.resolve(ctx.photoEtape(el, Object.assign({envoyer: false}, opts)));   // le module garde la photo
    return new Promise(function (ok) {   // secours si le socle n'a pas encore photoEtape
      el.innerHTML = '<div class="gnr-photo"><b>' + esc(opts.titre) + '</b><div class="mut">' + esc(opts.aide || '') + '</div>' +
        '<label class="btn p gnr-gros">Prendre la photo<input type="file" accept="image/*" capture="environment" hidden></label>' +
        '<div class="mut" style="margin-top:8px">Pas de photo ? Dis pourquoi :</div><div class="chips">' +
        RAISONS.concat(['Autre']).map(function (r) { return '<button type="button" class="chip" data-r="' + esc(r) + '">' + esc(r) + '</button>'; }).join('') + '</div></div>';
      el.querySelector('input').addEventListener('change', async function (ev) {
        var photo = null, lu = null;
        try { photo = ctx.photo ? await ctx.photo(ev.target) : null; } catch (e) { photo = null; }
        if (photo && opts.lireChiffre && typeof ctx.lireChiffre === 'function') { try { lu = await ctx.lireChiffre(photo); } catch (e) { lu = null; } }
        ok({photo: photo, raison: null, choixExemple: null, chiffreLu: lu});
      });
      el.querySelectorAll('[data-r]').forEach(function (b) {
        b.addEventListener('click', function () {
          var r = b.dataset.r;
          if (r === 'Autre') { r = window.prompt('Pourquoi pas de photo ?') || ''; if (!r) return; r = 'Autre : ' + r; }
          ok({photo: null, raison: r, choixExemple: null, chiffreLu: null});
        });
      });
    });
  }

  /* ---------- rendu ---------- */
  function barre(titre, droite) {
    return '<div class="gnr-barre"><span>' + esc(titre) + '</span><small>' + esc(droite || 'Ferme d\'Arvorik - Carnet GNR') + '</small></div>';
  }
  function regleHtml() {
    return '<div class="gnr-regle"><div class="gnr-regle-t"><b>LA RÈGLE : un plein = une ligne</b><ul>' +
      '<li>Plein complet (jusqu\'au déclenchement du pistolet).</li>' +
      '<li>Noter les heures compteur AVANT de remplir.</li>' +
      '<li>Avant : remettre le GRAND compteur à 0 → Litres GNR = grand compteur.</li>' +
      '<li>Index cuve = compteur TOTAL (petits chiffres du bas).</li>' +
      '<li>Un plein ne peut pas dépasser le réservoir.</li>' +
      '<li>Le carnet papier reste à la cuve : on note sur le carnet ET dans l\'appli. Merci !</li></ul></div>' +
      '<div class="gnr-pompe" aria-hidden="true"><div class="gnr-pompe-g">0780</div><small>grand compteur = litres du plein</small>' +
      '<div class="gnr-pompe-t">0123456 TOTAL</div></div></div>';
  }
  function legende(L) {
    return '<div class="gnr-legende">' +
      '<div><b>CHAUFFEURS</b><span>' + L.chauffeurs.map(function (c) { return esc(c.code + ' ' + c.prenom); }).join(' · ') + '</span></div>' +
      '<div><b>MACHINES</b><span>' + L.machines.filter(function (m) { return m.code !== 'AUT'; }).map(function (m) { return esc(m.code + ' ' + m.nom.replace('John Deere', 'JD').replace('New Holland', 'NH').replace(/ \(.*\)/, '')); }).join(' · ') + '</span></div>' +
      '<div><b>CODES TRAVAUX</b><span>' + L.travaux.map(function (t) { return esc(t.code + ' ' + t.nom); }).join(' · ') + '</span></div></div>';
  }
  function onglets(ctx) {
    var o = [['journal', 'Journal des pleins'], ['carnet', 'Le carnet']];
    if (estKevin(ctx)) o.push(['receptions', 'Réceptions à la cuve'], ['controle', 'Contrôle'], ['reglages', 'Réglages']);
    return '<div class="chips gnr-onglets" role="tablist">' + o.map(function (x) {
      return '<button type="button" class="chip" role="tab" data-onglet="' + x[0] + '" aria-pressed="' + (etat.onglet === x[0]) + '">' + x[1] + '</button>';
    }).join('') + '</div>';
  }

  function rendre(el, ctx) {
    etat.el = el; etat.ctx = ctx;
    var demande = ctx && ctx.params && ctx.params.onglet;   // lien d'un message : gnr?onglet=controle
    if (['journal', 'carnet', 'receptions', 'controle', 'reglages', 'plein'].indexOf(demande) >= 0) { etat.onglet = demande; if (demande === 'plein') etat.form = null; }
    el.classList.add('gnr');
    el.innerHTML = '<h2>GNR – carnet des pleins</h2><div class="mut">Chargement…</div>';
    charger(ctx).then(function () { dessiner(); }).catch(function (e) {
      el.innerHTML = '<h2>GNR</h2><div class="alert b">Impossible de lire le carnet : ' + esc(e.message) + '</div>';
    });
  }
  function dessiner() {
    var el = etat.el, ctx = etat.ctx;
    if (!estKevin(ctx) && ['receptions', 'controle', 'reglages'].indexOf(etat.onglet) >= 0) etat.onglet = 'journal';
    var h = '<h2>GNR – carnet des pleins</h2>' + (etat.data && etat.data.horsLigne ? '<div class="alert w">Hors réseau : carnet du dernier passage. Tu peux noter un plein, il partira au retour du réseau.</div>' : '') +
      onglets(ctx) + '<div class="gnr-corps"></div>';
    el.innerHTML = h;
    el.querySelectorAll('[data-onglet]').forEach(function (b) {
      b.addEventListener('click', function () { etat.onglet = b.dataset.onglet; dessiner(); });
    });
    var corps = el.querySelector('.gnr-corps');
    ({journal: vueJournal, carnet: vueCarnet, receptions: vueReceptions, controle: vueControle, reglages: vueReglages, plein: vuePlein})[etat.onglet](corps, ctx);
  }

  /* Journal des pleins : le tableau du carnet */
  function vueJournal(el, ctx) {
    var L = listes(etat.data), reg = regCalcul(ctx);
    var tous = trier(etat.data.pleins);
    var al = alertesJournal(tous, L.machines, reg);
    var montrer = etat.voirTout ? tous : tous.slice(-25);
    var kev = estKevin(ctx);
    var lignes = montrer.map(function (p) {
      var a = al[p.id] || [], an = p.statut === 'annulé';
      var vraies = a.filter(function (x) { return x.type !== 'manque'; });
      var titre = esc(a.map(function (x) { return x.texte; }).join(' / ') + (p.statut === 'à vérifier' ? ' (à vérifier)' : ''));
      var marque = an ? '<span class="gnr-m g">annulé</span>' : p.enAttente ? '<span class="gnr-m w">à envoyer</span>' :
        (vraies.length ? '<span class="gnr-m b" title="' + titre + '">!</span>' : (a.length || p.statut === 'à vérifier') ? '<span class="gnr-m o" title="' + titre + '">?</span>' : '');
      var mach = p.machine === 'AUT' ? (p.machine_autre || 'autre') : p.machine;
      var photo = (p.photo_pompe || p.photo_heures) ? ' <span class="gnr-cam" title="photo">◉</span>' : '';
      return '<tr class="' + (an ? 'gnr-annule' : '') + (vraies.length && !an ? ' gnr-alerte' : '') + '" data-id="' + esc(p.id) + '" tabindex="0">' +
        '<td class="gnr-c-date">' + dCourt(p.date) + marque + '</td><td>' + esc(p.chauffeur || '–') + '</td><td><b>' + esc(mach) + '</b></td>' +
        '<td class="num">' + frH(p.heures) + '</td><td class="num"><b>' + fr(p.litres_gnr) + '</b>' + photo + '</td>' +
        '<td class="c">' + (p.plein_complet ? '☒' : '☐') + '</td>' +
        '<td class="c">' + (p.adblue_l ? fr(p.adblue_l) : '') + (p.adblue_plein ? (p.adblue_l ? ' ' : '') + '✓' : '') + '</td>' +
        '<td class="num">' + (p.index_cuve_apres != null ? fr(p.index_cuve_apres) : '') + '</td>' +
        '<td>' + esc(p.travail_avant) + '</td><td>' + esc(p.travail_apres) + '</td></tr>';
    }).join('');
    var totL = montrer.filter(function (p) { return p.statut !== 'annulé'; }).reduce(function (s, p) { return s + (p.litres_gnr || 0); }, 0);
    var totA = montrer.filter(function (p) { return p.statut !== 'annulé'; }).reduce(function (s, p) { return s + (p.adblue_l || 0); }, 0);
    var nbAl = Object.keys(al).filter(function (k) { return al[k].some(function (x) { return x.type !== 'manque'; }); }).length;
    el.innerHTML =
      '<button type="button" class="btn p gnr-gros gnr-nouveau">+ Noter un plein</button>' +
      (kev && nbAl ? '<div class="alert w">' + nbAl + ' ligne' + (nbAl > 1 ? 's' : '') + ' avec une alerte (!). « ? » = case vide ou à vérifier. Touche la ligne pour voir. Bilan : onglet « Contrôle ».</div>' : '') +
      barre('Journal des pleins') +
      (tous.length > montrer.length ? '<button type="button" class="btn petit gnr-tout">Voir les ' + (tous.length - montrer.length) + ' lignes plus anciennes</button>' : '') +
      '<div class="gnr-table-zone"><table class="gnr-table gnr-journal"><thead><tr><th>Date</th><th>Chauf-<br>feur</th><th>Machine<br>(code)</th><th>Heures<br>compteur</th><th>Litres GNR<br>(grand cpt)</th><th>Plein<br>complet</th><th>AdBlue<br>(L)</th><th>Index TOTAL<br>cuve après</th><th>Travail<br>AVANT</th><th>Travail<br>APRÈS</th></tr></thead>' +
      '<tbody>' + (lignes || '<tr><td colspan="10" class="mut">Aucun plein noté.</td></tr>') + '</tbody>' +
      '<tfoot><tr><td colspan="4"><b>TOTAL PAGE</b></td><td class="num gnr-total">' + fr(totL) + '</td><td></td><td class="num gnr-total">' + (totA ? fr(totA) : '') + '</td><td colspan="3"></td></tr></tfoot></table></div>' +
      '<div class="gnr-detail"></div>' + legende(L);
    el.querySelector('.gnr-nouveau').addEventListener('click', function () { etat.form = null; etat.onglet = 'plein'; dessiner(); });
    var bt = el.querySelector('.gnr-tout');
    if (bt) bt.addEventListener('click', function () { etat.voirTout = true; dessiner(); });
    el.querySelectorAll('tbody tr[data-id]').forEach(function (tr) {
      var ouvrir = function () { detailPlein(el.querySelector('.gnr-detail'), ctx, tr.dataset.id, al[tr.dataset.id] || []); };
      tr.addEventListener('click', ouvrir);
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') ouvrir(); });
    });
    var zone = el.querySelector('.gnr-table-zone');
    if (zone && !etat.voirTout) zone.scrollTop = zone.scrollHeight;
  }

  function detailPlein(box, ctx, id, alertes) {
    var p = etat.data.pleins.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var L = listes(etat.data), m = machineDe(L.machines, p.machine);
    var c = L.chauffeurs.filter(function (x) { return x.code === p.chauffeur; })[0];
    var t = function (code) { var x = L.travaux.filter(function (y) { return y.code === code; })[0]; return x ? code + ' – ' + x.nom : code; };
    var lienPhoto = function (fid) { return fid && /^[\w-]{10,}$/.test(fid) ? ' <a href="https://drive.google.com/file/d/' + encodeURIComponent(fid) + '/view" target="_blank" rel="noopener">voir la photo</a>' : (fid ? ' photo jointe' : ''); };
    box.innerHTML = '<div class="card gnr-fiche"><h3>Plein du ' + dCourt(p.date) + ' – ' + esc(p.machine === 'AUT' ? p.machine_autre : p.machine) + '</h3><div class="kv">' +
      '<span>Chauffeur</span><b>' + esc(p.chauffeur + (c ? ' ' + c.prenom : '')) + '</b>' +
      '<span>Machine</span><b>' + esc(m ? m.nom + (m.immat ? ' · ' + m.immat : '') : p.machine_autre) + '</b>' +
      '<span>Heures compteur</span><b>' + (p.heures != null ? frH(p.heures) + ' h' : '–') + '</b>' +
      '<span>Litres GNR</span><b>' + fr(p.litres_gnr) + ' L' + (p.plein_complet ? ' (plein complet)' : ' (pas complet)') + '</b>' +
      '<span>AdBlue</span><b>' + (p.adblue_l ? fr(p.adblue_l) + ' L' : '') + (p.adblue_plein ? ' plein ✓' : '') + (!p.adblue_l && !p.adblue_plein ? '–' : '') + '</b>' +
      '<span>Index TOTAL cuve après</span><b>' + (p.index_cuve_apres != null ? fr(p.index_cuve_apres) : '–') + '</b>' +
      '<span>Travail avant / après</span><b>' + esc((t(p.travail_avant) || '–') + ' / ' + (t(p.travail_apres) || '–')) + '</b></div>' +
      '<p class="mut">Photo pompe :' + (p.photo_pompe ? lienPhoto(p.photo_pompe) : ' non' + (p.raison_sans_photo_pompe ? ' (' + esc(p.raison_sans_photo_pompe) + ')' : '')) +
      ' · Photo heures :' + (p.photo_heures ? lienPhoto(p.photo_heures) : ' non' + (p.raison_sans_photo_heures ? ' (' + esc(p.raison_sans_photo_heures) + ')' : '')) +
      (p.saisi_par ? ' · noté par ' + esc(p.saisi_par) : '') + (p.source && p.source !== 'appli' ? ' · ' + esc(p.source) : '') + '</p>' +
      (p.remarque ? '<p>' + esc(p.remarque) + '</p>' : '') +
      alertes.map(function (a) { return '<div class="alert ' + (a.type === 'manque' ? 'w' : 'b') + '">' + esc(a.texte) + '</div>'; }).join('') +
      (estKevin(ctx) && !p.enAttente ? '<div class="btns deux"><button type="button" class="btn gnr-corriger">Corriger la ligne</button>' +
        '<button type="button" class="btn ' + (p.statut === 'annulé' ? '' : 'bad') + ' gnr-annuler">' + (p.statut === 'annulé' ? 'Rétablir la ligne' : 'Annuler la ligne') + '</button></div>' : '') +
      '</div>';
    box.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    var bc = box.querySelector('.gnr-corriger');
    if (bc) bc.addEventListener('click', function () { etat.form = Object.assign({}, p, {modif: true}); etat.onglet = 'plein'; dessiner(); });
    var ba = box.querySelector('.gnr-annuler');
    if (ba) ba.addEventListener('click', async function () {
      var statut = p.statut === 'annulé' ? 'ok' : 'annulé';
      if (statut === 'annulé' && !window.confirm('Annuler ce plein ? Il ne comptera plus dans le contrôle.')) return;
      ba.disabled = true;
      try {
        await appel(ctx, 'plein_modifier', {id: p.id, statut: statut, _ecriture: true});
        p.statut = statut; ecrireCache(etat.data); dessiner();
      } catch (e) { ba.disabled = false; bandeau(ctx, e.message); }
    });
  }

  /* Saisie d'un plein : mêmes cases, même ordre que le carnet */
  function vuePlein(el, ctx) {
    var L = listes(etat.data), reg = regCalcul(ctx);
    var modif = !!(etat.form && etat.form.modif);
    var f = etat.form = etat.form || {
      id: nouvelId(), date: auj(), chauffeur: codePour(ctx, L.chauffeurs), machine: '', machine_autre: '', heures: null, litres_gnr: null,
      plein_complet: true, adblue_l: null, adblue_plein: false, index_cuve_apres: null, travail_avant: '', travail_apres: '', remarque: ''
    };
    f.photos = f.photos || {pompe: null, heures: null};
    var photosReg = reglage(ctx, 'gnr_photos');
    var optCh = L.chauffeurs.map(function (c) { return '<option value="' + esc(c.code) + '"' + (f.chauffeur === c.code ? ' selected' : '') + '>' + esc(c.code + ' – ' + c.prenom + (c.nom ? ' ' + c.nom : '')) + '</option>'; }).join('');
    if (f.chauffeur && !L.chauffeurs.some(function (c) { return c.code === f.chauffeur; })) optCh += '<option value="' + esc(f.chauffeur) + '" selected>' + esc(f.chauffeur) + '</option>';
    var optT = function (v) {
      return '<option value="">–</option>' + L.travaux.map(function (t) { return '<option value="' + esc(t.code) + '"' + (v === t.code ? ' selected' : '') + '>' + esc(t.code + ' – ' + t.nom) + '</option>'; }).join('');
    };
    el.innerHTML = barre(modif ? 'Corriger un plein' : 'Journal des pleins', 'une ligne = un plein') + regleHtml() +
      '<form class="gnr-form" novalidate>' +
      '<div class="card"><label class="gnr-l"><span>Date</span><input type="date" name="date" value="' + esc(f.date) + '" max="' + auj() + '"></label>' +
      (modif && estKevin(ctx)
        ? '<label class="gnr-l"><span>Chauffeur</span><select name="chauffeur"><option value="">–</option>' + optCh + '</select></label>'
        : '<p class="gnr-qui mut">Noté par <b>' + esc(((ctx.utilisateur || {}).prenom) || '?') + '</b>' + (f.chauffeur ? ' (' + esc(f.chauffeur) + ')' : '') + ' : la personne connectée est enregistrée toute seule.</p>') + '</div>' +
      '<div class="card"><div class="gnr-l"><span>Machine (code)</span></div><div class="gnr-machines">' +
      L.machines.map(function (m) { return '<button type="button" class="gnr-mach" data-m="' + esc(m.code) + '" aria-pressed="' + (f.machine === m.code) + '"><b>' + esc(m.code === 'AUT' ? 'Autre' : m.code) + '</b><small>' + esc(m.code === 'AUT' ? 'écrire laquelle' : m.nom.replace(/ \(.*\)/, '')) + '</small></button>'; }).join('') +
      '</div><input type="text" name="machine_autre" class="gnr-autre' + (f.machine === 'AUT' ? '' : ' hide') + '" placeholder="Quelle machine ? (ex. JCB TM420S en démo)" value="' + esc(f.machine_autre) + '">' +
      '<div class="gnr-infomach mut"></div></div>' +
      '<div class="card"><label class="gnr-l"><span>Heures compteur</span><small>à noter AVANT de remplir</small><input name="heures" inputmode="decimal" autocomplete="off" placeholder="ex. 1234,5" value="' + (f.heures != null ? esc(String(f.heures).replace('.', ',')) : '') + '"></label>' +
      '<div class="gnr-h-info mut"></div><div class="gnr-ph-heures"></div></div>' +
      '<div class="card"><div class="alert i gnr-zero">Avant de remplir : remets le <b>GRAND compteur à 0</b>.</div>' +
      '<label class="gnr-l"><span>Litres GNR (grand cpt)</span><input name="litres_gnr" inputmode="numeric" autocomplete="off" placeholder="litres" value="' + (f.litres_gnr != null ? esc(f.litres_gnr) : '') + '"></label>' +
      '<div class="gnr-l-info mut"></div><div class="gnr-ph-pompe"></div>' +
      '<label class="gnr-case"><input type="checkbox" name="plein_complet"' + (f.plein_complet ? ' checked' : '') + '> <span><b>Plein complet</b> (jusqu\'au déclenchement du pistolet)</span></label></div>' +
      '<div class="card gnr-adblue"><label class="gnr-l"><span>AdBlue (L)</span><input name="adblue_l" inputmode="decimal" autocomplete="off" placeholder="litres (ou cocher plein)" value="' + (f.adblue_l != null ? esc(f.adblue_l) : '') + '"></label>' +
      '<label class="gnr-case"><input type="checkbox" name="adblue_plein"' + (f.adblue_plein ? ' checked' : '') + '> <span>Plein d\'AdBlue fait ✓</span></label><div class="gnr-a-info mut"></div></div>' +
      '<div class="card"><label class="gnr-l"><span>Index TOTAL cuve après</span><small>compteur TOTAL de la pompe (petits chiffres du bas)</small><input name="index_cuve_apres" inputmode="numeric" autocomplete="off" placeholder="ex. 123456" value="' + (f.index_cuve_apres != null ? esc(f.index_cuve_apres) : '') + '"></label>' +
      '<div class="gnr-i-info mut"></div></div>' +
      '<div class="card"><label class="gnr-l"><span>Travail AVANT</span><select name="travail_avant">' + optT(f.travail_avant) + '</select></label>' +
      '<label class="gnr-l"><span>Travail APRÈS</span><select name="travail_apres">' + optT(f.travail_apres) + '</select></label>' +
      '<label class="gnr-l"><span>Remarque</span><textarea name="remarque" rows="2" placeholder="facultatif">' + esc(f.remarque) + '</textarea></label></div>' +
      '<div class="gnr-verif"></div>' +
      '<div class="btns"><button type="submit" class="btn p gnr-gros">' + (modif ? 'Enregistrer la correction' : 'Enregistrer le plein') + '</button>' +
      '<button type="button" class="btn gnr-retour">Retour au journal</button></div></form>';

    var form = el.querySelector('form');
    var lire = function () {
      var fd = function (n) { return form.elements[n]; };
      f.date = fd('date').value; if (fd('chauffeur')) f.chauffeur = fd('chauffeur').value; f.machine_autre = fd('machine_autre').value.trim();
      f.heures = num(fd('heures').value); f.litres_gnr = num(fd('litres_gnr').value); f.plein_complet = fd('plein_complet').checked;
      f.adblue_l = num(fd('adblue_l').value); f.adblue_plein = fd('adblue_plein').checked; f.index_cuve_apres = num(fd('index_cuve_apres').value);
      f.travail_avant = fd('travail_avant').value; f.travail_apres = fd('travail_apres').value; f.remarque = fd('remarque').value.trim();
    };
    var autres = function () { return etat.data.pleins.filter(function (x) { return x.id !== f.id; }); };
    var verifier = function () {
      lire();
      var m = machineDe(L.machines, f.machine);
      var av = trier(valides(autres()));
      if (modif) av = av.filter(function (x) { return x.date < f.date || (x.date === f.date && x.index_cuve_apres != null && f.index_cuve_apres != null && x.index_cuve_apres < f.index_cuve_apres); });
      // infos sous les cases
      var info = el.querySelector('.gnr-infomach');
      info.innerHTML = m && m.code !== 'AUT' ? esc(m.nom) + (m.immat ? ' · ' + esc(m.immat) : '') + ' · réservoir <b>' + (m.resGnr || '?') + ' L</b> GNR' + (m.resAdblue ? ' / ' + m.resAdblue + ' L AdBlue' : '') + (m.note ? ' (' + esc(m.note) + ')' : '') : '';
      var pm = trier(av.filter(function (x) { return x.machine === f.machine && x.heures != null && f.machine !== 'AUT'; })).pop();
      el.querySelector('.gnr-h-info').textContent = pm ? 'Dernier plein de ' + f.machine + ' : ' + frH(pm.heures) + ' h le ' + dJM(pm.date) + '.' : (m && m.heuresDebut ? 'Heures au début du carnet : ' + frH(m.heuresDebut) + ' h.' : '');
      el.querySelector('.gnr-l-info').textContent = m && m.resGnr ? 'Maximum ' + m.resGnr + ' L (réservoir de ' + m.code + ').' : '';
      var ad = el.querySelector('.gnr-adblue');
      var sansAd = m && !m.resAdblue && m.code !== 'AUT';
      ad.classList.toggle('gnr-off', !!sansAd);
      el.querySelector('.gnr-a-info').textContent = sansAd ? 'Pas d\'AdBlue sur ' + m.code + '.' : (m && m.resAdblue ? 'Réservoir AdBlue : ' + m.resAdblue + ' L.' : '');
      var dernier = null;
      av.forEach(function (x) { if (x.index_cuve_apres != null && (dernier == null || x.index_cuve_apres > dernier)) dernier = x.index_cuve_apres; });
      if (dernier == null) dernier = reg.indexDebut;
      el.querySelector('.gnr-i-info').innerHTML = dernier != null ? 'Dernier index noté : <b>' + fr(dernier) + '</b>' + (f.litres_gnr > 0 ? ' → attendu ≈ <b>' + fr(dernier + f.litres_gnr) + '</b>' : '') : '';
      var a = analyser(f, av, L.machines, reg);
      // photos presque obligatoires
      if (photosReg !== 'non') {
        if (!f.photos.heures && !(m && m.sansCompteur)) a.erreurs.push('Photo du compteur d\'heures : prends-la, ou choisis pourquoi tu ne peux pas.');
        if (!f.photos.pompe) a.erreurs.push('Photo du compteur de la pompe : prends-la, ou choisis pourquoi tu ne peux pas.');
      }
      f._analyse = a;
      var box = el.querySelector('.gnr-verif');
      var deja = {};
      box.querySelectorAll('input[data-conf]:checked').forEach(function (c) { deja[c.dataset.conf] = true; });
      box.innerHTML =
        a.confirmer.map(function (t, i) { return '<label class="alert w gnr-conf"><input type="checkbox" data-conf="' + i + '"' + (deja[i] ? ' checked' : '') + '> <span>' + esc(t) + ' <b>Je confirme, c\'est bien ça.</b></span></label>'; }).join('') +
        a.alertes.map(function (x) { return '<div class="alert b">' + esc(x.texte) + ' <small>(Kevin sera prévenu)</small></div>'; }).join('');
      return a;
    };
    form.addEventListener('input', verifier);
    form.addEventListener('change', verifier);
    form.elements.travail_avant.addEventListener('change', function () {
      if (!form.elements.travail_apres.value) form.elements.travail_apres.value = form.elements.travail_avant.value;
    });
    el.querySelectorAll('.gnr-mach').forEach(function (b) {
      b.addEventListener('click', function () {
        f.machine = b.dataset.m;
        el.querySelectorAll('.gnr-mach').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        el.querySelector('.gnr-autre').classList.toggle('hide', f.machine !== 'AUT');
        verifier();
      });
    });
    el.querySelector('.gnr-retour').addEventListener('click', function () { etat.form = null; etat.onglet = 'journal'; dessiner(); });

    // les 2 photos (presque obligatoires) + lecture automatique des chiffres
    var lecture = reglage(ctx, 'gnr_lecture_auto') !== false;
    var oblig = photosReg === 'non' ? 'non' : photosReg === 'oui' ? 'oui' : 'presque';
    /* G3 : le chiffre lu remplit la case (vide, ou encore remplie par une lecture précédente) ; le salarié vérifie et corrige. */
    f.lu = f.lu || {};
    var poserLu = function (input, k, n) {
      if (n == null) return;
      var avant = f.lu[k], v = input.value.trim();
      if (v !== '' && !(avant != null && num(v) === avant)) { f.lu[k] = n; return; }   // déjà tapé par le salarié : on ne l'écrase pas
      input.value = String(n).replace('.', ',');
      f.lu[k] = n;
      marquerLu(input, n);
    };
    var brancher = function (cle, zone, opts, quand) {
      var z = el.querySelector(zone);
      var lancer = function () {
        photoEtape(ctx, z, opts).then(function (res) {
          f.photos[cle] = res || null;
          if (res) quand(res);
          var refaire = document.createElement('div');
          refaire.className = 'gnr-ph-ok';
          refaire.innerHTML = (res && res.photo ? '<span class="alert o">Photo prise.</span>' : '<span class="alert w">Sans photo : ' + esc((res && res.raison) || '') + '</span>') +
            ' <button type="button" class="btn petit">Refaire</button>';
          z.appendChild(refaire);
          refaire.querySelector('button').addEventListener('click', function () { f.photos[cle] = null; z.innerHTML = ''; lancer(); verifier(); });
          verifier();
        }).catch(function () { /* l'utilisateur a quitté */ });
      };
      lancer();
    };
    if (!modif) {
      brancher('heures', '.gnr-ph-heures', {cle: 'gnr_heures', titre: 'Photo du compteur d\'heures de la machine', aide: 'Avant de remplir. Le chiffre est lu tout seul : vérifie-le.', exemples: 'gnr_compteur_heures', obligatoire: oblig, lireChiffre: lecture}, function (res) {
        var n = res.chiffreLu && res.chiffreLu.nombre;
        poserLu(form.elements.heures, 'heures', n);
      });
      brancher('pompe', '.gnr-ph-pompe', {cle: 'gnr_pompe', titre: 'Photo du compteur de la pompe', aide: 'Après le plein : le grand compteur ET l\'index TOTAL (petits chiffres du bas) sur la même photo.', exemples: 'gnr_compteur_pompe', obligatoire: oblig, lireChiffre: lecture}, function (res) {
        var lu = res.chiffreLu ? lirePompe(res.chiffreLu.texte, res.chiffreLu.nombre) : {};
        poserLu(form.elements.litres_gnr, 'litres', lu.litres);
        poserLu(form.elements.index_cuve_apres, 'index', lu.index);
      });
    } else {
      f.photos = {pompe: {photo: null, raison: 'correction par Kevin'}, heures: {photo: null, raison: 'correction par Kevin'}};
      el.querySelector('.gnr-ph-heures').innerHTML = '<p class="mut">Correction : les photos du plein restent celles d\'origine.</p>';
    }
    if (f.machine) setTimeout(verifier, 0); else verifier();

    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var a = verifier();
      var box = el.querySelector('.gnr-verif');
      if (a.erreurs.length) {
        box.insertAdjacentHTML('afterbegin', '<div class="alert b gnr-err">' + a.erreurs.map(esc).join('<br>') + '</div>');
        box.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
      var nonCoche = box.querySelectorAll('input[data-conf]:not(:checked)').length;
      if (nonCoche) {
        box.insertAdjacentHTML('afterbegin', '<div class="alert b gnr-err">Coche « Je confirme » ou corrige les chiffres.</div>');
        box.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
      var bouton = form.querySelector('[type=submit]');
      bouton.disabled = true; bouton.textContent = 'Envoi…';
      var ph = function (k) { return (f.photos[k] && f.photos[k].photo) || null; };
      var don = {
        id: f.id, date: f.date, chauffeur: f.chauffeur, machine: f.machine, machine_autre: f.machine === 'AUT' ? f.machine_autre : '',
        heures: f.heures, litres_gnr: f.litres_gnr, plein_complet: f.plein_complet, adblue_l: f.adblue_l, adblue_plein: f.adblue_plein,
        index_cuve_apres: f.index_cuve_apres, travail_avant: f.travail_avant, travail_apres: f.travail_apres, remarque: f.remarque,
        confirme: a.confirmer, alertes: a.alertes.map(function (x) { return x.texte; }), _ecriture: true
      };
      if (!modif) {
        don.photo_pompe = ph('pompe'); don.photo_heures = ph('heures');
        don.raison_sans_photo_pompe = f.photos.pompe && !f.photos.pompe.photo ? f.photos.pompe.raison || '' : '';
        don.raison_sans_photo_heures = f.photos.heures && !f.photos.heures.photo ? f.photos.heures.raison || '' : '';
        don.lu_pompe = f.photos.pompe && f.photos.pompe.chiffreLu ? f.photos.pompe.chiffreLu.texte || '' : '';
        don.lu_heures = f.photos.heures && f.photos.heures.chiffreLu ? String(f.photos.heures.chiffreLu.nombre == null ? '' : f.photos.heures.chiffreLu.nombre) : '';
        don.choix_exemple = [f.photos.pompe, f.photos.heures].map(function (r) { return r && r.choixExemple ? (r.choixExemple.titre || r.choixExemple.id || '') : ''; }).filter(Boolean).join(' ; ');
        don.chiffres_lus = {heures: f.lu.heures == null ? null : f.lu.heures, litres: f.lu.litres == null ? null : f.lu.litres, index: f.lu.index == null ? null : f.lu.index};
        don.chiffres_corriges = [['heures', f.heures], ['litres', f.litres_gnr], ['index', f.index_cuve_apres]]
          .filter(function (x) { return f.lu[x[0]] != null && x[1] !== f.lu[x[0]]; }).map(function (x) { return x[0] + ' lu ' + f.lu[x[0]] + ' → ' + x[1]; });
      }
      try {
        var r = await appel(ctx, modif ? 'plein_modifier' : 'plein', don);
        var enFile = !!(r.enFile || r.horsLigne || r.file || r.queued);
        var ligne = normaliserPlein(Object.assign({}, r.plein || don, {photo_pompe: (r.plein && r.plein.photo_pompe) || (don.photo_pompe ? 'photo' : ''), photo_heures: (r.plein && r.plein.photo_heures) || (don.photo_heures ? 'photo' : ''), saisi_par: ((ctx.utilisateur || {}).prenom) || '', enAttente: enFile}));
        etat.data.pleins = etat.data.pleins.filter(function (x) { return x.id !== ligne.id; }).concat([ligne]);
        ecrireCache(etat.data);
        // G6 : le message à Kevin part du serveur (Gnr.gs), quand le plein arrive : pas de double message, même hors réseau.
        bandeau(ctx, enFile ? 'Plein gardé sur le téléphone : il partira au retour du réseau.' : (modif ? 'Correction enregistrée.' : 'Plein enregistré. Merci !'));
        etat.form = null; etat.onglet = 'journal'; dessiner();
      } catch (e) {
        bouton.disabled = false; bouton.textContent = modif ? 'Enregistrer la correction' : 'Enregistrer le plein';
        box.insertAdjacentHTML('afterbegin', '<div class="alert b gnr-err">' + esc(e.message) + '</div>');
      }
    });
  }
  function marquerLu(input, n) {
    input.classList.add('gnr-lu');
    var s = input.parentNode.querySelector('.gnr-lu-t');
    if (!s) { s = document.createElement('small'); s.className = 'gnr-lu-t'; input.parentNode.appendChild(s); }
    s.textContent = 'Lu sur la photo : ' + String(n).replace('.', ',') + '. Vérifie et corrige si besoin.';
    input.dispatchEvent(new Event('input', {bubbles: true}));
  }
  function bandeau(ctx, msg) { if (ctx && typeof ctx.bandeau === 'function') ctx.bandeau(msg); else window.alert(msg); }

  /* La couverture du carnet : la règle, les chauffeurs, le parc machines */
  function vueCarnet(el, ctx) {
    var L = listes(etat.data), carnets = carnetsDe(ctx);
    var c0 = carnets[carnets.length - 1] || {};
    var v = trier(valides(etat.data.pleins));
    var fin = null;
    v.forEach(function (p) { if (p.index_cuve_apres != null && (fin == null || p.index_cuve_apres > fin)) fin = p.index_cuve_apres; });
    var heuresFin = function (code) { var x = v.filter(function (p) { return p.machine === code && p.heures != null; }).pop(); return x ? x.heures : null; };
    el.innerHTML = '<div class="gnr-couv"><div class="gnr-couv-h"><b>CARNET DE SUIVI GNR</b><span>Pleins des tracteurs et automoteurs - AdBlue - Cuve</span><small>Ferme d\'Arvorik - Trébry</small></div>' +
      '<div class="kv gnr-couv-kv"><span>Carnet n°</span><b>' + esc(c0.numero || '') + '</b><span>Du</span><b>' + dCourt(c0.du) + '</b><span>au</span><b>' + (c0.au ? dCourt(c0.au) : '…') + '</b>' +
      '<span>Index TOTAL cuve début</span><b>' + fr(num(c0.indexDebut)) + '</b><span>Index TOTAL (dernier noté)</span><b>' + fr(fin) + '</b></div></div>' +
      regleHtml() +
      '<h3 class="gnr-h3">Chauffeurs</h3><div class="gnr-chauffeurs">' + L.chauffeurs.map(function (c) { return '<div><span class="gnr-code">' + esc(c.code) + '</span>' + esc(c.prenom + (c.nom ? ' ' + c.nom : '')) + '</div>'; }).join('') + '</div>' +
      '<h3 class="gnr-h3">Parc machines <small>(code à écrire dans la colonne « Machine »)</small></h3>' +
      '<div class="gnr-table-zone"><table class="gnr-table gnr-parc"><thead><tr><th>Code</th><th>Machine</th><th>Immat.</th><th>Réservoir (L)<br>GNR / AdBlue</th><th>Heures au<br>début carnet</th><th>Heures<br>(dernier plein)</th></tr></thead><tbody>' +
      L.machines.filter(function (m) { return m.code !== 'AUT'; }).map(function (m) {
        return '<tr><td><b>' + esc(m.code) + '</b></td><td>' + esc(m.nom) + '</td><td>' + esc(m.immat || '') + '</td><td class="c">' + esc((m.note ? m.note.replace(/[^0-9-]/g, '') : (m.resGnr || '')) + ' / ' + (m.resAdblue || '-')) + '</td><td class="num">' + frH(m.heuresDebut) + '</td><td class="num">' + frH(heuresFin(m.code)) + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="mut"><i>Réservoirs : capacités constructeur. Un plein ne peut pas dépasser le réservoir.</i></p>' + legende(L);
  }

  /* Réceptions à la cuve (Kevin seul) : LECTURE seulement, sans prix.
     G4 : personne ne les saisit dans l'appli. Claude Arvorik les saisit dans la Partie Kevin (avec le prix)
     depuis les factures myKinexo ; la base de la ferme ne reçoit que date, produit, fournisseur, n° de bon, litres. */
  function vueReceptions(el, ctx) {
    var r = (etat.data.receptions || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var etatPk = etat.data.receptionsEtat || '';
    el.innerHTML = barre('Réceptions à la cuve', 'Kevin seul – litres seulement') +
      '<div class="alert i gnr-rec-info">Les réceptions ne se notent pas dans l\'appli. <b>Claude Arvorik</b> les saisit dans ta Partie Kevin, avec le prix, ' +
      'à partir des factures reçues dans myKinexo. Ici : les litres seulement (jamais de prix).</div>' +
      (etatPk ? '<div class="alert w">' + esc(etatPk) + '</div>' : '') +
      '<div class="gnr-table-zone"><table class="gnr-table"><thead><tr><th>Date</th><th>Produit<br>GNR / AdB</th><th>Fournisseur</th><th>N° bon de<br>livraison</th><th>Litres<br>livrés</th><th>Saisie</th></tr></thead><tbody>' +
      (r.map(function (x) {
        var aVerif = x.statut && x.statut !== 'ok';
        return '<tr><td>' + dCourt(x.date) + (aVerif ? '<span class="gnr-m w">' + esc(x.statut) + '</span>' : '') + '</td><td>' + esc(x.produit) + '</td><td>' + esc(x.fournisseur) + '</td><td>' + esc(x.numero_bon || '') + '</td><td class="num"><b>' + fr(num(x.litres_livres)) + '</b></td><td class="mut">' + esc(x.source || 'Partie Kevin') + '</td></tr>';
      }).join('') || '<tr><td colspan="6" class="mut">Aucune réception reçue de la Partie Kevin.</td></tr>') +
      '</tbody></table></div>';
  }

  /* Contrôle en fin de carnet (Kevin) */
  function periodes(ctx) {
    var carnets = carnetsDe(ctx), out = [];
    carnets.forEach(function (c) { out.push({id: 'c' + c.numero, nom: 'Carnet n°' + c.numero + ' (' + dJM(c.du) + ' → ' + (c.au ? dJM(c.au) : 'en cours') + ')', du: c.du, au: c.au || auj(), indexDebut: num(c.indexDebut)}); });
    var last = carnets[carnets.length - 1];
    if (last && last.au) {
      var d = new Date(last.au + 'T12:00:00'); d.setDate(d.getDate() + 1);
      var iso = d.toISOString().slice(0, 10);
      if (iso <= auj()) out.push({id: 'appli', nom: 'Dans l\'appli (depuis le ' + dJM(iso) + ')', du: iso, au: auj()});
    }
    var t = new Date(), m0 = new Date(t.getFullYear(), t.getMonth(), 1), m1 = new Date(t.getFullYear(), t.getMonth() - 1, 1), m1f = new Date(t.getFullYear(), t.getMonth(), 0);
    var iso2 = function (x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
    out.push({id: 'mois', nom: 'Ce mois-ci', du: iso2(m0), au: auj()});
    out.push({id: 'moisp', nom: 'Mois dernier', du: iso2(m1), au: iso2(m1f)});
    out.push({id: 'tout', nom: 'Tout', du: '2000-01-01', au: auj(), indexDebut: carnets[0] ? num(carnets[0].indexDebut) : null});
    return out;
  }
  function vueControle(el, ctx) {
    var L = listes(etat.data), P = periodes(ctx);
    etat.periode = etat.periode || P[0].id;
    var per = P.filter(function (x) { return x.id === etat.periode; })[0] || etat.perso || P[0];
    if (etat.periode === 'perso' && etat.perso) per = etat.perso;
    var c = controle(etat.data.pleins, etat.data.receptions, per.du, per.au, per.indexDebut, L.machines);
    var seuil = num(reglage(ctx, 'gnr_ecart_important')) || 50;
    var ecCl = c.ecart == null ? 'i' : Math.abs(c.ecart) >= seuil ? 'b' : Math.abs(c.ecart) > (num(reglage(ctx, 'gnr_tolerance_index')) || 5) * 2 ? 'w' : 'o';
    var al = alertesJournal(etat.data.pleins, L.machines, regCalcul(ctx));
    var lignesAl = trier(valides(etat.data.pleins)).filter(function (p) { return p.date >= per.du && p.date <= per.au && (al[p.id] || []).length; });
    el.innerHTML = barre('Contrôle en fin de carnet') +
      '<div class="chips">' + P.map(function (x) { return '<button type="button" class="chip" data-per="' + x.id + '" aria-pressed="' + (etat.periode === x.id) + '">' + esc(x.nom) + '</button>'; }).join('') +
      '<button type="button" class="chip" data-per="perso" aria-pressed="' + (etat.periode === 'perso') + '">Dates…</button></div>' +
      '<div class="gnr-perso' + (etat.periode === 'perso' ? '' : ' hide') + '"><div class="btns deux"><label class="gnr-l"><span>Du</span><input type="date" name="du" value="' + esc(per.du) + '"></label><label class="gnr-l"><span>Au</span><input type="date" name="au" value="' + esc(per.au) + '"></label></div></div>' +
      '<div class="card gnr-ctrl"><p class="mut">Du ' + dCourt(c.du) + ' au ' + dCourt(c.au) + ' · ' + c.n + ' plein' + (c.n > 1 ? 's' : '') + '</p>' +
      '<div class="gnr-ctrl-l"><span>A. Index cuve fin − index cuve début =</span><b>' + fr(c.indexFin) + ' − ' + fr(c.indexDebut) + ' = ' + fr(c.A) + ' L</b><small>sortis de la cuve</small></div>' +
      '<div class="gnr-ctrl-l"><span>B. Total litres GNR notés =</span><b>' + fr(c.B) + ' L</b></div>' +
      '<div class="gnr-ctrl-l gnr-ecart ' + ecCl + '"><span>Écart A − B =</span><b>' + (c.ecart > 0 ? '+' : '') + fr(c.ecart) + ' L</b><small>(si important : plein non noté, fuite, vol ?)</small></div>' +
      (c.ecart < 0 ? '<p class="mut">Écart négatif : on a noté plus de litres que la cuve n\'en a donné (litres mal lus, ou index mal relevé).</p>' : '') +
      (c.sansIndex ? '<p class="alert w">' + c.sansIndex + ' plein' + (c.sansIndex > 1 ? 's' : '') + ' sans index cuve dans la période.</p>' : '') +
      '<div class="kv"><span>AdBlue noté</span><b>' + fr(c.adblue) + ' L</b><span>Livré à la cuve (GNR)</span><b>' + fr(c.livres.GNR) + ' L</b>' + (c.livres.AdBlue ? '<span>Livré (AdBlue)</span><b>' + fr(c.livres.AdBlue) + ' L</b>' : '') + '</div></div>' +
      '<h3 class="gnr-h3">Par machine</h3><div class="gnr-table-zone"><table class="gnr-table"><thead><tr><th>Machine</th><th>Pleins</th><th>Litres</th><th>Heures</th><th>L/h<br>(plein à plein)</th></tr></thead><tbody>' +
      c.parMachine.map(function (m) {
        return '<tr><td><b>' + esc(m.machine === 'AUT' ? 'Autre' : m.machine) + '</b></td><td class="num">' + m.n + '</td><td class="num">' + fr(m.litres) + '</td><td class="num">' + (m.hMin != null ? frH(m.hMin) + ' → ' + frH(m.hMax) : '') + '</td><td class="num">' + (m.lh != null ? fr(m.lh, 1) : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<h3 class="gnr-h3">Alertes de la période (' + lignesAl.length + ')</h3>' +
      (lignesAl.map(function (p) {
        return '<div class="card gnr-al"><b>' + dCourt(p.date) + ' · ' + esc(p.machine === 'AUT' ? p.machine_autre : p.machine) + ' · ' + esc(p.chauffeur || '?') + ' · ' + fr(p.litres_gnr) + ' L</b>' +
          al[p.id].map(function (a) { return '<div class="alert ' + (a.type === 'manque' ? 'w' : 'b') + '">' + esc(a.texte) + '</div>'; }).join('') +
          (p.remarque ? '<p class="mut">' + esc(p.remarque) + '</p>' : '') + '</div>';
      }).join('') || '<p class="mut">Aucune alerte.</p>');
    el.querySelectorAll('[data-per]').forEach(function (b) {
      b.addEventListener('click', function () {
        etat.periode = b.dataset.per;
        if (etat.periode === 'perso' && !etat.perso) etat.perso = {id: 'perso', du: per.du, au: per.au};
        dessiner();
      });
    });
    el.querySelectorAll('.gnr-perso input').forEach(function (i) {
      i.addEventListener('change', function () {
        etat.perso = {id: 'perso', du: el.querySelector('[name=du]').value, au: el.querySelector('[name=au]').value};
        dessiner();
      });
    });
  }

  /* Réglages (Kevin, G5) : listes chauffeurs / machines / codes travaux / carnets, import des réglages initiaux, reprise d'un carnet */
  /* une ligne CSV « ; » (guillemets acceptés) */
  function champsCsv(ligne) {
    var out = [], f = '', q = false;
    for (var i = 0; i < ligne.length; i++) {
      var c = ligne[i];
      if (q) { if (c === '"') { if (ligne[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ';') { out.push(f); f = ''; } else f += c;
    }
    out.push(f);
    return out;
  }
  var COLS_REGLAGES = ['liste', 'code', 'libelle', 'nom', 'immat', 'reservoir_gnr', 'reservoir_adblue', 'heures_debut', 'alias', 'actif', 'note', 'du', 'au', 'index_debut'];
  /* « gnr_reglages_initiaux.csv » (hors dépôt) : une ligne par chauffeur, machine, code travail ou carnet. */
  function lireReglagesCsv(texte) {
    var l = String(texte || '').split(/\r?\n/).filter(function (x) { return x.trim(); });
    var out = {chauffeurs: [], machines: [], travaux: [], carnets: []};
    if (l.length < 2) return out;
    var t = champsCsv(l[0]).map(function (x) { return x.trim().toLowerCase(); });
    l.slice(1).forEach(function (ligne) {
      var c = champsCsv(ligne), o = {};
      t.forEach(function (k, i) { o[k] = (c[i] || '').trim(); });
      var actif = !/^non/i.test(o.actif || '');
      var code = String(o.code || '').trim().toUpperCase();
      if (!code) return;
      if (o.liste === 'chauffeur') out.chauffeurs.push({code: code, prenom: o.libelle, nom: o.nom || '', alias: o.alias || '', actif: actif});
      else if (o.liste === 'machine') out.machines.push({code: code, nom: o.libelle, immat: o.immat || '', resGnr: num(o.reservoir_gnr), resAdblue: num(o.reservoir_adblue), heuresDebut: num(o.heures_debut), note: o.note || '', sansCompteur: code === 'AUT', actif: actif});
      else if (o.liste === 'travail') out.travaux.push({code: code, nom: o.libelle, actif: actif});
      else if (o.liste === 'carnet') out.carnets.push({numero: num(code) || code, du: o.du || '', au: o.au || '', indexDebut: num(o.index_debut)});
    });
    return out;
  }
  function vueReglages(el, ctx) {
    var L0 = etat.data;
    var copie = function (x) { return JSON.parse(JSON.stringify(x)); };
    var ch = copie(L0.chauffeurs && L0.chauffeurs.length ? L0.chauffeurs : DEFAUT.chauffeurs);
    var ma = copie(L0.machines && L0.machines.length ? L0.machines : DEFAUT.machines);
    var tr = copie(L0.travaux && L0.travaux.length ? L0.travaux : DEFAUT.travaux);
    var ca = copie(carnetsDe(ctx));
    var inp = function (liste, i, k, v, w, mode, type) { return '<input data-l="' + liste + '" data-i="' + i + '" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (mode ? ' inputmode="' + mode + '"' : '') + (type ? ' type="' + type + '"' : '') + ' style="width:' + w + '">'; };
    var act = function (liste, i, v) { return '<input type="checkbox" data-l="' + liste + '" data-i="' + i + '" data-k="actif"' + (v !== false ? ' checked' : '') + '>'; };
    var listesObj = function () { return {ch: ch, ma: ma, tr: tr, ca: ca}; };
    var dessinerListes = function () {
      el.querySelector('.gnr-listes').innerHTML =
        '<h3 class="gnr-h3">Chauffeurs</h3><div class="gnr-table-zone"><table class="gnr-table gnr-edit"><thead><tr><th>Code</th><th>Prénom</th><th>Nom</th><th>Autre écriture du prénom (lien perso)</th><th>Actif</th></tr></thead><tbody>' +
        ch.map(function (c, i) { return '<tr><td>' + inp('ch', i, 'code', c.code, '4em') + '</td><td>' + inp('ch', i, 'prenom', c.prenom, '8em') + '</td><td>' + inp('ch', i, 'nom', c.nom, '8em') + '</td><td>' + inp('ch', i, 'alias', c.alias, '8em') + '</td><td class="c">' + act('ch', i, c.actif) + '</td></tr>'; }).join('') +
        '</tbody></table></div><button type="button" class="btn petit" data-ajout="ch">+ Ajouter un chauffeur</button>' +
        '<h3 class="gnr-h3">Parc machines</h3><div class="gnr-table-zone"><table class="gnr-table gnr-edit"><thead><tr><th>Code</th><th>Machine</th><th>Immat.</th><th>Rés. GNR (L)</th><th>Rés. AdBlue (L)</th><th>Heures début carnet</th><th>Actif</th></tr></thead><tbody>' +
        ma.map(function (m, i) { return '<tr><td>' + inp('ma', i, 'code', m.code, '4em') + '</td><td>' + inp('ma', i, 'nom', m.nom, '14em') + '</td><td>' + inp('ma', i, 'immat', m.immat, '7em') + '</td><td>' + inp('ma', i, 'resGnr', m.resGnr, '4em', 'numeric') + '</td><td>' + inp('ma', i, 'resAdblue', m.resAdblue, '4em', 'numeric') + '</td><td>' + inp('ma', i, 'heuresDebut', m.heuresDebut, '5em', 'decimal') + '</td><td class="c">' + act('ma', i, m.actif) + '</td></tr>'; }).join('') +
        '</tbody></table></div><button type="button" class="btn petit" data-ajout="ma">+ Ajouter une machine</button>' +
        '<h3 class="gnr-h3">Codes travaux</h3><div class="gnr-table-zone"><table class="gnr-table gnr-edit"><thead><tr><th>Code</th><th>Travail</th><th>Actif</th></tr></thead><tbody>' +
        tr.map(function (t, i) { return '<tr><td>' + inp('tr', i, 'code', t.code, '4em') + '</td><td>' + inp('tr', i, 'nom', t.nom, '14em') + '</td><td class="c">' + act('tr', i, t.actif) + '</td></tr>'; }).join('') +
        '</tbody></table></div><button type="button" class="btn petit" data-ajout="tr">+ Ajouter un code travail</button>' +
        '<h3 class="gnr-h3">Carnets papier <small>(index TOTAL de la cuve au début de chaque carnet)</small></h3><div class="gnr-table-zone"><table class="gnr-table gnr-edit"><thead><tr><th>N°</th><th>Du</th><th>Au</th><th>Index TOTAL début</th></tr></thead><tbody>' +
        (ca.map(function (c, i) { return '<tr><td>' + inp('ca', i, 'numero', c.numero, '3em', 'numeric') + '</td><td>' + inp('ca', i, 'du', c.du, '9em', '', 'date') + '</td><td>' + inp('ca', i, 'au', c.au, '9em', '', 'date') + '</td><td>' + inp('ca', i, 'indexDebut', c.indexDebut, '7em', 'numeric') + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="mut">Aucun carnet : ajoute le carnet en cours (son index de départ sert au contrôle).</td></tr>') +
        '</tbody></table></div><button type="button" class="btn petit" data-ajout="ca">+ Ajouter un carnet</button>';
      el.querySelectorAll('[data-ajout]').forEach(function (b) {
        b.addEventListener('click', function () {
          var k = b.dataset.ajout;
          listesObj()[k].push(k === 'ma' ? {code: '', nom: '', immat: '', resGnr: null, resAdblue: null, heuresDebut: null} : k === 'ca' ? {numero: ca.length + 1, du: auj(), au: '', indexDebut: null} : {code: '', nom: '', prenom: ''});
          dessinerListes();
        });
      });
      el.querySelectorAll('.gnr-listes input[data-l]').forEach(function (i) {
        i.addEventListener('change', function () {
          var o = listesObj()[i.dataset.l][+i.dataset.i], k = i.dataset.k;
          if (k === 'actif') o.actif = i.checked;
          else if (['resGnr', 'resAdblue', 'heuresDebut', 'indexDebut', 'numero'].indexOf(k) >= 0) o[k] = num(i.value);
          else o[k] = k === 'code' ? i.value.trim().toUpperCase() : i.value.trim();
        });
      });
    };
    el.innerHTML = barre('Réglages du carnet GNR', 'Kevin seul') +
      '<p class="mut">Tu changes ici les chauffeurs, les machines et les carnets. Le carnet papier reste à la cuve.</p>' +
      '<div class="gnr-listes"></div><div class="btns"><button type="button" class="btn p gnr-gros gnr-sauver">Enregistrer les listes</button></div><div class="gnr-msg"></div>' +
      '<div class="card"><h3>Importer les réglages de départ</h3><p class="mut">Colle le fichier « gnr_reglages_initiaux.csv » (séparateur « ; », titres : ' + COLS_REGLAGES.join(';') + '). Les listes ci-dessus sont remplacées ; vérifie puis « Enregistrer les listes ».</p>' +
      '<textarea class="gnr-csv-reg" rows="4" placeholder="liste;code;libelle;…"></textarea><div class="btns"><button type="button" class="btn gnr-import-reg">Mettre dans les listes</button></div><div class="gnr-msg3"></div></div>' +
      '<div class="card"><h3>Seuils (Administration → Réglages)</h3><div class="kv">' +
      ['gnr_photos', 'gnr_lecture_auto', 'gnr_alertes', 'gnr_tolerance_index', 'gnr_seuil_conso', 'gnr_saut_heures', 'gnr_ecart_important']
        .map(function (k) { return '<span>' + esc(TITRES[k].replace(/^GNR : /, '')) + ' <small class="mut">' + k + '</small></span><b>' + esc(String(reglage(ctx, k))) + '</b>'; }).join('') + '</div></div>' +
      '<div class="card"><h3>Reprendre un carnet papier</h3><p class="mut">Colle le fichier CSV de reprise (séparateur « ; », 1re ligne = titres : type;n;page;date;chauffeur;machine;machine_ecrit;heures;litres_gnr;plein_complet;adblue_l;adblue_plein;index_cuve_apres;travail_avant;travail_apres;statut;a_verifier;remarque). Seules les lignes « plein » sont reprises ici ; les réceptions vont dans la Partie Kevin. Les lignes déjà reprises ne sont pas doublées.</p>' +
      '<textarea class="gnr-csv" rows="4" placeholder="type;n;page;date;chauffeur;…"></textarea><div class="btns"><button type="button" class="btn gnr-reprise">Reprendre ces pleins</button></div><div class="gnr-msg2"></div></div>';
    dessinerListes();
    el.querySelector('.gnr-import-reg').addEventListener('click', function () {
      var r = lireReglagesCsv(el.querySelector('.gnr-csv-reg').value), msg = el.querySelector('.gnr-msg3');
      var n = r.chauffeurs.length + r.machines.length + r.travaux.length + r.carnets.length;
      if (!n) { msg.innerHTML = '<div class="alert w">Rien de lisible. Vérifie la 1re ligne (titres).</div>'; return; }
      if (r.chauffeurs.length) ch = r.chauffeurs;
      if (r.machines.length) ma = r.machines;
      if (r.travaux.length) tr = r.travaux;
      if (r.carnets.length) ca = r.carnets;
      dessinerListes();
      msg.innerHTML = '<div class="alert o">' + r.chauffeurs.length + ' chauffeurs, ' + r.machines.length + ' machines, ' + r.travaux.length + ' codes travaux, ' + r.carnets.length + ' carnet(s) mis dans les listes. Vérifie puis « Enregistrer les listes ».</div>';
    });
    el.querySelector('.gnr-sauver').addEventListener('click', async function (ev) {
      var b = ev.target, msg = el.querySelector('.gnr-msg');
      var propre = function (l) { return l.filter(function (x) { return x.code; }); };
      var codes = propre(ma).map(function (m) { return m.code; });
      if (codes.length !== new Set(codes).size) { msg.innerHTML = '<div class="alert b">Deux machines ont le même code.</div>'; return; }
      var cc = propre(ch).map(function (c) { return c.code; });
      if (cc.length !== new Set(cc).size) { msg.innerHTML = '<div class="alert b">Deux chauffeurs ont le même code.</div>'; return; }
      var carn = ca.filter(function (c) { return c.du; });
      if (carn.some(function (c) { return c.indexDebut != null && !(c.indexDebut >= 0); })) { msg.innerHTML = '<div class="alert b">Index de départ d\'un carnet illisible.</div>'; return; }
      b.disabled = true;
      try {
        await appel(ctx, 'listes', {chauffeurs: propre(ch), machines: propre(ma), travaux: propre(tr), carnets: carn, _ecriture: true});
        etat.data.chauffeurs = propre(ch); etat.data.machines = propre(ma); etat.data.travaux = propre(tr); etat.data.carnets = carn; ecrireCache(etat.data);
        msg.innerHTML = '<div class="alert o">Listes enregistrées.</div>';
      } catch (e) { msg.innerHTML = '<div class="alert b">' + esc(e.message) + '</div>'; }
      b.disabled = false;
    });
    el.querySelector('.gnr-reprise').addEventListener('click', async function (ev) {
      var msg = el.querySelector('.gnr-msg2'), lignes = lireCsv(el.querySelector('.gnr-csv').value);
      if (!lignes.length) { msg.innerHTML = '<div class="alert w">Rien à reprendre.</div>'; return; }
      ev.target.disabled = true;
      try {
        var r = await appel(ctx, 'reprise', {pleins: lignes, source: 'carnet papier', _ecriture: true});
        msg.innerHTML = '<div class="alert o">' + (r.ajoutes != null ? r.ajoutes : lignes.length) + ' plein(s) repris.</div>';
        await charger(ctx);
      } catch (e) { msg.innerHTML = '<div class="alert b">' + esc(e.message) + '</div>'; }
      ev.target.disabled = false;
    });
  }
  /* CSV de reprise d'un carnet papier : lignes « plein » seulement (les « reception » vont dans la Partie Kevin). */
  function lireCsv(texte) {
    var l = String(texte || '').split(/\r?\n/).filter(function (x) { return x.trim(); });
    if (l.length < 2) return [];
    var t = champsCsv(l[0]).map(function (x) { return x.trim(); });
    return l.slice(1).map(function (ligne) {
      var c = champsCsv(ligne), o = {};
      t.forEach(function (k, i) { o[k] = (c[i] || '').trim(); });
      if (o.type && o.type !== 'plein') return null;
      var p = normaliserPlein({
        id: 'c1-' + (o.n || o.date + '-' + o.machine + '-' + o.index_cuve_apres), date: o.date, chauffeur: o.chauffeur, machine: o.machine,
        machine_autre: o.machine === 'AUT' ? (o.machine_autre || o.machine_ecrit) : '', heures: o.heures, litres_gnr: o.litres_gnr, plein_complet: o.plein_complet,
        adblue_l: o.adblue_l, adblue_plein: o.adblue_plein, index_cuve_apres: o.index_cuve_apres, travail_avant: o.travail_avant, travail_apres: o.travail_apres,
        remarque: [o.a_verifier ? 'À vérifier : ' + o.a_verifier : '', o.travail_ecrit ? 'Écrit : ' + o.travail_ecrit : '', o.chauffeur_ecrit && o.chauffeur_ecrit !== o.chauffeur ? 'chauffeur écrit ' + o.chauffeur_ecrit : '', o.remarque].filter(Boolean).join(' · '),
        statut: o.statut === 'à vérifier' ? 'à vérifier' : 'ok', source: 'carnet papier', ordre: num(o.n) || 0
      });
      if (o.n && o.page) p.id = 'carnet-p' + o.page + '-' + o.n;
      return p;
    }).filter(function (p) { return p && p.date && p.litres_gnr > 0; });
  }

  /* ---------- mode démo : carnet INVENTÉ (même forme que le carnet n°1), sans aucun prix, index de départ fictif 100 000 ---------- */
  // [date, chauffeur, machine, machine_autre, heures, litres, plein complet, AdBlue L, AdBlue plein, index après, travail avant, travail après, statut, remarque]
  var DEMO_CARNET = [
    // carnet INVENTÉ pour la démo (le vrai carnet n°1 est hors dépôt : dépôt public)
    ["2026-10-18", "GR", "TAT", "", 691.5, 77, 1, null, 0, 100077, "RAC", "RAC", "ok", ""],
    ["2026-10-18", "KB", "542", "", 4252.5, 92, 1, null, 0, 100169, "SEM", "SEM", "ok", ""],
    ["2026-10-18", "KD", "120", "", 5344.8, 134, 1, null, 0, 100303, "DEC", "DEC", "ok", ""],
    ["2026-10-19", "MG", "155", "", 6231.5, 198, 1, null, 0, 100501, "TRA", "TRA", "ok", ""],
    ["2026-10-19", "KB", "120", "", 5372.8, 73, 1, null, 0, 100574, "LAB", "LAB", "ok", ""],
    ["2026-10-20", "KD", "542", "", 4262.0, 102, 1, null, 0, 100676, "SEM", "SEM", "à vérifier", "Exemple inventé : heures peu lisibles"],
    ["2026-10-20", "XD", "6R1", "", 1748.0, 115, 1, null, 1, 100791, "LAB", "LAB", "ok", ""],
    ["2026-10-21", "KD", "T7", "", 5642.0, 173, 1, null, 1, 100964, "SEM", "SEM", "ok", ""],
    ["2026-10-21", "GR", "6R2", "", 929.2, 104, 1, null, 0, 101068, "PUL", "PUL", "ok", ""],
    ["2026-10-22", "MG", "542", "", 4275.8, 121, 1, null, 0, 101263, "DEC", "DEC", "ok", ""],
    ["2026-10-22", "AD", "T7", "", 5665.2, 84, 1, null, 0, 101347, "LIS", "LIS", "ok", ""],
    ["2026-10-22", "AD", "542", "", 4289.0, 57, 0, null, 0, 101404, "LIS", "LIS", "ok", ""],
    ["2026-10-23", "ET", "6R1", "", 1755.8, 103, 1, null, 0, 101507, "DEC", "DEC", "ok", ""],
    ["2026-10-23", "AD", "T7", "", 5671.7, 177, 0, null, 0, 101684, "TRA", "TRA", "ok", ""],
    ["2026-10-24", "JH", "CVX", "", 7817.5, 204, 1, null, 0, 101888, "TRA", "TRA", "ok", ""],
    ["2026-10-24", "ET", "6R3", "", 436.0, 271, 0, null, 0, 102124, "DEC", "DEC", "ok", ""],
    ["2026-10-25", "KB", "155", "", 6240.5, 83, 1, null, 0, 102207, "MAN", "MAN", "ok", ""],
    ["2026-10-25", "MG", "120", "", 5386.0, 69, 1, null, 0, 102276, "MAN", "MAN", "à vérifier", "Exemple inventé : heures peu lisibles"],
    ["2026-10-26", "MG", "T7", "", 5698.7, 114, 1, null, 0, 102390, "DEC", "DEC", "ok", ""],
    ["2026-10-26", "KD", "TAT", "", 711.5, 136, 1, null, 0, 102526, "DEC", "DEC", "ok", ""],
    ["2026-10-27", "NP", "6R1", "", 1767.6, 261, 1, null, 0, 102787, "RAC", "RAC", "ok", ""],
    ["2026-10-27", "KB", "120", "", 5412.2, 143, 1, null, 0, 103064, "TRA", "TRA", "ok", ""],
    ["2026-10-27", "KB", "120", "", 5439.7, 93, 0, null, 1, 103157, "MAN", "MAN", "ok", ""],
    ["2026-10-28", "KB", "6R2", "", 957.2, 181, 1, null, 0, 103338, "PUL", "PUL", "ok", ""],
    ["2026-10-28", "KB", "T7", "", 5726.2, 237, 0, null, 0, 103575, "ENM", "ENM", "ok", ""],
    ["2026-10-29", "AD", "T7", "", 5754.4, 106, 1, null, 1, 103681, "DIS", "DIS", "ok", ""],
    ["2026-10-29", "KD", "155", "", 6270.7, 139, 1, null, 0, 103820, "PUL", "PUL", "ok", ""],
    ["2026-10-30", "JH", "155", "", 6287.2, 211, 1, null, 0, 104031, "TRA", "TRA", "ok", ""],
    ["2026-10-30", "NP", "CVX", "", 7839.5, 131, 1, null, 1, 104123, "SEM", "SEM", "ok", ""],
    ["2026-10-31", "KB", "T7", "", 5780.2, 217, 1, null, 0, 104340, "PUL", "PUL", "ok", ""],
    ["2026-10-31", "NP", "6R3", "", 458.0, 202, 0, null, 1, 104542, "SEM", "SEM", "à vérifier", "Exemple inventé : heures peu lisibles"],
    ["2026-11-01", "GR", "120", "", 5451.9, 149, 1, null, 1, 104691, "RAC", "RAC", "ok", ""],
    ["2026-11-01", "XD", "542", "", 4315.2, 49, 1, null, 0, 104740, "SEM", "SEM", "ok", ""],
    ["2026-11-01", "KD", "542", "", 4331.0, 133, 1, null, 0, 104994, "DIS", "DIS", "ok", ""],
    ["2026-11-02", "XD", "6R1", "", 1785.4, 273, 1, null, 0, 105267, "MAN", "MAN", "ok", ""],
    ["2026-11-02", "ET", "6R2", "", 970.2, 128, 1, null, 0, 105395, "LAB", "LAB", "ok", ""],
    ["2026-11-03", "MG", "T7", "", 5804.2, 100, 0, null, 0, 105495, "MAN", "MAN", "ok", ""],
    ["2026-11-03", "KB", "6R2", "", 989.7, 160, 1, null, 0, 105655, "DIS", "DIS", "ok", ""],
    ["2026-11-04", "NP", "542", "", 4340.0, 57, 1, null, 1, 105712, "RAC", "RAC", "ok", ""],
    ["2026-11-04", "GR", "6R2", "", 1014.7, 188, 0, null, 0, 105900, "LAB", "LAB", "ok", ""],
    ["2026-11-05", "JH", "6R2", "", 1038.2, 187, 1, null, 0, 106087, "ENM", "ENM", "ok", ""],
    ["2026-11-05", "MG", "6R2", "", 1054.2, 265, 1, null, 1, 106352, "TRA", "TRA", "ok", ""]
  ];
  var DEMO_RECEPTIONS = [   // réceptions inventées, telles que la Partie Kevin les renvoie à la ferme : litres seulement, jamais de prix
    {id: 'r1', date: '2026-10-19', produit: 'GNR', fournisseur: 'Fournisseur (démo)', numero_bon: 'D-001', litres_livres: 3000, statut: 'ok', source: 'Claude Arvorik (facture)'},
    {id: 'r2', date: '2026-11-02', produit: 'GNR', fournisseur: 'Fournisseur (démo)', numero_bon: '', litres_livres: null, statut: 'à vérifier', source: 'carnet n°1'},
    {id: 'r3', date: '2026-11-06', produit: 'GNR', fournisseur: 'Fournisseur (démo)', numero_bon: 'D-003', litres_livres: 2000, statut: 'ok', source: 'Claude Arvorik (facture)'}
  ];
  var DEMO_CARNETS = [{numero: 1, du: '2026-10-18', au: '2026-11-06', indexDebut: 100000}];   // index fictif
  var demoBase = null;
  function demoInit() {
    if (demoBase) return demoBase;
    demoBase = {
      pleins: DEMO_CARNET.map(function (r, i) {
        return normaliserPlein({id: 'carnet1-' + (i + 1), ordre: i + 1, date: r[0], chauffeur: r[1], machine: r[2], machine_autre: r[3], heures: r[4], litres_gnr: r[5],
          plein_complet: r[6], adblue_l: r[7], adblue_plein: r[8], index_cuve_apres: r[9], travail_avant: r[10], travail_apres: r[11], statut: r[12], remarque: r[13],
          source: 'carnet n°1 (papier)', saisi_par: 'reprise'});
      }),
      receptions: DEMO_RECEPTIONS.slice(), carnets: DEMO_CARNETS.slice(),
      chauffeurs: DEFAUT.chauffeurs, machines: DEFAUT.machines, travaux: DEFAUT.travaux
    };
    return demoBase;
  }
  var demo = {
    donnees: function () { var b = demoInit(); return {ok: true, pleins: b.pleins.slice(), receptions: b.receptions.slice(), carnets: b.carnets.slice(), chauffeurs: b.chauffeurs, machines: b.machines, travaux: b.travaux}; },
    plein: function (d, ctx) {
      var b = demoInit(), p = normaliserPlein(Object.assign({}, d, {chauffeur: codePour(ctx, b.chauffeurs) || ((ctx && ctx.utilisateur && ctx.utilisateur.prenom) || d.chauffeur || ''),photo_pompe: d.photo_pompe ? 'photo-demo' : '', photo_heures: d.photo_heures ? 'photo-demo' : '', horodatage: new Date().toISOString(), saisi_par: 'démo'}));
      var m = machineDe(b.machines, p.machine);
      if (m && m.resGnr && p.litres_gnr > m.resGnr) return {ok: false, erreur: 'Un plein ne peut pas dépasser le réservoir (' + m.resGnr + ' L).'};
      if (b.pleins.some(function (x) { return x.id === p.id; })) return {ok: true, plein: p, doublon: true};
      var a = analyser(p, trier(b.pleins), b.machines, {indexDebut: b.carnets[0] ? b.carnets[0].indexDebut : null});
      b.pleins.push(p);
      return {ok: true, plein: p, alertes: a.alertes};
    },
    plein_modifier: function (d) {
      var b = demoInit(), p = b.pleins.filter(function (x) { return x.id === d.id; })[0];
      if (!p) return {ok: false, erreur: 'Ligne introuvable.'};
      Object.keys(d).forEach(function (k) { if (k !== '_ecriture' && k !== 'confirme' && k !== 'alertes' && d[k] !== undefined) p[k] = d[k]; });
      return {ok: true, plein: normaliserPlein(p)};
    },
    reception: function () { return {ok: false, erreur: 'Les réceptions sont saisies par Claude Arvorik dans la Partie Kevin.'}; },
    listes: function (d) { var b = demoInit(); b.chauffeurs = d.chauffeurs; b.machines = d.machines; b.travaux = d.travaux; if (d.carnets) b.carnets = d.carnets; return {ok: true}; },
    controle: function (d) { var b = demoInit(); return Object.assign({ok: true}, controle(b.pleins, b.receptions, d.du, d.au, d.indexDebut, b.machines)); },
    reprise: function (d) {
      var b = demoInit(), n = 0;
      (d.pleins || []).forEach(function (p) { if (!b.pleins.some(function (x) { return x.id === p.id; })) { b.pleins.push(normaliserPlein(p)); n++; } });
      return {ok: true, ajoutes: n};
    }
  };
  var demoBloc = {};
  Object.keys(demo).forEach(function (k) { demoBloc[k] = demo[k]; demoBloc['gnr.' + k] = demo[k]; });

  ARV.modules.gnr = {
    titre: 'GNR',
    icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><path d="M3 21h12"/><path d="M6 8h6"/><path d="M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/></svg>',
    groupe: 'plus',
    roles: ['salarie', 'chauffeur', 'kevin'],
    tuile: function (ctx) {
      var c = (etat.data && !etat.data.horsLigne) ? etat.data : lireCache();
      var pleins = c && c.pleins ? c.pleins.map(normaliserPlein) : [];
      var dernier = trier(valides(pleins)).pop();
      var sous = dernier ? 'Dernier plein : ' + (dernier.machine === 'AUT' ? dernier.machine_autre : dernier.machine) + ', ' + fr(dernier.litres_gnr) + ' L le ' + dJM(dernier.date) : 'Noter un plein (une ligne = un plein)';
      if (estKevin(ctx) && pleins.length) {
        var L = listes(c), al = alertesJournal(pleins, L.machines, regCalcul(ctx));
        var depuis = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
        var n = pleins.filter(function (p) { return p.date >= depuis && (al[p.id] || []).some(function (a) { return a.type !== 'manque'; }); }).length;
        if (n) return {titre: 'GNR – carnet', sous: sous, etat: 'alerte', badge: n + ' alerte' + (n > 1 ? 's' : '')};
      }
      return {titre: 'GNR – carnet', sous: sous, etat: 'ok', badge: 'Noter un plein'};
    },
    rendre: rendre,
    demo: demoBloc,
    reglages: (function () { var r = {}; Object.keys(TITRES).forEach(function (k) { r[k] = {defaut: REGLAGES[k], titre: TITRES[k]}; }); return r; })(),
    // pour les tests et le socle
    _calc: {analyser: analyser, alertesJournal: alertesJournal, controle: controle, consoListe: consoListe, lirePompe: lirePompe, lireCsv: lireCsv, lireReglagesCsv: lireReglagesCsv, trier: trier, normaliserPlein: normaliserPlein, DEFAUT: DEFAUT, REGLAGES: REGLAGES}
  };
})();
