/* =====================================================================
   v0.6.7 – L'ÉCRAN « MÉLANGEUSE » DE KEVIN, CÔTÉ SERVEUR (aucun prix, aucune donnée de la ferme dans ce fichier).
   Contrat complet pour l'écran : docs/commande.md.
   Actions (socle : « melangeuse.<action> ») :
     commander → la mélangeuse voulue par Kevin, gardée ici ; elle devient la prochaine mélangeuse VL pas encore faite
     declarer  → une mélangeuse faite hors appli : une ligne par aliment, la ligne « fin » (origine « déclarée ») et Consommations_jour
     pluie     → baisse de matière sèche d'un maïs, AUJOURD'HUI seulement (jamais dans MS_fourrages)
   Onglets écrits : Commandes_melangeuse, MS_pluie (neufs) ; Chargements et Consommations_jour pour « declarer ».
   On ajoute des lignes, on n'en change ni n'en efface aucune. Le calcul est fait par le téléphone (calculs/ration_depart.js) :
   ici on vérifie le total, les aliments et le plafond.
   Branché dans Melangeuse.gs (mel_vlCalculSemaine_) par « typeof cmd_… » : sans ce fichier, tout marche comme avant.
   ===================================================================== */
var CMD_ONGLET = "Commandes_melangeuse", CMD_PLUIE = "MS_pluie";
/* type : « commande », « annulée » (même id que la commande) ou « faite » (id_chargement = la mélangeuse qui l'a chargée) */
var CMD_ENT = ["horodatage", "date", "heure", "prenom", "id", "type", "depart", "lignes_json", "total_kg", "prepa_kg", "equilibre", "resume", "id_chargement"];
var CMD_ENT_PLUIE = ["horodatage", "date", "heure", "prenom", "code_ferme", "aliment", "baisse_points", "ms_avant_pct"];
var CMD_MAX_KG = 10000;            // jamais plus pour une commande, même si le réglage melangeuse.vl_max_kg est plus haut
var CMD_DECLAREE_MAX_KG = 12000;   // au-dessus, une mélangeuse déclarée est une faute de frappe
var CMD_OUBLI_MIN = 45;            // comme mel_vlFaitsJour_ : chargement sans « fini » et sans pesée depuis 45 min = fait

/* ---------- outils ---------- */
function cmd_vide_(x) { return x === undefined || x === null || x === ""; }
function cmd_id_(v, quoi) {
  var id = String(cmd_vide_(v) ? "" : v).trim();
  if (!/^[\w.:-]{1,60}$/.test(id)) throw new Error(quoi + " sans numéro : recommence.");
  return id;
}
function cmd_iso_(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d)) && !isNaN(Date.parse(d + "T12:00:00Z")) && mel_isoPlus_(String(d), 0) === String(d); }
function cmd_lire_(s, defaut) { try { var o = JSON.parse(String(s || "")); return o === null ? defaut : o; } catch (e) { return cmd_vide_(s) ? defaut : String(s); } }
function cmd_reponse_(u, p, deja) {
  if (p.sansPlan) return { recu: true, deja: !!deja };
  var r = mod_melangeuse_plan_(u, {}); r.recu = true; r.deja = !!deja; return r;
}
function cmd_modeOk_() { if (!mel_vlActif_() || mel_vlMode_() !== "semaine") throw new Error("Le planning de la semaine est coupé dans les réglages : la mélangeuse ne peut pas être préparée ici."); }
/* même règle que famille() de calculs/ration_depart.js : maïs ensilage seulement */
function cmd_estMais_(nom) { var n = mel_norm_(nom); return /^(ensilage (de |d )?)?mais\b/.test(n) && !/grain|farine|epi\b|humide|semoule|gluten|dreche|tourteau/.test(n); }

/* Aliments connus : ration des vaches (remplacements compris), autres rations de la feuille, analyses, alias. → fonction (ligne) → {code, aliment, ms, cle} ou null */
function cmd_connus_() {
  var f = mel_lireFeuille_(), par = Object.create(null);
  var mettre = function (code, nom, ms) {
    if (!nom) return;
    var x = { code: String(code || "").toUpperCase(), aliment: String(nom), ms: Number(ms) || "" }; x.cle = mel_cleAliment_(x);
    [x.code, mel_norm_(nom)].forEach(function (k) { if (k && !par[k]) par[k] = x; });
  };
  var l = function (t) { (t || []).forEach(function (a) { mettre(a.code, a.aliment || a.nom, a.ms); }); };
  l(mel_appliquerRemplacements_(f.ration100 || [])); l(f.ration100);
  try { mel_construirePlan_(f).tournees.forEach(function (t) { l(t.lignes); }); } catch (e) {}
  l(f.analyses);
  var A = mel_alias_(); for (var k in A) mettre(A[k].code, A[k].aliment, A[k].ms);
  return function (x) {
    var c = String(x.code || "").trim().toUpperCase(), cle = String(x.cle || "").trim();
    return (c && par[c]) || (cle && (par[cle.toUpperCase()] || par[mel_norm_(cle)])) || par[mel_norm_(x.aliment || x.nom)] || null;
  };
}
/* Lignes reçues → [{cle, code, aliment, kg, ms}] : tout est vérifié avant la première écriture. */
function cmd_lignesRecues_(lignes) {
  if (Object.prototype.toString.call(lignes) !== "[object Array]" || !lignes.length) throw new Error("Aucun aliment.");
  if (lignes.length > 30) throw new Error("Trop d'aliments (30 au plus).");
  var connu = cmd_connus_(), vus = Object.create(null), out = [];
  lignes.forEach(function (l) {
    l = l || {};
    var nom = String(l.aliment || l.nom || l.cle || l.code || "?").slice(0, 80), a = connu(l);
    if (!a) throw new Error("Aliment inconnu : " + nom + ".");
    var kg = Math.round(mel_nombre_(l.kg, 0, 20000, a.aliment + " (kg)") * 10) / 10;
    if (vus[a.cle]) throw new Error("Aliment donné deux fois : " + a.aliment + ".");
    vus[a.cle] = true;
    var ms = cmd_vide_(l.ms) ? a.ms : mel_nombre_(l.ms, 5, 100, a.aliment + " (matière sèche, %)");
    if (kg > 0) out.push({ cle: a.cle, code: a.code, aliment: a.aliment, kg: kg, ms: ms });
  });
  if (!out.length) throw new Error("Aucun aliment avec un poids.");
  return out;
}
function cmd_total_(l) { return Math.round(l.reduce(function (a, x) { return a + x.kg; }, 0) * 10) / 10; }
/* Plusieurs lignes d'un coup (une seule écriture), feuille agrandie avant une colonne en plus. */
function cmd_ajouterBloc_(nom, entetes, objets) {
  if (!objets.length) return;
  var sh = ongletApi_(nom, entetes), large = sh.getLastColumn(), ent = sh.getRange(1, 1, 1, large).getValues()[0];
  var manque = entetes.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    mel_agrandir_(sh, large + manque.length);
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  var deb = sh.getLastRow() + 1, max = typeof sh.getMaxRows === "function" ? sh.getMaxRows() : Infinity;
  if (deb + objets.length - 1 > max) sh.insertRowsAfter(max, deb + objets.length - 1 - max);
  sh.getRange(deb, 1, objets.length, ent.length).setValues(casesApi_(objets.map(function (o) { return ent.map(function (e) { return o[e] === undefined ? "" : o[e]; }); })));
}

/* ---------- commander ---------- */
function mod_melangeuse_commander_(u, p) {
  if (!mel_estKevin_(u)) throw new Error("Seul Kevin prépare une mélangeuse.");
  cmd_modeOk_();
  var tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m), id = cmd_id_(p.id, "Commande"), annule = p.annule === true || p.annule === "true";
  var jourG = Utilities.formatDate(quand, tz, "yyyy-MM-dd"), date = cmd_vide_(p.date) ? jourG : String(p.date), type = annule ? "annulée" : "commande";
  if (mel_lignes_(CMD_ONGLET, 1000).some(function (o) { return String(o.id) === id && String(o.type) === type; })) return cmd_reponse_(u, p, true);
  var o = { horodatage: quand, date: "'" + date, heure: "'" + Utilities.formatDate(quand, tz, "HH:mm"), prenom: u.prenom, id: id, type: type };
  if (annule) {
    o.date = "'" + jourG;
    mel_ajouter_(CMD_ONGLET, CMD_ENT, o);
    mel_journal_(u, "mélangeuse annulée", id);
    return cmd_reponse_(u, p, false);
  }
  if (!cmd_iso_(date)) throw new Error("Date de la mélangeuse illisible.");
  if (date < jourG || date > mel_isoPlus_(jourG, 7)) throw new Error("La mélangeuse se prépare pour aujourd'hui, ou pour les 7 jours qui viennent.");
  var l = cmd_lignesRecues_(p.lignes), total = cmd_total_(l), max = Math.min(CMD_MAX_KG, mel_vlCaps_().cap);
  if (total > max) throw new Error("Trop lourd : " + Math.round(total) + " kg. " + max + " kg au plus par mélangeuse.");
  var dit = mel_nombre_(p.total, 0, 100000, "Total");
  if (Math.abs(dit - total) > 1) throw new Error("Le total ne va pas : " + dit + " kg annoncés, " + total + " kg en additionnant les aliments. Rien n'est enregistré.");
  var pk = cmd_vide_(p.prepaKg) ? "" : Math.round(mel_nombre_(p.prepaKg, 0, 20000, "Part de la prépa (kg)"));
  if (pk !== "" && pk > total) throw new Error("La part de la prépa est plus grande que la mélangeuse.");
  var texte = function (x, n) { var s = cmd_vide_(x) ? "" : typeof x === "string" ? x : JSON.stringify(x); return s.length > n ? "" : s; };   // trop long : pas gardé (jamais coupé au milieu)
  o.depart = texte(p.depart, 1000); o.equilibre = texte(p.equilibre, 3000);
  o.lignes_json = JSON.stringify(l); o.total_kg = total; o.prepa_kg = pk;
  o.resume = l.map(function (x) { return x.aliment + " " + x.kg; }).join(" · ").slice(0, 500);
  mel_ajouter_(CMD_ONGLET, CMD_ENT, o);
  mel_journal_(u, "mélangeuse préparée", Math.round(total) + " kg" + (date === jourG ? "" : " pour le " + date) + " (" + id + ")");
  return cmd_reponse_(u, p, false);
}
/* La mélangeuse qui vient d'être finie (ou déclarée) était cette commande : une ligne « faite » en plus. Jamais bloquant.
   Pas reliée (et noté au journal) : moins de la moitié des kilos de la commande, ou commande d'un autre jour : elle reste à charger. */
function cmd_assez_(kg, total) { return kg >= 1 && kg * 2 >= (Number(total) || 0); }
function cmd_faite_(u, idCmd, idCharg, kg, date) {
  try {
    var id = cmd_id_(idCmd, "Commande"), tz = mel_tz_(), m = new Date(), l = mel_lignes_(CMD_ONGLET, 1000), c = l.filter(function (o) { return String(o.type) === "commande" && String(o.id) === id; })[0];
    if (!cmd_assez_(kg, c && c.total_kg)) throw new Error(id + " : " + Math.round(kg) + " kg chargés" + (c ? " sur " + c.total_kg : "") + ", elle reste à charger");
    if (c && mel_dateStr_(c.date, tz) !== date) throw new Error(id + " : la commande est pour un autre jour");
    if (l.some(function (o) { return String(o.type) === "faite" && String(o.id_chargement) === String(idCharg); })) return;
    mel_ajouter_(CMD_ONGLET, CMD_ENT, { horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(m, tz, "HH:mm"), prenom: u.prenom, id: id, type: "faite", id_chargement: String(idCharg) });
  } catch (e) { mel_journal_(u, "commande pas reliée", String(e.message || e).slice(0, 150)); }
}

/* Mélangeuses VL commencées aujourd'hui : [{id, debut (min), dernier (min), fini, kg}] */
function cmd_chargements_(tz, auj) {
  var par = Object.create(null), min = function (v) { return mel_min_(mel_heureStr_(v, tz)); };
  mel_dernieresVersions_(mel_lignes_(MEL_CHARG, 500)).forEach(function (o) {
    if (mel_dateStr_(o.date, tz) !== auj || !/^VL/.test(String(o.tournee))) return;
    var id = String(o.id_chargement || "").split("#")[0], x = par[id] || (par[id] = { id: id, debut: null, dernier: null, fini: false, kg: 0, n: 0, sur: 0 });
    var fin = String(o.type) === "fin", h = fin ? min(o.debut) : min(o.heure);
    if (fin) { x.fini = true; x.kgFin = Number(o.pese_net_kg) || 0; } else { x.kg += Number(o.pese_net_kg) || 0; x.sur = Math.max(x.sur, Number(o.nb_aliments) || 0); if (String(o.type) !== "annulation") x.n++; }
    if (h !== null) { x.debut = x.debut === null ? h : Math.min(x.debut, h); if (!fin) x.dernier = Math.max(x.dernier === null ? 0 : x.dernier, h); }
    if (fin && x.debut === null) x.debut = min(o.debut_distribution);
  });
  return Object.keys(par).map(function (k) { if (par[k].fini) par[k].kg = par[k].kgFin; return par[k]; });
}
/* Les commandes à charger, d'aujourd'hui et des jours qui viennent. La dernière de chaque jour gagne ; annulée = plus rien ce jour-là.
   Faite = une mélangeuse VL finie, commencée APRÈS la commande (ou reliée à elle par son numéro), avec au moins la moitié de ses kilos. Une mélangeuse commencée AVANT ne
   la fait pas : la commande vaut alors pour la suivante (enCours).
   → null, ou {parDate: {date: commande}, enCours: bool} */
function cmd_jour_(tz, auj) {
  var l = mel_lignesDepuis_(CMD_ONGLET, mel_isoPlus_(auj, -7), tz); if (!l.length) return null;   // une commande est posée 7 jours avant au plus
  var annulees = Object.create(null), faites = Object.create(null), liees = Object.create(null), connues = Object.create(null), par = {}, n = 0;   // lecture stricte : ces numéros viennent des téléphones
  l.forEach(function (o) { var id = String(o.id), t = String(o.type); if (t === "commande") connues[id] = true; if (t === "annulée") annulees[id] = true; if (t === "faite") { faites[id] = true; liees[String(o.id_chargement)] = id; } });
  l.forEach(function (o) {
    var d = mel_dateStr_(o.date, tz); if (String(o.type) !== "commande" || d < auj) return;
    var lg = cmd_lire_(o.lignes_json, []), h = mel_heureStr_(o.heure, tz);
    par[d] = { id: String(o.id), date: d, heure: h, par: String(o.prenom || ""), depart: cmd_lire_(o.depart, null), lignes: lg, total: Number(o.total_kg) || 0,
      prepaKg: cmd_vide_(o.prepa_kg) ? null : Number(o.prepa_kg), equilibre: cmd_lire_(o.equilibre, null),
      des: o.horodatage instanceof Date && Utilities.formatDate(o.horodatage, tz, "yyyy-MM-dd") < d ? 0 : mel_min_(h) || 0 };
  });
  Object.keys(par).forEach(function (d) { var c = par[d]; if (annulees[c.id] || faites[c.id] || !Array.isArray(c.lignes) || !c.lignes.length) delete par[d]; else n++; });
  if (!n) return null;
  var c0 = par[auj], enCours = false, now = mel_min_(Utilities.formatDate(new Date(), tz, "HH:mm"));
  if (c0) cmd_chargements_(tz, auj).forEach(function (x) {
    if (!par[auj] || x.debut === null) return;
    var arretee = !x.fini && x.dernier !== null && now - x.dernier >= CMD_OUBLI_MIN, finie = x.fini || arretee, apres = x.debut >= c0.des && (!connues[liees[x.id]] || liees[x.id] === c0.id);   // reliée à un numéro qui n'existe pas : comme pas reliée
    if (arretee && x.sur && x.n < x.sur) return;   // arrêtée avec des aliments qui manquent : pas faite
    if (finie && apres && !cmd_assez_(x.kg, c0.total)) return;   // fin vide ou presque : la commande reste à charger
    if (finie && apres) { delete par[auj]; n--; } else if (!finie && !apres) enCours = true;
  });
  return n ? { parDate: par, enCours: enCours && !!par[auj] } : null;
}
/* Met les commandes dans les jours du planning (kgFixes) avant de le calculer.
   → {cmd, rang (place parmi les mélangeuses qui restent aujourd'hui), prepa: [kg par place]} */
/* Les kilos des vaches aujourd'hui SANS la commande. Ce calcul est long : retenu 10 min tant que rien ne bouge (cle : ration à l'auge, appétit) ; inutile pour une mélangeuse pleine. */
function cmd_besoin_(c, j, planifier, cle) {
  if (c.total >= CMD_MAX_KG - 10) return 0;
  var cache = CacheService.getScriptCache(), k = ["cmdb", c.id, c.date, cle, j.deja || 0, j.forceNb || "", j.forceHeure || "", j.soir || "", Math.round(j.ajoutKg || 0), j.prepaKg || 0, (j.kgFixes || []).join("+")].join("|").slice(0, 240), v = null;
  try { v = cache.get(k); } catch (e) {}
  if (v !== null && v !== undefined && v !== "") return Number(v) || 0;
  v = planifier().jours[0].kg; try { cache.put(k, String(v), 600); } catch (e) {}
  return v;
}
function cmd_poser_(K, jours, planifier, prepa, base, avert, cle) {
  var out = { cmd: null, rang: 0, prepa: [], jours: [] }, dites = {};
  jours.forEach(function (j, d) {
    var c = K.parDate[j.date]; if (!c) return;
    var normale = j.prepaKg || 0, sienne = c.prepaKg === null ? Math.min(normale, Math.round(c.total)) : c.prepaKg, deja = j.deja || 0, T = Math.round(c.total);
    if (d > 0) { j.kgFixes = [T]; j.prepaKg = sienne; out.jours.push(j); return; }
    out.cmd = c;
    if (K.enCours) {   // une mélangeuse commencée avant la commande : elle garde ses kilos, la commande vient après
      var p0 = planifier().jours[0], fx = p0.mels.length ? p0.mels.slice() : [0];
      out.besoin = p0.kg; if (c.prepaKg === null && p0.prepaKg > 0) sienne = 0;
      fx[1] = T; out.rang = 1; out.prepa = [p0.prepaKg || 0, sienne];
      j.kgFixes = fx; j.forceNb = deja + fx.length; j.prepaKg = (p0.prepaKg || 0) + sienne; out.jours.push(j);
      if (p0.prepaKg > 0 && sienne > 0) dites.deux = true;
    } else {
      out.besoin = cmd_besoin_(c, j, planifier, cle);
      var av = j.kgFixes, reste = av ? av.reduce(function (a, x) { return a + (Number(x) || 0); }, 0) - T : 0;
      j.kgFixes = [T];
      if (av && av.length > 1 && reste >= 1) j.kgFixes = [T, Math.min(CMD_MAX_KG, Math.round(reste))];   // page « Avant » : le reste des heures demandées
      if (av && j.trouOk) j.forceNb = deja + j.kgFixes.length;
      if (deja) j.forceNb = Math.max(j.forceNb || 0, deja + 1);
      j.prepaKg = sienne; out.jours.push(j); out.prepa = [sienne];
      if (!sienne && normale > 0) dites.sans = normale;
      else if (c.prepaKg !== null && normale > 0 && Math.abs(sienne - normale) > 1) dites.autre = [sienne, normale];   // v0.6.8 : le box 3 a été recompté après la commande
      if (sienne > 0 && prepa.donneeAujourdhui) dites.deux = true;
    }
    c.lignes.forEach(function (l) {   // la ration a changé de matière sèche depuis : la commande garde ses kilos, et on le dit
      base.forEach(function (b) { if (mel_cleAliment_(b) === l.cle && Number(l.ms) > 0 && Number(b.ms) > 0 && Math.abs(b.ms - l.ms) >= 0.45) (dites.ms = dites.ms || []).push(b.aliment); });
    });
  });
  /* les kilos de Kevin sont suivis même s'ils laissent l'auge vide un moment : le planning le dit, il n'ajoute rien de force. Cherché
     seulement s'il n'y a pas de semaine sans trou (ce calcul-là est plus long). */
  if (out.jours.length) { out.plan = planifier(); if (out.plan.sansSolution) { out.jours.forEach(function (j) { j.trouOk = true; if (!j.premix && !j.forceNb) j.forceNb = 2; }); out.plan = planifier(); } }
  /* v0.6.7 : jamais plus de 10 000 kg par mélangeuse : ce qui ne tient pas dans la journée est dit, pas ajouté à la suivante */
  var jr = out.cmd && out.plan.jours[0], donne = jr ? jr.kg : 0, manque = jr ? out.besoin - donne : 0;
  if (manque > 1) avert.push("Il manque " + manque + " kg pour les vaches aujourd'hui : " + donne + " kg prévus avec la mélangeuse préparée par Kevin, au lieu de " + out.besoin + " kg. " +
    (out.plan.avert.some(function (x) { return /kg donnés à la main/.test(x); }) ? "Kevin : refais-la plus grosse, ou prépares-en une autre après." : "Le planning les rattrape les jours suivants."));
  if (dites.sans) avert.push("Prépa vêlage : à donner aujourd'hui (" + dites.sans + " kg), mais la mélangeuse préparée par Kevin n'a pas de part pour elle.");
  if (dites.autre) avert.push("Prépa vêlage : la mélangeuse préparée par Kevin garde " + dites.autre[0] + " kg pour le box 3, il en faut maintenant " + dites.autre[1] + " kg. Kevin doit la refaire.");
  if (dites.deux) avert.push("Prépa vêlage : une part est déjà prévue ou donnée aujourd'hui, et la mélangeuse préparée par Kevin en a une aussi. Vérifie.");
  if (dites.ms) avert.push("Matière sèche changée depuis la mélangeuse préparée (" + dites.ms.join(", ") + ") : ses kilos n'ont pas bougé. Refais-la si besoin.");
  return out;
}

/* ---------- déclarer une mélangeuse faite hors appli ---------- */
function mod_melangeuse_declarer_(u, p) {
  var tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m), id = cmd_id_(p.id, "Mélangeuse"), auj = Utilities.formatDate(m, tz, "yyyy-MM-dd");
  if (mel_existe_(MEL_CHARG, id + "#fin")) return cmd_reponse_(u, p, true);
  var date = cmd_vide_(p.date) ? Utilities.formatDate(quand, tz, "yyyy-MM-dd") : String(p.date), hm = mel_min_(p.heure);
  if (!cmd_iso_(date)) throw new Error("Date de la mélangeuse illisible.");
  if (date > auj || date < mel_isoPlus_(auj, -31)) throw new Error("Une mélangeuse déjà faite : aujourd'hui, ou dans les 31 derniers jours.");
  if (hm === null || hm >= 1440) throw new Error("À quelle heure a-t-elle été distribuée ?");
  if (date === auj && hm > mel_min_(Utilities.formatDate(m, tz, "HH:mm")) + 15) throw new Error("Cette heure n'est pas encore passée.");
  if (!cmd_vide_(p.auge) && ["vide", "un_peu", "beaucoup"].indexOf(p.auge) < 0) throw new Error("Auge : vide, un peu ou beaucoup.");
  var l = cmd_lignesRecues_(p.lignes), total = cmd_total_(l), h = mel_hhmm_(hm);
  if (total > CMD_DECLAREE_MAX_KG) throw new Error("Trop lourd : " + Math.round(total) + " kg. Vérifie les poids.");
  if (!cmd_vide_(p.total) && Math.abs(mel_nombre_(p.total, 0, 100000, "Total") - total) > 1) throw new Error("Le total ne va pas : " + p.total + " kg annoncés, " + total + " kg en additionnant les aliments. Rien n'est enregistré.");
  /* part de la prépa : celle dite, sinon celle de la commande de Kevin */
  var cmd = null;
  if (!cmd_vide_(p.commande)) mel_lignes_(CMD_ONGLET, 1000).forEach(function (o) { if (String(o.id) === String(p.commande) && String(o.type) === "commande") cmd = o; });
  var pk = !cmd_vide_(p.prepaKg) ? mel_nombre_(p.prepaKg, 0, 20000, "Part de la prépa (kg)") : cmd ? Number(cmd.prepa_kg) || 0 : 0;
  if (pk > total) throw new Error("La part de la prépa est plus grande que la mélangeuse.");
  var ent = ongletApi_(MEL_CONSO, MEL_ENT_CONSO).getRange(1, 1, 1, MEL_ENT_CONSO.length).getValues()[0];
  if (ent.join("|") !== MEL_ENT_CONSO.join("|")) throw new Error("Onglet Consommations_jour : en-têtes inattendus, rien n'est écrit.");
  /* numéro de la mélangeuse du jour ; vaches */
  var n = 1; mel_lignes_(MEL_CHARG, 1500).forEach(function (o) { if (String(o.type) === "fin" && /^VL/.test(String(o.tournee)) && mel_dateStr_(o.date, tz) === date) n++; });
  var tournee = n > 1 ? "VL" + n : "VL", f = mel_lireFeuille_(), anim = { VL_BREHAND: mel_vlVaches_(f, date).v || "" }, pr = null;
  if (pk > 0) { pr = mel_vlPrepa_(f, tz, date, f.ration100 || []); anim.PREPA = pr.vaches || ""; }
  /* une ligne par aliment, en une écriture ; après une coupure, seules celles qui manquent */
  cmd_ajouterBloc_(MEL_CHARG, MEL_ENT_CHARG, l.map(function (x, i) {
    return { horodatage: m, date: "'" + date, heure: "'" + h, type: "aliment", id_chargement: id + "#" + (i + 1), tournee: tournee, chauffeur: u.prenom, ordre: i + 1,
      code_ferme: x.code, aliment: x.aliment, saisi_kg: x.kg, pese_net_kg: x.kg, hors_tolerance: "non", corrige: "non", raison_sans_photo: "déclarée après coup", ration: "déclarée", origine: "déclarée" };
  }).filter(function (o) { return !mel_existe_(MEL_CHARG, o.id_chargement); }));
  mod_melangeuse_fin_(u, { id: id, tournee: tournee, date: date, lignes: l.map(function (x) { return { code: x.code, aliment: x.aliment, net: x.kg, ms: x.ms }; }), repartition: { VL_BREHAND: 1 }, animauxLots: anim, jours: 1,
    joursLots: pr ? { PREPA: pr.jours } : {}, autreLot: pr ? { code: "PREPA", kg: pk } : null, fin: h, debutDistribution: h, ration: "déclarée", origine: "déclarée", augeAvant: p.auge, augeChauffe: p.chauffe, commande: cmd ? String(p.commande) : "" });
  return cmd_reponse_(u, p, false);
}

/* ---------- pluie : baisse d'un maïs, aujourd'hui seulement ---------- */
/* {CODE ou clé: {baisse, par, heure}} : la dernière ligne du jour gagne ; 0 = revenu à l'analyse. Hier : ignoré. */
function cmd_pluieJour_(tz, auj) {
  var o = {};
  mel_lignes_(CMD_PLUIE, 100).forEach(function (r) {
    if (mel_dateStr_(r.date, tz) !== auj) return;
    var c = String(r.code_ferme || "").toUpperCase() || mel_norm_(r.aliment), b = Number(r.baisse_points) || 0;
    if (b > 0) o[c] = { baisse: b, par: String(r.prenom || ""), heure: mel_heureStr_(r.heure, tz) }; else delete o[c];
  });
  return o;
}
function mod_melangeuse_pluie_(u, p) {
  if (!mel_estKevin_(u)) throw new Error("Seul Kevin baisse la matière sèche.");
  cmd_modeOk_();
  var b = mel_num_(cmd_vide_(p.baisse) ? "x" : p.baisse), tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m), code = String(p.code || p.cle || "").trim(), a = null;
  if ([0, 0.5, 1, 2].indexOf(b) < 0) throw new Error("Baisse : 0,5, 1 ou 2 points (0 pour revenir à l'analyse).");
  var base = mel_appliquerRemplacements_((mel_lireFeuille_().ration100 || []).filter(function (x) { return x.kgBrut > 0.001; }));
  base.forEach(function (x) { if (code && (mel_cleAliment_(x) === code.toUpperCase() || mel_cleAliment_(x) === mel_norm_(code))) a = x; });
  if (!a) throw new Error("Cet aliment n'est pas dans la ration des vaches.");
  if (!cmd_estMais_(a.aliment)) throw new Error("La baisse « pluie » est seulement pour les maïs.");
  var date = Utilities.formatDate(quand, tz, "yyyy-MM-dd"), avant = cmd_pluieJour_(tz, date)[mel_cleAliment_(a)];
  if ((avant ? avant.baisse : 0) === b) return cmd_reponse_(u, p, true);
  mel_ajouter_(CMD_PLUIE, CMD_ENT_PLUIE, { horodatage: m, date: "'" + date, heure: "'" + Utilities.formatDate(quand, tz, "HH:mm"), prenom: u.prenom, code_ferme: a.code || "", aliment: a.aliment, baisse_points: b, ms_avant_pct: a.ms });
  mel_journal_(u, "pluie", a.aliment + " : " + (b ? "−" + String(b).replace(".", ",") + " points aujourd'hui" : "retour à l'analyse"));
  return cmd_reponse_(u, p, false);
}
/* La ration de base avec la baisse du jour : mêmes kg de matière sèche, kilos bruts recalculés. */
function cmd_pluieAppliquer_(base, tz, auj, avert) {
  var B = cmd_pluieJour_(tz, auj), liste = [], v = function (x) { return String(x).replace(".", ","); };
  if (!Object.keys(B).length) return { base: base, liste: liste };
  return { liste: liste, base: base.map(function (a) {
    var x = B[mel_cleAliment_(a)], kgMS = a.kgMS > 0 ? a.kgMS : a.kgBrut * (a.ms || 0) / 100, ms = x ? Math.round((a.ms - x.baisse) * 10) / 10 : 0;
    if (!(ms >= 5) || !(kgMS > 0)) return a;
    var b = {}; for (var k in a) b[k] = a[k];
    b.ms = ms; b.kgMS = kgMS; b.kgBrut = kgMS / (ms / 100);
    liste.push({ cle: mel_cleAliment_(a), code: a.code || "", aliment: a.aliment, baisse: x.baisse, ms: ms, msNormale: a.ms, par: x.par, heure: x.heure });
    avert.push("Pluie : " + a.aliment + " compté à " + v(ms) + " % aujourd'hui (au lieu de " + v(a.ms) + " %). Demain, retour à " + v(a.ms) + " %.");
    return b;
  }) };
}

/* ---------- heures données par Kevin (melangeuse.vljour) ---------- */
/* « Distribution d'hier à … » : l'heure de la 1re distribution du dernier jour distribué est remplacée (les suivantes ne passent pas avant). */
function cmd_hier_(distribs, P, auj, avert) {
  var h = mel_min_(P.debut_veille); if (h === null) return;
  var der = ""; distribs.forEach(function (x) { if (x.date < auj && x.date > der) der = x.date; });
  if (!der) { avert.push("L'heure d'hier est notée, mais aucune mélangeuse d'hier n'est enregistrée : déclare-la."); return; }
  var t = Date.parse(der + "T" + mel_hhmm_(h) + ":00"), n = 0;
  distribs.forEach(function (x) { if (x.date !== der) return; if (n++ === 0 || x.t < t) { x.t = t; x.heure = mel_hhmm_(h); } });
  distribs.sort(function (a, b) { return a.t - b.t; });
}
/* « Auge vide à … » : ce qu'il restait au moment où c'est dit. Remplace les refus d'aujourd'hui notés avant ; un refus noté après gagne. */
function cmd_augeVide_(obs, P, auj) {
  var h = mel_min_(P.auge_vide), dit = Number(P.auge_vide_t); if (h === null || !(dit > 0)) return obs;
  var vide = Date.parse(auj + "T" + mel_hhmm_(h) + ":00"); if (vide - dit > 16 * 36e5) vide -= 864e5;   // dit à 6 h « vide à 23 h » : c'était hier soir
  var t = Math.min(vide, dit), o = { date: auj, heure: mel_hhmm_(h), t: t, resteMin: Math.max(0, Math.round((vide - dit) / 6e4)), jetes: false, donnee: true };
  var out = obs.filter(function (x) { return !(x.date === auj && x.t >= t && x.t <= dit); }); out.push(o);
  return out.sort(function (a, b) { return a.t - b.t; });
}

/* ---------- ce que le plan rend en plus ---------- */
function cmd_rendre_(vl, o) {
  var P = o.P, der = "", s1 = (o.semaine || [])[1] || {}, dit = function (x) { return mel_min_(x) !== null; };
  o.distribs.forEach(function (x) { if (x.date < o.auj && x.date > der) der = x.date; });
  var hier = o.distribs.filter(function (x) { return x.date === der; });
  vl.reperes = {
    hier: der ? { date: der, heure: hier[0].heure, kg: Math.round(hier.reduce(function (a, x) { return a + x.kg; }, 0)), nb: hier.length, donnee: dit(P.debut_veille) } : null,
    augeVide: { heure: dit(P.auge_vide) ? mel_hhmm_(mel_min_(P.auge_vide)) : vl.stock.jusqua, joursPlus: dit(P.auge_vide) ? 0 : vl.stock.joursPlus, donnee: dit(P.auge_vide) },
    aujourdhui: { heure: vl.heures.mel1, donnee: dit(P.heure_mel1 === undefined ? P.demain_dit_hier : P.heure_mel1) },
    demain: { heure: s1.heure || "", nb: s1.nb || 0, donnee: dit(P.demain) },
    nb: { valeur: vl.nb, choisi: vl.nbChoisi, portee: vl.nbChoisi ? P.nb_portee || "jour" : Number(P.nb_toujours) > 0 && P.nb_melangeuses === undefined ? "toujours" : "", toujours: Number(P.nb_toujours) || null }
  };
  if (o.pluie.length) vl.pluie = o.pluie;
  if (!o.K) return;
  var c = o.KS.cmd, l = Object.keys(o.K.parDate).sort().map(function (d) {
    var x = o.K.parDate[d];
    return { id: x.id, date: x.date, heure: x.heure, par: x.par, depart: x.depart, lignes: x.lignes, total: x.total, prepaKg: x.prepaKg, equilibre: x.equilibre, tournee: x === c ? o.KS.tournee || "" : "", attend: x === c && o.K.enCours };
  });
  vl.commande = l.filter(function (x) { return x.date === o.auj; })[0] || null;
  vl.commandes = l;
}
