/* =====================================================================
   Push.gs (v0.7.3, contrat § C) : « Ration changée » sur le téléphone, appli fermée.
   - Web Push standard (RFC 8030) SANS contenu : le téléphone reçoit seulement un signal, puis redemande le code au serveur
     (alertes.code). Aucun chiffre de ration ne passe par Apple ou Google.
   - Signature VAPID (RFC 8292, ES256) : Apps Script n'a pas d'ES256, la courbe P-256 est calculée ici avec BigInt ; le « k » de
     chaque signature est déterministe (RFC 6979). La clé est fabriquée au premier besoin et gardée dans les propriétés du script
     (PUSH_VAPID) : jamais rendue, jamais au journal, jamais dans la base.
   - Abonnements : propriétés du script (PUSH_ABOS = la liste, PUSH_ABO_<empreinte> = un téléphone), 30 au plus. Rien dans la base.
   - push_verifier_ : envoie si la « décision » de coderation_ a changé le même jour. Jamais bloquant, jamais d'erreur rendue.
   - push_sante_ (APPLI-18) : même signal vide, « Topic: sante », seulement aux téléphones abonnés avec s: 1 (ils savent l'afficher).
     Titre et lien attendent 15 min dans le cache ; le téléphone les redemande par alertes.code. Aucun produit ni dose dedans.
   ===================================================================== */
var PUSH_MAX = 30, PUSH_REPRISES = 3;                // un envoi raté est repris 3 fois au plus, aux relevés suivants
var PUSH_HEURE_DEBUT = 5, PUSH_HEURE_FIN = 22;      // envois de 5 h à 21 h 59
var PUSH_FENETRE_MS = 120000, PUSH_PAR_FENETRE = 2; // 2 envois au plus par 2 minutes
var PUSH_SUJET = "https://bureauver.github.io/arvorik-appli/";   // « sub » du jeton : le site de l'appli
var PUSH_SANTE_S = 900;                              // santé : titre et lien gardés 15 min
var PUSH_TTL = 14400;                               // le service d'envoi garde le signal 4 h si le téléphone est éteint

function mod_alertes_roles_() { return ["chauffeur", "salarie", "kevin"]; }

/* ---------- P-256 en BigInt (pas de « 123n » : l'éditeur Apps Script les accepte mal) ---------- */
var PUSH_COURBE_MEMO = null;
function push_courbe_() {
  if (PUSH_COURBE_MEMO) return PUSH_COURBE_MEMO;
  var N0 = BigInt(0), N1 = BigInt(1);
  PUSH_COURBE_MEMO = {
    N0: N0, N1: N1, N2: BigInt(2), N3: BigInt(3), N4: BigInt(4), N8: BigInt(8),
    p: BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff"),
    n: BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"),
    gx: BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296"),
    gy: BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5")
  };
  return PUSH_COURBE_MEMO;
}
function push_mod_(a, m) { var r = a % m; return r < push_courbe_().N0 ? r + m : r; }
function push_inverse_(a, m) {
  var C = push_courbe_(), g = push_mod_(a, m), h = m, x = C.N1, y = C.N0;
  while (g !== C.N0) { var q = h / g, t = h - q * g; h = g; g = t; t = y - q * x; y = x; x = t; }
  return push_mod_(y, m);
}
/* coordonnées jacobiennes [X, Y, Z] ; Z = 0 : le point à l'infini. Courbe a = -3. */
function push_double_(P) {
  var C = push_courbe_(), p = C.p, X = P[0], Y = P[1], Z = P[2];
  if (Z === C.N0 || Y === C.N0) return [C.N0, C.N1, C.N0];
  var d = Z * Z % p, g = Y * Y % p, b = X * g % p;
  var a = C.N3 * push_mod_((X - d) * (X + d), p) % p;
  var X3 = push_mod_(a * a - C.N8 * b, p);
  var Z3 = push_mod_((Y + Z) * (Y + Z) - g - d, p);
  var Y3 = push_mod_(a * (C.N4 * b - X3) - C.N8 * g * g, p);
  return [X3, Y3, Z3];
}
function push_ajouter_(P, Q) {
  var C = push_courbe_(), p = C.p;
  if (P[2] === C.N0) return Q;
  if (Q[2] === C.N0) return P;
  var z1 = P[2] * P[2] % p, z2 = Q[2] * Q[2] % p;
  var u1 = P[0] * z2 % p, u2 = Q[0] * z1 % p;
  var s1 = P[1] * Q[2] % p * z2 % p, s2 = Q[1] * P[2] % p * z1 % p;
  var h = push_mod_(u2 - u1, p), r = push_mod_(s2 - s1, p);
  if (h === C.N0) return r === C.N0 ? push_double_(P) : [C.N0, C.N1, C.N0];
  var h2 = h * h % p, h3 = h * h2 % p, v = u1 * h2 % p;
  var X3 = push_mod_(r * r - h3 - C.N2 * v, p);
  var Y3 = push_mod_(r * (v - X3) - s1 * h3, p);
  return [X3, Y3, P[2] * Q[2] % p * h % p];
}
/* k × G → {x, y} */
function push_fois_g_(k) {
  var C = push_courbe_(), G = [C.gx, C.gy, C.N1], R = [C.N0, C.N1, C.N0], bits = k.toString(2), i;
  for (i = 0; i < bits.length; i++) { R = push_double_(R); if (bits.charAt(i) === "1") R = push_ajouter_(R, G); }
  var zi = push_inverse_(R[2], C.p), zi2 = zi * zi % C.p;
  return { x: R[0] * zi2 % C.p, y: R[1] * zi2 % C.p * zi % C.p };
}

/* ---------- octets (Apps Script : octets signés -128…127) ---------- */
function push_signes_(a) { return a.map(function (b) { return b > 127 ? b - 256 : b; }); }
function push_non_signes_(a) { return a.map(function (b) { return b < 0 ? b + 256 : b; }); }
function push_entier_(octets) { return BigInt("0x" + push_non_signes_(octets).map(function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("")); }
function push_octets32_(x) {
  var h = x.toString(16), a = [], i;
  while (h.length < 64) h = "0" + h;
  for (i = 0; i < 64; i += 2) a.push(parseInt(h.substr(i, 2), 16));
  return a;
}
function push_b64_(octets) { return Utilities.base64EncodeWebSafe(push_signes_(octets)).replace(/=+$/, ""); }
function push_ascii_(s) { var a = [], i; for (i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 255); return a; }
function push_sha_(texte) { return push_non_signes_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texte), Utilities.Charset.UTF_8)); }
function push_hmac_(cle, message) { return push_non_signes_(Utilities.computeHmacSha256Signature(push_signes_(message), push_signes_(cle))); }

/* ---------- ECDSA ES256, k déterministe (RFC 6979). Message en texte ASCII (le jeton). Rend r||s (64 octets). ---------- */
function push_signer_(d, message) {
  var C = push_courbe_(), e = push_entier_(push_sha_(message));
  var x = push_octets32_(d), h = push_octets32_(e % C.n), V = [], K = [], i;
  for (i = 0; i < 32; i++) { V.push(1); K.push(0); }
  K = push_hmac_(K, V.concat([0], x, h)); V = push_hmac_(K, V);
  K = push_hmac_(K, V.concat([1], x, h)); V = push_hmac_(K, V);
  for (i = 0; i < 100; i++) {
    V = push_hmac_(K, V);
    var k = push_entier_(V);
    if (k >= C.N1 && k < C.n) {
      var r = push_fois_g_(k).x % C.n;
      var s = push_inverse_(k, C.n) * push_mod_(e + r * d, C.n) % C.n;
      if (r !== C.N0 && s !== C.N0) return push_octets32_(r).concat(push_octets32_(s));
    }
    K = push_hmac_(K, V.concat([0])); V = push_hmac_(K, V);
  }
  throw new Error("Signature impossible.");
}

/* ---------- la clé VAPID ---------- */
function push_cles_() {
  var props = PropertiesService.getScriptProperties(), lire = function () {
    try { var x = JSON.parse(props.getProperty("PUSH_VAPID") || "null"); return x && x.d && x.pub ? x : null; } catch (e) { return null; }
  };
  var k = lire(); if (k) return k;
  var l = LockService.getUserLock();
  if (!l.tryLock(10000)) throw new Error("Les alertes se préparent : réessaie dans un instant.");
  try {
    k = lire(); if (k) return k;
    var C = push_courbe_(), alea = "", i;
    for (i = 0; i < 8; i++) alea += Utilities.getUuid();
    var d = push_entier_(push_sha_(alea + "|" + Date.now())) % (C.n - C.N1) + C.N1, Q = push_fois_g_(d);
    k = { d: d.toString(16), pub: push_b64_([4].concat(push_octets32_(Q.x), push_octets32_(Q.y))) };
    props.setProperty("PUSH_VAPID", JSON.stringify(k));
    return k;
  } finally { l.releaseLock(); }
}
/* jeton VAPID pour un service d'envoi (aud = son origine), valable 11 h, réutilisé 6 h (Apple : pas plus d'un neuf par heure) */
function push_jwt_(origine) {
  var k = push_cles_(), cache = CacheService.getScriptCache(), nom = "push_jwt_" + k.pub.slice(1, 13) + "_" + origine, j = cache.get(nom);
  if (j) return j;
  var tete = push_b64_(push_ascii_(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  var corps = push_b64_(push_ascii_(JSON.stringify({ aud: origine, exp: Math.floor(Date.now() / 1000) + 11 * 3600, sub: PUSH_SUJET })));
  var signe = tete + "." + corps;
  j = signe + "." + push_b64_(push_signer_(BigInt("0x" + k.d), signe));
  cache.put(nom, j, 21600);
  return j;
}

/* ---------- abonnements ---------- */
/* seulement les services d'envoi connus : le serveur n'appelle jamais une autre adresse. Rend l'origine, ou "". */
function push_origine_(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return "";
  var m = /^https:\/\/([a-z0-9.-]+)\/[A-Za-z0-9._~:\/?#\[\]@!$&'()*+,;=%-]*$/.exec(endpoint);
  if (!m) return "";
  var h = m[1];
  if (h === "fcm.googleapis.com" || h === "updates.push.services.mozilla.com" || /^([a-z0-9-]+\.)+push\.apple\.com$/.test(h) || /^([a-z0-9-]+\.)+notify\.windows\.com$/.test(h)) return "https://" + h;
  return "";
}
function push_id_(endpoint) { return push_b64_(push_sha_(endpoint)).slice(0, 22); }
function push_ids_() {
  try { var l = JSON.parse(PropertiesService.getScriptProperties().getProperty("PUSH_ABOS") || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function push_abo_(id) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("PUSH_ABO_" + id) || "null"); } catch (e) { return null; } }
function push_retirer_(ids) {
  if (!ids.length) return;
  var props = PropertiesService.getScriptProperties();
  props.setProperty("PUSH_ABOS", JSON.stringify(push_ids_().filter(function (x) { return ids.indexOf(x) < 0; })));
  ids.forEach(function (id) { props.deleteProperty("PUSH_ABO_" + id); });
}
/* a-t-on encore le droit de prévenir ce téléphone ? "oui" / "non" (personne coupée ou écran retiré) / "retirer" (téléphone retiré) */
function push_permis_(abo, actifs, droit) {
  if (abo.a && actifs && !actifs[abo.a]) return "retirer";
  var pers = personneApi_(abo.p);
  if (!pers || !pers.actif) return "non";
  var u = { prenom: pers.prenom, role: pers.role };
  if (typeof accesSemaineTestApi_ === "function" && !accesSemaineTestApi_(u.prenom, u.role)) return "non";
  return droitModuleApi_(u, droit || "melangeuse") ? "oui" : "non";
}
function push_appareils_actifs_() {
  var t = {}; appareilsListeApi_().forEach(function (a) { if (a.actif) t[a.id] = true; }); return t;
}

/* ---------- envoi ---------- */
function push_requete_(abo, sujet) {
  var k = push_cles_();
  /* pas d'en-tête Content-Length : UrlFetchApp le refuse et le pose lui-même (corps vide) */
  return { url: abo.e, method: "post", payload: "", muteHttpExceptions: true, followRedirects: false,
    headers: { TTL: String(PUSH_TTL), Urgency: "high", Topic: sujet || "ration", Authorization: "vapid t=" + push_jwt_(push_origine_(abo.e)) + ", k=" + k.pub } };
}
/* ids → codes HTTP (0 = pas parti) ; 404 et 410 : l'abonnement n'existe plus, on le retire. Un fetchAll par service d'envoi (un
   service injoignable ne bloque pas les autres), jamais un par un : la personne qui enregistre attend. rates (facultatif) reçoit les
   ids à reprendre (pas parti, 429, panne du service). */
function push_envoyer_(ids, rates, sujet) {
  var groupes = {}, vus = [], codes = [], morts = [];
  ids.forEach(function (id) {
    var abo = push_abo_(id), o = abo ? push_origine_(abo.e) : "";
    if (!o) { morts.push(id); return; }
    try { var q = push_requete_(abo, sujet); (groupes[o] = groupes[o] || []).push({ id: id, q: q }); }
    catch (e) { console.warn("push : demande impossible : " + String(e && e.message).slice(0, 100)); }
  });
  Object.keys(groupes).forEach(function (o) {
    var g = groupes[o], reps = null;
    try { reps = UrlFetchApp.fetchAll(g.map(function (x) { return x.q; })); }
    catch (e) { console.warn("push : envoi raté : " + String(e && e.message).slice(0, 100)); }
    g.forEach(function (x, i) {
      var c = 0;
      try { c = reps ? reps[i].getResponseCode() : 0; } catch (e) { c = 0; }
      codes.push(c); vus.push(x.id);
      if (c === 404 || c === 410) morts.push(x.id);
      else if (rates && (c === 0 || c === 429 || c >= 500)) rates.push(x.id);
    });
  });
  push_retirer_(morts);
  return codes;
}

/* ---------- santé : « 9801 : Élise a besoin de toi » ---------- */
/* prenoms = les personnes à prévenir. De 5 h à 22 h, sauf urgent. Rend le nombre de téléphones prévenus ; jamais d'erreur. */
function push_sante_(prenoms, titre, lien, urgent) {
  try {
    var voulus = {}; (prenoms || []).forEach(function (x) { voulus[clePersApi_(x)] = true; });
    var h = Number(Utilities.formatDate(new Date(), tzApi_(), "H"));
    if (!urgent && (h < PUSH_HEURE_DEBUT || h >= PUSH_HEURE_FIN)) return 0;
    var cache = CacheService.getScriptCache(), actifs = null, cibles = [], morts = [];
    push_ids_().forEach(function (id) {
      var abo = push_abo_(id);
      if (!abo || !abo.s) return;                                   // vieux téléphone : il afficherait « Ration changée »
      var pers = personneApi_(abo.p);
      if (!voulus[clePersApi_(abo.p)] && !(voulus[clePersApi_("kevin")] && pers && pers.role === "kevin")) return;
      if (!actifs) actifs = push_appareils_actifs_();
      var ok = push_permis_(abo, actifs, "sante");
      if (ok === "retirer") { morts.push(id); return; }
      if (ok !== "oui") return;
      cache.put("push_sante_" + id, JSON.stringify({ titre: String(titre || "").slice(0, 80), lien: String(lien || "").slice(0, 120) }), PUSH_SANTE_S);
      cibles.push(id);
    });
    push_retirer_(morts);
    if (!cibles.length) return 0;
    return push_envoyer_(cibles, null, "sante").filter(function (c) { return c >= 200 && c < 300; }).length;
  } catch (err) {
    console.warn("push santé : " + String((err && err.message) || err).slice(0, 150));
    return 0;
  }
}

/* ---------- a-t-on changé la ration ? ---------- */
function push_etat_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("PUSH_ETAT") || "{}") || {}; } catch (e) { return {}; } }
function push_etat_ecrire_(e) { PropertiesService.getScriptProperties().setProperty("PUSH_ETAT", JSON.stringify(e)); }
/* auteur = prénom de la personne qui vient d'écrire (vide : relevé automatique, changement à la main dans la feuille) */
function push_verifier_(auteur) {
  try {
    if (!push_ids_().length || typeof coderation_ !== "function") return { envoyes: 0 };
    var l = LockService.getUserLock();      // pas le verrou des écritures : personne n'attend les alertes pour enregistrer
    if (!l.tryLock(1500)) return { occupe: true };
    var cibles = [], essais = 0, auj = "", dec = "";
    try {
      var tz = tzApi_(), now = new Date(), h = Number(Utilities.formatDate(now, tz, "H"));
      auj = Utilities.formatDate(now, tz, "yyyy-MM-dd");
      var c = coderation_(tz, auj);
      dec = c && c.decision;
      if (!dec) return { envoyes: 0 };
      var e = push_etat_(), envois = (e.envois || []).filter(function (t) { return now.getTime() - t < PUSH_FENETRE_MS; });
      var heure = h >= PUSH_HEURE_DEBUT && h < PUSH_HEURE_FIN, meme = e.jour === auj && e.decision === dec;
      var attente = meme && heure && e.reprise && e.reprise.ids && e.reprise.ids.length ? e.reprise : null;
      var reprise = auteur ? null : attente;   // un envoi raté est repris par le relevé automatique, pas pendant une saisie
      if (!reprise && (e.jour !== auj || meme || !heure)) {   // noté, sans envoyer
        push_etat_ecrire_({ jour: auj, decision: dec, envois: envois, reprise: attente || undefined });
        return { envoyes: 0 };
      }
      /* qui a changé ? un seul auteur : il n'est pas prévenu ; plusieurs (« * ») : tout le monde */
      var par = e.par || "";
      if (auteur) par = (!par || clePersApi_(par) === clePersApi_(auteur)) ? auteur : "*";
      if (envois.length >= PUSH_PAR_FENETRE) {   // trop près : on garde l'ancienne décision, le prochain passage enverra la dernière
        e.envois = envois; e.par = par; push_etat_ecrire_(e);
        return { envoyes: 0, attente: true };
      }
      var actifs = push_appareils_actifs_(), morts = [];
      if (reprise) { essais = reprise.n || 0; par = ""; }
      push_ids_().filter(function (id) { return !reprise || reprise.ids.indexOf(id) >= 0; }).forEach(function (id) {
        var abo = push_abo_(id);
        if (!abo) { morts.push(id); return; }
        var ok = push_permis_(abo, actifs);
        if (ok === "retirer") morts.push(id);
        else if (ok === "oui" && !(par && par !== "*" && clePersApi_(abo.p) === clePersApi_(par))) cibles.push(id);
      });
      push_retirer_(morts);
      if (cibles.length) envois.push(now.getTime());
      push_etat_ecrire_({ jour: auj, decision: dec, envois: envois });   // noté AVANT l'envoi : jamais deux fois
    } finally { l.releaseLock(); }
    var rates = [], codes = push_envoyer_(cibles, rates);
    if (rates.length && essais < PUSH_REPRISES && l.tryLock(1500)) {
      try {
        var apres = push_etat_();
        if (apres.jour === auj && apres.decision === dec) { apres.reprise = { ids: rates, n: essais + 1 }; push_etat_ecrire_(apres); }
      } finally { l.releaseLock(); }
    }
    return { envoyes: codes.filter(function (x) { return x >= 200 && x < 300; }).length, refuses: codes.filter(function (x) { return !(x >= 200 && x < 300); }).length };
  } catch (err) {
    console.warn("push : " + String((err && err.message) || err).slice(0, 150));
    return { erreur: true };
  }
}
/* appelé par Api.gs après une écriture réussie : seulement les actions qui peuvent changer la ration */
function push_apresEcriture_(u, a) {
  try {
    var m = /^([a-z0-9_]+)\.([a-z0-9_]+)$/.exec(String(a || ""));
    if (!m) { if (a !== "validation") return; }
    else if (!/^(melangeuse|rationref|ration|aliments|lots|prepa|preparer|commande|assistant)$/.test(m[1])) return;
    else if (/^melangeuse\.(pouls|pesee|corriger|fin|bouses|lire|controler|banc|chauffeur)$|^prepa\.donnee$|^assistant\.(note|relire|noter)$/.test(a)) return;
    push_verifier_(u && u.prenom);
  } catch (e) { /* jamais d'erreur rendue à celui qui enregistre */ }
}

/* ---------- actions du téléphone ---------- */
function push_droit_(u) { if (!droitModuleApi_(u, "melangeuse")) throw new Error("Tu n'as pas accès à cet écran. Demande à Kevin."); }
function push_code_() {
  if (typeof coderation_ !== "function") return "";
  try { var tz = tzApi_(), c = coderation_(tz, Utilities.formatDate(new Date(), tz, "yyyy-MM-dd")); return (c && c.code) || ""; } catch (e) { return ""; }
}
function mod_alertes_cle_(u, p) { push_droit_(u); return { cle: push_cles_().pub }; }
/* alertes.code : demandé par le service worker au signal ; essai = true si ce téléphone vient de demander un essai */
function mod_alertes_code_(u, p) {
  push_droit_(u);
  var r = { code: push_code_() }, ep = String((p && p.endpoint) || "");
  if (ep && push_origine_(ep)) {
    var cache = CacheService.getScriptCache(), nom = "push_essai_" + push_id_(ep);
    if (cache.get(nom)) { r.essai = true; cache.remove(nom); }
    var ns = "push_sante_" + push_id_(ep), s = cache.get(ns);
    if (s) { try { r.sante = JSON.parse(s); } catch (e) { /* illisible : rien */ } cache.remove(ns); }
  }
  return r;
}
function mod_alertes_abonner_(u, p) {
  push_droit_(u);
  var ep = String((p && p.endpoint) || "");
  if (!push_origine_(ep)) throw new Error("Ce téléphone utilise un service d'alertes que l'appli ne connaît pas.");
  push_cles_();
  var props = PropertiesService.getScriptProperties(), id = push_id_(ep), app = String(u.appareilId || "");
  /* le même téléphone avec une nouvelle adresse : l'ancienne est retirée */
  push_retirer_(push_ids_().filter(function (x) {
    if (x === id) return false;
    var a = push_abo_(x); return !a || (app && a.a === app);
  }));
  var ids = push_ids_();
  if (ids.indexOf(id) < 0) {
    if (ids.length >= PUSH_MAX) throw new Error("Déjà " + PUSH_MAX + " téléphones abonnés aux alertes. Demande à Kevin.");
    ids.push(id);
  }
  props.setProperty("PUSH_ABO_" + id, JSON.stringify({ e: ep, p: u.prenom, a: app, l: texteCourtApi_(p.appareil, 60), t: new Date().toISOString(),
    s: p.sante === true || p.sante === "true" ? 1 : undefined }));
  props.setProperty("PUSH_ABOS", JSON.stringify(ids));
  /* point de départ du jour : sans lui, le premier changement serait seulement noté */
  var tz = tzApi_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  if (push_etat_().jour !== auj && typeof coderation_ === "function") {
    try { var c = coderation_(tz, auj); if (c && c.decision) push_etat_ecrire_({ jour: auj, decision: c.decision, envois: [] }); } catch (e) {}
  }
  return { abonne: true };
}
function mod_alertes_couper_(u, p) {
  var ep = String((p && p.endpoint) || ""), id = ep ? push_id_(ep) : "", abo = id ? push_abo_(id) : null;
  if (abo && (u.role === "kevin" || clePersApi_(abo.p) === clePersApi_(u.prenom))) push_retirer_([id]);
  return { coupe: true };
}
function mod_alertes_essai_(u, p) {
  push_droit_(u);
  var ep = String((p && p.endpoint) || ""), id = ep ? push_id_(ep) : "", abo = id ? push_abo_(id) : null;
  if (!abo || clePersApi_(abo.p) !== clePersApi_(u.prenom)) throw new Error("Ce téléphone n'est pas abonné. Touche « Recevoir les changements de ration ».");
  var cache = CacheService.getScriptCache();
  if (cache.get("push_essai_attente_" + id)) throw new Error("Un essai vient de partir : attends quelques secondes.");
  cache.put("push_essai_attente_" + id, "1", 10);
  cache.put("push_essai_" + id, "1", 120);
  var statut = push_envoyer_([id])[0] || 0;
  return { envoye: statut >= 200 && statut < 300, statut: statut };
}
