/* Santé – la réponse : TRAITER, ATTENDRE, « Avant de traiter », BHB ou CMT du lendemain (tâches 23 et 24).
   Ce fichier ne déclare pas de module du socle : il pose A.santeReponse, que modules/sante6.js appelle (contrat K4).
   Aucune dose, voie, durée ni délai n'est écrit ici : tout vient de l'objet donné par l'appelant. Une valeur absente
   = appeler (ou « délai pas connu, garde le lait séparé »). Jamais la veine pour un salarié. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};

/* ---------- outils ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const p2 = n => String(n).padStart(2, '0');
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const JOURS_LONGS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const RONDS = '①②③④⑤⑥⑦⑧⑨';
const arr = v => Array.isArray(v) ? v : [];
const S = () => A.sante6 || self.S6 || {};
function isoLocal(d) {
  const z = -d.getTimezoneOffset(), a = Math.abs(z);
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + (z >= 0 ? '+' : '-') + p2(Math.floor(a / 60)) + ':' + p2(a % 60);
}
/* « AAAA-MM-JJ » seul = jour du téléphone (pas minuit à Londres) */
function lireDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(String(iso || ''));
  return iso && !isNaN(d) ? d : null;
}
const jjmm = d => p2(d.getDate()) + '/' + p2(d.getMonth() + 1);
const heureTxt = d => d.getHours() + ' h' + (d.getMinutes() ? ' ' + p2(d.getMinutes()) : '');
const aHeure = iso => !/^\d{4}-\d{2}-\d{2}$/.test(String(iso));
const dateCourte = iso => { const d = lireDate(iso); return d ? JOURS[d.getDay()] + ' ' + jjmm(d) + (aHeure(iso) ? ' à ' + heureTxt(d) : '') : ''; };
const memeJour = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const plusJours = (d, n, h) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, 0, 0, 0);

/* Quand la revoir. « Matin » = 8 h ; nuit = de 20 h à 6 h. Ce sont des heures de passage, pas des délais de médicament. */
const H_MATIN = 8, NUIT_DEBUT = 20, NUIT_FIN = 6;
function dateRevoir(maintenant, revoirH, test) {
  const m = maintenant || new Date();
  const h = Number(revoirH) > 0 ? Number(revoirH) : 24;
  let d = new Date(m.getTime() + h * 3600e3);
  if (test) {                                   // un test se fait le matin, jamais le jour même
    d = plusJours(d, 0, H_MATIN);
    if (memeJour(d, m) || d <= m) d = plusJours(m, 1, H_MATIN);
  } else if (d.getHours() >= NUIT_DEBUT) d = plusJours(d, 1, H_MATIN);
  else if (d.getHours() < NUIT_FIN) d = plusJours(d, 0, H_MATIN);
  return d;
}
/* {court: 'demain', texte: 'demain matin, dim. 03/01', liste: 'dimanche matin'} */
function direRevoir(d, maintenant) {
  const m = maintenant || new Date();
  const auj = memeJour(d, m), dem = memeJour(d, plusJours(m, 1, 12));
  const matin = d.getHours() < 12, moment = matin ? 'matin' : 'vers ' + heureTxt(d);
  const jour = JOURS[d.getDay()] + ' ' + jjmm(d);
  const debut = auj ? (matin ? 'ce matin' : "aujourd'hui " + moment) : dem ? 'demain ' + moment : '';
  return {
    court: auj ? "aujourd'hui" : dem ? 'demain' : jour,
    texte: debut ? debut + ', ' + jour : jour + (matin ? ' au matin' : ' ' + moment),
    liste: (auj ? "d'aujourd'hui" : 'de ' + JOURS_LONGS[d.getDay()]) + (matin ? ' matin' : '')
  };
}

function reg(ctx, cle, def) {
  if (!ctx || typeof ctx.reglage !== 'function') return def;
  try { const v = ctx.reglage(cle, def); return v === undefined || v === null || v === '' ? def : v; } catch (e) { return def; }
}
function estDirection(ctx) {
  const u = (ctx && ctx.utilisateur) || {}, C = S().C;
  if (C && C.direction) return !!C.direction(reg(ctx, 'sante.v6.direction', (C.REGLAGES || {})['sante.v6.direction']), u.prenom, u.role);
  return u.role === 'kevin';
}
/* filet de sécurité, en plus du moteur : « jamais en veine » est une interdiction, tout le reste qui nomme la veine bloque */
function parleDeVeine(l) {
  const C = S().C || {};
  const voie = String(l.voie_texte ?? l.voie ?? '').replace(/\(?\s*jamais (en veine|dans la veine|en iv|iv)\s*\)?/ig, '');
  const veine = C.estVeine || (v => /\biv\b|i\.v|veine|veineu|jugul|perfus/i.test(String(v || '')));
  const propose = C.proposeVeine || (() => false);
  return veine(voie) || [l.dose_texte, l.points_texte, l.rythme_texte].some(propose);
}
const nombre = v => { const s = String(v ?? '').replace(/\s/g, '').replace(',', '.'); return /^(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : null; };

/* ---------- ce qui est déjà fait (un écran redessiné ou une appli rouverte ne refait rien) ---------- */
const MEMOIRE = new Map(), PAR_OBJET = new WeakMap();
const CLE_LS = 'arvorik_sr_';
function etatDe(genre, An, objet, suite) {
  /* avec un diagnostic (An.session), l'état suit le diagnostic, même si l'appelant refabrique l'objet ; sinon il suit l'objet */
  const cle = An && An.session ? [genre, An.session, An.numero, suite, new Date().toDateString()].join('|') : '';
  let e = cle ? MEMOIRE.get(cle) : PAR_OBJET.get(objet);
  if (e) return e;
  e = {cle, id: '', fait: null, promesse: null};
  if (cle) {
    try { const g = JSON.parse(localStorage.getItem(CLE_LS + cle) || 'null'); if (g) { e.id = g.id || ''; e.fait = g.fait || null; } } catch (x) { /* rien */ }
    MEMOIRE.set(cle, e);
  } else PAR_OBJET.set(objet, e);
  return e;
}
function garder(e) {
  if (!e.cle) return;
  try { localStorage.setItem(CLE_LS + e.cle, JSON.stringify({id: e.id, fait: e.fait, t: Date.now()})); } catch (x) { /* rien */ }
}
(function menage() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CLE_LS) && Date.now() - ((JSON.parse(localStorage.getItem(k) || '{}')).t || 0) > 3 * 864e5) localStorage.removeItem(k);
    }
  } catch (x) { /* rien */ }
})();

/* ---------- morceaux communs ---------- */
function monter(el, html) { el.innerHTML = '<div class="s6 sr">' + html + '</div>'; return el.firstElementChild; }
const q = (r, s) => r.querySelector(s);
const qa = (r, s) => Array.from(r.querySelectorAll(s));
const sur = (r, s, f, ev) => { const n = q(r, s); if (n) n.addEventListener(ev || 'click', f); };
function haut(An, appeler) {
  return '<div class="s6-haut"><button type="button" class="s6-retour">‹ Retour</button><span class="s6-num">' + esc(An && An.numero) + '</span>'
    + (appeler ? '<button type="button" class="s6-appel">☎ Appeler</button>' : '<span class="sr-vide"></span>') + '</div>';
}
/* un bouton qui arrive sous le doigt n'écoute qu'après une demi-seconde (un double toucher ne passe pas l'écran) */
function boutonFini(r, fini) {
  const b = q(r, '.sr-fini'); if (!b) return;
  const t = Date.now();
  b.addEventListener('click', () => { if (Date.now() - t < 500 || b.disabled) return; b.disabled = true; fini && fini(); });
}

/* « Déjà donné : Produit Y le 30/12 et le 31/12 · aimant le 05/01/2026 » */
function donnes(liste, aimants) {
  const par = new Map(), aim = new Set(arr(aimants).filter(Boolean));
  arr(liste).forEach(d => {
    if (!d || !d.produit || !lireDate(d.date)) return;
    if (/aimant/i.test(d.produit)) { aim.add(d.date); return; }
    if (!par.has(d.produit)) par.set(d.produit, new Set());
    par.get(d.produit).add(String(d.date).slice(0, 10));
  });
  const joindre = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];
  const groupes = Array.from(par, ([p, dates]) => {
    const t = Array.from(dates).sort();
    return {dernier: t[t.length - 1], texte: esc(p) + ' ' + joindre(t.map(x => 'le ' + jjmm(lireDate(x))))};
  });
  aim.forEach(x => { const d = lireDate(x); if (d) groupes.push({dernier: String(x), texte: 'aimant le ' + jjmm(d) + '/' + d.getFullYear(), aimant: true}); });
  if (!groupes.length) return '';
  groupes.sort((a, b) => b.dernier.localeCompare(a.dernier));
  /* l'aimant reste toujours visible (il ne se redonne pas) */
  const vus = groupes.filter(g => g.aimant).concat(groupes.filter(g => !g.aimant).slice(0, 4));
  const reste = groupes.filter(g => !vus.includes(g));
  return '<div class="sr-donnes"><b>Déjà donné :</b> ' + groupes.filter(g => vus.includes(g)).map(g => g.texte).join(' · ')
    + (reste.length ? '<details><summary>Tout voir</summary>' + reste.map(g => g.texte).join(' · ') + '</details>' : '') + '</div>';
}

/* ---------- 1. avant de traiter ---------- */
const GARDES = [['aucune', 'Non, aucune'], ['couchee', 'Elle est couchée'], ['abattue', 'Elle est très abattue'], ['reforme', 'Elle va partir en réforme'], ['ne_sait_pas', 'Je ne sais pas']];
function gardes(el, An, o) {
  const r = monter(el, haut(An, !!o.appeler)
    + '<h2>Avant de traiter ' + esc(An && An.numero) + '</h2><p class="s6-q">Une de ces choses est-elle vraie ?</p><div class="s6-reps">'
    + GARDES.map(([c, t]) => '<button type="button" class="s6-rep' + (c === 'aucune' ? ' principal' : '') + '" data-c="' + c + '">' + t + '</button>').join('') + '</div>');
  let choisi = false;
  qa(r, '[data-c]').forEach(b => b.addEventListener('click', () => {
    if (choisi) return; choisi = true;
    qa(r, '[data-c]').forEach(x => { x.disabled = true; });
    o.choix(b.dataset.c);
  }));
  sur(r, '.s6-retour', () => o.retour && o.retour());
  sur(r, '.s6-appel', () => o.appeler());
}

/* ---------- 2. traiter ---------- */
function delais(T) {
  const fin = (T && T.fin) || {};
  const bloc = (d, quoi) => {
    const lait = quoi === 'lait';
    if (d && d.attend === 'velage') return '<div class="sr-fin"><b>' + (lait ? 'Lait' : 'Viande') + ' : la date sera calculée au vrai vêlage.</b>' + (d.texte ? '<small>' + esc(d.texte) + '</small>' : '') + '</div>';
    const date = d && !d.inconnu ? dateCourte(d.iso) : '';
    if (!d || d.inconnu || (!date && !d.texte))
      return '<div class="sr-fin sr-inconnu">' + (lait ? 'Lait : délai pas connu. Garde le lait séparé.' : 'Viande : délai pas connu. Demande à Kevin avant tout départ.') + '</div>';
    if (date) return '<div class="sr-fin"><span>' + (lait ? "Lait à jeter jusqu'au" : 'Pas de viande avant le') + '</span> <b>' + esc(date) + '</b></div>';
    return '<div class="sr-fin"><b>' + (lait ? 'Lait' : 'Viande') + ' : ' + esc(d.texte) + '</b></div>';
  };
  return bloc(fin.lait, 'lait') + bloc(fin.viande, 'viande');
}
function traiter(el, T, o) {
  const An = T.An || {}, ctx = o.ctx, direction = estDirection(ctx);
  const auRobot = !(T.au_robot === false || An.cat === 'veau' || An.cat === 'genisse');
  const lignes = arr(T.lignes).map(l => {
    const etat = l.bloque ? 'bloque' : (!direction && parleDeVeine(l)) ? 'veine' : !String(l.dose_texte ?? '').trim() ? 'sans_dose' : 'ok';
    return {l, etat};
  });
  const bonnes = lignes.filter(x => x.etat === 'ok');
  const E = etatDe('traiter', An, T, String(T.carte) + ':' + arr(T.lignes).map(l => l.ligne).join(','));
  const apres = Date.now() + 3600e3;          // « à refaire » : ce qui est plus tard que le geste d'aujourd'hui
  const suites = l => arr(l.jours).filter(j => { const d = lireDate(j); return d && (aHeure(j) ? d.getTime() > apres : !memeJour(d, new Date()) && d > new Date()); }).map(dateCourte);
  if (E.fait) return ecranFait();

  const carteLigne = ({l, etat}, i) => {
    let h = '<div class="s6-l sr-l sr-' + etat + '"><div class="s6-l-h"><b>' + RONDS.charAt(i) + ' ' + esc(l.produit_nom || l.produit) + '</b>'
      + (etat === 'ok' && l.voie_texte ? '<span class="s6-voie">' + esc(l.voie_texte) + '</span>' : '') + '</div>';
    if (l.pourquoi) h += '<div class="sr-pourquoi">' + esc(l.pourquoi) + '</div>';
    if (etat === 'bloque') {
      const des = l.bloque.des ? dateCourte(l.bloque.des) : '';
      h += '<div class="sr-non">' + esc(l.bloque.texte || 'Déjà fait.') + (des && !/prochaine/i.test(l.bloque.texte || '') ? ' Prochaine fois : ' + esc(des) + '.' : '') + '</div>';
    } else if (etat === 'veine') h += '<div class="sr-non">Pas par un salarié : appelle</div>';
    else if (etat === 'sans_dose') h += '<div class="sr-non">Pas de dose : appelle</div>';
    else {
      h += '<div class="s6-dose' + (String(l.dose_texte).length > 14 ? ' long' : '') + '">' + esc(l.dose_texte) + '</div>';
      if (l.points_texte) h += '<div class="s6-pts">' + esc(l.points_texte) + '</div>';
      if (l.rythme_texte) h += '<div class="s6-pts">' + esc(l.rythme_texte) + '</div>';
      const s = suites(l);
      if (s.length) h += '<div class="s6-quand">À refaire : ' + s.map(esc).join(' · ') + '</div>';
    }
    arr(l.alertes).forEach(a => { h += '<div class="' + (a.niveau === 'orange' ? 'sr-orange' : 'sr-gris') + '">' + esc(a.texte) + '</div>'; });
    if (etat === 'ok' && l.noter_quantite)
      h += '<label class="sr-qte">Quantité donnée<input type="text" inputmode="decimal" autocomplete="off" maxlength="8" data-q="' + i + '"><em>' + esc(l.unite) + '</em></label>';
    if (arr(l.ecartes).length)
      h += '<details class="sr-ecartes"><summary>Pourquoi pas un autre ?</summary>' + l.ecartes.map(x => '<p><b>' + esc(x.produit_nom) + '</b> : ' + esc(x.raison) + '</p>').join('') + '</details>';
    if (o.pasTrouve) h += '<button type="button" class="s6-lien sr-pas" data-p="' + i + '">Pas trouvé dans l\'armoire</button>';
    return h + '</div>';
  };

  const r = monter(el, haut(An, !!o.appeler)
    + '<h1 class="sr-titre">TRAITER</h1>'
    + '<p class="sr-carte">' + esc(T.carte_nom) + (T.carte ? ' · carte ' + esc(T.carte) : '') + '</p>'
    + donnes(An.donnes, An.aimants)
    + arr(T.avertissements).map(x => '<div class="sr-orange">' + esc(x) + '</div>').join('')
    + lignes.map(carteLigne).join('')
    + arr(T.a_demander_a_kevin).map(x => '<div class="sr-gris">Aussi sur la carte : ' + esc(x.titre) + (x.texte ? ' — ' + esc(x.texte) : '') + '. Demande à Kevin ou Xavier.</div>').join('')
    + (bonnes.length ? delais(T) : '')
    + (arr(T.consignes).length ? '<ul class="s6-consignes">' + T.consignes.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '')
    + arr(T.mention).map(x => '<p class="sr-mention">' + esc(x) + '</p>').join('')
    + '<div class="sr-bas">' + (bonnes.length
      ? '<label class="s6-coche sr-horizon"><input type="checkbox"><span>' + (auRobot ? 'Saisi dans Horizon, lait séparé' : 'Saisi dans Horizon') + '</span></label>'
        + '<div class="sr-msg" role="alert"></div><button type="button" class="s6-rep principal valider sr-fait" disabled>C\'est fait</button>'
      : '<button type="button" class="s6-rep sr-retour-bas">Retour</button>') + '</div>');

  sur(r, '.s6-retour', () => o.retour && o.retour());
  sur(r, '.sr-retour-bas', () => o.retour && o.retour());
  sur(r, '.s6-appel', () => o.appeler());
  qa(r, '.sr-pas').forEach(b => b.addEventListener('click', () => { const l = lignes[+b.dataset.p].l; o.pasTrouve(l.ligne, l); }));
  if (!bonnes.length) return;

  const coche = q(r, '.sr-horizon input'), bouton = q(r, '.sr-fait'), msg = q(r, '.sr-msg'), champs = qa(r, '[data-q]');
  const quantites = () => {
    const out = {};
    for (const c of champs) { const n = nombre(c.value); if (!(n > 0)) return null; out[lignes[+c.dataset.q].l.ligne] = n; }
    return out;
  };
  const juger = () => {
    const ok = coche.checked && !!quantites();
    q(r, '.sr-horizon').classList.toggle('ok', coche.checked);
    bouton.disabled = !!E.promesse || !ok;
    msg.textContent = coche.checked && !quantites() && !E.promesse ? 'Note la quantité donnée.' : '';
  };
  coche.addEventListener('change', juger);
  champs.forEach(c => c.addEventListener('input', juger));

  const suivre = () => {
    coche.checked = true; coche.disabled = true; champs.forEach(c => { c.disabled = true; });
    bouton.disabled = true; bouton.textContent = "J'enregistre…"; msg.textContent = '';
    E.promesse.then(() => { if (r.isConnected) ecranFait(); }, e => {
      if (!r.isConnected) return;
      coche.disabled = false; champs.forEach(c => { c.disabled = false; });
      bouton.textContent = "C'est fait"; juger();
      msg.textContent = (e && e.message) || "Pas enregistré. Réessaie.";
    });
  };
  bouton.addEventListener('click', () => {
    if (bouton.disabled || E.promesse || E.fait || !coche.checked) return;
    const qte = quantites(); if (!qte) return;
    bouton.disabled = true;
    /* « lignes » = celles vraiment faites : ni bloquée, ni en veine, ni sans dose */
    const envoi = {saisi_horizon: true, quantites: qte, lignes: bonnes.map(x => x.l.ligne)};
    E.promesse = new Promise(res => res(o.faire(envoi))).then(rep => {
      if (!rep || rep.ok === false) throw new Error((rep && rep.texte) || 'Pas enregistré. Réessaie.');
      E.fait = {enAttente: !!rep.enAttente, texte: String(rep.texte || '')}; E.promesse = null; garder(E);
    }).catch(e => { E.promesse = null; throw e; });
    suivre();
  });
  if (E.promesse) suivre();

  function ecranFait() {
    const dates = bonnes.map(({l}) => ({nom: l.produit_nom || l.produit, s: suites(l)})).filter(x => x.s.length);
    const f = monter(el, haut(An, !!o.appeler)
      + '<div class="sr-ok" role="status">' + (E.fait.enAttente ? "C'est fait. Pas de réseau : c'est gardé dans le téléphone." : "C'est fait. Kevin et Xavier le voient.") + '</div>'
      + (E.fait.texte ? '<p>' + esc(E.fait.texte) + '</p>' : '')
      + dates.map(x => '<p class="sr-suite"><b>' + esc(x.nom) + '</b><br>À refaire : ' + x.s.map(esc).join(' · ') + '</p>').join('')
      + delais(T)
      + '<button type="button" class="s6-rep principal sr-fini">Terminé</button>');
    sur(f, '.s6-retour', () => o.retour && o.retour());
    sur(f, '.s6-appel', () => o.appeler());
    boutonFini(f, o.fini);
  }
}

/* ---------- 3. attendre ---------- */
const GESTE_TEST = {bhb: 'faire le BHB', cmt: 'faire le CMT', temperature: 'prendre la température'};
const VOIE_DITE = {drench: 'à la sonde', orale: 'par la bouche', bolus: 'en bolus'};
/* appeler quand l'appelant n'a pas donné o.appeler : l'écran APPELER s'il est là, sinon les numéros réglés */
function appelerAttendre(el, args, o) {
  if (o.appeler) return o.appeler();
  const revenir = () => attendre(el, args, o);
  if (A.santeAppel && A.santeAppel.ouvrir)
    return A.santeAppel.ouvrir(el, {An: args.An, Res: Object.assign({}, args.Res, {reponse: 'APPELER', raison: 'Je suis inquiet'})}, {ctx: o.ctx, retour: revenir, fini: o.fini, traiter: null});
  const r = monter(el, haut(args.An, false) + '<h2>Appelle Kevin ou Xavier</h2><p>S\'ils sont absents, demande conseil au vétérinaire par téléphone.</p><div class="s6-tels">'
    + [['kevin', 'Kevin'], ['xavier', 'Xavier'], ['clinique', 'Le vétérinaire']].map(([cle, nom]) => {
      const tel = String(reg(o.ctx, 'sante.tel.' + cle, '')).replace(/[^\d+]/g, '');
      return tel ? '<a class="s6-tel" href="tel:' + esc(tel) + '"><b>☎ ' + nom + '</b></a>'
        : '<span class="s6-tel off"><b>☎ ' + nom + '</b><small>numéro pas encore réglé</small></span>';
    }).join('') + '</div>');
  sur(r, '.s6-retour', revenir);
}
function attendre(el, args, o) {
  const An = args.An || {}, Res = args.Res || {}, ctx = o.ctx, maintenant = new Date();
  const E = etatDe('attendre', An, args.Res || An, String(Res.case || An.case || Res.raison || ''));
  const uid = p => { const u = S().outils && S().outils.uid; return u ? u(p) : p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  if (!E.id) { E.id = uid('att'); garder(E); }
  const revoirH = Res.revoir_h || Number(reg(ctx, 'sante.attendre.revoir_h', 24)) || 24;
  const rv = dateRevoir(maintenant, revoirH, !!Res.test), dit = direRevoir(rv, maintenant);
  const geste = Res.geste || GESTE_TEST[Res.test] || '';
  let signes = arr(Res.signes).filter(Boolean);
  const P = args.P || o.P;
  if (!signes.length && P && S().reponse && S().reponse.signesAppel) {
    try { signes = arr(S().reponse.signesAppel(P, An.cat)); } catch (e) { signes = []; }
  }
  const pr = args.propylene && args.propylene.ok !== false && args.propylene.produit_nom !== undefined ? args.propylene : null;
  const veine = pr && !estDirection(ctx) && parleDeVeine({voie_texte: pr.voie_texte || pr.voie, dose_texte: pr.texte});
  const dosee = pr && !veine && Number(pr.quantite) > 0 && pr.unite;
  if (E.fait) return ecranNote();

  let prop = '';
  if (pr && !dosee) prop = '<div class="sr-prop"><div class="sr-non">' + esc(pr.produit_nom) + ' : ' + (veine ? 'pas par un salarié : appelle' : 'pas de dose : appelle') + '</div></div>';
  else if (pr) {
    const voie = VOIE_DITE[pr.voie] || pr.voie_texte || pr.voie || '';
    prop = '<div class="sr-prop"><p><b>À donner maintenant :</b> ' + esc(pr.produit_nom) + ', ' + esc(String(pr.quantite).replace('.', ',')) + ' ' + esc(pr.unite) + ' ' + esc(voie) + '</p>'
      + '<label class="s6-coche sr-donne"><input type="checkbox"><span>Donné</span></label>'
      + '<button type="button" class="s6-lien sr-peux-pas">Je ne peux pas le donner</button><div class="sr-non sr-alors" hidden>Alors appelle Kevin ou Xavier.</div></div>';
  }
  const r = monter(el, haut(An, true)
    + '<h1 class="sr-titre sr-att">ATTENDRE</h1>'
    + '<p class="sr-raison">Pourquoi : ' + esc(Res.raison) + '</p>'
    + donnes(An.donnes, An.aimants) + prop
    + '<p class="sr-revoir">La revoir : <b>' + esc(dit.texte) + '</b></p>'
    + (geste ? '<p>Ce jour-là : ' + esc(geste) + '</p>' : '')
    + (signes.length ? '<div class="sr-signes"><b>Appelle avant si :</b><ul>' + signes.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '')
    + '<div class="sr-bas"><div class="sr-msg" role="alert"></div>'
    + '<button type="button" class="s6-rep principal sr-daccord">D\'accord, je la revois ' + esc(dit.court) + '</button>'
    + '<button type="button" class="s6-rep danger sr-inquiet">Je suis inquiet : appeler</button></div>');

  const coche = q(r, '.sr-donne input'), bouton = q(r, '.sr-daccord'), msg = q(r, '.sr-msg');
  sur(r, '.s6-retour', () => o.retour && o.retour());
  sur(r, '.s6-appel', () => appelerAttendre(el, args, o));
  sur(r, '.sr-inquiet', () => appelerAttendre(el, args, o));
  if (coche) coche.addEventListener('change', () => { q(r, '.sr-donne').classList.toggle('ok', coche.checked); if (coche.checked) q(r, '.sr-alors').hidden = true; });
  sur(r, '.sr-peux-pas', () => { coche.checked = false; q(r, '.sr-donne').classList.remove('ok'); q(r, '.sr-alors').hidden = false; });

  const suivre = () => {
    bouton.disabled = true; bouton.textContent = "J'enregistre…"; msg.textContent = ''; if (coche) coche.disabled = true;
    E.promesse.then(() => { if (r.isConnected) ecranNote(); }, e => {
      if (!r.isConnected) return;
      bouton.disabled = false; bouton.textContent = "D'accord, je la revois " + dit.court; if (coche) coche.disabled = false;
      msg.textContent = (e && e.message) || 'Pas enregistré. Réessaie.';
    });
  };
  bouton.addEventListener('click', () => {
    if (bouton.disabled || E.promesse || E.fait) return;
    bouton.disabled = true;
    const donne = !!(coche && coche.checked);
    const charge = {
      _ecriture: true, _id: E.id, id: E.id, animal: An.numero, categorie: An.cat, pourquoi: Res.raison || '', revoir_le: isoLocal(rv),
      geste, test: Res.test || '', signes, case: Res.case || An.case || '', diagnostic: An.session || '',
      propylene: donne ? {ligne: pr.ligne, produit: pr.produit, produit_nom: pr.produit_nom, quantite: pr.quantite, unite: pr.unite, voie: pr.voie, fait_le: isoLocal(new Date())} : null
    };
    E.promesse = new Promise(res => res(ctx.api('sante.attendre', charge))).then(rep => {
      if (rep && rep.ok === false) throw new Error(rep.texte || 'Pas enregistré. Réessaie.');
      E.fait = {enAttente: !!(rep && rep.enAttente), liste: dit.liste}; E.promesse = null; garder(E);
    }).catch(e => { E.promesse = null; throw e; });
    suivre();
  });
  if (E.promesse) suivre();

  function ecranNote() {
    const f = monter(el, haut(An, true)
      + '<div class="sr-ok" role="status">Noté. Elle sera dans la liste ' + esc(E.fait.liste) + '.' + (E.fait.enAttente ? " Pas de réseau : c'est gardé dans le téléphone." : '') + '</div>'
      + '<button type="button" class="s6-rep principal sr-fini">Terminé</button>');
    sur(f, '.s6-retour', () => o.retour && o.retour());
    sur(f, '.s6-appel', () => appelerAttendre(el, args, o));
    boutonFini(f, o.fini);
  }
}

/* ---------- 4. le BHB ou le CMT du lendemain ---------- */
const QUARTIERS = [['AVG', 'Avant gauche'], ['AVD', 'Avant droit'], ['ARG', 'Arrière gauche'], ['ARD', 'Arrière droit']];
const DIT_PROPYLENE = 'Une dose de propylène a été donnée avant ce test.';
function test(el, args, o) {
  const attente = args.attente || {}, An = args.An || {}, ctx = o.ctx, sorte = String(attente.test || '');
  let parti = false;
  /* envoyé sans faire attendre : sans réseau, le socle le garde ; un refus du serveur s'affiche en haut, sans bloquer la suite */
  const noter = (resultat, valeur) => {
    if (!attente.id) return;
    const charge = {_ecriture: true, _id: ['attf', attente.id, resultat, valeur === undefined ? '' : valeur, new Date().toDateString().replace(/ /g, '')].join('_'), id: attente.id, resultat};
    if (valeur !== undefined) charge.valeur = valeur;
    if (attente.propylene_fait && resultat === 'fait') charge.texte = DIT_PROPYLENE;
    new Promise(res => res(ctx.api('sante.attente_faite', charge))).catch(e => { if (ctx.bandeau) ctx.bandeau('Test pas enregistré : ' + ((e && e.message) || 'erreur'), 'w'); });
  };
  const titre = sorte === 'bhb' ? 'BHB' : sorte === 'cmt' ? 'CMT' : 'La revoir';
  let corps;
  if (sorte === 'bhb') corps = '<label class="sr-qte sr-bhb">Résultat du BHB<input type="text" inputmode="decimal" autocomplete="off" maxlength="5"></label>';
  else if (sorte === 'cmt') corps = '<p class="s6-q">Quels quartiers sont positifs ?</p><div class="s6-quartiers">'
    + QUARTIERS.map(([c, t]) => '<button type="button" class="s6-rep" aria-pressed="false" data-k="' + c + '">' + t + '</button>').join('') + '</div>'
    + '<button type="button" class="s6-rep sr-aucun" aria-pressed="false">Aucun quartier positif</button>';
  else corps = '<p class="s6-q">' + esc(attente.geste || GESTE_TEST[sorte] || 'Regarde-la.') + '</p>';
  const r = monter(el, haut(An, !!o.appeler) + '<h2>' + titre + ' de ' + esc(An.numero) + '</h2>'
    + (attente.propylene_fait ? '<div class="sr-orange">' + DIT_PROPYLENE + '</div>' : '')
    + corps + '<div class="sr-msg" role="alert"></div><button type="button" class="s6-rep principal sr-suite-b">Continuer</button>'
    + '<button type="button" class="s6-rep sr-peux-pas">Je ne peux pas aujourd\'hui</button>');
  const msg = q(r, '.sr-msg');
  sur(r, '.s6-retour', () => o.retour && o.retour());
  sur(r, '.s6-appel', () => o.appeler());
  const choisis = () => qa(r, '[data-k][aria-pressed=true]').map(b => b.dataset.k);
  const aucun = q(r, '.sr-aucun');
  qa(r, '[data-k]').forEach(b => b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    aucun.setAttribute('aria-pressed', 'false'); msg.textContent = '';
  }));
  if (aucun) aucun.addEventListener('click', () => {
    qa(r, '[data-k]').forEach(b => b.setAttribute('aria-pressed', 'false'));
    aucun.setAttribute('aria-pressed', 'true'); msg.textContent = '';
  });
  const finir = () => { parti = true; qa(r, '.sr-suite-b, .sr-peux-pas').forEach(b => { b.disabled = true; }); };
  sur(r, '.sr-suite-b', () => {
    if (parti) return;
    let valeur, rep = {};
    if (sorte === 'bhb') {
      const n = nombre(q(r, '.sr-bhb input').value);
      if (n === null || n > 10) { msg.textContent = 'Écris le résultat, entre 0 et 10.'; return; }
      valeur = n; rep = {bhb: n};
    } else if (sorte === 'cmt') {
      const l = choisis();
      if (!l.length && aucun.getAttribute('aria-pressed') !== 'true') { msg.textContent = 'Touche un quartier, ou « Aucun quartier positif ».'; return; }
      valeur = l.join(',') || 'aucun'; rep = {cmt: l};
    }
    finir(); noter('fait', valeur); o.suite && o.suite(rep);
  });
  sur(r, '.sr-bhb input', () => { msg.textContent = ''; }, 'input');
  sur(r, '.sr-peux-pas', () => { if (parti) return; finir(); noter('impossible'); o.fini && o.fini(); });
}

/* ---------- réglages (K9), ajoutés au module sante sans rien écraser ---------- */
const REGLAGES = {
  'sante.gestes.pause': {defaut: 'echantillon ; flancs ; respirations', titre: 'Santé : gestes pas demandés pour le moment (echantillon ; flancs ; respirations)'},
  'sante.gestes.pause_fin': {defaut: '2027-01-16', titre: 'Santé : date (AAAA-MM-JJ) où ces gestes sont redemandés'},
  'sante.echantillon.pour': {defaut: '', defautTexte: 'vide = personne', titre: 'Santé : vaches pour qui Kevin demande un échantillon de lait (numéro@AAAA-MM-JJ, séparés par ;)'},
  'sante.attendre.revoir_h': {defaut: 24, titre: 'Santé : ATTENDRE, revoir la vache après ces heures (la nuit : le lendemain matin)'}
};
const m = A.modules && A.modules.sante;
if (m) { m.reglages = m.reglages || {}; Object.keys(REGLAGES).forEach(k => { if (!(k in m.reglages)) m.reglages[k] = REGLAGES[k]; }); }

A.santeReponse = {traiter, attendre, gardes, test, donnes, dateRevoir, direRevoir};
})();
