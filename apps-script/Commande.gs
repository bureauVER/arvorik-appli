/* =====================================================================
   v0.6.7 – L'ÉCRAN « MÉLANGEUSE » DE KEVIN, CÔTÉ SERVEUR (aucun prix, aucune donnée de la ferme dans ce fichier).
   Contrat complet pour l'écran : docs/commande.md.
   Actions (socle : « melangeuse.<action> ») :
     commander → la mélangeuse voulue par Kevin, gardée ici ; elle devient la prochaine mélangeuse VL pas encore faite
     commander_jour → v0.7.3 : 1 à 3 mélangeuses d'un même jour, numérotées, posées en une écriture (tout ou rien)
   v0.7.3 : pour un jour et un numéro, la dernière ligne gagne ; annulée = ce rang n'a plus de commande. Ligne d'avant (sans
   numéro) : la dernière du jour seule compte, au rang qui suit les commandes d'avant déjà faites.
     declarer  → une mélangeuse FINIE faite hors appli (vaches, prémix ou Plémy) : une ligne par aliment, la ligne « fin »
                 (origine « déclarée ») et Consommations_jour ; une date passée : Kevin seul
     pluie     → baisse de matière sèche d'un maïs, AUJOURD'HUI seulement (jamais dans MS_fourrages). Avec la ration de
                 l'appli : écrite comme correction du jour (aliments.ms), pas dans MS_pluie
   Onglets écrits : Commandes_melangeuse, MS_pluie (neufs) ; Chargements et Consommations_jour pour « declarer ».
   On ajoute des lignes, on n'en change ni n'en efface aucune. Le calcul est fait par le téléphone (calculs/ration_depart.js) :
   ici on vérifie le total, les aliments et le plafond.
   Branché dans Melangeuse.gs (mel_vlCalculSemaine_) par « typeof cmd_… » : sans ce fichier, tout marche comme avant.
   ===================================================================== */
var CMD_ONGLET = "Commandes_melangeuse", CMD_PLUIE = "MS_pluie";
/* type : « commande », « annulée » (même id que la commande) ou « faite » (id_chargement = la mélangeuse qui l'a chargée) */
var CMD_ENT = ["horodatage", "date", "heure", "prenom", "id", "type", "depart", "lignes_json", "total_kg", "prepa_kg", "equilibre", "resume", "id_chargement",
  "nord_kg", "sud_kg", "demande_json", "numero"];   // toujours à la fin
var CMD_ENT_PLUIE = ["horodatage", "date", "heure", "prenom", "code_ferme", "aliment", "baisse_points", "ms_avant_pct"];
/* les lots qu'on peut déclarer, hors vaches : leur tournée et les codes servis */
var CMD_LOTS = { PREMIX: { tournee: "PREMIX", codes: ["GEN_HANGAR", "BOX2", "BOX3", "TAR_MAGUELO"] }, GEN_PLEMY: { tournee: "PLEMY", codes: ["GEN_PLEMY"] } };
var CMD_JOURS_MAX = 7;
var CMD_PAR_JOUR_MAX = 3;            // v0.7.3 : commandes numérotées par jour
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
/* Lignes reçues → [{cle, code, aliment, kg, ms, lot?}] : tout est vérifié avant la première écriture.
   o (mélangeuse déclarée) : {codes: lots permis sur une ligne, date : la MS de ce jour-là quand la ligne n'en a pas}. */
function cmd_lignesRecues_(lignes, o) {
  o = o || {};
  if (Object.prototype.toString.call(lignes) !== "[object Array]" || !lignes.length) throw new Error("Aucun aliment.");
  if (lignes.length > 30) throw new Error("Trop d'aliments (30 au plus).");
  var connu = cmd_connus_(), vus = Object.create(null), out = [];
  lignes.forEach(function (l) {
    l = l || {};
    var nom = String(l.aliment || l.nom || l.cle || l.code || "?").slice(0, 80), a = connu(l) || cmd_fiche_(l.code);
    if (!a) throw new Error("Aliment inconnu : " + nom + ".");
    var kg = Math.round(mel_nombre_(l.kg, 0, 20000, a.aliment + " (kg)") * 10) / 10;
    var lot = o.codes && !cmd_vide_(l.lot) ? String(l.lot) : "";   // la paille d'un prémix : une ligne par lot
    if (lot && o.codes.indexOf(lot) < 0) throw new Error("Lot inconnu : " + lot.slice(0, 30) + ".");
    if (vus[a.cle + "|" + lot]) throw new Error("Aliment donné deux fois : " + a.aliment + ".");
    vus[a.cle + "|" + lot] = true;
    var ms = !cmd_vide_(l.ms) ? mel_nombre_(l.ms, 5, 100, a.aliment + " (matière sèche, %)") : cmd_msDu_(a, o.date);
    if (kg > 0) { var x = { cle: a.cle, code: a.code, aliment: a.aliment, kg: kg, ms: ms }; if (lot) x.lot = lot; out.push(x); }
  });
  if (!out.length) throw new Error("Aucun aliment avec un poids.");
  return out;
}
/* un aliment des recettes de lots (minéral…) n'est pas toujours dans la feuille : sa fiche suffit */
function cmd_fiche_(code) {
  if (typeof aliments_fiche_ !== "function" || cmd_vide_(code)) return null;
  try {
    var f = aliments_fiche_(code), c = String(code).trim().toUpperCase();
    return f && f.nom ? { code: c, aliment: String(f.nom), ms: Number(f.msDefaut) || "", cle: c } : null;
  } catch (e) { return null; }
}
/* date : un jour passé → la MS de ce jour-là ; sinon (ou inconnue) la MS d'aujourd'hui */
function cmd_msDu_(a, date) {
  if (date && a.code && typeof aliments_ms_ === "function") {
    try { var r = aliments_ms_(a.code, date); if (r && Number(r.ms) > 0) return Number(r.ms); } catch (e) {}
  }
  return a.ms;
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
/* Tout est vérifié ici, avant la moindre écriture. p : une mélangeuse voulue → {o : la ligne à écrire (sans numéro), total, dit} */
function cmd_preparer_(u, p, tz, quand, id, date) {
  var l = cmd_lignesRecues_(p.lignes), total = cmd_total_(l), caps = mel_vlCaps_(), max = caps.capMax;
  if (total > max) throw new Error("Trop lourd : " + Math.round(total) + " kg. " + max + " kg au plus par mélangeuse.");
  var dit = mel_nombre_(p.total, 0, 100000, "Total");
  if (Math.abs(dit - total) > 1) throw new Error("Le total ne va pas : " + dit + " kg annoncés, " + total + " kg en additionnant les aliments. Rien n'est enregistré.");
  var pk = cmd_vide_(p.prepaKg) ? "" : Math.round(mel_nombre_(p.prepaKg, 0, 20000, "Part de la prépa (kg)"));
  if (pk !== "" && pk > total) throw new Error("La part de la prépa est plus grande que la mélangeuse.");
  var o = { horodatage: quand, date: "'" + date, heure: "'" + Utilities.formatDate(quand, tz, "HH:mm"), prenom: u.prenom, id: id, type: "commande" };
  /* nord et sud : la ration des vaches seulement (la part de la prépa enlevée) ; les deux ou aucun */
  var ns = cmd_nordSud_(p, total - (pk || 0));
  if (ns) { o.nord_kg = ns.nord; o.sud_kg = ns.sud; }
  var texte = function (x, n) { var s = cmd_vide_(x) ? "" : typeof x === "string" ? x : JSON.stringify(x); return s.length > n ? "" : s; };   // trop long : pas gardé (jamais coupé au milieu)
  o.depart = texte(p.depart, 1000); o.equilibre = texte(p.equilibre, 3000);
  o.lignes_json = JSON.stringify(l); o.total_kg = total; o.prepa_kg = pk;
  o.demande_json = texte(p.demande, 2000);
  o.resume = l.map(function (x) { return x.aliment + " " + x.kg; }).join(" · ").slice(0, 500);
  return { o: o, total: total, dit: total > caps.cap ? cmd_auDessus_(total, caps) : "" };
}
function cmd_dateVoulue_(p, jourG) {
  var date = cmd_vide_(p.date) ? jourG : String(p.date);
  if (!cmd_iso_(date)) throw new Error("Date de la mélangeuse illisible.");
  if (date < jourG || date > mel_isoPlus_(jourG, 7)) throw new Error("La mélangeuse se prépare pour aujourd'hui, ou pour les 7 jours qui viennent.");
  return date;
}
function cmd_numero_(v) {
  var n = Number(v);
  if (!(n >= 1 && n <= CMD_PAR_JOUR_MAX) || n !== Math.floor(n)) throw new Error("Numéro de mélangeuse : de 1 à " + CMD_PAR_JOUR_MAX + ".");
  return n;
}
/* Appel d'avant, sans numéro : la prochaine mélangeuse à faire ce jour-là (pas celle qu'on est en train de charger). */
function cmd_rangSuivant_(tz, date) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), K = cmd_jour_(tz, auj), L = (K && K.listes[date]) || [];
  var libre = L.filter(function (c) { return !(date === auj && K.charge[c.id]); });
  if (libre.length) return libre[0].numero;
  var n = 0;
  L.forEach(function (c) { n = Math.max(n, c.numero); });
  if (K && K.faites[date]) Object.keys(K.faites[date]).forEach(function (k) { n = Math.max(n, Number(k)); });
  if (date === auj) n = Math.max(n, cmd_chargements_(tz, auj).length);
  return n + 1;
}
/* Les numéros d'aujourd'hui déjà chargés ou en cours de chargement (connus du serveur), et ce qu'ils portent de la prépa.
   → {pris: {n: "cours"|"faite"}, libres: [numéros des commandes pas commencées], prepa: kg, K} */
function cmd_pris_(tz, auj) {
  var K = cmd_jour_(tz, auj), R = { K: K, pris: {}, libres: [], prepa: 0 };
  if (K && (K.listes[auj] || K.faites[auj])) {
    for (var n in K.pris) R.pris[n] = K.pris[n];
    for (var m in K.prise) if (R.pris[m]) R.prepa += K.prise[m];
    (K.listes[auj] || []).forEach(function (c) { if (!R.pris[c.numero]) R.libres.push(c.numero); });
  } else cmd_chargements_(tz, auj).forEach(function (x) {   // aucune commande aujourd'hui : les chargements sans commande
    var arretee = !x.fini && x.dernier !== null && mel_min_(Utilities.formatDate(new Date(), tz, "HH:mm")) - x.dernier >= CMD_OUBLI_MIN;
    if (x.debut === null || (x.fini && !(x.kg >= 1)) || (arretee && x.sur && x.n < x.sur)) return;
    var t = /^VL(\d+)$/.exec(x.tournee); R.pris[t ? Number(t[1]) : 1] = x.fini || arretee ? "faite" : "cours";
  });
  R.libres.sort(function (a, b) { return a - b; });
  return R;
}
function cmd_etatDit_(x) { return x === "cours" ? " est en cours de chargement" : " est déjà faite"; }
/* La part de la prépa déjà sur une mélangeuse chargée n'est pas reprise sur la suivante (nord / sud : ils ne tombent plus juste, ôtés). */
function cmd_prepaDeja_(o, E, auj) {
  var pk = Number(o.prepa_kg) || 0;
  if (!(pk > 0) || !(E.prepa > 0)) return "";
  var besoin = 0; try { besoin = Number(prepa_pourPlan_(auj).kg) || 0; } catch (e) {}
  if (E.prepa + pk <= besoin + 1) return "";
  o.prepa_kg = Math.max(0, Math.min(pk, Math.round(besoin - E.prepa))); o.nord_kg = ""; o.sud_kg = "";
  return " La prépa (box 2 et 3) est déjà prise en partie ou en entier : la VL " + o.numero + " en garde " + o.prepa_kg + " kg.";
}
/* UN NUMÉRO = UNE MÉLANGEUSE : refaire une mélangeuse en cours ou faite vaut pour la prochaine pas commencée, sinon la suivante. */
function cmd_deplacer_(o, E, auj) {
  var n = o.numero, cible = E.libres[0];
  if (!cible) { cible = 1; Object.keys(E.pris).forEach(function (k) { cible = Math.max(cible, Number(k) + 1); }); }
  if (cible > CMD_PAR_JOUR_MAX) { o.numero = 0; return "La VL " + n + cmd_etatDit_(E.pris[n]) + ", et il y a déjà " + CMD_PAR_JOUR_MAX + " mélangeuses : rien n'est changé."; }
  o.numero = cible;
  return "La VL " + n + cmd_etatDit_(E.pris[n]) + " : elle garde ses kilos. Tes nouveaux kilos " + (E.libres.length ? "remplacent la VL " + cible : "deviennent la VL " + cible) + "." + cmd_prepaDeja_(o, E, auj);
}
function mod_melangeuse_commander_(u, p) {
  if (!mel_estKevin_(u)) throw new Error("Seul Kevin prépare une mélangeuse.");
  cmd_modeOk_();
  var tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m), id = cmd_id_(p.id, "Commande"), annule = p.annule === true || p.annule === "true";
  var jourG = Utilities.formatDate(quand, tz, "yyyy-MM-dd"), type = annule ? "annulée" : "commande";
  if (mel_lignes_(CMD_ONGLET, 1000).some(function (o) { return String(o.id) === id && String(o.type) === type; })) return cmd_reponse_(u, p, true);
  if (annule) {
    mel_ajouter_(CMD_ONGLET, CMD_ENT, { horodatage: quand, date: "'" + jourG, heure: "'" + Utilities.formatDate(quand, tz, "HH:mm"), prenom: u.prenom, id: id, type: type });
    mel_journal_(u, "mélangeuse annulée", id);
    return cmd_reponse_(u, p, false);
  }
  var date = cmd_dateVoulue_(p, jourG), P = cmd_preparer_(u, p, tz, quand, id, date);
  P.o.numero = cmd_vide_(p.numero) ? cmd_rangSuivant_(tz, date) : cmd_numero_(p.numero);
  var auj = Utilities.formatDate(m, tz, "yyyy-MM-dd"), dit = "";
  if (date === auj) {
    var E = cmd_pris_(tz, auj);
    if (!cmd_vide_(p.numero) && E.pris[P.o.numero]) dit = cmd_deplacer_(P.o, E, auj);
    else if (cmd_vide_(p.numero) && Object.keys(E.pris).some(function (k) { return E.pris[k] === "cours"; })) dit = cmd_prepaDeja_(P.o, E, auj).trim();
  }
  if (dit) P.dit = (P.dit ? P.dit + " " : "") + dit;
  if (P.o.numero) mel_ajouter_(CMD_ONGLET, CMD_ENT, P.o);
  mel_journal_(u, P.o.numero ? "mélangeuse préparée" : "mélangeuse pas posée", Math.round(P.total) + " kg" + (date === jourG ? "" : " pour le " + date) + (P.dit ? ", au-dessus de " + mel_vlCaps_().cap + " kg" : "") + " (" + id + ")");
  var r = cmd_reponse_(u, p, false);
  if (P.dit) r.dit = P.dit;
  return r;
}
/* {date, mels: [{id, numero, lignes, total, prepaKg, nordKg, sudKg, depart, equilibre, demande}]} : tout est vérifié, puis une
   seule écriture. Renvoi avec les mêmes id : rien en double. */
function mod_melangeuse_commander_jour_(u, p) {
  if (!mel_estKevin_(u)) throw new Error("Seul Kevin prépare une mélangeuse.");
  cmd_modeOk_();
  var tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m), jourG = Utilities.formatDate(quand, tz, "yyyy-MM-dd");
  var mels = p.mels;
  if (Object.prototype.toString.call(mels) !== "[object Array]" || !mels.length) throw new Error("Aucune mélangeuse.");
  if (mels.length > CMD_PAR_JOUR_MAX) throw new Error(CMD_PAR_JOUR_MAX + " mélangeuses au plus par jour.");
  var deja = Object.create(null), vus = Object.create(null), rangs = Object.create(null);
  mel_lignes_(CMD_ONGLET, 1000).forEach(function (o) { if (String(o.type) === "commande") deja[String(o.id)] = true; });
  var ids = mels.map(function (x) {
    var id = cmd_id_(x && x.id, "Commande"), n = cmd_numero_(x.numero);
    if (vus[id] || rangs[n]) throw new Error("Deux mélangeuses avec le même numéro : recommence.");
    vus[id] = rangs[n] = true;
    return { id: id, numero: n, x: x };
  });
  var neuves = ids.filter(function (y) { return !deja[y.id]; });
  if (!neuves.length) return cmd_reponse_(u, p, true);
  var date = cmd_dateVoulue_(p, jourG), dits = [];
  var lignes = neuves.map(function (y) {
    var P;
    try { P = cmd_preparer_(u, y.x, tz, quand, y.id, date); }
    catch (e) { throw new Error("Mélangeuse " + y.numero + " : " + String(e.message || e)); }
    P.o.numero = y.numero;
    if (P.dit) dits.push("Mélangeuse " + y.numero + " : " + P.dit);
    return P.o;
  });
  /* un numéro en cours ou déjà fait : envoyé avec d'autres, il est laissé tel quel ; seul, il vaut pour la suivante */
  var auj = Utilities.formatDate(m, tz, "yyyy-MM-dd");
  if (date === auj) {
    var E = cmd_pris_(tz, auj);
    lignes = lignes.filter(function (o) {
      if (!E.pris[o.numero]) return true;
      if (mels.length === 1) { dits.push(cmd_deplacer_(o, E, auj)); return o.numero > 0; }
      dits.push("La VL " + o.numero + cmd_etatDit_(E.pris[o.numero]) + " : elle garde ses kilos. Tes nouveaux kilos pour elle ne sont pas pris.");
      return false;
    });
  }
  cmd_ajouterBloc_(CMD_ONGLET, CMD_ENT, lignes);
  if (lignes.length) mel_journal_(u, "mélangeuses préparées", lignes.map(function (o) { return "n° " + o.numero + " : " + Math.round(o.total_kg) + " kg"; }).join(", ") + (date === jourG ? "" : " pour le " + date));
  var r = cmd_reponse_(u, p, false);
  if (dits.length) r.dit = dits.join(" ");
  return r;
}
function cmd_auDessus_(total, caps) { return "La mélangeuse préparée par Kevin fait " + Math.round(total) + " kg : plus que les " + caps.cap + " kg habituels (" + caps.capMax + " kg au plus)."; }
/* nordKg + sudKg = part des vaches, à 1 kg près → {nord, sud}, ou null si rien n'est donné */
function cmd_nordSud_(p, attendu) {
  if (cmd_vide_(p.nordKg) && cmd_vide_(p.sudKg)) return null;
  if (cmd_vide_(p.nordKg) || cmd_vide_(p.sudKg)) throw new Error("Nord et sud : il faut les deux chiffres.");
  var n = mel_nombre_(p.nordKg, 0, 20000, "Nord (kg)"), s = mel_nombre_(p.sudKg, 0, 20000, "Sud (kg)");
  if (Math.abs(n + s - attendu) > 1.0001) throw new Error("Nord et sud font " + Math.round(n + s) + " kg, la ration des vaches " + Math.round(attendu) + " kg. Rien n'est enregistré.");
  return { nord: n, sud: s };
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
    var id = String(o.id_chargement || "").split("#")[0], x = par[id] || (par[id] = { id: id, debut: null, dernier: null, fini: false, kg: 0, n: 0, sur: 0, cmd: "", tournee: String(o.tournee) });
    if (!cmd_vide_(o.commande_id)) x.cmd = String(o.commande_id);
    var fin = String(o.type) === "fin", h = fin ? min(o.debut) : min(o.heure);
    if (fin) { x.fini = true; x.kgFin = Number(o.pese_net_kg) || 0; } else { x.kg += Number(o.pese_net_kg) || 0; x.sur = Math.max(x.sur, Number(o.nb_aliments) || 0); if (String(o.type) !== "annulation") x.n++; }
    if (h !== null) { x.debut = x.debut === null ? h : Math.min(x.debut, h); if (!fin) x.dernier = Math.max(x.dernier === null ? 0 : x.dernier, h); }
    if (fin && x.debut === null) x.debut = min(o.debut_distribution);
  });
  return Object.keys(par).map(function (k) { if (par[k].fini) par[k].kg = par[k].kgFin; return par[k]; });
}
/* Les commandes à charger, d'aujourd'hui et des jours qui viennent, numérotées. Faite = reliée à une mélangeuse VL finie (son
   numéro de commande, dans « faite » ou dans les pesées), avec au moins la moitié de ses kilos ; une mélangeuse VL finie sans
   numéro fait UNE commande : la première, par rang, posée avant qu'elle commence. Une mélangeuse ne fait que SA commande.
   → null, ou {listes: {date: [commandes à faire, par numéro]}, parDate: {date: la première à faire (pas celle qu'on charge)},
      faites: {date: {numéro: true}}, charge: {id: true} (en cours de chargement), avant: null | mélangeuse en cours qui n'est
      aucune des commandes à faire, enCours: la première attend la fin d'une autre mélangeuse} */
function cmd_jour_(tz, auj) {
  var l = mel_lignesDepuis_(CMD_ONGLET, mel_isoPlus_(auj, -7), tz); if (!l.length) return null;   // une commande est posée 7 jours avant au plus
  var annulees = Object.create(null), faites = Object.create(null), liees = Object.create(null), connues = Object.create(null);   // lecture stricte : ces numéros viennent des téléphones
  l.forEach(function (o) { var id = String(o.id), t = String(o.type); if (t === "commande") connues[id] = o; if (t === "annulée") annulees[id] = true; if (t === "faite") { faites[id] = true; liees[String(o.id_chargement)] = id; } });
  var commandes = l.filter(function (o) { return String(o.type) === "commande" && mel_dateStr_(o.date, tz) >= auj; });
  var avant = {}, avantFaites = {};   // lignes d'avant (sans numéro) : la dernière du jour, au rang qui suit celles déjà faites
  commandes.forEach(function (o) {
    if (!cmd_vide_(o.numero)) return;
    var d = mel_dateStr_(o.date, tz), der = avant[d];
    if (der && faites[String(der.id)] && String(der.id) !== String(o.id)) (avantFaites[d] = avantFaites[d] || {})[String(der.id)] = true;
    avant[d] = o;
  });
  var rangs = {}, numDe = Object.create(null);   // numDe : le numéro de CHAQUE version (id) d'une commande
  commandes.forEach(function (o) {
    var d = mel_dateStr_(o.date, tz), n = Number(o.numero);
    if (cmd_vide_(o.numero)) {
      var faitesAvant = Object.keys(avantFaites[d] || {}).filter(function (id) { return id !== String(avant[d].id); }), k = faitesAvant.indexOf(String(o.id));
      n = 1 + (k >= 0 ? k : faitesAvant.length); numDe[String(o.id)] = n;
      if (avant[d] !== o) return;
    }
    if (n >= 1) { (rangs[d] = rangs[d] || {})[n] = o; numDe[String(o.id)] = n; }
  });
  /* UN NUMÉRO = UNE MÉLANGEUSE : une mélangeuse chargée reliée à n'importe quelle version du n° N fait le n° N */
  var rangFait = {}, prise = {}, anciens = {}, pris = {};
  l.forEach(function (o) {
    var id = String(o.id), c = connues[id];
    if (String(o.type) === "faite" && c && numDe[id]) { var d = mel_dateStr_(c.date, tz); (rangFait[d] = rangFait[d] || {})[numDe[id]] = id; }
  });
  var partDe = function (n, id) { if (connues[id]) prise[n] = Number(connues[id].prepa_kg) || 0; };
  Object.keys(rangFait[auj] || {}).forEach(function (n) { partDe(n, rangFait[auj][n]); });
  var commandeDe = function (o, d, n) {
    var lg = cmd_lire_(o.lignes_json, []), h = mel_heureStr_(o.heure, tz);
    if (!Array.isArray(lg) || !lg.length) return null;
    var c = { id: String(o.id), numero: n, numerote: !cmd_vide_(o.numero), date: d, heure: h, par: String(o.prenom || ""), depart: cmd_lire_(o.depart, null), lignes: lg, total: Number(o.total_kg) || 0,
      prepaKg: cmd_vide_(o.prepa_kg) ? null : Number(o.prepa_kg), equilibre: cmd_lire_(o.equilibre, null),
      des: o.horodatage instanceof Date && Utilities.formatDate(o.horodatage, tz, "yyyy-MM-dd") < d ? 0 : mel_min_(h) || 0 };
    if (!cmd_vide_(o.nord_kg) && !cmd_vide_(o.sud_kg)) { c.nordKg = Number(o.nord_kg); c.sudKg = Number(o.sud_kg); }
    if (!cmd_vide_(o.demande_json)) c.demande = cmd_lire_(o.demande_json, null);
    return c;
  };
  var listes = {}, fait = {};
  Object.keys(rangs).forEach(function (d) {
    Object.keys(rangs[d]).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
      var o = rangs[d][n], id = String(o.id), lie = (rangFait[d] || {})[n];
      if (lie && lie !== id && !cmd_vide_(o.numero)) {   // chargée avec une version d'avant : le n° est fait
        (fait[d] = fait[d] || {})[n] = true; if (d === auj && !annulees[id]) anciens[n] = "faite"; return;
      }
      if (annulees[id]) return;
      if (faites[id]) { (fait[d] = fait[d] || {})[n] = true; return; }
      var c = commandeDe(o, d, n);
      if (!c) return;
      (listes[d] = listes[d] || []).push(c);
    });
  });
  var charge = Object.create(null), horsListe = null, duJour = (listes[auj] || []).slice(), now = mel_min_(Utilities.formatDate(new Date(), tz, "HH:mm"));
  if (duJour.length || fait[auj]) cmd_chargements_(tz, auj).filter(function (x) { return x.debut !== null; }).sort(function (a, b) { return a.debut - b.debut; }).forEach(function (x) {
    var arretee = !x.fini && x.dernier !== null && now - x.dernier >= CMD_OUBLI_MIN, finie = x.fini || arretee;
    if (arretee && x.sur && x.n < x.sur) return;   // arrêtée avec des aliments qui manquent : pas faite
    var lien = liees[x.id] || x.cmd; if (lien && (!connues[lien] || mel_dateStr_(connues[lien].date, tz) !== auj)) lien = "";   // numéro qui n'existe pas, ou d'un autre jour : comme pas reliée
    var i = -1, rang = lien ? numDe[lien] : 0, nomme = /^VL(\d+)$/.exec(x.tournee), nT = rang || (nomme ? Number(nomme[1]) : 1);
    duJour.some(function (c, k) {
      var ok = lien ? c.id === lien || (c.numerote && c.numero === rang) : x.debut >= c.des && (finie ? cmd_assez_(x.kg, c.total) : !charge[c.id]);
      if (ok) i = k; return ok;
    });
    var avantChangement = i >= 0 && !!lien && duJour[i].id !== lien;   // refaite depuis : la mélangeuse chargée est l'ancienne
    if (finie) {
      if (i < 0) { if (!lien && x.kg >= 1) pris[nT] = "faite"; return; }
      if (!cmd_assez_(x.kg, avantChangement ? connues[lien].total_kg : duJour[i].total)) return;   // fin vide ou presque : la commande reste à charger
      var num = duJour[i].numero;
      (fait[auj] = fait[auj] || {})[num] = true; partDe(num, lien || duJour[i].id); if (avantChangement) anciens[num] = "faite"; duJour.splice(i, 1);
    } else if (i >= 0) {
      if (avantChangement) { var v = commandeDe(connues[lien], auj, duJour[i].numero); if (v) { anciens[v.numero] = "cours"; duJour[i] = v; } }
      charge[duJour[i].id] = true; partDe(duJour[i].numero, duJour[i].id);
    }
    else if (!faites[lien]) {
      pris[nT] = "cours"; if (lien) partDe(nT, lien);
      horsListe = { tournee: x.tournee };
      /* commande refaite pendant qu'on la charge : la mélangeuse en cours garde les kilos de la sienne */
      if (lien && !annulees[lien]) {
        var o = connues[lien], lg = cmd_lire_(o.lignes_json, []);
        if (Array.isArray(lg) && lg.length) { horsListe.lignes = lg; horsListe.total = Number(o.total_kg) || 0; horsListe.prepaKg = Number(o.prepa_kg) || 0; }
      }
    }
  });
  if (duJour.length) listes[auj] = duJour; else delete listes[auj];
  var parDate = {};
  Object.keys(listes).forEach(function (d) {
    var libres = listes[d].filter(function (c) { return d !== auj || !charge[c.id]; });
    parDate[d] = libres[0] || listes[d][0];
  });
  if (!Object.keys(listes).length && !fait[auj]) return null;
  var p = parDate[auj], enCours = !!p && !charge[p.id] && (!!horsListe || Object.keys(charge).length > 0);
  Object.keys(fait[auj] || {}).forEach(function (n) { pris[n] = "faite"; });
  (listes[auj] || []).forEach(function (c) { if (charge[c.id]) pris[c.numero] = "cours"; });
  return { parDate: parDate, listes: listes, faites: fait, charge: charge, avant: horsListe, enCours: enCours, pris: pris, prise: prise, anciens: anciens };
}
/* Met les commandes dans les jours du planning (kgFixes) avant de le calculer.
   → {cmd, rang (place parmi les mélangeuses qui restent aujourd'hui), prepa: [kg par place]} */
/* Les kilos des vaches aujourd'hui SANS la commande. Ce calcul est long : retenu 10 min tant que rien ne bouge (cle : ration à l'auge, appétit) ; inutile pour une mélangeuse pleine. */
function cmd_besoin_(c, j, planifier, cle) {
  if (c.total >= mel_vlCaps_().cap - 10) return 0;
  var cache = CacheService.getScriptCache(), k = ["cmdb", c.id, c.date, cle, j.deja || 0, j.forceNb || "", j.forceHeure || "", j.soir || "", Math.round(j.ajoutKg || 0), j.prepaKg || 0, (j.kgFixes || []).join("+")].join("|").slice(0, 240), v = null;
  try { v = cache.get(k); } catch (e) {}
  if (v !== null && v !== undefined && v !== "") return Number(v) || 0;
  v = planifier().jours[0].kg; try { cache.put(k, String(v), 600); } catch (e) {}
  return v;
}
/* La part de la prépa de chaque commande : celle dite ; rien de dit : la prépa du jour va sur la première. */
function cmd_partsPrepa_(L, normale) {
  var dite = L.some(function (c) { return c.prepaKg !== null; });
  return L.map(function (c, i) { return c.prepaKg !== null ? c.prepaKg : !dite && i === 0 ? Math.min(normale, Math.round(c.total)) : 0; });
}
/* → {cmd (la première à charger aujourd'hui), cmds, n, rang (place parmi les mélangeuses qui restent aujourd'hui), fixes: [kg par place], prepa: [kg par place]}
   choisi : Kevin a demandé lui-même un nombre de mélangeuses ou des heures (page « Avant ») ; sinon, un jour avec des commandes,
   l'appli n'ajoute pas de mélangeuse d'elle-même : elle dit s'il manque des kilos. */
function cmd_poser_(K, jours, planifier, prepa, base, avert, cle, choisi) {
  var out = { cmd: null, cmds: [], n: 0, rang: 0, fixes: [], prepa: [], jours: [] }, dites = {}, fini = false;
  var somme = function (l) { return l.reduce(function (a, x) { return a + (Number(x) || 0); }, 0); };
  jours.forEach(function (j, d) {
    var L = K.listes[j.date] || [], normale = j.prepaKg || 0, deja = j.deja || 0, T = L.map(function (c) { return Math.round(c.total); });
    if (d > 0) {
      if (!L.length) return;
      j.kgFixes = T; j.prepaKg = somme(cmd_partsPrepa_(L, normale)); j.forceNb = Math.max(L.length, j.forceNb || 0); j.trouOk = true; out.jours.push(j); return;
    }
    if (!L.length) {   // tout ce que Kevin a commandé pour aujourd'hui est fait
      var nb = deja + (K.avant ? 1 : 0);
      if (!K.faites[j.date] || choisi || !nb) return;
      j.forceNb = deja + 1; out.besoin = planifier().jours[0].kg; fini = true;   // ce qu'une mélangeuse de plus porterait
      j.forceNb = nb; j.trouOk = true; out.jours.push(j);
      if (normale > 0) dites.sans = normale;
      return;
    }
    var siennes = cmd_partsPrepa_(L, normale);
    out.cmd = L[0]; out.cmds = L; out.n = L.length;
    if (K.avant) {   // une mélangeuse en cours qui n'est pas dans les commandes : elle garde ses kilos, les commandes viennent après
      var p0 = planifier().jours[0], connue = !!K.avant.lignes;
      var premier = connue ? Math.round(K.avant.total) : p0.mels[0] || 0, pp = connue ? K.avant.prepaKg : p0.prepaKg || 0;
      out.besoin = p0.kg; if (pp > 0) siennes = siennes.map(function (s, i) { return L[i].prepaKg === null ? 0 : s; });
      out.rang = 1; out.fixes = [premier].concat(T); out.prepa = [pp].concat(siennes);
      j.kgFixes = out.fixes.slice(); j.forceNb = deja + j.kgFixes.length; j.prepaKg = somme(out.prepa); j.trouOk = true; out.jours.push(j);
      if (pp > 0 && somme(siennes) > 0) dites.deux = true;
    } else {
      out.besoin = cmd_besoin_({ id: L.map(function (c) { return c.id; }).join("+"), date: j.date, total: somme(T) }, j, planifier, cle);
      var av = j.kgFixes, reste = av ? somme(av) - somme(T) : 0;
      out.fixes = T; out.prepa = siennes; j.kgFixes = T.slice();
      if (av && av.length > L.length && reste >= 1) j.kgFixes.push(Math.min(mel_vlCaps_().cap, Math.round(reste)));   // page « Avant » : le reste des heures demandées
      if (!choisi) { j.forceNb = deja + L.length; j.trouOk = true; }
      else if (av && j.trouOk) j.forceNb = deja + j.kgFixes.length;
      else j.forceNb = Math.max(j.forceNb || 0, deja + L.length);
      if (j.kgFixes.length > 2) j.soir = null;
      var s = somme(siennes);
      j.prepaKg = s; out.jours.push(j);
      if (!s && normale > 0) dites.sans = normale;
      else if (L.some(function (c) { return c.prepaKg !== null; }) && normale > 0 && Math.abs(s - normale) > 1) dites.autre = [s, normale];   // v0.6.8 : le box a été recompté après la commande
      if (s > 0 && prepa.donneeAujourdhui) dites.deux = true;
    }
    L.forEach(function (c) { c.lignes.forEach(function (l) {   // la ration a changé de matière sèche depuis : la commande garde ses kilos, et on le dit
      base.forEach(function (b) { if (mel_cleAliment_(b) === l.cle && Number(l.ms) > 0 && Number(b.ms) > 0 && Math.abs(b.ms - l.ms) >= 0.45 && (dites.ms = dites.ms || []).indexOf(b.aliment) < 0) dites.ms.push(b.aliment); });
    }); });
  });
  /* les kilos de Kevin sont suivis même s'ils laissent l'auge vide un moment : le planning le dit, il n'ajoute rien de force. Cherché
     seulement s'il n'y a pas de semaine sans trou (ce calcul-là est plus long). */
  if (out.jours.length) { out.plan = planifier(); if (out.plan.sansSolution) { out.jours.forEach(function (j) { j.trouOk = true; if (!j.premix && !j.forceNb) j.forceNb = 2; }); out.plan = planifier(); } }
  /* ce qui ne tient pas dans la journée est dit, jamais ajouté à la mélangeuse suivante */
  var jr = (out.cmd || fini) && out.plan && out.plan.jours[0], manque = jr ? Math.round(out.besoin - jr.kg) : 0, caps = mel_vlCaps_();
  out.cmds.forEach(function (c) { if (c.total > caps.cap) avert.push(cmd_auDessus_(c.total, caps)); });
  if (manque > (fini ? 99 : 1)) avert.push("Il manque " + manque + " kg aujourd'hui : prépares-en une autre, ou une plus grosse.");
  Object.keys(K.anciens || {}).sort().forEach(function (n) {
    avert.push(K.anciens[n] === "faite" ? "VL " + n + " a été chargée avec les kilos d'avant ton changement." : "VL " + n + " est en cours avec les kilos d'avant ton changement.");
  });
  if (dites.sans) avert.push("Prépa vêlage : à donner aujourd'hui (" + dites.sans + " kg), mais la mélangeuse préparée par Kevin n'a pas de part pour elle.");
  if (dites.autre) avert.push("Prépa vêlage : la mélangeuse préparée par Kevin garde " + dites.autre[0] + " kg pour les box 2 et 3, il en faut maintenant " + dites.autre[1] + " kg. Kevin doit la refaire.");
  if (dites.deux) avert.push("Prépa vêlage : une part est déjà prévue ou donnée aujourd'hui, et la mélangeuse préparée par Kevin en a une aussi. Vérifie.");
  if (dites.ms) avert.push("Matière sèche changée depuis la mélangeuse préparée (" + dites.ms.join(", ") + ") : ses kilos n'ont pas bougé. Refais-la si besoin.");
  return out;
}

/* ---------- déclarer une mélangeuse faite hors appli ----------
   Seulement une mélangeuse FINIE : jamais un poids d'une mélangeuse en cours. */
function mod_melangeuse_declarer_(u, p) {
  var tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m), id = cmd_id_(p.id, "Mélangeuse"), auj = Utilities.formatDate(m, tz, "yyyy-MM-dd");
  if (mel_existe_(MEL_CHARG, id + "#fin")) return cmd_reponse_(u, p, true);
  var jourG = Utilities.formatDate(quand, tz, "yyyy-MM-dd"), date = cmd_vide_(p.date) ? jourG : String(p.date), hm = mel_min_(p.heure);
  if (!cmd_iso_(date)) throw new Error("Date de la mélangeuse illisible.");
  if (date > auj || date < mel_isoPlus_(auj, -31)) throw new Error("Une mélangeuse déjà faite : aujourd'hui, ou dans les 31 derniers jours.");
  if (date < jourG && !mel_estKevin_(u)) throw new Error("Seul Kevin note une mélangeuse d'un autre jour.");   // jour du geste : une saisie d'hier gardée sans réseau passe
  if (hm === null || hm >= 1440) throw new Error("À quelle heure a-t-elle été distribuée ?");
  if (date === auj && hm > mel_min_(Utilities.formatDate(m, tz, "HH:mm")) + 15) throw new Error("Cette heure n'est pas encore passée.");
  if (!cmd_vide_(p.auge) && ["vide", "un_peu", "beaucoup"].indexOf(p.auge) < 0) throw new Error("Auge : vide, un peu ou beaucoup.");
  var lot = cmd_vide_(p.lot) || p.lot === "VL_BREHAND" ? "VL" : String(p.lot), G = CMD_LOTS.hasOwnProperty(lot) ? CMD_LOTS[lot] : null;
  if (lot !== "VL" && !G) throw new Error("Lot inconnu : les vaches, le prémix ou Plémy.");
  var origine = cmd_vide_(p.origine) ? "estimé" : String(p.origine);   // rien dit (vieux téléphone) : des kilos prévus
  if (origine !== "confirmé" && origine !== "estimé") throw new Error("Kilos : confirmés ou estimés.");
  var he = cmd_vide_(p.heureEstimee) ? "" : p.heureEstimee === true || p.heureEstimee === "true" || p.heureEstimee === "oui" ? "oui" : "non";
  var l = cmd_lignesRecues_(p.lignes, { codes: G && G.codes, date: date < jourG ? date : "" }), total = cmd_total_(l), h = mel_hhmm_(hm);
  if (total > CMD_DECLAREE_MAX_KG) throw new Error("Trop lourd : " + Math.round(total) + " kg. Vérifie les poids.");
  if (!cmd_vide_(p.total) && Math.abs(mel_nombre_(p.total, 0, 100000, "Total") - total) > 1) throw new Error("Le total ne va pas : " + p.total + " kg annoncés, " + total + " kg en additionnant les aliments. Rien n'est enregistré.");
  /* une mélangeuse commencée avec ses photos garde ses pesées : on ne la finit pas ici */
  if (mel_lignes_(MEL_CHARG, 500).some(function (o) { return String(o.id_chargement).indexOf(id + "#") === 0 && String(o.origine) !== "déclarée"; }))
    throw new Error("Cette mélangeuse est en cours dans l'appli : termine-la avec ses photos.");
  var F = G ? cmd_declareLot_(lot, G, p, l, date, total) : cmd_declareVL_(u, p, tz, date, total);
  var ent = ongletApi_(MEL_CONSO, MEL_ENT_CONSO).getRange(1, 1, 1, MEL_ENT_CONSO.length).getValues()[0];
  if (ent.join("|") !== MEL_ENT_CONSO.join("|")) throw new Error("Onglet Consommations_jour : en-têtes inattendus, rien n'est écrit.");
  /* une ligne par aliment, en une écriture ; après une coupure, seules celles qui manquent */
  cmd_ajouterBloc_(MEL_CHARG, MEL_ENT_CHARG, l.map(function (x, i) {
    return { horodatage: m, date: "'" + date, heure: "'" + h, type: "aliment", id_chargement: id + "#" + (i + 1), tournee: F.tournee, chauffeur: u.prenom, ordre: i + 1,
      code_ferme: x.code, aliment: x.aliment, code_lot: x.lot || "", saisi_kg: x.kg, pese_net_kg: x.kg, hors_tolerance: "non", corrige: "non", raison_sans_photo: "déclarée après coup", ration: "déclarée", origine: "déclarée",
      origine_norme: origine, heure_estimee: he, date_saisie_reelle: "'" + jourG, ms_figee_pct: x.ms, auteur: u.prenom };
  }).filter(function (o) { return !mel_existe_(MEL_CHARG, o.id_chargement); }));
  var fin = { id: id, tournee: F.tournee, date: date, lignes: l.map(function (x) { return { code: x.code, aliment: x.aliment, net: x.kg, ms: x.ms, lot: x.lot }; }),
    repartition: F.repartition, animauxLots: F.animauxLots, jours: F.jours, joursLots: F.joursLots, autreLot: F.autreLot, fin: h, debutDistribution: h, ration: "déclarée", origine: "déclarée",
    augeAvant: p.auge, augeChauffe: p.chauffe, commande: F.commande, heureEstimee: he, _cree: p._cree, _envoi: p._envoi };   // origine_norme de la fin : la plus faible des lignes ci-dessus
  if (F.ns) { fin.nordKg = F.ns.nord; fin.sudKg = F.ns.sud; }
  mod_melangeuse_fin_(u, fin);
  return cmd_reponse_(u, p, false);
}
/* les vaches : numéro de la mélangeuse du jour, effectif, part de la prépa (celle dite, sinon celle de la commande de Kevin) */
function cmd_declareVL_(u, p, tz, date, total) {
  var cmd = null;
  if (!cmd_vide_(p.commande)) mel_lignes_(CMD_ONGLET, 1000).forEach(function (o) { if (String(o.id) === String(p.commande) && String(o.type) === "commande") cmd = o; });
  var pk = !cmd_vide_(p.prepaKg) ? mel_nombre_(p.prepaKg, 0, 20000, "Part de la prépa (kg)") : cmd ? Number(cmd.prepa_kg) || 0 : 0;
  if (pk > total) throw new Error("La part de la prépa est plus grande que la mélangeuse.");
  var ns = cmd_nordSud_(p, total - pk);
  var n = 1; mel_lignes_(MEL_CHARG, 1500).forEach(function (o) { if (String(o.type) === "fin" && /^VL/.test(String(o.tournee)) && mel_dateStr_(o.date, tz) === date) n++; });
  var f = mel_lireFeuille_(), anim = { VL_BREHAND: mel_vlVaches_(f, date).v || "" }, pr = null;
  if (pk > 0) { pr = mel_vlPrepa_(f, tz, date, f.ration100 || []); anim.PREPA = pr.vaches || ""; }
  if (cmd && Number(cmd.numero) > n) n = Number(cmd.numero);   // la 2e commande déclarée avant la 1re garde son numéro
  return { tournee: n > 1 ? "VL" + n : "VL", repartition: { VL_BREHAND: 1 }, animauxLots: anim, jours: 1, joursLots: pr ? { PREPA: pr.jours } : {},
    autreLot: pr ? { code: "PREPA", kg: pk } : null, commande: cmd ? String(p.commande) : "", ns: ns };
}
/* prémix, Plémy : la part de chaque lot, les têtes, les jours. Dits par le téléphone, sinon ceux de la commande de ce jour-là. */
function cmd_declareLot_(lot, G, p, l, date, total) {
  var sansLot = l.some(function (x) { return !x.lot; }), rep = cmd_parts_(p.repartition, G.codes), c = null;
  if (!rep && sansLot && G.codes.length === 1) { rep = {}; rep[G.codes[0]] = 1; }
  if ((!rep && sansLot) || cmd_vide_(p.jours)) c = cmd_commandeLot_(lot, date, p.commande);
  if (!rep && sansLot) rep = c && cmd_parts_(c.repartition, G.codes);
  if (!rep && sansLot) throw new Error("Comment le prémix a-t-il été partagé entre les lots ? Rien n'est enregistré.");
  var jours = !cmd_vide_(p.jours) ? mel_nombre_(p.jours, 0.25, CMD_JOURS_MAX, "Nombre de jours") : c && c.jours > 0 ? c.jours : 1;
  var joursLots = {}, anim = {}, dits = p.animauxLots || {}, jl = p.joursLots || (cmd_vide_(p.jours) && c && c.joursLots) || {};
  G.codes.forEach(function (code) {
    if (!(rep && rep[code] > 0) && !l.some(function (x) { return x.lot === code; })) return;
    if (!MEL_LOTS[code]) throw new Error("Ce lot n'est pas encore connu de la mélangeuse (" + code + ") : rien n'est enregistré.");   // fin perdrait ses kilos sans rien dire
    if (Number(jl[code]) > 0) joursLots[code] = Number(jl[code]);
    var n = Number(dits[code]) || (c && c.animauxLots && Number(c.animauxLots[code])) || 0;
    if (!n && typeof effectifs_lot_ === "function") { try { var e = effectifs_lot_(code, date); n = e ? Number(e.effectif) || 0 : 0; } catch (x) {} }
    if (n > 0) anim[code] = n;
  });
  return { tournee: G.tournee, repartition: rep || {}, animauxLots: anim, jours: jours, joursLots: joursLots, autreLot: null, commande: "", ns: null };
}
/* {CODE: part} dont la somme fait 1, ou null */
function cmd_parts_(x, codes) {
  if (!x || typeof x !== "object") return null;
  var out = {}, s = 0;
  Object.keys(x).forEach(function (k) {
    var v = Number(x[k]);
    if (codes.indexOf(k) < 0 || !(v >= 0)) throw new Error("Partage entre les lots illisible (" + String(k).slice(0, 30) + ").");
    if (v > 0) { out[k] = v; s += v; }
  });
  if (!(s > 0)) return null;
  for (var k in out) out[k] = out[k] / s;
  return out;
}
/* la commande de prémix ou de Plémy (Lots.gs) de ce jour-là, ou celle donnée par son numéro : {jours, repartition, animauxLots, joursLots} ou null */
function cmd_commandeLot_(lot, date, idCmd) {
  if (typeof lots_tournee_ !== "function" || typeof LOTS_CMD === "undefined") return null;
  try {
    var annulees = Object.create(null), o = null;
    mel_lignes_(LOTS_CMD, 500).forEach(function (r) {
      if (String(r.type) === "annulée") { annulees[String(r.id)] = true; return; }
      if (String(r.type) === "commande" && String(r.lot) === lot && (cmd_vide_(idCmd) ? mel_dateStr_(r.date, mel_tz_()) === date : String(r.id) === String(idCmd))) o = r;
    });
    if (!o || annulees[String(o.id)]) return null;
    var jours = Number(o.jours) || 0, t = lots_tournee_(lot, { id: String(o.id), date: date, heure: "", par: "", jours: jours, total: Number(o.total_kg) || 0,
      lignes: cmd_lire_(o.lignes_json, []), tournee: cmd_lire_(o.tournee_json, []), entree: cmd_lire_(o.entree_json, null) });
    return t ? { jours: jours, repartition: t.repartition, animauxLots: t.animauxLots, joursLots: t.joursLots } : { jours: jours };
  } catch (e) { return null; }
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
  var appli = cmd_rationAppli_(), lus = (mel_lireFeuille_().ration100 || []).filter(function (x) { return x.kgBrut > 0.001; });
  var base = appli ? lus : mel_appliquerRemplacements_(lus);   // ration de l'appli : les remplacements de l'ancienne feuille ne la renomment pas
  base.forEach(function (x) { if (code && (mel_cleAliment_(x) === code.toUpperCase() || mel_cleAliment_(x) === mel_norm_(code))) a = x; });
  if (!a) throw new Error("Cet aliment n'est pas dans la ration des vaches.");
  if (!cmd_estMais_(a.aliment)) throw new Error("La baisse « pluie » est seulement pour les maïs.");
  if (appli) return cmd_pluieAppli_(u, p, a, b, Utilities.formatDate(quand, tz, "yyyy-MM-dd"));
  var date = Utilities.formatDate(quand, tz, "yyyy-MM-dd"), avant = cmd_pluieJour_(tz, date)[mel_cleAliment_(a)];
  if ((avant ? avant.baisse : 0) === b) return cmd_reponse_(u, p, true);
  mel_ajouter_(CMD_PLUIE, CMD_ENT_PLUIE, { horodatage: m, date: "'" + date, heure: "'" + Utilities.formatDate(quand, tz, "HH:mm"), prenom: u.prenom, code_ferme: a.code || "", aliment: a.aliment, baisse_points: b, ms_avant_pct: a.ms });
  mel_journal_(u, "pluie", a.aliment + " : " + (b ? "−" + String(b).replace(".", ",") + " points aujourd'hui" : "retour à l'analyse"));
  return cmd_reponse_(u, p, false);
}
function cmd_rationAppli_() { return mel_lireFeuille_().sourceRation === "appli"; }
/* Ration de l'appli : la baisse est la correction « ce jour-là » de la MS (aliments.ms), avec le numéro reçu du téléphone. 0 l'enlève. */
function cmd_pluieAppli_(u, p, a, b, date) {
  if (typeof mod_aliments_ms_ !== "function" || typeof aliments_ms_ !== "function") throw new Error("La matière sèche ne peut pas être corrigée ici : rien n'est enregistré.");
  var code = String(a.code || "").toUpperCase();
  if (!code) throw new Error(a.aliment + " n'a pas de code : la baisse ne peut pas être notée.");
  if ((Number(aliments_ms_(code, date).correctionJour) || 0) === -b) return cmd_reponse_(u, p, true);
  var id = [p.id, p._id].map(function (x) { return String(x || ""); }).filter(function (x) { return /^[A-Za-z0-9_-]{6,60}$/.test(x); })[0] || Utilities.getUuid();
  mod_aliments_ms_({ prenom: u.prenom, role: "kevin" }, { _ecriture: true, id: id, code: code, du: date, type: "jour", correctionJour: -b, motif: "pluie" });
  return cmd_reponse_(u, p, false);
}
/* La ration de base avec la baisse du jour : mêmes kg de matière sèche, kilos bruts recalculés. */
function cmd_pluieAppliquer_(base, tz, auj, avert) {
  var B = cmd_pluieJour_(tz, auj), liste = [], v = function (x) { return String(x).replace(".", ","); };
  if (!Object.keys(B).length || cmd_rationAppli_()) return { base: base, liste: liste };   // ration de l'appli : la baisse est déjà dans sa MS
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
  if (!o.K || !Object.keys(o.K.listes).length) return;
  var K = o.K, ids = o.KS.tournees || {}, l = [];
  Object.keys(K.listes).sort().forEach(function (d) {
    K.listes[d].forEach(function (x) {
      l.push({ id: x.id, numero: x.numero, date: x.date, heure: x.heure, par: x.par, depart: x.depart, lignes: x.lignes, total: x.total, prepaKg: x.prepaKg, equilibre: x.equilibre,
        tournee: d === o.auj ? ids[x.id] || "" : "", attend: d === o.auj && K.enCours && x === K.parDate[d], nordKg: x.nordKg, sudKg: x.sudKg, demande: x.demande });
    });
  });
  var p = K.parDate[o.auj];
  vl.commande = (p && l.filter(function (x) { return x.id === p.id; })[0]) || null;
  vl.commandes = l;
}
