/* =====================================================================
   Refus auge par auge et godet – côté base de la ferme. Aucune donnée de la ferme dans ce fichier.
   Actions (module « refus ») :
     refus.passage        → une saisie pour UNE auge (ou un godet). Le serveur écrit dans « Refus » et « Auge_evenements »,
                            que les calculs lisent déjà ; il ne les change pas autrement.
     refus.passage_photo  → une photo avant / après (une par une ; elle peut arriver avant la saisie).
   Onglet neuf « Refus_auges » : le détail (photos, raisons, heures données). Il n'est JAMAIS additionné.
   Chaque ligne écrite ailleurs a un numéro tiré de celui de la saisie : un renvoi complète ce qui manque, sans rien doubler.
   Préfixe rauge_.
   ===================================================================== */
var RAUGE_ONGLET = "Refus_auges";
var RAUGE_ENTETES = ["id", "saisi_le", "date", "heure", "auteur", "auge", "heures", "kg_heure", "kg_estime", "kg_confirme", "chauffe", "jete_kg",
  "nb_godets", "provenance", "lie_a", "consigne", "fin", "photos_json", "raisons_json", "kg_ia", "alerte_kevin", "annule_le", "annule_par",
  "corrige", "cas", "consigne_imposee", "source", "vu_par_kevin"];
var RAUGE_AUGES = Object.assign(Object.create(null), {
  vaches_nord: { nom: "Vaches nord", lot: "VL_BREHAND", couloir: "nord" },
  vaches_sud: { nom: "Vaches sud", lot: "VL_BREHAND", couloir: "sud" },
  box2: { nom: "Box 2", lot: "PREPA", box: "BOX2" },
  box3: { nom: "Box 3", lot: "PREPA", box: "BOX3" },
  hangar: { nom: "Génisses hangar", lot: "GEN_HANGAR", groupe: "PREMIX" },
  maguelo: { nom: "Maguelo taries", lot: "TAR_MAGUELO", groupe: "PREMIX" },
  plemy: { nom: "Génisses Plémy", lot: "GEN_PLEMY", groupe: "GEN_PLEMY" },
  godet: { nom: "Godet" }
});
var RAUGE_ECART_MIN = 15;   // « pas assez » : plus d'un quart d'heure sans ration avant la prochaine distribution

/* ---------- la saisie ---------- */
function mod_refus_passage_(u, p) {
  augev_ecriture_(p);
  var id = rauge_id_(p.id), auge = String(p.auge || "");
  if (!RAUGE_AUGES[auge]) throw new Error("Choisis l'auge.");
  var tz = refus_tz_(), sh = rauge_onglet_(), n = refus_trouverLigne_(sh, "id", id), deja = n > 0 ? rauge_lire_(sh, n) : null;
  if (!deja || !deja.auge) {
    var x = rauge_verifier_(u, p, id, auge, tz);   // tout est vérifié AVANT la première écriture
    if (!deja) {
      refus_ajouter_(sh, RAUGE_ENTETES, { id: id, saisi_le: new Date(), date: "'" + x.date, heure: "'" + x.heure, auteur: u.prenom });
      n = refus_trouverLigne_(sh, "id", id);
    }
    /* « auge » en dernier : c'est elle qui dit « saisie complète » */
    rauge_poser_(sh, n, { date: "'" + x.date, heure: "'" + x.heure, auteur: u.prenom, heures: x.heures, kg_heure: x.kgHeure, kg_estime: x.kgEstime, kg_confirme: x.kgConfirme,
      chauffe: x.chauffe, jete_kg: x.jeteKg, nb_godets: x.nbGodets, provenance: x.provenance, lie_a: x.lie, consigne: x.consigne, raisons_json: x.raisons,
      corrige: x.corrige, cas: x.cas, consigne_imposee: x.impose, source: x.source });
    if (x.corrige) rauge_reprendrePhotos_(sh, n, x.corrige);
    rauge_poser_(sh, n, { auge: auge });
    refus_journal_(u, "refus.passage", RAUGE_AUGES[auge].nom + " : " + (auge === "godet" ? x.nbGodets + " godet(s), " + x.kgConfirme + " kg" : x.heures + " h, " + x.kgConfirme + " kg") +
      (x.jeteKg > 0 && auge !== "godet" ? ", jeté " + x.jeteKg + " kg" : "") + (x.corrige ? " (correction)" : ""));
  }
  rauge_completer_(u, sh, n, tz);
  return mod_refus_jour_(u, {});
}

function rauge_id_(v) {
  var id = String(v || "");
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) throw new Error("Saisie sans numéro : mets l'appli à jour.");
  return id;
}
function rauge_nombre_(v, min, max, quoi, defaut) {
  if (augev_vide_(v)) { if (defaut !== undefined) return defaut; throw new Error(quoi + " : il manque."); }
  return augev_nombre_(v, min, max, quoi);
}
function rauge_heure_(v) { var h = String(v || ""); return /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : ""; }

function rauge_verifier_(u, p, id, auge, tz) {
  var godet = auge === "godet", m = new Date(), geste = auge_quand_(p, m), jourGeste = augev_jour_(geste, tz), hGeste = Utilities.formatDate(geste, tz, "HH:mm");
  var date = String(p.date || "") || jourGeste;
  if (!augev_dateOk_(date) || date > augev_jour_(m, tz)) throw new Error("Date illisible.");
  var passe = date < jourGeste;   // rattrapage de Kevin ; une saisie partie en retard garde le jour du geste
  if (passe && !augev_estKevin_(u)) throw new Error("Seul Kevin peut noter un jour passé.");
  if (passe && !(godet || RAUGE_AUGES[auge].couloir)) throw new Error("Jour passé : seules les vaches sont notées.");
  var dite = rauge_heure_(p.heure), heure = dite && (passe || dite <= hGeste) ? dite : hGeste;
  var x = { date: date, heure: heure, source: passe ? "rattrapage" : "appli", heures: "", kgHeure: "", kgEstime: "", kgConfirme: "", chauffe: "non", jeteKg: 0,
    nbGodets: "", provenance: "", lie: "", corrige: "", consigne: String(p.consigne || "").slice(0, 200), cas: Number(p.cas) >= 1 && Number(p.cas) <= 3 ? Number(p.cas) : "",
    impose: p.impose ? "oui" : "non" };
  x.kgEstime = rauge_nombre_(p.kgEstime, 0, 50000, "Poids estimé", "");
  if (godet) {
    x.nbGodets = rauge_nombre_(p.nbGodets, 0.5, 100, "Nombre de godets");
    x.provenance = String(p.provenance || "");
    if (["nord", "sud", "tout"].indexOf(x.provenance) < 0) throw new Error("Dis d'où il vient : nord, sud ou les deux.");
    x.kgConfirme = rauge_nombre_(p.kgConfirme, 1, 50000, "Poids du godet");
    x.jeteKg = x.kgConfirme;
  } else {
    x.heures = rauge_nombre_(p.heures, 0, 48, "Heures");
    x.kgConfirme = rauge_nombre_(p.kgConfirme, 0, 50000, "Poids", "");
    x.chauffe = String(p.chauffe || "non");
    if (["non", "partie", "tout"].indexOf(x.chauffe) < 0) throw new Error("Réponds : ça chauffe ?");
    x.jeteKg = rauge_nombre_(p.jeteKg, 0, 50000, "Poids jeté", 0);
    if (x.chauffe === "tout" && x.kgConfirme !== "") x.jeteKg = x.kgConfirme;
    if (x.chauffe === "partie" && !(x.jeteKg > 0)) throw new Error("Combien tu jettes ?");
    if (RAUGE_AUGES[auge].couloir) {
      var t = rauge_tauxVL_(tz, date);
      x.kgHeure = t.kg;
      if (x.kgConfirme === "" && t.kg !== "") x.kgConfirme = augev_arrondi_(x.heures * t.kg / 2);
    }
  }
  var lie = String(p.lie_a || "").split(",").filter(function (s) { return /^[A-Za-z0-9_-]{6,60}$/.test(s); }).slice(0, 6);
  if (p.memeTas && lie.length) x.lie = lie.join(",");
  var r = {};
  ["avant1", "avant2", "apres1", "apres2"].forEach(function (k) { var t = String((p.raisons || {})[k] || "").slice(0, 120); if (t) r[k] = t; });
  x.raisons = JSON.stringify(r);
  var vise = String(p.corrige || "");
  if (vise && vise !== id) {
    var sh = rauge_onglet_(), n = refus_trouverLigne_(sh, "id", vise), a = n > 0 ? rauge_lire_(sh, n) : null;
    if (a && a.auge) {   // pas trouvée : la nouvelle saisie compte quand même (rien n'est bloqué)
      if (a.auge !== auge) throw new Error("La correction ne porte pas sur la même auge.");
      if (!augev_estKevin_(u) && !(String(a.auteur) === String(u.prenom) && refus_dateStr_(a.date, tz) === augev_jour_(geste, tz)))
        throw new Error("Tu peux corriger seulement ta saisie du jour. Demande à Kevin.");
      x.corrige = vise;
    }
  }
  return x;
}

/* ---------- écritures dans les onglets que les calculs lisent : chacune au plus une fois ---------- */
function rauge_completer_(u, sh, n, tz) {
  var s = rauge_saisie_(rauge_lire_(sh, n), tz), A = RAUGE_AUGES[s.auge];
  if (s.corrige) rauge_remplacer_(u, sh, n, s, tz);
  if (s.annulee) return;
  if (s.auge === "godet") rauge_ecrireGodet_(u, sh, s, tz);
  else if (A.couloir) rauge_ecrireVaches_(u, sh, s, tz);
  if (s.auge === "godet" || s.source === "rattrapage") return;
  var der = rauge_dernieres_(sh, s.date, tz);
  if (!der[s.auge] || der[s.auge].id !== s.id) return;   // une plus récente existe : c'est elle qui compte
  var fait = A.couloir ? rauge_ligneVaches_(u, s, der, tz) : A.box ? rauge_ligneBox_(u, s, der, tz) : rauge_ligneLot_(u, s, [s], "", tz);
  if (fait) try { rauge_alerte_(sh, n, s, fait, tz); } catch (e) { rauge_note_("alerte : " + e.message); }   // jamais un frein à la saisie
}

function rauge_ecrireVaches_(u, sh, s, tz) {
  var couloir = RAUGE_AUGES[s.auge].couloir, b = rauge_bon_(s), t = rauge_tauxEvt_(s);
  if (!augev_connu_(s.id + "-r")) {
    var o = augev_ligne_(u, rauge_quand_(s), t, { id: s.id + "-r", groupe: "", couloir: couloir, type: "reste", valeur: b.heures, unite: "heure", motif: "autre",
      chauffe: b.tout && s.chauffe !== "non" ? "oui" : "non" });
    if (b.kg !== "") o.kg_confirme = b.kg;
    augev_ajouter_(AUGEV_ONGLET, AUGEV_ENTETES, o);
    augev_semerConversions_();
  }
  if (s.jeteKg > 0 && !augev_connu_(s.id + "-j") && !rauge_absorbee_(sh, s)) {
    augev_ajouter_(AUGEV_ONGLET, AUGEV_ENTETES, augev_ligne_(u, rauge_quand_(s), t, { id: s.id + "-j", groupe: "", couloir: couloir, type: "jete",
      valeur: s.jeteKg, unite: "kg", motif: s.chauffe === "non" ? "refuse" : "chauffe", chauffe: s.chauffe === "non" ? "non" : "oui" }));
  }
}

function rauge_ecrireGodet_(u, sh, s, tz) {
  if (!augev_connu_(s.id + "-j")) {
    augev_ajouter_(AUGEV_ONGLET, AUGEV_ENTETES, augev_ligne_(u, rauge_quand_(s), rauge_tauxEvt_(s), { id: s.id + "-j", groupe: "", couloir: s.provenance,
      type: "jete", valeur: s.kgConfirme, unite: "kg", motif: "autre", chauffe: "non" }));
    augev_semerConversions_();
  }
  /* « c'est le même tas » : le jeté déjà noté ce jour-là est annulé, le godet le remplace */
  if (s.lie.length) rauge_annulerEvenements_(u, s.lie.reduce(function (l, x) { return l.concat([x, x + "-j"]); }, []).filter(function (x) {
    return x !== s.id + "-j";
  }), tz, ["jete"]);
}

/* Le jeté de cette auge est-il déjà compté par un godet (ou le passage dit lui-même « c'est le même tas ») ? */
function rauge_absorbee_(sh, s) {
  if (s.lie.length) return true;
  var ids = [s.id, s.id + "-j"];
  return rauge_saisies_(sh, refus_tz_()).some(function (g) { return g.auge === "godet" && !g.annulee && g.lie.some(function (x) { return ids.indexOf(x) >= 0; }); });
}

function rauge_annulerEvenements_(u, ids, tz, types) {
  var sh = SpreadsheetApp.getActive().getSheetByName(AUGEV_ONGLET);
  if (!sh) return;
  var rows = augev_lignes_(AUGEV_ONGLET).filter(function (o) { return ids.indexOf(String(o.id)) >= 0 && !augev_annulee_(o) && (!types || types.indexOf(String(o.type)) >= 0); });
  if (!rows.length) return;
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], m = new Date();
  rows.forEach(function (o) {
    sh.getRange(o._ligne, ent.indexOf("annule_le") + 1).setValue("'" + augev_jour_(m, tz) + " " + Utilities.formatDate(m, tz, "HH:mm"));
    sh.getRange(o._ligne, ent.indexOf("annule_par") + 1).setValue(augev_case_(u.prenom));
  });
}

/* correction : l'ancienne saisie est marquée annulée (jamais effacée), ses évènements aussi */
function rauge_remplacer_(u, sh, n, s, tz) {
  var m = refus_trouverLigne_(sh, "id", s.corrige);
  if (m < 0) return;
  var a = rauge_saisie_(rauge_lire_(sh, m), tz), quand = new Date();
  if (!a.annulee) rauge_poser_(sh, m, { annule_le: "'" + augev_jour_(quand, tz) + " " + Utilities.formatDate(quand, tz, "HH:mm"), annule_par: u.prenom });
  rauge_annulerEvenements_(u, [a.id + "-r", a.id + "-j"], tz);
  /* un godet qui avait repris le jeté de l'ancienne saisie couvre aussi la nouvelle */
  rauge_saisies_(sh, tz).forEach(function (g) {
    if (g.auge === "godet" && g.lie.indexOf(a.id) >= 0 && g.lie.indexOf(s.id) < 0) rauge_poser_(sh, g.ligne, { lie_a: g.lie.concat(s.id).join(",") });
  });
  /* godet corrigé qui n'est plus « le même tas » : le jeté qu'il avait remplacé revient (une nouvelle ligne) */
  if (s.auge === "godet") a.lie.filter(function (x) { return s.lie.indexOf(x) < 0; }).forEach(function (x, k) {
    var autre = refus_trouverLigne_(sh, "id", x);
    if (autre > 0 && rauge_saisie_(rauge_lire_(sh, autre), tz).annulee) return;
    var id = s.id + "-re" + k, rows = augev_lignes_(AUGEV_ONGLET);
    if (augev_connu_(id)) return;
    var o = rows.filter(function (r) { return (String(r.id) === x + "-j" || String(r.id) === x) && String(r.type) === "jete" && augev_annulee_(r); })[0];
    if (!o) return;
    var c = {};
    AUGEV_ENTETES.forEach(function (e) { c[e] = o[e]; });
    c.id = id; c.annule_le = ""; c.annule_par = ""; c.date = "'" + augev_date_(o.date, tz); c.heure = "'" + augev_heure_(o.heure, tz);
    augev_ajouter_(AUGEV_ONGLET, AUGEV_ENTETES, c);
  });
}

/* ---------- la ligne de « Refus » ---------- */
/* kg et heures encore bons d'une saisie (après ce qui est jeté) */
function rauge_bon_(s) {
  var kg = s.kgConfirme, tout = s.chauffe === "tout" || (s.jeteKg > 0 && kg !== "" && s.jeteKg >= kg);
  if (tout) return { tout: true, kg: 0, heures: 0 };
  if (!(s.jeteKg > 0) || kg === "" || !(kg > 0)) return { tout: false, kg: kg, heures: s.heures };
  var bon = Math.max(0, kg - s.jeteKg);
  return { tout: false, kg: augev_arrondi_(bon), heures: Math.round(s.heures * bon / kg * 100) / 100 };
}
function rauge_min_(h) { var x = /^(\d{1,2}):(\d{2})$/.exec(String(h || "")); return x ? Number(x[1]) * 60 + Number(x[2]) : 0; }
function rauge_hhmm_(min) { min = ((Math.round(min) % 1440) + 1440) % 1440; return ("0" + Math.floor(min / 60)).slice(-2) + ":" + ("0" + (min % 60)).slice(-2); }

/* Une ligne de « Refus » faite de 1 ou 2 saisies (cotes), à l'heure de la plus tardive. conso = kg/h de l'ensemble (pour passer des kg aux heures). */
function rauge_ligneRefus_(u, s, cotes, conso, id, tz, options) {
  var sh = refus_onglet_();
  if (refus_trouverLigne_(sh, "id", id) > 0) return null;
  var H = cotes.reduce(function (a, c) { return Math.max(a, rauge_min_(c.heure)); }, 0);
  var tout = cotes.every(function (c) { return rauge_bon_(c).tout; }), chauffe = tout && cotes.every(function (c) { return c.chauffe !== "non"; });
  var kg = 0, heures = 0, kgConnu = true, corrige = false;
  cotes.forEach(function (c) {
    var b = rauge_bon_(c), dt = (H - rauge_min_(c.heure)) / 60;   // le premier côté est ramené à l'heure du second : ce qui a été mangé entre les deux
    var poids = tout ? c.jeteKg : b.kg, h = tout ? c.heures : b.heures;
    if (dt > 0 && !tout) { if (poids !== "") poids = Math.max(0, poids - options.part(c) * dt); h = Math.max(0, h - dt); }
    if (poids === "") kgConnu = false; else kg += Number(poids);
    heures += h;
    if (c.kgEstime === "" || (c.kgConfirme !== "" && Number(c.kgConfirme) !== Number(c.kgEstime))) corrige = true;
  });
  var moyenne = heures / cotes.length;
  var resteMin = Math.round((conso > 0 && kgConnu && (corrige || tout || options.parKg) ? kg / conso : moyenne) * 60);
  var der = cotes.reduce(function (a, c) { return rauge_min_(c.heure) >= rauge_min_(a.heure) ? c : a; }, s);
  var lot = RAUGE_AUGES[s.auge].lot, fin = rauge_hhmm_(tout ? H : H + resteMin);
  refus_ajouter_(sh, REFUS_ENTETES, {
    horodatage: new Date(), date: "'" + s.date, heure: "'" + rauge_hhmm_(H), prenom: s.auteur, id: id, code_lot: lot, lot: REFUS_LOTS[lot].nom,
    kg_restant: kgConnu ? Math.round(kg) : "", conso_kg_h: conso > 0 ? Math.round(conso * 10) / 10 : "", reste_min: resteMin, heure_fin: "'" + fin,
    chauffe: chauffe ? "oui" : "non", cas: der.cas, consigne: der.consigne, consigne_imposee: der.impose === "oui" ? "oui" : "non (on note seulement)",
    message_chauffeur: "", type_message: "", gratte: "", raison_sans_photo: "", paille: tout && !chauffe ? "oui" : "non",
    mangeable: tout || cotes.some(function (c) { return c.jeteKg > 0; }) ? "non" : "oui"
  });
  return { resteMin: resteMin, heure: rauge_hhmm_(H), fin: fin, jete: tout };
}

function rauge_ligneLot_(u, s, cotes, id, tz) {
  var conso = rauge_consoAuge_(tz, s.date)[s.auge] || 0;
  return rauge_ligneRefus_(u, s, cotes, conso, id || s.id + "-l", tz, { part: function () { return conso; } });
}
function rauge_cle_(prefixe, a, b) { return prefixe + a.slice(-28) + "-" + b.slice(-28); }

/* Vaches : dès que nord ET sud du jour sont connus, une ligne VL_BREHAND */
function rauge_ligneVaches_(u, s, der, tz) {
  var autre = s.auge === "vaches_nord" ? "vaches_sud" : "vaches_nord", o = der[autre] || rauge_coteAncien_(s, RAUGE_AUGES[autre].couloir, tz);
  if (!o) return null;
  var nord = s.auge === "vaches_nord" ? s : o, sud = s.auge === "vaches_nord" ? o : s;
  var kh = rauge_tauxEvt_(s).kg || (nord.kgHeure || sud.kgHeure) || 0;
  return rauge_ligneRefus_(u, s, [nord, sud], Number(kh) || 0, rauge_cle_("V-", nord.id, sud.id), tz, { part: function () { return (Number(kh) || 0) / 2; } });
}
/* l'autre couloir noté autrement (ancien écran d'un téléphone en 0.7.3, ou nettoyage du lundi) : son dernier « reste » du jour */
function rauge_coteAncien_(s, couloir, tz) {
  var x = augev_liste_(s.date, s.date).filter(function (e) { return e.type === "reste" && e.couloir === couloir && e.unite === "heure"; }).pop();
  if (!x) return null;
  var kg = augev_vide_(x.kg) ? "" : Number(x.kg);
  return { id: x.id, auge: couloir === "nord" ? "vaches_nord" : "vaches_sud", heure: x.heure || s.heure, heures: Number(x.valeur) || 0, kgConfirme: kg,
    kgEstime: augev_vide_(x.kg_confirme) ? kg : "", jeteKg: 0, chauffe: "non", consigne: "", cas: "", impose: "non", kgHeure: x.kg_heure };
}
/* Prépas : les kilos des dernières saisies du jour des deux box ; un seul box fait : les siens seuls */
function rauge_ligneBox_(u, s, der, tz) {
  var autre = s.auge === "box2" ? "box3" : "box2", o = der[autre];
  var conso = rauge_consoAuge_(tz, s.date), total = Number(rauge_consoHoraire_().PREPA) || 0;
  if (!o) return rauge_ligneRefus_(u, s, [s], 0, s.id + "-l", tz, { part: function () { return 0; } });
  var a = s.auge === "box2" ? s : o, b = s.auge === "box2" ? o : s;
  return rauge_ligneRefus_(u, s, [a, b], total, rauge_cle_("B-", a.id, b.id), tz, { parKg: true, part: function (c) { return conso[c.auge] || 0; } });
}

/* ---------- « pas assez » : Kevin seulement, une fois par auge et par jour ; jamais de message au chauffeur ---------- */
function rauge_alerte_(sh, n, s, fait, tz) {
  var auj = augev_jour_(new Date(), tz);
  if (s.date !== auj) return;
  var A = RAUGE_AUGES[s.auge], finMin = rauge_min_(fait.heure) + (fait.jete ? 0 : fait.resteMin), h = function (m) { return rauge_hhmm_(m).replace(/^0/, "").replace(":", " h "); };
  var jour = function (m) { return m >= 2880 ? "après-demain à " : m >= 1440 ? "demain à " : ""; };
  var dire = function (id, texte) {
    var cache = CacheService.getScriptCache();
    if (cache.get(id)) return;
    cache.put(id, "1", 21600);
    if (alertesLignesApi_().some(function (a) { return a.id === id; })) return;
    alerteApi_({ niveau: "orange", pour: "kevin", texte: texte, lien: "refus", module: "refus", id: id });
    messageApi_("Appli", "kevin", texte, "refus", "refus", { heures: true });
    rauge_poser_(sh, n, { alerte_kevin: texte });
  };
  if (A.couloir) {
    var v = refus_vl_();
    if (v && !v.erreur) {
      var liste = v.melangeuses || [], reste = liste.filter(function (m) { return !m.fait; }), prochaine = null, plus = 0;
      if (reste.length) prochaine = reste[0].heure || (v.heures || {}).mel1;
      else if (liste.length) { var d = (v.semaine || [])[1]; prochaine = d && d.heure; plus = 1440; }
      else prochaine = (v.heures || {}).mel1;
      if (rauge_heure_(prochaine) && rauge_min_(prochaine) + plus - finMin > RAUGE_ECART_MIN)
        dire("rauge_vaches_" + auj, "Vaches : il reste de la ration jusqu'à " + jour(finMin) + h(finMin) + ", la mélangeuse est prévue " + (plus ? "demain " : "") + "à " + h(rauge_min_(prochaine)) + ". Tu décides.");
    }
    if (typeof conso_controle_ === "function") {
      var c = conso_controle_(tz);
      if (c && Math.abs(Number(c.ecartMin)) > 60 && rauge_heure_(c.fin)) dire("rauge_controle_" + auj, "Les kilos distribués disent plutôt " + h(rauge_min_(c.fin)) + ".");
    }
  } else if (typeof lots_etat_ === "function") {
    var e = lots_etat_(A.groupe || "PREMIX", auj), t = e && e.tient && e.tient.fin;
    if (!t) return;
    var ecart = (Date.parse(t + ":00Z") - Date.parse(s.date + "T00:00:00Z")) / 60000;
    if (ecart - finMin > RAUGE_ECART_MIN && ecart > rauge_min_(Utilities.formatDate(new Date(), tz, "HH:mm")))
      dire("rauge_" + s.auge + "_" + auj, A.nom + " : il reste de la ration jusqu'à " + jour(finMin) + h(finMin) + ", la prochaine distribution est prévue " + (jour(ecart) || "à ") + h(ecart) + ". Tu décides.");
  }
}

/* ---------- les photos ---------- */
function mod_refus_passage_photo_(u, p) {
  augev_ecriture_(p);
  var id = rauge_id_(p.id), moment = String(p.moment || ""), cote = String(p.cote || "");
  if ((moment !== "avant" && moment !== "apres") || (cote !== "1" && cote !== "2")) throw new Error("Repère de photo inconnu.");
  if (!p.photo || !p.photo.base64) throw new Error("Photo vide.");
  var tz = refus_tz_(), sh = rauge_onglet_(), n = refus_trouverLigne_(sh, "id", id);
  if (n < 0) {   // la photo est arrivée avant la saisie : la ligne est créée, puis complétée
    var q = auge_quand_(p, new Date());
    refus_ajouter_(sh, RAUGE_ENTETES, { id: id, saisi_le: new Date(), date: "'" + augev_jour_(q, tz), heure: "'" + Utilities.formatDate(q, tz, "HH:mm"), auteur: u.prenom });
    n = refus_trouverLigne_(sh, "id", id);
  }
  var l = rauge_lire_(sh, n), photos = auge_notes_(l.photos_json), k = moment + cote;
  if (!photos[k] || photos[k].h) {
    var nom = refus_dateStr_(l.date, tz) + "_" + refus_heureStr_(l.heure, tz).replace(":", "") + "_AUGE_" + u.prenom + "_" + k;
    var fichier = refus_photo_(p.photo, nom);
    photos[k] = { id: fichier, prise_a: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(p.prise_a || "")) ? String(p.prise_a) : "", galerie: p.galerie === true };
    rauge_poser_(sh, n, { photos_json: JSON.stringify(photos) });
  }
  return { recu: true, id: id };
}
/* correction : les photos de l'ancienne saisie restent, tant qu'une neuve ne les remplace pas */
function rauge_reprendrePhotos_(sh, n, ancien) {
  var m = refus_trouverLigne_(sh, "id", ancien);
  if (m < 0) return;
  var a = auge_notes_(rauge_lire_(sh, m).photos_json), b = auge_notes_(rauge_lire_(sh, n).photos_json), change = false;
  Object.keys(a).forEach(function (k) { if (!b[k]) { b[k] = { id: a[k].id, prise_a: a[k].prise_a, galerie: a[k].galerie, h: 1 }; change = true; } });
  if (change) rauge_poser_(sh, n, { photos_json: JSON.stringify(b) });
}

/* Kevin a vu une saisie (appelé par refus.auge_vue) ; null : ce n'est pas un passage */
function rauge_vue_(id) {
  var sh = SpreadsheetApp.getActive().getSheetByName(RAUGE_ONGLET);
  if (!sh) return null;
  var n = refus_trouverLigne_(sh, "id", id);
  if (n < 0) return null;
  var tz = refus_tz_(), vu = rauge_lire_(sh, n).vu_par_kevin;
  if (!vu) { vu = "'" + Utilities.formatDate(new Date(), tz, "HH:mm"); rauge_poser_(sh, n, { vu_par_kevin: vu }); }
  return { vu_a: refus_heureStr_(vu, tz) };
}

/* ---------- lecture : ajouté à refus.jour, sans rien enlever ---------- */
function rauge_jour_(u, res, tz) {
  var auj = res.date, photos = refus_voitPhotos_(u);
  var sh = SpreadsheetApp.getActive().getSheetByName(RAUGE_ONGLET);
  res.passages = (sh ? rauge_saisies_(sh, tz) : []).filter(function (s) { return s.date === auj && s.auge && !s.annulee; }).map(function (s) {
    var P = auge_notes_(s.photos), l = [];
    Object.keys(P).forEach(function (k) {
      var x = { moment: k.slice(0, -1), cote: k.slice(-1), prise_a: String(P[k].prise_a || ""), galerie: P[k].galerie === true };
      if (photos) x.id = String(P[k].id || "");
      l.push(x);
    });
    return { id: s.id, auge: s.auge, heure: s.heure, prenom: s.auteur, heures: s.heures, kgEstime: s.kgEstime, kgConfirme: s.kgConfirme, chauffe: s.chauffe, jeteKg: s.jeteKg,
      nbGodets: s.nbGodets, provenance: s.provenance, lie_a: s.lie.join(","), consigne: s.consigne, raisons: auge_notes_(s.raisons), photos: l, vu_a: s.vu, corrige: s.corrige };
  });
  res.consoAuge = rauge_consoAuge_(tz, auj);
  res.jetes = augev_liste_(auj, auj).filter(function (x) { return x.type === "jete" && Number(x.kg) > 0; }).map(function (x) {
    return { id: x.id, couloir: x.couloir, kg: x.kg, heure: x.heure, qui: x.auteur };
  });
  res.conso = null;
  if (typeof conso_vl_ === "function") try { res.conso = conso_vl_(tz, auj) || null; } catch (e) {}
  if (refus_estKevin_(u)) {
    res.controleVL = null;
    if (typeof conso_controle_ === "function") try { res.controleVL = conso_controle_(tz) || null; } catch (e) {}
  }
}

/* kg de ration par heure pour tout le troupeau : le réglage de Kevin, sinon le taux de l'auge, sinon la consommation des refus */
function rauge_tauxVL_(tz, date) {
  var r = Number(String(refus_reglage_("refus.conso_kg_h_vl_brehand", 0)).replace(",", ".")), t = augev_taux_(date);
  var kg = r > 0 ? r : t.kg;
  if (kg === "" || !(kg > 0)) kg = Number(rauge_consoHoraire_().VL_BREHAND) || "";
  return { kg: kg, vaches: t.vaches };
}
function rauge_consoHoraire_() { return refus_consoHoraire_(); }
/* kg de ration par heure de chaque auge ; null = inconnu (l'écran demande les kilos) */
function rauge_consoAuge_(tz, date) {
  var c = rauge_consoHoraire_(), out = {}, vl = rauge_tauxVL_(tz, date).kg;
  out.vaches_nord = out.vaches_sud = vl > 0 ? Math.round(vl / 2 * 100) / 100 : null;
  var nb = { BOX2: 0, BOX3: 0 };
  if (typeof effectifs_lot_ === "function") ["BOX2", "BOX3"].forEach(function (b) { var e = effectifs_lot_(b, date); nb[b] = e ? Number(e.effectif) || 0 : 0; });
  ["box2", "box3"].forEach(function (a) {
    var k = RAUGE_AUGES[a].box, total = nb.BOX2 + nb.BOX3;
    out[a] = c.PREPA > 0 && nb[k] > 0 ? Math.round(c.PREPA * nb[k] / total * 100) / 100 : null;
  });
  ["hangar", "maguelo", "plemy"].forEach(function (a) { out[a] = c[RAUGE_AUGES[a].lot] > 0 ? c[RAUGE_AUGES[a].lot] : null; });
  return out;
}
function rauge_tauxEvt_(s) {
  if (s.kgHeure > 0) return { kg: Number(s.kgHeure), vaches: augev_taux_(s.date).vaches };
  var t = rauge_tauxVL_(refus_tz_(), s.date);
  return { kg: t.kg, vaches: t.vaches };
}
function rauge_quand_(s) {
  return { date: s.date, heure: s.heure, estimee: "non", source: s.source || "appli", saisi: new Date() };
}

/* ---------- l'onglet ---------- */
function rauge_onglet_() { return ongletApi_(RAUGE_ONGLET, RAUGE_ENTETES); }
function rauge_lire_(sh, n) {
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], v = sh.getRange(n, 1, 1, ent.length).getValues()[0], o = { ligne: n };
  ent.forEach(function (e, i) { o[String(e)] = v[i]; });
  return o;
}
function rauge_poser_(sh, n, o) {
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var manque = Object.keys(o).filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {   // la feuille est agrandie AVANT d'écrire un en-tête au-delà de sa dernière colonne
    var large = ent.length, max = typeof sh.getMaxColumns === "function" ? sh.getMaxColumns() : 0;
    if (max && max < large + manque.length) sh.insertColumnsAfter(max, large + manque.length - max);
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  Object.keys(o).forEach(function (e) { sh.getRange(n, ent.indexOf(e) + 1).setValue(caseApi_(o[e])); });
}
function rauge_saisie_(o, tz) {
  var nb = function (v) { return v === "" || v === undefined || v === null ? "" : Number(String(v).replace(/^'/, "").replace(",", ".")); };
  var txt = function (v) { return String(v === undefined || v === null ? "" : v).replace(/^'/, ""); };
  return { ligne: o.ligne, id: String(o.id), auge: txt(o.auge), date: refus_dateStr_(o.date, tz), heure: refus_heureStr_(o.heure, tz), auteur: txt(o.auteur),
    heures: nb(o.heures), kgHeure: nb(o.kg_heure), kgEstime: nb(o.kg_estime), kgConfirme: nb(o.kg_confirme), chauffe: txt(o.chauffe) || "non", jeteKg: Number(nb(o.jete_kg)) || 0,
    nbGodets: nb(o.nb_godets), provenance: txt(o.provenance), lie: txt(o.lie_a) ? txt(o.lie_a).split(",") : [], consigne: txt(o.consigne), photos: txt(o.photos_json),
    raisons: txt(o.raisons_json), cas: nb(o.cas), impose: txt(o.consigne_imposee), source: txt(o.source), vu: refus_heureStr_(o.vu_par_kevin, tz),
    corrige: txt(o.corrige), annulee: !!txt(o.annule_le) };
}
function rauge_saisies_(sh, tz) {
  var out = [], n = sh.getLastRow() - 1, k = Math.min(n, 300);
  if (k < 1) return out;
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], deb = sh.getLastRow() - k + 1;
  sh.getRange(deb, 1, k, ent.length).getValues().forEach(function (v, i) {
    var o = { ligne: deb + i };
    ent.forEach(function (e, j) { o[String(e)] = v[j]; });
    out.push(rauge_saisie_(o, tz));
  });
  return out;
}
/* la dernière saisie du jour de chaque auge : l'heure du geste, puis l'ordre d'arrivée */
function rauge_dernieres_(sh, date, tz) {
  var out = {};
  rauge_saisies_(sh, tz).forEach(function (s) {
    if (s.date !== date || !s.auge || s.annulee || s.source === "rattrapage") return;
    if (!out[s.auge] || s.heure >= out[s.auge].heure) out[s.auge] = s;
  });
  return out;
}
function rauge_note_(t) { if (typeof REQ_API !== "undefined" && REQ_API) REQ_API.details.push("refus : " + String(t).slice(0, 120)); }
