/* Arvorik v0.3 – écrans INTÉGRÉS au socle : les écrans de la v0.2 encore utiles, écrits comme des modules.
   Les écrans v0.2 Refus, Pesée, 6 h et Valider sont RETIRÉS : les modules refus et melangeuse les remplacent.
   Restent (aucun module équivalent pour l'instant) :
   - tableau     (Alimentation, Kevin) : indicateurs du jour (aucun prix)
   - vaches_voir (Santé) : liste du passage santé de 5 h 30, lecture seule
   + la carte « Mes tâches du jour » de l'accueil (v0.5 : seulement si le module « Ma journée » n'est pas là),
   et les réponses du mode démo des actions v0.2 « jour » et « tache ».
   v0.6.0 (santé v6, lot 6) : quand la santé v6 est ouverte pour la personne (ARVORIK.sante6, réglage sante.v6.ouvert_pour),
   « Bovins à consulter » montre « Le robot dit » et « Piste » (arbre de l'encyclopédie v6) à la place du premier diagnostic,
   les sections « À continuer aujourd'hui » et « Lait jeté », le bandeau « Santé du troupeau », et ouvre le diagnostic v6
   (ctx.aller('sante', {diag6})). v6 fermée : l'écran v0.5 reste exactement le même.
   v0.6.1 (lot b, « Note globale partie 3 » § 4 b et c, décisions de Kevin du 20/12) :
   - carte d'attention en UNE ligne, calculée par le serveur (SanteAttention.gs, bloc « attention » de la liste santé) :
     « Suspicion mammite · arrière gauche · grave » ; plus de « premier diagnostic de Claude », plus d'alerte du robot en double,
     plus de niveau d'attention répété (v6 ouverte ; l'écran v0.5 garde son contenu) ;
   - trois boutons sur chaque vache, avant toute question : [Diagnostic] [Note ou vocal] [Autre] (v6 ouverte ou fermée).
     Note et Autre : texte ou dictée → action assistant.note (contrat avec le lot e ; passe par la file hors réseau) ; la réponse
     de Claude s'affiche (message, délai viande qui bloque le départ, réformée, diagnostic arrêté) ; jamais bloquant ;
   - vache grave : « Diagnostic obligatoire » (la note reste possible) ; vache qui s'aggrave après une note, ou note grave :
     pas de note rapide, températures rectale ET vaginale d'abord (vaches_voir.temperatures), puis diagnostic complet ;
   APPLI-18 (H-1) : un pré-diagnostic sur CHAQUE carte (« On pense à : … »), ce qui a déjà été donné, ce qui est fait
   aujourd'hui, et l'ordre : Urgences, À voir aujourd'hui, Contrôles, À pousser au robot, Faites aujourd'hui, Suivies par Horizon.
   - une vache vue avec une note sort de la liste (« Vues avec une note ») ; Kevin et Xavier voient la trace des notes. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.integres = A.integres || {};
const IC = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

/* ---------- la journée (action « jour » de l'API v0.2), partagée par les écrans intégrés ---------- */
let J = null, Jt = 0, Jp = null;
function jour(ctx, force) {
  if (!force && J && Date.now() - Jt < 60000) return Promise.resolve(J);
  if (!Jp) Jp = ctx.api('jour').then(r => { J = r; Jt = Date.now(); return J; }).finally(() => { Jp = null; });
  return Jp;
}
async function ecrire(ctx, action, d, zone) {
  try {
    const r = await ctx.api(action, {...d, _ecriture: true});
    if (r.enAttente) { if (zone) zone.innerHTML = '<div class="alert w">Pas de réseau : gardé, envoyé au retour du réseau.</div>'; return r; }
    J = r; Jt = Date.now(); return r;
  } catch (e) { if (zone) zone.innerHTML = `<div class="alert b">${ctx.esc(e.message)}</div>`; else ctx.bandeau(e.message); return null; }
}
/* ---------- tableau du jour (Kevin) : indicateurs de la mélangeuse, aucun prix ----------
   v0.6.4 : les chiffres viennent de la feuille mélangeuse en service, avec sa date (dernière distribution qu'elle connaît), en orange
   au-delà de 2 jours. Vieux serveur (réponse sans « source » : vieille copie de la base) ou feuille illisible : chiffres cachés, et on le dit. */
const frDate = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
function etatFeuille(R) {
  if (!R.source) return {montrer: false, html: '<div class="alert w">Chiffres cachés : le serveur n\'est pas encore à jour, il lit une vieille copie de la feuille.</div>'};
  if (R.source === 'indisponible') return {montrer: false, html: '<div class="alert w">Feuille mélangeuse indisponible : pas de chiffres pour l\'instant.</div>'};
  const d = /^\d{4}-\d{2}-\d{2}$/.test(R.date_feuille || '') ? R.date_feuille : '', n = new Date();
  if (!d) return {montrer: true, html: '<div class="alert w">Feuille sans date connue : vérifie les chiffres.</div>'};
  const age = Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.parse(d + 'T00:00:00Z')) / 864e5);
  return {montrer: true, html: age > 2 ? `<div class="alert w"><b>Feuille du ${frDate(d)}</b> : dernière distribution notée il y a ${age} jours. Ces chiffres sont vieux.</div>` : `<p class="mut">Feuille du ${frDate(d)}</p>`};
}
A.integres.tableau = {
  titre: 'Tableau', groupe: 'alim', roles: ['kevin'], integre: true,
  icone: IC('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  async rendre(el, ctx) {
    const {esc} = ctx, j = await jour(ctx), R = j.reglage || {}, F = etatFeuille(R);
    const t = (a, v, s) => `<div class="tile"><span>${esc(a)}</span><b>${esc(v)}</b><span>${esc(s)}</span></div>`;
    const P = j.refus && j.refus.porcherie, al = F.montrer ? (j.alertes || []).slice() : [];
    if (P !== undefined && P !== null && P !== '' && Number(P) < 72) al.unshift({niveau: 'b', texte: `Porcherie : la ration ne tient plus que ${P} h (sous 3 jours).`});
    el.innerHTML = `<h2>Tableau du jour</h2>${F.html}${!F.montrer ? '' : `<p class="mut">VL à la traite : ${esc(R.vaches || '—')}</p><div class="tiles">
      ${t('Ration du jour', R.pctRetenu || '—', 'calculé ' + (R.pctCalcule || '—'))}${t('Rumination VL', (R.rumination || '—') + ' min', 'repère 560-580')}
      ${t('Lait 50-200 j', (R.lait50200 || '—') + ' kg', 'par VL')}${t('Concentré robot', (R.concentreRobot || '—') + ' kg', 'par VL')}
      ${t('Distribution', R.distribAujourdhui || '—', 'auge vide vers ' + (R.augeVide || '—'))}${t('Bouses', R.bouses || '—', 'question de 6 h')}</div>`}
      <div class="card" style="margin-top:12px"><h3>À regarder</h3>${al.map(a => `<div class="alert ${esc(a.niveau || 'w')}">${esc(a.texte)}</div>`).join('') || (F.montrer ? '<div class="alert o">Rien à signaler.</div>' : '<p class="mut">Rien d\'autre à montrer sans la feuille.</p>')}</div>
      <p class="mut">${F.montrer ? 'Source : feuille mélangeuse en service, lue le ' : 'Vérifié le '}${esc(j.maj || '')}</p>`;
  }
};

/* ---------- Bovins à consulter (v0.5.3, demande de Kevin du 07/12/2026 ; remplace « Vaches à voir ») ----------
   En premier dans Santé. Réunit : les vaches de la liste Horizon (passage santé) avec le premier diagnostic de Claude
   (A.arbres.prediagnostic), les bovins signalés par un salarié, les soins dont le contrôle est dû (sauf si Horizon montre
   que la vache s'est rétablie : A.arbres.retablie) et les veaux notés malades. Toucher un bovin ouvre le diagnostic guidé
   du module Santé (températures, tri rapide, conclusion, traitements de la ferme à valider par le vétérinaire, fiche de soin).
   Le nom interne reste « vaches_voir » (droits et liens déjà donnés). */
const CAT_TXT = c => /veau/i.test(c || '') ? 'veau' : /g[ée]nisse/i.test(c || '') ? 'génisse' : 'vache';
const jj = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] : String(iso || ''); };
let BV = null, BVt = 0;
/* santé 1 (SD-7, SD-9) : de quand date la liste, en jours du calendrier (pas en heures) :
   {etat: 'jour' | 'vieille' | 'sans_date' | 'absente', texte} ; absente = pas reçue ou illisible : on ne sait rien, jamais « rien à voir » */
const PAS_RECUE = 'La liste d\'Horizon n\'est pas arrivée. On ne sait pas s\'il y a des vaches à voir. Préviens Kevin.';
function dateListe(S) {
  if (!S || S.erreur || !Array.isArray(S.vaches)) return {etat: 'absente', texte: PAS_RECUE};
  const d = S && S.genere ? new Date(String(S.genere).replace(' ', 'T')) : null;
  if (!d || isNaN(d.getTime())) return {etat: 'sans_date', texte: 'Liste sans date'};
  const minuit = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((minuit(new Date()) - minuit(d)) / 864e5);
  const h = d.getHours() + ' h ' + p2i(d.getMinutes()), le = p2i(d.getDate()) + '/' + p2i(d.getMonth() + 1);
  if (n === 0) return {etat: 'jour', texte: 'Horizon lu à ' + h};
  if (n === 1) return {etat: 'vieille', texte: 'Horizon lu hier à ' + h};
  return {etat: 'vieille', texte: 'Horizon lu le ' + le + ' à ' + h + (n > 1 ? ' (il y a ' + n + ' jours)' : '')};
}
function blocDate(S, esc) {
  const D = dateListe(S), gros = 'font-size:18px;font-weight:800;';
  if (D.etat === 'jour') return `<p style="${gros}margin:0 2px 4px">${esc(D.texte)}</p>`;
  if (D.etat === 'absente') return `<div class="alert w"><div style="${gros}">${esc(D.texte)}</div>${S && S.erreur ? `<small>${esc(S.erreur)}</small>` : ''}</div>`;
  return `<div class="alert w"><div style="${gros}">${esc(D.texte)}</div>${D.etat === 'vieille' ? 'Ce n\'est pas la liste d\'aujourd\'hui. Les vaches ont pu changer.' : 'On ne sait pas de quand elle est. Préviens Kevin.'}</div>`;
}
/* ---------- APPLI-18 : pré-diagnostic (même règle que SanteAttention.gs, pour un ancien serveur ou une réponse gardée) ---------- */
const PREDIAG_RE = /pr[eé][\s-]?diagnostic(?:\s+(?:de\s+)?claude)?\s*[:\-–—]?\s*/i;
const PREDIAG_GUERIE = /gueri|guerison|retabli|va mieux/;
const PREDIAG_REVOIR = 'Soignée, mais pas revenue à la normale : la revoir.';
const NOMS_MALADIE = {mammite: 'Mammite possible', boiterie: 'Boiterie possible', 'cétose': 'Cétose possible', 'métrite': 'Métrite possible'};
const nrmA = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const coupe120 = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > 120 ? t.slice(0, 119).trim() + '…' : t; };
const nombre = x => x === null || x === undefined || x === '' || isNaN(Number(x)) ? null : Number(x);
function nomPropre(nom) {
  const s = String(nom || '').normalize('NFC'), m = PREDIAG_RE.exec(s);
  return m ? {nom: s.slice(0, m.index).replace(/[\s\-–—(\[{:·,;\/|]+$/, ''), texte: s.slice(m.index + m[0].length).replace(/^[\s(\[]+|[\s)\]}\-–—]+$/g, '')} : {nom: nom || '', texte: ''};
}
/* part de sa normale sur 24 h : {lait: 95, ingestion: null (inconnu), rumination: 88} */
function retours(v, a) {
  const d = ((v && v.mesures) || {}).dernieres_24h || {}, no = (v && v.normale) || {}, h = a && a.retard_h, o = {};
  ['lait', 'ingestion', 'rumination'].forEach(k => { const x = nombre(d[k]), n = nombre(no[k]); o[k] = x !== null && n > 0 && !(k === 'lait' && h > 24) ? Math.round(x / n * 100) : null; });
  return o;
}
const revenue = (v, a) => { const r = retours(v, a); return r.lait >= 90 && r.ingestion >= 90; };
function prediagTel(v, a) {
  v = v || {}; a = a || {};
  const pourquoi = (v.pourquoi || []).map(x => String(x || '').normalize('NFC').trim());
  const pc = pourquoi.map(x => { const m = PREDIAG_RE.exec(x); return m && m.index === 0 ? x.slice(m[0].length).trim() : ''; }).find(Boolean) || nomPropre(v.nom).texte;
  const susp = (v.suspicions || []).map(x => String((x && x.motif) || '').trim()).filter(Boolean);
  let texte, source, autres = [];
  if (pc) { texte = pc; source = 'pc'; autres = susp; }
  else if (a.maladie) {
    texte = (NOMS_MALADIE[a.maladie] || a.maladie + ' possible') + (a.quartier_txt ? ', ' + a.quartier_txt : '');
    if (a.cause && a.cause.type === 'retard_robot') texte += ' · retard au robot' + (/\(\d+ h\)/.test(a.cause.texte || '') ? ' (' + a.cause.heures + ' h)' : '');
    source = 'regles'; autres = susp.filter(m => !nrmA(m).includes(nrmA(a.maladie)));
  } else if (susp.length) { texte = susp[0]; source = 'horizon'; autres = susp.slice(1); }
  else {
    /* un retard au robot expliqué (elle apprend, groupe) n'est pas un signe */
    const explique = a.bloc === 'a_pousser' || (a.explique || []).some(x => x && x.motif === 'retard_robot');
    const l = pourquoi.filter(x => x && !PREDIAG_RE.test(x) && !(explique && /pas venue|au robot|traite depuis/.test(nrmA(x)))).slice(0, 2).map(x => x.replace(/[\s.]+$/, ''));
    let milieu = l.length ? l.join(', ') : '';
    if (milieu) milieu = milieu.charAt(0).toUpperCase() + milieu.slice(1, 82) + '. ';
    texte = 'Pas de maladie reconnue. ' + milieu + 'À examiner.'; source = 'signes';
  }
  return gardeGuerie({texte, source, autres}, revenue(v, a));
}
/* jamais « guérie » ou « va mieux » si le lait ou l'ingestion n'est pas revenu */
function gardeGuerie(p, ok) {
  const dit = t => PREDIAG_GUERIE.test(nrmA(t));
  return {texte: coupe120(!ok && dit(p.texte) ? PREDIAG_REVOIR : p.texte), source: p.source, autres: (p.autres || []).filter(t => ok || !dit(t)).map(coupe120).slice(0, 2)};
}
/* ce que porte la carte : le serveur, sinon le téléphone ; jamais vide */
function pense(it, v) {
  const p = it.att && it.att.prediag;
  if (p && String(p.texte || '').trim()) return {texte: coupe120(p.texte), source: p.source || '', autres: (p.autres || []).filter(Boolean).slice(0, 2)};
  return prediagTel(v, it.att);
}
const penseSimple = t => gardeGuerie({texte: String(t || '').trim() || 'À examiner', source: 'dit', autres: []}, false);
const aujourdhuiJJ = d => d && !isNaN(new Date(d).getTime()) && new Date(d).toDateString() === new Date().toDateString();
const faitDuJour = it => { const f = it.att && it.att.fait; return f && f.reponse && aujourdhuiJJ(f.quand) ? f : null; };
/* dans quel groupe va la carte */
function groupeDe(it) {
  const a = it.att || {}, r = a.rang, couchee = !!it.signale && (it.signale.motifs || []).some(m => m === 'couchee' || m === 'abattue');
  const monte = a.etat === 'aggrave' || a.etat === 'grave_note';
  if (r === 'faite' && faitDuJour(it) && !couchee && !it.signeGrave && !monte && !it.revoir && !(it.appel && it.appel.urgent)) return 'faites';
  if (it.signeGrave || it.rang === 0 || a.temperatures_obligatoires || a.gravite === 'grave' || (r === 'urgence' && !faitDuJour(it)) || couchee || signaleGrave(it.signale) || (it.appel && it.appel.urgent) || it.degradee) return 'urgences';
  if (it.signale || it.attente || it.injection || it.revoir || it.a_revoir || a.sans_traite_long) return 'voir';
  if (it.type === 'controle') return 'controles';
  if (a.bloc === 'a_pousser' && !it.controle && r !== 'voir') return 'pousser';
  if (it.controle || r === 'controle') return 'controles';
  if (it.suivie) return 'suivies';
  if (it.cat !== 'veau' && !a.diagnostic_obligatoire && (r ? r === 'suivie' : a.bloc === 'en_traitement' || a.bloc === 'a_surveiller')) return 'suivies';
  return 'voir';
}
const heuresSans = it => { const a = it.att || {}, p = a.a_pousser; return Number(p && p.heures !== undefined && p.heures !== null ? p.heures : a.retard_h) || 0; };
function repartir(B) {
  const tous = [].concat(B.consulter, B.pousser || [], B.traitement || [], B.surveiller || []);
  const G = {urgences: [], voir: [], controles: [], pousser: [], faites: [], suivies: []};
  tous.forEach(it => G[groupeDe(it)].push(it));
  G.pousser.sort((a, b) => heuresSans(b) - heuresSans(a));
  return G;
}
/* peut-on dire « aucun bovin à consulter » ? seulement si la liste est là, du jour, sans mot du PC, et que tout a chargé */
const toutVu = B => dateListe(B.S).etat === 'jour' && !B.S.probleme && !B.pasCharges.length;
/* les vaches à pousser, faites ou suivies ne sont pas « rien » */
const autresGroupes = B => { const G = repartir(B); return [['pousser', 'à pousser'], ['faites', 'faites aujourd\'hui'], ['suivies', 'suivies']].filter(g => G[g[0]].length).map(g => G[g[0]].length + ' ' + g[1]).join(', '); };
const aVoir = B => { const G = repartir(B); return G.urgences.length + G.voir.length + G.controles.length; };
function phraseVide(B) {
  if (autresGroupes(B)) return '';                                        // les groupes et la ligne du compte le disent
  const e = dateListe(B.S).etat;
  if (toutVu(B)) return '<div class="alert o">Aucun bovin à consulter.</div>';
  if (e === 'absente') return '';                                          // « Liste pas reçue » est déjà en haut
  return `<div class="alert w">${e !== 'jour' ? 'Rien dans cette liste, mais elle n\'est pas d\'aujourd\'hui : on ne sait pas.' : B.pasCharges.length ? 'Rien dans ce qui est chargé. Le reste, on ne sait pas.' : 'Rien dans la liste. Lis le mot du PC en haut.'}</div>`;
}
/* l'écran resté ouvert passe minuit : la date se corrige toute seule, et la liste se relit si aucune saisie n'est commencée */
let AFF = null;
function veillerDate() {
  if (!AFF || document.hidden || !AFF.el.isConnected || !AFF.el.offsetParent || dateListe(AFF.S).texte === AFF.texte) return;
  const z = AFF.el.querySelector('#bv-date'), {el, ctx} = AFF; if (!z) return;
  AFF.texte = dateListe(AFF.S).texte; z.innerHTML = blocDate(AFF.S, ctx.esc);
  if (!el.querySelector('.bv-sig')) A.integres.vaches_voir.rendre(el, ctx, true);
}
document.addEventListener('visibilitychange', veillerDate);
setInterval(veillerDate, 60000);
/* v0.6.0 : la santé v6 est-elle ouverte pour cette personne, avec l'encyclopédie reçue ? (sinon : écran v0.5, inchangé) */
const S6E = () => (A.sante6 && A.sante6.ecran) || null;
const v6Ouverte = ctx => { try { const e = S6E(); return !!(e && e.ouvert(ctx)); } catch (x) { return false; } };
let vuEcritures = 0;
async function bovins(ctx, force) {
  /* santé 2 : une saisie faite sur un autre écran (prélèvement, diagnostic) change la liste : ni l'ancienne liste de cet écran,
     ni l'ancienne réponse gardée par le téléphone ne sont réaffichées */
  const n = ctx.ecritures ? ctx.ecritures() : 0;
  if (n !== vuEcritures) { vuEcritures = n; J = null; BV = null; if (ctx.lecturesFraiches) ctx.lecturesFraiches(); }
  const V6 = v6Ouverte(ctx);
  if (!force && BV && Date.now() - BVt < 60000 && !!BV.v6 === V6) return BV;
  const P6 = V6 ? await S6E().paquet(ctx, 1500).catch(() => null) : null;
  /* santé 1 (SD-9) : la liste ne vient pas (réseau, serveur) : l'écran s'ouvre quand même, il le dit, et montre le reste */
  let perdu = '';
  const ARB = A.arbres, j = await jour(ctx, force).catch(e => { perdu = String((e && e.message) || e || 'Pas de réponse'); return {}; }), S = perdu ? {erreur: perdu} : j.sante || {};
  const auj = ctx.aujourdhui || new Date().toISOString().slice(0, 10);
  /* ce qui ne charge pas (erreur, ou réponse sans sa liste) est nommé à l'écran, au lieu de disparaître */
  const pasCharges = [];
  /* écran fermé pour cette personne (un chauffeur) : ni demandé, ni nommé « pas chargé » ; le même refus venu du serveur non plus */
  const droit = nom => !ctx.voit || ctx.voit(nom), refusDroit = e => /^Tu n'as pas accès/.test(String((e && e.message) || ''));
  const sur = (nom, cle, p) => Promise.resolve().then(p).then(r => { if (r !== null && !(r && Array.isArray(r[cle]))) pasCharges.push(nom); return r; }).catch(e => { if (!refusDroit(e)) pasCharges.push(nom); return null; });
  const [rev, vx, sig] = await Promise.all([
    sur('Contrôles', 'dus', () => droit('sante') ? ctx.api('sante.a_revoir', {}) : null),
    sur('Veaux', 'veaux', () => droit('veaux') ? ctx.api('veaux.niches', {}) : null),
    sur('Signalés', 'signales', () => droit('sante') ? ctx.api('sante.signales', {}) : null)
  ]);
  const parNum = {}, consulter = [], retablies = [], enCours = [], vuesAss = [];
  const dansRapport = new Set((S.vaches || []).map(v => String(v.numero)));
  const mesuresDe = n => { const v = (S.vaches || []).find(x => String(x.numero) === n) || (S.suivi || []).find(x => String(x.numero) === n); return v || null; };
  const ajoute = it => { const k = it.cat + ':' + it.numero; if (parNum[k]) { it.tags.forEach(t => { if (!parNum[k].tags.includes(t)) parNum[k].tags.push(t); }); if (it.rang < parNum[k].rang) parNum[k].rang = it.rang; if (it.controle && !parNum[k].controle) parNum[k].controle = it.controle; if (it.signale && !parNum[k].signale) parNum[k].signale = it.signale; return; } parNum[k] = it; consulter.push(it); };
  /* 1. vaches de la liste Horizon */
  (S.vaches || []).forEach(v => {
    /* v0.6.0 : v6 ouverte → « Le robot dit » + « Piste » (S6.horizon) ; sinon le premier diagnostic v0.5 */
    const p6 = P6 ? S6E().piste(P6, v, {genere: S.genere}) : null;
    const p = P6 ? null : ARB ? ARB.prediagnostic(v) : {candidats: [], titre: '', stat: '', raisons: []};
    /* v0.5.5 : passage de 13 h / 17 h : vache vue ce matin qui va moins bien → contrôle court, en premier */
    /* « vue le matin » (réponse de Kevin) = examinée dans l'appli aujourd'hui : contrôle court ; sinon diagnostic complet */
    const rv0 = v.revoir && (v.revoir.raisons || []).length ? v.revoir : null, rv = rv0 && v.vueMatin ? rv0 : null;
    const pass = (S.passage || (rv0 && rv0.heure) || 'l\'après-midi').replace(/^(\d+)h?$/, '$1 h');
    /* v0.6.1 : bloc « attention » calculé par le serveur (carte courte, gravité, s'aggrave) ; aggravée ou note grave en premier */
    let att = v.attention && typeof v.attention === 'object' ? v.attention : null;
    /* champ « assistant » du serveur de l'assistant (lot e) : utilisé seulement si le serveur n'a pas déjà fait l'état (att.etat) */
    const as = v.assistant && typeof v.assistant === 'object' ? v.assistant : null;
    if (as && !(att && att.etat)) {
      if (as.alertes_coupees) { vuesAss.push({numero: String(v.numero), etat: 'sortie', derniere: {quand: '', quand_txt: (as.note && as.note.quand) || '', prenom: (as.note && as.note.par) || '', motif: 'autre', texte_propre: (as.note && as.note.texte) || '', date_depart: as.depart || ''}, notes: []}); return; }
      if (as.diagnostic_obligatoire) att = Object.assign({}, att || {}, {etat: 'grave_note', gravite: 'grave', temperatures_obligatoires: true, diagnostic_obligatoire: true, note_possible: false,
        derniere_note: as.note ? {quand: '', quand_txt: as.note.quand || '', prenom: as.note.par || '', texte_propre: as.note.texte || '', statut: as.note.statut} : null});
    }
    const propre = nomPropre(v.nom).nom;
    ajoute({type: 'horizon', pense: pense({att}, v), brute: v, numero: String(v.numero), cat: CAT_TXT(v.categorie), nom: propre, dim: v.jours, lactation: v.lactation, robot: v.robot,
      niveau: v.niveau || 0, changement: v.changement || '', pourquoi: v.pourquoi || [], prediag: p, revoir: rv, vueMatin: !!v.vueMatin, att, traitement: v.traitement || null,
      ...(P6 ? {ligne: v, piste: p6 && p6.piste ? p6.piste : null} : {}),
      tags: rv ? ['examinée ce matin · à revoir (passage de ' + pass + ') : ' + rv0.raisons.join(', ')]
        : rv0 ? ['pas encore examinée · va moins bien (passage de ' + pass + ') : ' + rv0.raisons.join(', ')] : v.vueMatin ? ['examinée ce matin'] : [],
      rang: rv0 || (att && att.temperatures_obligatoires) ? 0 : (v.niveau || 0) >= 40 || (att && att.gravite === 'grave') ? 1 : 3});
  });
  /* 2. bovins signalés par un salarié */
  ((sig && sig.signales) || []).forEach(x => {
    const cand = !P6 && ARB ? ARB.candidatsDe(x.motifs || [], x.categorie, null) : [];
    ajoute({type: 'signale', pense: penseSimple([x.motifs_txt, x.remarque].filter(Boolean).join(', ')), numero: String(x.animal), cat: CAT_TXT(x.categorie), nom: '', signale: x, pourquoi: [], tags: ['signalé par ' + x.prenom + (x.heure ? ' à ' + x.heure : '') + (x.motifs_txt ? ' : ' + x.motifs_txt : '') + (x.remarque ? ' (« ' + x.remarque + ' »)' : '')],
      prediag: P6 ? null : {candidats: cand, titre: cand.length ? 'À vérifier : ' + cand.map(c => c.nom).join(', ') : 'Diagnostic complet', stat: '', raisons: []}, rang: 2});
  });
  /* 3. soins dont le contrôle est dû : pas de contrôle physique si Horizon montre qu'elle s'est rétablie */
  ((rev && rev.dus) || []).forEach(x => {
    const s = x.soin || {}, n = String(s.animal || ''), cat = CAT_TXT(s.categorie), hz = cat === 'vache' ? mesuresDe(n) : null;
    const r = hz && ARB ? ARB.retablie({dansRapport: dansRapport.has(n), mesures: hz.mesures, normale: hz.normale, debut: s.date}) : {ok: false, pourquoi: cat === 'vache' ? 'pas de chiffres Horizon pour elle' : 'pas de données Horizon (' + cat + ')'};
    const it = {type: 'controle', pense: penseSimple(s.probleme_nom || s.hypothese), brute: hz, numero: n, cat, nom: '', controle: {soin: s.id, j: x.j, retard: x.retard, maladie: s.probleme_nom || s.hypothese || '', date: s.date, horizon: r},
      tags: ['contrôle J' + x.j + (x.retard > 0 ? ' en retard de ' + x.retard + ' j' : ' aujourd\'hui') + (s.probleme_nom ? ' · ' + s.probleme_nom : '')], pourquoi: [], rang: x.retard > 0 ? 2 : 4};
    if (r.ok && !dansRapport.has(n)) retablies.push(it); else { it.tags.push('Horizon : ' + r.pourquoi); ajoute(it); }
  });
  /* 4. veaux notés malades */
  (((vx && vx.veaux) || []).filter(v => v.maladeDepuis && v.statut !== 'sorti')).forEach(v => {
    const pire = /^pire/i.test(v.dernierSuivi || ''), du = pire || (v.revoirLe && v.revoirLe <= auj);
    const it = {type: 'veau', pense: penseSimple(v.signes), numero: String(v.numero), cat: 'veau', nom: nomPropre(v.nom).nom, pourquoi: [], rang: pire ? 0 : 4,
      tags: [(pire ? 'PIRE au dernier contrôle' : 'malade depuis le ' + jj(v.maladeDepuis)) + (v.signes ? ' · ' + v.signes : '') + (v.revoirLe ? ' · à revoir le ' + jj(v.revoirLe) : '')]};
    if (du) ajoute(it); else enCours.push(it);
  });
  /* v0.6.1 : notes envoyées depuis ce téléphone que le serveur ne connaît pas encore (file hors réseau, réponse en route) */
  const vuesLoc = appliquerNotesLocales(consulter, S);
  /* APPLI-18 (K8) : attentes dues, injections dites par le vétérinaire, appels ouverts, suivi par Horizon (champs absents : rien) */
  try { annexesListe(consulter, S, vuesLoc); } catch (e) { console.error('santé : annexes de la liste', e); pasCharges.push('Attentes et suivi'); }
  consulter.sort((a, b) => a.rang - b.rang || (b.niveau || 0) - (a.niveau || 0));
  BV = {consulter, retablies, enCours, S, pasCharges: ['Signalés', 'Contrôles', 'Veaux', 'Attentes et suivi'].filter(x => pasCharges.includes(x)), vues: (S.attention_vues || []).concat(vuesAss, vuesLoc.filter(x => !(S.attention_vues || []).some(y => String(y.numero) === x.numero)))}; BVt = perdu || pasCharges.length ? 0 : Date.now();   // pas tout reçu : redemandé à la prochaine ouverture
  if (P6) BV.v6 = true;
  if (A.santeAlertes) A.santeAlertes.ranger(BV);
  return BV;
}
/* une attente due, une injection à refaire, un appel ouvert ou un suivi qui va mal : sur la carte de la vache, ou une carte à part */
function annexesListe(consulter, S) {
  const liste = x => Array.isArray(x) ? x : [];
  const trouver = (numero, cat) => {
    let it = consulter.find(x => x.numero === numero && x.cat !== 'veau') || consulter.find(x => x.numero === numero);
    if (!it) consulter.push(it = {type: 'annexe', numero, cat: CAT_TXT(cat), nom: '', att: {}, pourquoi: [], tags: [], rang: 2});
    return it;
  };
  const avec = (it, texte) => { if (!it.pense) it.pense = penseSimple(texte); return it; };
  liste(S.attentes).forEach(x => { const it = avec(trouver(String(x.animal), x.categorie), x.pourquoi); it.attente = x; });
  liste(S.injections_avis).forEach(x => { const it = avec(trouver(String(x.animal)), x.texte || 'Piqûre à refaire'); it.injection = x; });
  liste(S.appels).filter(x => x && x.etat !== 'clos').forEach(x => { const it = avec(trouver(String(x.animal), x.categorie), x.raison); it.appel = x; });
  const H = S.suivi_horizon || {};
  ['degradees', 'a_revoir', 'suivies'].forEach(k => liste(H[k]).forEach(x => {
    const deja = consulter.some(y => y.numero === String(x.animal));
    const it = avec(trouver(String(x.animal), x.categorie), x.maladie);
    it.suivi = x;
    if (k === 'degradees') it.degradee = true; else if (k === 'a_revoir') it.a_revoir = true; else if (!deja) it.suivie = true;
  }));
}
/* v0.6.0 : ouvrir le diagnostic v6 de ce bovin (D.13) ; la ligne Horizon part avec (pré-remplissage, poids, gestation…)
   v0.6.1 : temps = {temperature_rectale, temperature_vaginale} déjà prises (vache qui s'aggrave) : pré-remplies dans l'arbre */
function diag6(b, genere, temps) {
  const a = b.att || {};
  return {diag6: {numero: b.numero, cat: b.cat === 'génisse' ? 'genisse' : b.cat, prediag: b.manuel ? null : b.pense || null, donnes: a.donnes || [], aimants: a.aimants || [], reforme: a.reforme || null, source: b.type === 'annexe' ? 'horizon' : b.type, signaleId: b.signale ? b.signale.id : '', extra: b.manuel ? null : b.ligne || null, genere: b.manuel ? null : genere || null, ...(temps ? {temperatures: temps} : {})}};
}
function dossierDiag(b) {
  const p = b.manuel ? {} : b.prediag || {};                              // santé 2 (A7) : liste périmée, rien de prérempli
  return {numero: b.numero, nom: b.nom || '', cat: b.cat, dim: b.dim === undefined ? null : b.dim, source: b.type, signaleId: b.signale ? b.signale.id : '',
    candidats: p.candidats || [], titre: p.titre || '', stat: p.stat || '', raisons: p.raisons || [], pourquoi: b.manuel ? [] : (b.pourquoi || []).slice(0, 6),
    signes: {cellules: !!(p.signes && p.signes.cellules)}};
}
A.integres.vaches_voir = {
  titre: 'Bovins à consulter', groupe: 'sante', integre: true, premier: true,
  icone: IC('<path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/><path d="M12 9v6M9 12h6"/>'),
  async tuile(ctx) {
    const B = await bovins(ctx), n = aVoir(B), D = dateListe(B.S);
    /* santé 1 (SD-9) : ce qu'on ne sait pas est écrit sur la tuile ; « rien à voir » seulement si tout a été vu */
    const doute = D.etat === 'absente' ? (n ? 'liste pas reçue' : D.texte) : D.etat !== 'jour' ? (n ? D.texte : D.texte + ' : on ne sait pas') : B.pasCharges.length ? B.pasCharges.join(', ') + ' : pas chargés' : n || toutVu(B) ? '' : 'lis le mot du PC';
    const autres = autresGroupes(B);
    return {titre: 'Bovins à consulter', sous: [n ? n + ' bovin' + (n > 1 ? 's' : '') + ' à voir' : autres, doute].filter(Boolean).join(' · ') || 'rien à voir', etat: n ? 'alerte' : doute ? 'a_faire' : '', badge: n || (doute ? '?' : '')};
  },
  /* « Ma journée » : la même ligne orange que la tuile, aussi quand on ne sait pas (le socle ne reprend seul que les tuiles « alerte ») */
  async alertes(ctx) {
    const t = await A.integres.vaches_voir.tuile(ctx);
    return t.etat ? [{niveau: 'orange', texte: t.titre + ' : ' + t.sous, lien: 'vaches_voir', id: 'tuile_vaches_voir'}] : [];
  },
  async rendre(el, ctx, force) {
    const {esc} = ctx, ARB = A.arbres;
    const signaler = !force && ctx.params && ctx.params.signaler;
    if (ctx.demo) brancherDemoNote();
    el.innerHTML = '<h2>Bovins à consulter</h2><p class="mut">Chargement…</p>';
    let B; try { B = await bovins(ctx, force); } catch (e) { el.innerHTML = `<h2>Bovins à consulter</h2><div class="alert w">${esc(e.message || e)}</div>`; return; }
    const S = B.S || {};
    /* santé fermée pour cette personne (un chauffeur) : aucun bouton qui répondrait « pas accès » ; qui appeler, et la note, qui marche */
    const peutSante = !ctx.voit || ctx.voit('sante');
    const carte = (b, i, liste, groupe) => {
      const p = b.prediag, info = [b.cat, b.nom, b.lactation ? b.lactation + 'e lactation' : '', b.dim !== undefined && b.dim !== null && b.cat === 'vache' ? 'vêlée il y a ' + b.dim + ' j' : '', b.robot ? 'robot ' + b.robot : ''].filter(Boolean).join(' · ');
      const rp = B.v6 && b.type !== 'veau' && !b.revoir && b.type !== 'controle' && S6E() ? S6E().reprise(ctx, b.numero) : null;
      const act = b.type === 'veau' ? ['veau', 'Voir le veau'] : b.revoir ? ['court', 'Contrôle court'] : (b.type === 'controle' ? ['ctl', 'Faire le contrôle'] : ['diag', rp ? 'Reprendre' : 'Commencer']);
      /* v0.6.1 : trois boutons [Diagnostic] [Note ou vocal] [Autre] sur chaque vache de la liste ou signalée (pas les veaux) */
      const a = b.att || {}, trois = (b.type === 'horizon' || b.type === 'signale' || b.type === 'annexe') && b.cat !== 'veau';
      const tObl = trois && !!a.temperatures_obligatoires, dObl = !!a.diagnostic_obligatoire, court = B.v6 && b.type === 'horizon' && a.ligne;
      const calme = groupe === 'pousser' || groupe === 'suivies', urgent = groupe === 'urgences' || (!calme && groupe !== 'faites' && dObl);
      const coul = urgent ? 'bad' : 'pri';
      const labDiag = rp ? 'Reprendre' : 'Commencer';
      const noteBt = `<button type="button" class="btn" data-act="note" data-sa="note" data-l="${liste}" data-i="${i}">Note ou vocal</button>`;
      const boutons = !peutSante && calme
        ? `<p class="bv-appel">Elle va moins bien ? Appelle Xavier ou Kevin.</p><div class="btns">${noteBt}</div>`
        : calme && !tObl && !b.revoir && !b.controle
        ? `<div class="btns deux">${noteBt}<button type="button" class="btn" data-act="diag" data-l="${liste}" data-i="${i}">Diagnostic à la main</button></div>`
        : !peutSante
        ? `<p class="bv-appel"><b>${urgent || tObl ? 'Appelle Xavier ou Kevin maintenant.' : 'Diagnostic : appelle Xavier ou Kevin.'}</b></p>${trois ? `<div class="btns deux"><button type="button" class="btn" data-act="note" data-l="${liste}" data-i="${i}">Note ou vocal</button><button type="button" class="btn" data-act="autre" data-l="${liste}" data-i="${i}">Autre</button></div>` : ''}`
        : tObl
        ? `<div class="btns bv3 un"><button type="button" class="btn bad" data-act="temps" data-l="${liste}" data-i="${i}">Températures puis diagnostic</button></div>`
        : trois ? `${b.revoir ? `<div class="btns deux"><button type="button" class="btn ${coul}" data-act="court" data-l="${liste}" data-i="${i}">Contrôle court</button><button type="button" class="btn" data-act="diag" data-l="${liste}" data-i="${i}">Diagnostic complet</button></div>` : ''}
          <div class="btns bv3${b.revoir ? ' deux' : ''}">${b.revoir ? '' : `<button type="button" class="btn ${coul}" data-act="diag" data-l="${liste}" data-i="${i}">${labDiag}</button>`}<button type="button" class="btn" data-act="note" data-l="${liste}" data-i="${i}">Note ou vocal</button><button type="button" class="btn" data-act="autre" data-l="${liste}" data-i="${i}">Autre</button></div>
          ${b.controle && b.type !== 'controle' ? `<div class="btns"><button type="button" class="btn petit" data-act="ctl" data-l="${liste}" data-i="${i}">Contrôle J${esc(b.controle.j)}</button></div>` : ''}`
        : `<div class="btns${(b.type === 'horizon' && b.controle) || b.revoir ? ' deux' : ''}"><button type="button" class="btn ${b.rang <= 1 ? 'bad' : 'pri'}" data-act="${act[0]}" data-l="${liste}" data-i="${i}">${act[1]}</button>
        ${b.revoir ? `<button type="button" class="btn" data-act="diag" data-l="${liste}" data-i="${i}">Diagnostic complet</button>` : ''}
        ${b.controle && b.type !== 'controle' && !b.revoir ? `<button type="button" class="btn" data-act="ctl" data-l="${liste}" data-i="${i}">Contrôle J${esc(b.controle.j)}</button>` : ''}</div>`;
      /* APPLI-18 : de haut en bas : numéro et robot ; fait ; « On pense à » ; aussi ; chiffres ; déjà donné ; le reste ; boutons */
      const pn = b.pense || penseSimple(''), fait = groupe === 'faites' ? faitDuJour(b) : null;
      const texte = calme ? pn.texte.replace(/ À examiner\.$/, ' À surveiller.') : pn.texte;
      const chiffres = (a.chiffres || []).map(c => c.texte).filter(Boolean);
      /* la ligne d'Horizon ne se répète pas quand elle dit la même chose que le pré-diagnostic */
      const ligne = groupe !== 'pousser' && b.type === 'horizon' && a.ligne && !/^Suspicion [a-zé]+( · (avant|arrière) (gauche|droit))?( · légère)?$/.test(a.ligne) && a.ligne !== texte ? a.ligne : '';
      const raisons = calme ? [] : (b.pourquoi || []).filter(x => !PREDIAG_RE.test(x) && (revenue(b.brute, a) || !PREDIAG_GUERIE.test(nrmA(x)))).slice(0, 5);
      const bloc = `<div class="bv-att${a.gravite === 'grave' ? ' grave' : a.cause && a.cause.type === 'retard_robot' ? ' cause' : ''}">On pense à : ${esc(texte)}</div>
        ${pn.autres.length ? `<div class="bv-aussi">Aussi : ${esc(pn.autres.join(' · '))}</div>` : ''}
        ${chiffres.length && groupe !== 'suivies' ? `<div class="bv-chif">${esc(chiffres.join(' · '))}</div>` : ''}
        ${groupe === 'suivies' ? suiviTxt(b, esc) : ''}
        ${donneTxt(a, b.numero, esc)}
        ${a.lot_cause ? '<div class="bv-lot">Cause de lot d\'abord</div>' : ''}
        ${ligne ? `<div class="bv-ligne sa-ligne">${esc(ligne)}</div>` : ''}
        ${annexeTxt(b, liste, i, ctx, peutSante)}`;
      return `<div class="vache bv${calme ? ' sa-c' : ''}${urgent ? ' bv-urgent' : ''}${a.gravite === 'grave' && groupe !== 'faites' ? ' bv-grave' : ''}${groupe === 'faites' ? ' bv-faite' : ''}" data-n="${esc(b.numero)}" data-i="${i}" data-g="${groupe}">
        <div class="h"><span class="n">${esc(b.numero)}</span>${b.robot ? `<span class="bv-rob">robot ${esc(b.robot)}</span>` : ''}</div>
        ${fait ? `<div class="bv-etat">${fait.reponse === 'TRAITEE' ? 'TRAITÉE' : fait.reponse === 'APPELE' ? 'APPELÉ' : 'ATTENDRE'}</div>
          <div class="bv-par">par ${esc(fait.par || '?')} à ${esc(heureTxt(fait.quand))}</div>` : ''}
        ${b.signeGrave || signaleGrave(b.signale) ? SIGNE_GRAVE : ''}${dejaTraitee(b.traitement)}
        ${bloc}
        <div class="mut" style="font-size:13px">${esc(info)}</div>
        ${!court && !calme && p && p.titre ? `<div class="bv-susp"><b>Premier diagnostic de Claude</b> · ${esc(p.titre)}${p.candidats && p.candidats[0] && p.candidats[0].raisons.length ? ' — ' + esc(p.candidats[0].raisons.join(', ')) : ''}</div>` : ''}${B.v6 && b.type === 'horizon' && !court && !calme ? robotPiste(b, esc) : ''}
        ${court ? (raisons.length ? `<details class="bv-pourquoi"><summary>Pourquoi elle est là</summary><ul>${raisons.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '')
          : !calme && !(B.v6 && b.type === 'horizon') && (raisons.length || (p && p.raisons && p.raisons.length)) ? `<ul>${raisons.map(x => `<li>${esc(x)}</li>`).join('')}${(p && p.raisons || []).map(x => `<li>${esc(x)} sur 24 h (Horizon)</li>`).join('')}</ul>` : ''}
        ${etatAttention(a, esc)}
        ${b.tags.length ? `<div class="bv-tags">${b.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        ${!court && !calme && p && p.stat ? `<div class="bv-stat">${esc(p.stat)}</div>` : ''}
        ${fait ? `<div class="btns"><button type="button" class="btn" data-act="rouvrir">Rouvrir</button></div><div class="bv-rouvrir hide">${boutons}</div>` : boutons}
        <div class="${b.revoir ? 'bv-court' : 'bv-zone'}" id="bv-court-${liste}-${i}"></div>
        ${traceNotes(a.notes, esc, a.etat && a.derniere_note ? a.derniere_note : '')}</div>`;
    };
    const G = repartir(B), tous = B.tous = [].concat(...Object.values(G));
    const cartesDe = g => G[g].map(b => carte(b, tous.indexOf(b), 'c', g)).join('');
    const lots = (Array.isArray(S.lots) ? S.lots : []).map(l => `<div class="card bv-lotc">${esc(l.texte)}</div>`).join('');
    const TITRES = [['urgences', 'Urgences'], ['a_examiner', 'À voir aujourd\'hui', 'voir'], ['controles', 'Contrôles'], ['pousser', 'À pousser au robot'], ['faites', 'Faites aujourd\'hui']];
    const groupes = TITRES.map(([bloc, t, g]) => {
      const html = (bloc === 'a_examiner' ? lots : '') + cartesDe(g || bloc);
      return html ? `<section class="sa-groupe" data-bloc="${bloc}"><h3 class="bloc sa-titre" data-bloc="${bloc}">${t}</h3>${html}</section>` : '';
    }).join('') + (G.suivies.length ? `<details class="sa-groupe" data-bloc="suivies"><summary class="sa-titre"><b>Suivies par Horizon (${G.suivies.length})</b></summary>${cartesDe('suivies')}</details>` : '');
    const n = G.urgences.length + G.voir.length + G.controles.length;
    const compte = tous.length ? [n + ' à voir', G.pousser.length ? G.pousser.length + ' à pousser' : '', G.faites.length ? G.faites.length + ' faite' + (G.faites.length > 1 ? 's' : '') : '', G.suivies.length ? G.suivies.length + ' suivie' + (G.suivies.length > 1 ? 's' : '') : ''].filter(Boolean).join(', ') + '.' : toutVu(B) ? 'Rien à voir pour l\'instant.' : '';
    el.innerHTML = `<h2>Bovins à consulter</h2>
      <div id="bv-date">${blocDate(S, esc)}</div>
      <div id="bv-rep">${blocReponses(esc)}</div>
      <p class="mut bv-compte" style="margin:0 2px 8px">${compte}</p>
      ${B.pasCharges.map(x => `<div class="alert w"><b>${esc(x)} : pas chargés</b></div>`).join('')}
      ${S.probleme ? `<div class="alert w"><b>Le mot du PC :</b> ${esc(S.probleme)}</div>` : ''}
      ${B.v6 ? '<div id="bv6-haut"></div>\n      ' : ''}${peutSante ? '<div class="btns"><button type="button" class="btn" data-act="signaler">+ Signaler un bovin</button></div>' : '<p class="bv-appel">Un autre bovin ne va pas bien ? Appelle Xavier ou Kevin.</p>'}
      <div id="bv-sig"></div>
      ${groupes || phraseVide(B)}
      ${blocVues(B.vues || [], ctx)}
      ${B.retablies.length ? `<details class="card bv-plie"><summary><b>Pas besoin de contrôle : Horizon montre qu'elle va mieux (${B.retablies.length})</b></summary>
        ${B.retablies.map((b, i) => `<div class="bv-l"><span><b>${esc(b.numero)}</b> · ${esc(b.controle.maladie || 'soin du ' + jj(b.controle.date))} · J${esc(b.controle.j)}<small>${esc(b.controle.horizon.pourquoi)}</small></span><button type="button" class="btn petit" data-act="ctl" data-l="r" data-i="${i}">Contrôler quand même</button></div>`).join('')}
        <p class="mut">Règle choisie par Kevin le 07/12/2026 : plus d'alerte du robot, lait à 90 % de sa normale, rumination revenue, T° du lait normale.</p></details>` : ''}
      ${B.enCours.length ? `<details class="card bv-plie"><summary><b>Veaux en traitement, pas à revoir aujourd'hui (${B.enCours.length})</b></summary>
        ${B.enCours.map((b, i) => `<div class="bv-l"><span><b>${esc(b.numero)}</b><small>${esc(b.tags.join(' · '))}</small></span><button type="button" class="btn petit" data-act="veau" data-l="e" data-i="${i}">Voir</button></div>`).join('')}</details>` : ''}
      ${(S.laitSepare || []).length ? `<div class="card"><h3>Lait séparé (vaches de la liste)</h3>${S.laitSepare.map(l => `<div class="kv"><span>${esc(l.numero)}</span><b>jusqu'au ${esc(new Date(l.jusquau).toLocaleDateString('fr-FR'))}</b></div>`).join('')}<p class="mut">Ce lait ne part ni au tank ni aux veaux.</p></div>` : ''}
      ${(S.rappels || []).length ? `<div class="card"><h3>Rappels des robots</h3>${S.rappels.map(r => `<div>${esc(r)}</div>`).join('')}</div>` : ''}
      ${B.v6 && B.consulter.some(b => b.type === 'horizon' && b.att && b.att.ligne) ? '<p class="mut">Une ligne par vache : ce que montre Horizon, lu avec les règles de Kevin. Le diagnostic se confirme sur la vache.</p>'
        : B.v6 ? '<p class="mut">Le robot dit : ce que montre Horizon. Piste : l\'arbre de l\'encyclopédie santé à suivre. Le diagnostic se confirme sur la vache.</p>'
        : '<p class="mut">Premier diagnostic : ce que montre Horizon comparé à l\'historique 2023–2026 de la ferme. Ce n\'est pas une ordonnance : le diagnostic se confirme sur la vache.</p>'}`;
    AFF = {el, ctx, S, texte: dateListe(S).texte};
    if (B.v6) hautV6(el.querySelector('#bv6-haut'), ctx, S);
    else if ((S.lait_separe_avis || []).length) el.querySelector('#bv-sig').insertAdjacentHTML('afterend', laitAvis(S, esc));
    if (A.santeAlertes) A.santeAlertes.apresRendu(el, B, ctx, OUTILS_BV);
    const liste = l => l === 'r' ? B.retablies : l === 'e' ? B.enCours : B.tous;
    el.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => {
      const a = btn.dataset.act;
      if (a === 'signaler') return formSignaler(el.querySelector('#bv-sig'), ctx, () => A.integres.vaches_voir.rendre(el, ctx, true));
      if (a === 'rouvrir') { btn.closest('.bv').querySelector('.bv-rouvrir').classList.remove('hide'); btn.parentNode.remove(); return; }
      const b = liste(btn.dataset.l)[+btn.dataset.i]; if (!b) return;
      if (a === 'veau') return ctx.aller('veaux', {veau: b.numero});
      if (a === 'test6') return ctx.aller('sante', {test6: {attente: b.attente.id, numero: b.numero, cat: b.cat === 'génisse' ? 'genisse' : b.cat}});
      if (a === 'appel') return ctx.aller('sante_appel', {id: b.injection.appel});
      if (a === 'court') return controleCourt(el.querySelector('#bv-court-' + btn.dataset.l + '-' + btn.dataset.i), b, ctx, B.S.passage || '', () => ctx.aller('sante', B.v6 ? diag6(b, S.genere) : {diag: dossierDiag(b)}), () => { BV = null; A.integres.vaches_voir.rendre(el, ctx, true); });
      /* v0.6.1 : Note ou vocal, Autre, températures d'abord (vache qui s'aggrave ou note grave) */
      const zone = el.querySelector('#bv-court-' + btn.dataset.l + '-' + btn.dataset.i), carteEl = btn.closest('.bv');
      if (a === 'note' || a === 'autre') return formNote(zone, carteEl, b, ctx, a, B);
      if (a === 'temps') return formTemperatures(zone, b, ctx, B, (b.att && b.att.etat === 'grave_note') ? 'grave' : 'aggrave');
      if (a === 'ctl') return ctx.aller('sante', {onglet: 'revoir', soin: b.controle.soin});
      if (B.v6) return ctx.aller('sante', diag6(b, S.genere));
      if (b.cat === 'veau') return ctx.aller('sante', {nouveau: 1, numero: b.numero});
      return ctx.aller('sante', {diag: dossierDiag(b)});
    }));
    if (signaler && peutSante) { delete ctx.params.signaler; formSignaler(el.querySelector('#bv-sig'), ctx, () => A.integres.vaches_voir.rendre(el, ctx, true)); }   // une seule fois
  }
};
/* ---------- APPLI-18 : les morceaux d'une carte ---------- */
const heureTxt = iso => { const d = new Date(iso); return isNaN(d.getTime()) ? '?' : d.getHours() + ' h ' + p2i(d.getMinutes()); };
/* « Déjà donné : Produit X le 30/12 · Produit Y ce matin » */
function donneTxt(a, numero, esc) {
  const p = d => d.getFullYear() + '-' + p2i(d.getMonth() + 1) + '-' + p2i(d.getDate()), auj = p(new Date()), hier = p(new Date(Date.now() - 864e5));
  const quand = x => x.date === auj ? (x.heure && x.heure < '12' ? 'ce matin' : 'aujourd\'hui') : x.date === hier ? 'hier' : 'le ' + jj(x.date);
  const l = (a.donnes || []).filter(x => x && x.produit), aimants = (a.aimants || []).filter(Boolean);
  return (l.length ? `<div class="bv-donne">Déjà donné : ${l.length > 4 ? '… · ' : ''}${l.slice(-4).map(x => esc(x.produit + ' ' + quand(x))).join(' · ')}</div>` : '')
    + (aimants.length ? `<div class="bv-donne">Aimant donné le ${esc(jj(aimants[aimants.length - 1]))}</div>` : '');
}
/* suivie par Horizon : ce qui est revenu, ce qui ne l'est pas */
function suiviTxt(b, esc) {
  let revenu = [], manque = [], inconnu = [];
  const s = b.suivi;
  if (s && ((s.revenu || []).length || (s.manque || []).length)) { revenu = s.revenu || []; manque = s.manque || []; }
  else {
    const r = retours(b.brute, b.att);
    ['lait', 'ingestion', 'rumination'].forEach(k => { if (r[k] === null) inconnu.push(k); else if (r[k] >= 90) revenu.push(k); else manque.push(k + ' à ' + r[k] + ' % de sa normale'); });
  }
  return [revenu.length ? 'Revenu : ' + revenu.join(', ') : '', manque.length ? 'Pas revenu : ' + manque.join(', ') : '', inconnu.length ? 'On ne sait pas : ' + inconnu.join(', ') : '']
    .filter(Boolean).map(t => `<div class="bv-chif">${esc(t)}</div>`).join('');
}
/* attente due, injection dite par le vétérinaire, appel ouvert */
function annexeTxt(b, liste, i, ctx, peutSante) {
  const {esc} = ctx, att = b.attente, inj = b.injection, ap = b.appel, bt = (act, t) => peutSante ? `<div class="btns"><button type="button" class="btn pri" data-act="${act}" data-l="${liste}" data-i="${i}">${t}</button></div>` : '';
  let h = '';
  if (att) {
    const NOMS = {bhb: ['BHB', 'Faire le BHB'], cmt: ['CMT', 'Faire le CMT'], temperature: ['température', 'Prendre la température']}, t = NOMS[att.test];
    h += `<div class="bv-fairea">${t ? 'Test à faire : ' + esc(t[0]) : esc(att.geste || att.pourquoi || 'À revoir aujourd\'hui')}</div>`;
    if (t && A.sante6 && A.sante6.accepte && A.sante6.accepte.test6) h += bt('test6', t[1]);
  }
  if (inj) {
    h += `<div class="bv-fairea">${esc(inj.produit || 'Piqûre')} à refaire aujourd'hui (dit par le vétérinaire)</div>`;
    if (A.santeAppel || (A.modules && A.modules.sante_appel)) h += bt('appel', 'Voir ce qu\'il a dit');
  }
  if (ap && ap.etat !== 'clos') h += `<div class="bv-fairea">Appel en cours${ap.raison ? ' : ' + esc(ap.raison) : ''}</div>`;
  return h;
}
/* lait à garder séparé d'après un appel (délai pas connu) */
const laitAvis = (S, esc) => (S && S.lait_separe_avis || []).length ? `<div class="bv6-sec bv-laitavis"><h3>Lait jeté</h3>${S.lait_separe_avis.map(x => `<div class="bv6-l"><span>Lait à garder séparé : <b>${esc(x.animal)}</b> (délai pas connu)</span></div>`).join('')}</div>` : '';
/* santé 1 (SD-5) : traitement déjà noté dans Horizon : dit en tête de la carte, pour ne pas traiter deux fois. Ni produit ni dose. */
function dejaTraitee(t) {
  if (!t || !(t.debut || t.maladie)) return '';
  const d = jj(t.debut), m = /^\d{2}\/\d{2}/.exec(d);
  return `<div class="bv-traitee" style="margin:6px 0 4px;padding:8px 10px;border-radius:10px;background:var(--warnbg);color:var(--warnink);font-size:17px;font-weight:800">Déjà traitée${m ? ' le ' + m[0] : ''} (noté dans Horizon).</div>`;
}
/* v0.6.0 : « 🤖 Le robot dit : … » (ce que montre Horizon) et « Piste : … » (l'arbre de l'encyclopédie que les données désignent) */
function robotPiste(b, esc) {
  const pi = b.piste, dit = pi && (pi.dit || []).length ? pi.dit : (b.pourquoi || []).slice(0, 2);
  return `${dit.length ? `<div class="bv-robot">🤖 Le robot dit : ${esc(dit.join(' · '))}</div>` : ''}
    <div class="bv-piste">Piste : <b>${pi ? esc(pi.titre || pi.arbre) + ' (' + esc(pi.arbre) + ')' : 'diagnostic complet'}</b></div>`;
}
/* =====================================================================
   v0.6.1 (lot b) : carte d'attention courte, trois boutons, notes, vache qui s'aggrave
   ===================================================================== */
/* réglages des cartes d'attention (Administration › Réglages) : les MÊMES que le serveur (SanteAttention.gs, ATTENTION_REGLAGES ;
   tests/attention_gs_test.js vérifie clés, défauts et titres). Le calcul se fait sur le serveur ; ici on les déclare seulement. */
const REGLAGES_ATTENTION = {
  'sante.attention.grave_lait_pct': {defaut: 50, titre: 'Mammite grave : lait des 24 h à ce % de sa normale ou moins'},
  'sante.attention.grave_temp_lait_c': {defaut: 1, titre: 'Mammite grave : T° du lait au moins ce nombre de °C au-dessus de sa normale'},
  'sante.attention.grave_rumination_pct': {defaut: 65, titre: 'Mammite grave : rumination effondrée = rumination des 24 h à ce % de sa normale ou moins'},
  'sante.attention.retard_robot_h': {defaut: 12, titre: 'Retard au robot : cause écrite sur la carte à partir de ce nombre d\'heures sans venir au robot'},
  'sante.attention.fraiche_j': {defaut: 14, titre: 'Fraîche vêlée : jusqu\'à ce nombre de jours après le vêlage, pas comparée à sa normale (règles des fraîches)'},
  'sante.attention.fraiche_bhb': {defaut: '4-8 ; 14-21', titre: 'Fraîches : BHB à date fixe (jours après le vêlage, ex. « 4-8 ; 14-21 »)'},
  'sante.attention.aggrave_lait_pct': {defaut: 70, titre: 'S\'aggrave : lait sous ce % de sa normale'},
  'sante.attention.aggrave_lait_baisse_pct': {defaut: 20, titre: 'S\'aggrave : lait en baisse d\'au moins ce % depuis la note'},
  'sante.attention.aggrave_rumination_pct': {defaut: 50, titre: 'S\'aggrave : rumination sous ce % de sa normale'},
  'sante.attention.aggrave_temp_lait_c': {defaut: 39.5, titre: 'S\'aggrave : T° du lait à ce chiffre ou plus (°C)'},
  'sante.attention.aggrave_robot_h': {defaut: 12, titre: 'S\'aggrave : pas venue au robot depuis ce nombre d\'heures ou plus'},
  'sante.attention.aggrave_conductivite_pct': {defaut: 10, titre: 'S\'aggrave : conductivité d\'un quartier en hausse d\'au moins ce % par rapport à celle de la note (0 = toute hausse)'}
};
const p2i = n => String(n).padStart(2, '0');
/* « 07:12 » aujourd'hui, « 19/12 07:12 » un autre jour */
const quandTxt = iso => { const d = new Date(iso); if (isNaN(d.getTime())) return ''; const h = p2i(d.getHours()) + ':' + p2i(d.getMinutes()); return d.toDateString() === new Date().toDateString() ? h : p2i(d.getDate()) + '/' + p2i(d.getMonth() + 1) + ' ' + h; };
/* « lundi 21/12 » (date « AAAA-MM-JJ ») ; « jeudi 24/12 à 18 h » (date et heure « AAAA-MM-JJ HH:mm ») */
const JOURS_SEM = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const jourTxt = s => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(s || '')); if (!m) return String(s || ''); const d = new Date(+m[1], +m[2] - 1, +m[3]); return JOURS_SEM[d.getDay()] + ' ' + m[3] + '/' + m[2] + (m[4] ? ' à ' + (+m[4]) + ' h' + (m[5] !== '00' ? ' ' + m[5] : '') : ''); };
const CATEGORIES_NOTE = {reforme_depart: 'réforme ou départ', deja_vue: 'déjà vue', cause_expliquee: 'cause expliquée', a_surveiller: 'à surveiller', grave: 'grave'};
/* la ligne : « Suspicion mammite · arrière gauche · grave » (rouge si grave, ambre pour une cause évidente) */
function ligneAttention(a, esc) {
  const cl = a.gravite === 'grave' ? ' grave' : a.cause && a.cause.type === 'retard_robot' ? ' cause' : '';
  return `<div class="bv-att${cl}">${esc(a.ligne)}</div>`;
}
/* santé 2 (B) : une note ne s'affiche qu'UNE fois. etatAttention montre la dernière (réécrite) ; la trace ne la répète pas :
   elle garde le texte d'origine de cette note, à ouvrir, et les AUTRES notes, une ligne chacune. */
/* la ligne de trace qui est la même note que celle-ci (même heure, sinon même réécriture) */
function memeNote(notes, n) {
  if (!n || !Array.isArray(notes)) return null;
  return notes.filter(x => x && x.motif !== 'temperatures').reverse().find(x => (n.quand && x.quand === n.quand) || (n.texte_propre && x.texte_propre === n.texte_propre)) || null;
}
const texteNote = n => (n.statut === 'en_attente' ? n.texte || n.texte_propre : n.texte_propre || n.texte) || '';
/* ce qui a changé depuis une note : s'aggrave, note grave, note en attente, températures prises, dernière note */
function etatAttention(a, esc) {
  if (!a || !a.etat) return '';
  const de = d => d ? (d.prenom ? d.prenom + ', ' : '') + (d.quand ? quandTxt(d.quand) : d.quand_txt || '') : '';
  /* le texte dicté d'une note en attente vient de la trace (direction seulement) */
  const dn = a.derniere_note, src = dn ? memeNote(a.notes, dn) : null, txt = dn ? dn.texte_propre || (src && texteNote(src)) || '' : '';
  const cite = txt ? ' : « ' + esc(txt) + ' »' : '';
  const attente = dn && dn.statut && dn.statut !== 'compris';
  const tag = !dn ? '' : `<div class="bv-note-tag">📝 ${attente && !txt ? 'Note gardée' : dn.motif === 'autre' ? 'Autre' : 'Note'} (${esc(de(dn))})${cite}${attente ? '. Claude la relira.' : ''}</div>`;
  if (a.etat === 'aggrave' && a.aggrave) return `<div class="bv-aggr">S'aggrave depuis la note (${esc(de(a.aggrave.depuis))}) : ${esc((a.aggrave.raisons || []).join(', '))}. Pas de note rapide : températures rectale et vaginale, puis diagnostic complet.</div>${tag}`;
  if (a.etat === 'grave_note') return `<div class="bv-aggr">Note grave (${esc(de(dn))})${cite}. Températures rectale et vaginale, puis diagnostic complet.</div>`;
  if (a.etat === 'en_attente') return tag || '<div class="bv-note-tag">📝 Note gardée. Claude la relira.</div>';
  if (a.temperatures) return `<div class="bv-note-tag">🌡 ${esc(a.temperatures.texte || '')} (${esc(de(a.temperatures))})</div>${tag}`;
  return tag;
}
/* trace des notes, pour Kevin et la direction (le serveur ne l'envoie qu'à eux). montree = la note déjà affichée au-dessus */
function traceNotes(notes, esc, montree) {
  if (!Array.isArray(notes) || !notes.length) return '';
  const vue = montree ? memeNote(notes, montree) : null;
  const origine = n => n.texte && n.statut === 'compris' && n.texte !== n.texte_propre
    ? `<details class="bv-dicte"><summary>${n.source === 'vocal' ? 'Texte dicté' : 'Texte écrit'}</summary>« ${esc(n.texte)} »</details>` : '';
  const li = n => n.motif === 'temperatures'
    ? `<li><b>${esc(quandTxt(n.quand))} · ${esc(n.prenom || '?')}</b> · ${esc(n.texte_propre || '')}</li>`
    : `<li><b>${esc(quandTxt(n.quand))} · ${esc(n.prenom || '?')}</b> · ${n.motif === 'autre' ? 'Autre' : 'Note'} : « ${esc(texteNote(n))} »${n.categorie ? ' (' + esc(CATEGORIES_NOTE[n.categorie] || n.categorie) + ')' : ''}${n.date_depart ? ' · départ ' + esc(jourTxt(n.date_depart)) : ''}${n.statut !== 'compris' ? ' · pas encore relue par Claude' : ''}${origine(n)}</li>`;
  const autres = notes.filter(n => n !== vue);
  return (vue ? origine(vue) : '') + (autres.length ? `<details class="bv-trace"><summary>${vue ? 'Notes d\'avant' : 'Notes de l\'équipe'} (${autres.length})</summary><ul>${autres.slice().reverse().map(li).join('')}</ul></details>` : '');
}
/* vaches sorties de la liste : vues avec une note, réformées ; pour Kevin et la direction, aussi celles qui ne sont plus dans la liste */
function blocVues(vues, ctx) {
  if (!vues.length) return '';
  const {esc} = ctx;
  const ligne = v => { const d = v.derniere || {};
    const quoi = v.etat === 'sortie' ? 'réformée' + (d.date_depart ? ', part ' + jourTxt(d.date_depart) : '') + ' · alertes coupées' : v.etat === 'hors_liste' ? 'plus dans la liste Horizon' : 'vue avec une note';
    return `<div class="bv-l bv-vue" data-n="${esc(v.numero)}"><span><b>${esc(v.numero)}</b> · ${esc(quoi)}<small>${esc((d.motif === 'temperatures' ? 'températures' : d.motif === 'autre' ? 'Autre' : 'note') + (d.prenom ? ' de ' + d.prenom : '') + (d.quand ? ' (' + quandTxt(d.quand) + ')' : d.quand_txt ? ' (' + d.quand_txt + ')' : '') + (d.texte_propre ? ' : « ' + d.texte_propre + ' »' : d.message ? ' : ' + d.message : ''))}</small>${traceNotes(v.notes, esc, d.texte_propre ? d : '')}</span></div>`; };
  return `<details class="card bv-plie bv-vues"><summary><b>Vues avec une note (${vues.length})</b></summary>${vues.map(ligne).join('')}
    <p class="mut">Une vache vue avec une note revient dans la liste si elle s'aggrave au passage suivant.</p></details>`;
}
/* notes envoyées depuis ce téléphone (gardées 36 h ; effacées à la déconnexion : préfixe arvorik_s6_) */
const NL = 'arvorik_s6_att_notes';
function notesLoc() { try { const l = JSON.parse(localStorage.getItem(NL) || '[]'), lim = Date.now() - 36 * 3600e3; return (Array.isArray(l) ? l : []).filter(x => x && x.t > lim); } catch (e) { return []; } }
function noterLoc(o) { try { const l = notesLoc(); l.push(Object.assign({t: Date.now()}, o)); localStorage.setItem(NL, JSON.stringify(l.slice(-60))); } catch (e) { /* rien */ } }
/* ce que le serveur ne sait pas encore (note dans la file, réponse en route) : appliqué à la liste DU MÊME passage seulement */
function appliquerNotesLocales(consulter, S) {
  const g = (S && S.genere) || '', der = {}, vues = [];
  notesLoc().filter(x => (x.genere || '') === g).forEach(x => { der[x.numero] = x; });
  for (let i = consulter.length - 1; i >= 0; i--) {
    const it = consulter[i], x = der[it.numero];
    if (!x || it.cat === 'veau') continue;
    const a = it.att || {}, srv = a.temperatures || a.derniere_note;
    if (srv && new Date(srv.quand).getTime() >= x.t - 120000) continue;          // le serveur la connaît déjà
    if ((x.etat === 'vue' && a.gravite !== 'grave' && !(a.nb_graves && a.bloc !== 'a_prelever') && !a.sans_traite_long) || x.etat === 'sortie') {
      consulter.splice(i, 1);
      vues.push({numero: it.numero, etat: x.etat, derniere: {quand: new Date(x.t).toISOString(), prenom: x.prenom || '', motif: x.motif, texte_propre: x.texte_propre || '', message: x.message || '', date_depart: x.date_depart || ''}, notes: []});
    } else if (x.etat === 'grave' || x.grave) { it.signeGrave = !!x.grave; it.att = Object.assign({}, a, {etat: 'grave_note', gravite: 'grave', temperatures_obligatoires: true, diagnostic_obligatoire: true, note_possible: false, derniere_note: {quand: new Date(x.t).toISOString(), prenom: x.prenom || '', texte_propre: x.texte_propre || '', statut: 'compris'}}); it.rang = 0; }
    else if (x.etat === 'temperatures') { it.att = Object.assign({}, a, {etat: 'liste', temperatures_obligatoires: false, note_possible: true, diagnostic_obligatoire: a.gravite === 'grave', temperatures: {quand: new Date(x.t).toISOString(), prenom: x.prenom || '', texte: x.texte || ''}}); if (it.rang === 0 && !it.revoir) it.rang = 3; }
    else if (x.etat === 'attente' || x.etat === 'file') { const t = x.etat === 'file' ? '📝 Note gardée sur le téléphone : envoyée au retour du réseau, Claude la relira.' : '📝 Note gardée. Claude la relira.'; if (!it.tags.includes(t)) it.tags.push(t); }
  }
  return vues;
}
/* =====================================================================
   santé 1 (SD-10) : signe grave lu DANS LE TÉLÉPHONE, même sans réseau ; réponse du serveur montrée au retour du réseau
   ===================================================================== */
/* début de la copie d'apps-script/Assistant.gs (mots graves) : À L'IDENTIQUE, ne pas modifier ici seul ;
   tests/sante1_liste_mots_graves_test.js casse si les deux diffèrent */
var ASSISTANT_GRAVE_TOUJOURS_RE = /\b(se leve (plus|pas)|se releve (plus|pas)|ne se (re)?leve|(ne )?mange (plus|pas(?! mal)|rien|presque rien)|plus manger|ne boit (plus|pas)|ne respire|respire (mal|fort))\b/;
var ASSISTANT_GRAVE_RE = /\b(couchees?|(est|reste|toujours|encore) couche|chaudes?|a chaud|fievre|fievreuse|abattues?|paralys\w*|convuls\w*|saigne\w*|hemorrag\w*|meteoris\w*|etouff\w*|agonis\w*|mourante?)\b/g;
var ASSISTANT_NEG_AVANT_RE = /(^| )(pas|jamais|aucune?|sans|ni|non|ne? (\S+ ){0,2}plus)( (du tout|de|d|du|des|la|le|les|l|un|une|tres|trop|si|vraiment|encore|eu|ete|vu|signe|signes|trace))*$/;
var ASSISTANT_NEG_APRES_RE = /^ (pas|plus|jamais|guere|point)\b/;
function assistantMotsGraves_(texte) {
  var t = " " + String(texte === null || texte === undefined ? "" : texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[.,;:!?()\n\r]+/g, " | ").replace(/[^a-z0-9|]+/g, " ").replace(/\s+/g, " ").trim() + " ";
  var m = ASSISTANT_GRAVE_TOUJOURS_RE.exec(t);
  if (m) return m[0].trim();
  var re = new RegExp(ASSISTANT_GRAVE_RE.source, "g");
  while ((m = re.exec(t))) {
    var avant = t.slice(0, m.index).replace(/\s+$/, ""), apres = t.slice(m.index + m[0].length);
    if (ASSISTANT_NEG_AVANT_RE.test(avant)) continue;                                   // « pas couchée », « pas de fièvre »
    if (/(^| )ne?( se| s)?$/.test(avant) && ASSISTANT_NEG_APRES_RE.test(apres)) continue;  // « ne saigne pas »
    return m[0].trim();
  }
  return "";
}
/* fin de la copie */
const SIGNE_GRAVE = '<div class="alert b" style="font-size:18px;font-weight:800">Signe grave. Appelle Xavier ou Kevin maintenant.</div>';
const estGrave = texte => !!assistantMotsGraves_(texte);
A.signeGrave = {est: estGrave, html: SIGNE_GRAVE};                           // aussi pour modules/sante.js (remarque d'un contrôle)
/* bovin signalé : ce que la personne a touché ou écrit (pas « Abattue, fièvre » tout seul : bouton large, le diagnostic trie) */
const signaleGrave = x => !!x && estGrave([(x.motifs || []).includes('couchee') ? 'couchée' : '', x.remarque || ''].join('. '));
/* notes parties dans la file : {id, numero, t} ; puis la réponse du serveur, montrée à l'ouverture de l'écran (encore 30 min après avoir été vue).
   Préfixe arvorik_s6_ : effacé à la déconnexion. */
const REP = 'arvorik_s6_att_rep';
function repLire() { try { const l = JSON.parse(localStorage.getItem(REP) || '[]'); return Array.isArray(l) ? l.filter(x => x && x.id) : []; } catch (e) { return []; } }
function repEcrire(l) { try { localStorage.setItem(REP, JSON.stringify(l.slice(-60))); } catch (e) { /* rien */ } }
/* ce que la réponse du serveur change pour la vache */
const estSortie = r => r.categorie === 'reforme_depart' || (Array.isArray(r.actions) && r.actions.includes('couper_alertes'));
const etatNote = r => r.categorie === 'grave' ? 'grave' : r.statut !== 'compris' ? 'attente' : estSortie(r) ? 'sortie' : 'vue';
function blocReponses(esc) {
  const l = repLire().filter(x => !(x.vu && Date.now() - x.vu > 30 * 60000)), la = l.filter(x => x.r);
  repEcrire(document.hidden ? l : l.map(x => x.r && !x.vu ? Object.assign(x, {vu: Date.now()}) : x));
  return la.reverse().map(x => { const r = x.r, g = r.categorie === 'grave';
    return `<div class="card bv-rep"><h3>Réponse à ta note${x.numero ? ' · ' + esc(x.numero) : ''}${x.t ? ' (' + esc(quandTxt(x.t)) + ')' : ''}</h3>
      <div class="alert ${g ? 'b' : r.statut === 'compris' ? 'o' : 'w'}">${esc(r.message || (r.statut === 'compris' ? 'Note prise.' : 'Note gardée. Claude la relira.'))}</div>
      ${r.delai_viande && r.delai_viande.bloque_depart ? `<div class="alert b">${esc(texteViande(r.delai_viande.fin, r.date_depart))}</div>` : ''}</div>`; }).join('');
}
document.addEventListener('arvorik:envoye', e => {
  const d = e.detail || {}, r = d.reponse;
  if (d.action !== 'assistant.note' || !r) return;
  const l = repLire(); let x = l.find(y => y.id === d._id); if (!x) l.push(x = {id: d._id || 'x' + Date.now()});
  x.r = {statut: r.statut, categorie: r.categorie || null, message: r.message || '', date_depart: r.date_depart || '', delai_viande: r.delai_viande || null}; delete x.vu;
  repEcrire(l);
  /* l'étiquette « gardée sur le téléphone » de la carte laisse la place à la réponse */
  try { localStorage.setItem(NL, JSON.stringify(notesLoc().map(y => y.id !== d._id ? y : Object.assign(y, {etat: etatNote(r), grave: false, message: r.message || '', texte_propre: r.texte_propre || '', date_depart: r.date_depart || ''})))); } catch (x2) { /* rien */ }
  BV = null; J = null;
  montrerReponses();
});
/* écran déjà ouvert : la réponse arrive en haut, sans toucher à une saisie commencée */
function montrerReponses() {
  if (!AFF || document.hidden || !AFF.el.isConnected || !AFF.el.offsetParent) return;
  const z = AFF.el.querySelector('#bv-rep'); if (z) z.innerHTML = blocReponses(AFF.ctx.esc);
}
document.addEventListener('visibilitychange', montrerReponses);
/* « Arrêter le diagnostic » demandé par Claude (Autre) : le diagnostic v6 en cours sur ce téléphone pour cet animal est effacé */
function arreterDiag(ctx, numero) {
  try { const r = S6E() && S6E().reprise(ctx, numero); if (r && r.cle) localStorage.removeItem(r.cle); } catch (e) { /* rien */ }
}
/* Note ou vocal / Autre : texte ou dictée → assistant.note (contrat lot e). Jamais bloquant ; hors réseau : la file. */
function formNote(z, carteEl, b, ctx, motif, B) {
  if (!z) return;
  const {esc} = ctx, autre = motif === 'autre', st = {vocal: false};
  const dictee = ctx.dicteePossible && ctx.dicteePossible();
  z.innerHTML = `<div class="card bv-sig bv-note" data-motif="${motif}"><h3>${autre ? 'Autre' : 'Note'} · ${esc(b.numero)}</h3>
    <p class="mut">${autre ? 'Ex. « réforme, elle part lundi ». Claude lit et fait le reste.' : 'Quand ce n\'est pas grave : ce que tu as vu, en quelques mots. Claude la lit et la valide.'}</p>
    <label for="bv-nt-${esc(b.numero)}">${autre ? 'Ce qui se passe' : 'Ta note'}</label><textarea id="bv-nt-${esc(b.numero)}" rows="3" maxlength="1000" placeholder="${autre ? 'ex. réforme, elle part lundi' : 'ex. quelques grumeaux, je la surveille'}"></textarea>
    ${dictee ? '<button type="button" class="btn" data-dicter>🎤 Dicter</button>' : ''}
    <div class="bv-nmsg"></div>
    <div class="btns deux"><button type="button" class="btn pri" data-envoyer>Envoyer</button><button type="button" class="btn" data-annuler>Annuler</button></div></div>`;
  const ta = z.querySelector('textarea'), msg = z.querySelector('.bv-nmsg'), env = z.querySelector('[data-envoyer]');
  z.querySelector('[data-annuler]').addEventListener('click', () => { z.innerHTML = ''; });
  const bd = z.querySelector('[data-dicter]');
  if (bd) bd.addEventListener('click', async () => {
    bd.disabled = true; bd.textContent = 'Je t\'écoute…';
    try { const t = await ctx.dicter({}); if (t) { ta.value = (ta.value ? ta.value + ' ' : '') + t; st.vocal = true; } }
    catch (e) { msg.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
    bd.disabled = false; bd.textContent = '🎤 Dicter';
  });
  env.addEventListener('click', async () => {
    const texte = ta.value.trim();
    if (!texte) { msg.innerHTML = `<div class="alert b">${autre ? 'Écris ou dis ce qui se passe.' : 'Écris ou dis ta note.'}</div>`; return; }
    const alerteGrave = estGrave(texte) ? SIGNE_GRAVE : '';                  // tout de suite, avant toute réponse du réseau
    env.disabled = true; msg.innerHTML = alerteGrave + '<p class="mut">Envoi…</p>';
    let r;
    try { r = await ctx.api('assistant.note', {_ecriture: true, animal: b.numero, motif, texte, source: st.vocal ? 'vocal' : 'texte'}); }
    catch (e) {
      env.disabled = false;
      msg.innerHTML = alerteGrave + `<div class="alert w">${esc(/inconnue/i.test(e.message || '') ? 'La base n\'est pas encore à jour pour les notes : ta note n\'est pas partie. Garde-la ou dis-la à Kevin.' : (e.message || e))}</div>`;
      return;
    }
    reponseNote(z, carteEl, b, ctx, motif, B, r || {}, !!alerteGrave);
  });
  ta.focus();
}
/* délai viande qui bloque le départ : fin = « AAAA-MM-JJ HH:mm », « jamais » (interdit en viande) ou « à compléter » (inconnu) */
function texteViande(fin, depart) {
  const dep = depart ? ' (départ prévu ' + jourTxt(depart) + ')' : '', f = String(fin || '').trim();
  if (/^jamais$/i.test(f)) return 'Viande interdite après son traitement : elle ne peut pas partir pour la viande' + dep + '. Préviens Kevin.';
  if (!/^\d{4}-\d{2}-\d{2}/.test(f)) return 'Délai viande pas encore connu (à compléter) : elle ne part pas avant l\'accord de Kevin' + dep + '.';
  return 'Délai viande jusqu\'au ' + jourTxt(f) + ' : elle ne peut pas partir avant' + dep + '. Préviens Kevin.';
}
/* la réponse de Claude (contrat assistant.note) affichée et appliquée à l'écran */
function reponseNote(z, carteEl, b, ctx, motif, B, r, signeGrave) {
  const {esc} = ctx, g = (B.S && B.S.genere) || '', moi = (ctx.utilisateur && ctx.utilisateur.prenom) || '', h = signeGrave ? [SIGNE_GRAVE] : [];
  BV = null; J = null;                                                    // la liste se relit au prochain affichage
  if (r.doublon) {
    h.push('<div class="alert i">Cette note est déjà partie.</div>');
  } else if (r.enAttente) {
    noterLoc({numero: b.numero, genere: g, etat: 'file', motif, prenom: moi, id: r._id || '', grave: !!signeGrave});
    if (r._id) repEcrire(repLire().concat({id: r._id, numero: b.numero, t: Date.now()}));
    h.push('<div class="alert w">Pas de réseau : note gardée sur le téléphone, envoyée au retour du réseau. Claude la relira.</div>');
  } else if (r.statut !== 'compris' && r.categorie !== 'grave') {
    noterLoc({numero: b.numero, genere: g, etat: 'attente', motif, prenom: moi, grave: !!signeGrave});
    h.push('<div class="alert w">Note gardée. Claude la relira.</div>');
  } else {
    const act = Array.isArray(r.actions) ? r.actions : [], grave = r.categorie === 'grave', sortie = r.categorie === 'reforme_depart' || act.includes('couper_alertes');
    const prev = Array.isArray(r.prevenir) && r.prevenir.length ? r.prevenir.join(' et ') + (r.prevenir.length > 1 ? ' sont prévenus.' : ' est prévenu.') : '';
    h.push(`<div class="alert ${grave ? 'b' : 'o'}">${esc(r.message || 'Note prise.')}</div>`);
    if (r.statut !== 'compris') h.push('<p class="mut">Note gardée. Claude la relira.</p>');   // grave même sans Claude (mots graves vus par le serveur)
    if (r.texte_propre) h.push(`<p class="mut bv-propre">Claude a noté : « ${esc(r.texte_propre)} »</p>`);
    if (r.delai_viande && r.delai_viande.bloque_depart) h.push(`<div class="alert b bv-viande">${esc(texteViande(r.delai_viande.fin, r.date_depart))}</div>`);
    if (sortie) h.push(`<div class="alert i">Diagnostic arrêté, alertes coupées : elle sort de la liste${r.date_depart ? ' (départ ' + esc(jourTxt(r.date_depart)) + ')' : ''}. Elle reviendra seulement si elle s'aggrave.</div>`);
    else if (act.includes('arreter_diagnostic')) h.push('<div class="alert i">Diagnostic arrêté.</div>');
    if (grave) h.push(`<div class="alert b">Grave : diagnostic obligatoire. D'abord les températures rectale et vaginale.${prev ? ' ' + esc(prev) : ''}</div><div class="btns"><button type="button" class="btn bad" data-temps>Températures puis diagnostic</button></div>`);
    else if (prev && act.includes('prevenir')) h.push(`<p class="mut">${esc(prev)}</p>`);
    if (act.includes('arreter_diagnostic') || sortie) arreterDiag(ctx, b.numero);
    noterLoc({numero: b.numero, genere: g, etat: grave ? 'grave' : sortie ? 'sortie' : 'vue', motif, prenom: moi, message: r.message || '', texte_propre: r.texte_propre || '', date_depart: r.date_depart || ''});
    /* un bovin signalé vu avec une note n'est plus « à voir » */
    if (!grave && b.signale && b.signale.id) Promise.resolve().then(() => ctx.api('sante.signale_vu', {_ecriture: true, id: b.signale.id, animal: b.numero, resultat: 'note : ' + (r.texte_propre || r.message || '')})).catch(() => {});
    if (carteEl) {
      const bt = carteEl.querySelectorAll('.btns');
      if (grave) bt.forEach(x => x.remove());
      else if (!(b.att && b.att.gravite === 'grave')) { bt.forEach(x => x.remove()); carteEl.classList.add('bv-fait'); if (!sortie) h.push('<p class="mut">Vue avec une note : elle sort de la liste, elle reviendra si elle s\'aggrave.</p>'); }
    }
  }
  z.innerHTML = `<div class="card bv-sig bv-reponse">${h.join('')}</div>`;
  if (r.regle_proposee && A.santeAlertes) A.santeAlertes.proposer(z, r.regle_proposee, ctx);
  const bt = z.querySelector('[data-temps]');
  if (bt) bt.addEventListener('click', () => formTemperatures(z, b, ctx, B, 'grave'));
}
/* vache qui s'aggrave (ou note grave) : températures rectale ET vaginale obligatoires, puis diagnostic complet */
function formTemperatures(z, b, ctx, B, raison) {
  if (!z) return;
  const {esc} = ctx;
  z.innerHTML = `<div class="card bv-sig bv-temps"><h3>${esc(b.numero)} : températures d'abord</h3>
    <p class="mut">${raison === 'grave' ? 'Note grave.' : 'Elle s\'aggrave depuis la note.'} Prends la température rectale ET la température vaginale, puis fais le diagnostic complet.</p>
    <label for="bv-tr">Température rectale (°C)</label><input id="bv-tr" data-t="rectale" inputmode="decimal" autocomplete="off" placeholder="ex. 38,9">
    <label for="bv-tv">Température vaginale (°C)</label><input id="bv-tv" data-t="vaginale" inputmode="decimal" autocomplete="off" placeholder="ex. 38,9">
    <div class="bv-tmsg"></div>
    <div class="btns"><button type="button" class="btn pri" data-continuer>Continuer : diagnostic complet</button></div></div>`;
  const lire = k => { const v = parseFloat(String(z.querySelector('[data-t=' + k + ']').value).replace(',', '.')); return isNaN(v) ? null : v; };
  const msg = z.querySelector('.bv-tmsg'), bt = z.querySelector('[data-continuer]');
  bt.addEventListener('click', async () => {
    const tr = lire('rectale'), tv = lire('vaginale');
    if (tr === null || tv === null) { msg.innerHTML = '<div class="alert b">Les deux températures sont obligatoires : rectale ET vaginale.</div>'; return; }
    if (tr < 35 || tr > 43 || tv < 35 || tv > 43) { msg.innerHTML = '<div class="alert b">Température entre 35 et 43 °C.</div>'; return; }
    bt.disabled = true;
    try { await ctx.api('vaches_voir.temperatures', {_ecriture: true, animal: b.numero, categorie: b.cat, temperature_rectale: tr, temperature_vaginale: tv, raison}); }
    catch (e) { if (!/inconnue/i.test(e.message || '')) { bt.disabled = false; msg.innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; return; } }
    const fr1 = x => String(x).replace('.', ',');
    noterLoc({numero: b.numero, genere: (B.S && B.S.genere) || '', etat: 'temperatures', prenom: (ctx.utilisateur && ctx.utilisateur.prenom) || '', texte: 'T° rectale ' + fr1(tr) + ' °C · T° vaginale ' + fr1(tv) + ' °C'});
    BV = null; J = null;
    if (B.v6) return ctx.aller('sante', diag6(b, (B.S && B.S.genere) || null, {temperature_rectale: tr, temperature_vaginale: tv}));
    return ctx.aller('sante', {diag: Object.assign(dossierDiag(b), {reponses: {T_RECT: tr, T_VAG: tv}})});
  });
  z.querySelector('#bv-tr').focus();
  if (z.scrollIntoView) z.scrollIntoView({block: 'start', behavior: 'smooth'});
}
/* v0.6.0 : en haut de « Bovins à consulter » : Santé du troupeau (orange ou rouge), À continuer aujourd'hui, Lait jeté.
   Rien n'attend : la liste est déjà là, ces blocs arrivent derrière (lectures gardées sur le téléphone). */
function hautV6(z, ctx, S) {
  if (!z || !S6E()) return;
  const {esc} = ctx, E = S6E(), avis = (S && S.lait_separe_avis) || [];
  const dessiner = (ec, tr) => {
    const auj = E.aujourdhui(ec.a_faire), al = ((tr && tr.alertes) || []).filter(a => a && /rouge|orange/.test(String(a.niveau || '')));
    const rouges = al.filter(a => /rouge/.test(a.niveau)).length, oranges = al.length - rouges;
    z.innerHTML = (al.length ? `<button type="button" class="bv6-troupeau${rouges ? '' : ' orange'}" data-v6="troupeau">⚠ Santé du troupeau : ${[rouges ? rouges + ' rouge' + (rouges > 1 ? 's' : '') : '', oranges ? oranges + ' orange' + (oranges > 1 ? 's' : '') : ''].filter(Boolean).join(', ')}<span style="margin-left:auto">›</span></button>` : '') +
      (auj.length ? `<div class="bv6-sec"><h3>À continuer aujourd'hui</h3>${auj.map(x => `<button type="button" class="bv6-l${new Date(x.prevu) < new Date() ? ' du' : ''}" data-v6="soin" data-c="${esc(x.soin)}"><span><b>${esc(x.animal)}</b> · ${esc(x.produit_nom || '')} · ${esc(x.n + (x.nb ? 'e sur ' + x.nb : 'e'))}<small>${esc(E.quand(x.prevu))}${x.dose_texte ? ' · ' + esc(x.dose_texte) : ''}</small></span><span aria-hidden="true" style="flex:none">›</span></button>`).join('')}</div>` : '') +
      ((ec.lait_jete || []).length || avis.length ? `<div class="bv6-sec"><h3>Lait jeté</h3>${(ec.lait_jete || []).map(x => `<div class="bv6-l"><span><b>${esc(x.animal)}</b> jusqu'à ${esc(x.fin_texte || E.quand(x.fin, false))}</span></div>`).join('')}${avis.map(x => `<div class="bv6-l"><span>Lait à garder séparé : <b>${esc(x.animal)}</b> (délai pas connu)</span></div>`).join('')}</div>` : '');
  };
  let ec = E.enCoursGarde(ctx), tr = null;
  dessiner(ec, tr);
  z.addEventListener('click', e => {
    const b = e.target.closest('[data-v6]'); if (!b) return;
    if (b.dataset.v6 === 'troupeau') return ctx.aller('troupeau', {});
    if (b.dataset.v6 === 'soin') return ctx.aller('sante', {soin6: b.dataset.c});
  });
  E.enCours(ctx).then(r => { ec = r; dessiner(ec, tr); }).catch(() => {});
  if (ctx.voit && ctx.voit('troupeau')) Promise.resolve().then(() => ctx.api('troupeau.etat', {})).then(r => { tr = r; dessiner(ec, tr); }).catch(() => {});
}
/* v0.5.5 : contrôle court d'une vache vue ce matin (passage de 13 h ou 17 h). On ne refait pas le matin : seulement ce qui
   n'a pas été fait, puis les points importants (marche, température, appétit). Si ça ne va pas : on creuse (diagnostic complet).
   Ensuite : « Penses-tu que c'était nécessaire de la revoir ? » ; si non, pourquoi (écrit ou dicté). */
function controleCourt(z, b, ctx, passage, creuser, fini) {
  if (!z) return;
  const {esc} = ctx, rv = b.revoir || {}, st = {marche: '', mange: '', necessaire: '', faits: [], dicte: false};
  const oui = (q, t) => `<div class="bv-q"><div>${t}</div><div class="bv-choix" data-q="${q}"><button type="button" class="btn petit" data-v="oui" aria-pressed="false">Oui</button><button type="button" class="btn petit" data-v="non" aria-pressed="false">Non</button></div></div>`;
  z.innerHTML = `<div class="card bv-sig"><h3>Contrôle court · ${esc(b.numero)}</h3>
    <p class="mut">Elle a été vue ce matin : ne refais pas tout. Fais ce qui n'a pas été fait ce matin, puis regarde l'important.</p>
    <ul>${(rv.raisons || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    ${(rv.aFaire || []).length ? `<div class="mut">Pas fait ce matin (coche ce que tu as fait)</div>${rv.aFaire.map((x, k) => `<label class="bv-cc"><input type="checkbox" data-fait="${k}"> ${esc(x)}</label>`).join('')}` : ''}
    ${oui('marche', 'Elle marche bien ?')}
    <label for="bv-t">Température rectale (°C)</label><input id="bv-t" inputmode="decimal" autocomplete="off" placeholder="ex. 38,9">
    ${oui('mange', 'Elle mange ou rumine ?')}
    <div id="bv-res"></div>
    ${oui('necessaire', 'Penses-tu que c\'était nécessaire de la revoir ?')}
    <div id="bv-pq" class="hide"><label for="bv-pqt">Pourquoi ce n'était pas nécessaire ?</label><textarea id="bv-pqt" rows="3" maxlength="500"></textarea>
      ${ctx.dicteePossible && ctx.dicteePossible() ? '<button type="button" class="btn petit" data-dicter>🎤 Dire au lieu d\'écrire</button>' : ''}</div>
    <div id="bv-cmsg"></div>
    <div class="btns"><button type="button" class="btn pri" data-enr>Enregistrer</button></div></div>`;
  const temp = () => { const v = parseFloat(String(z.querySelector('#bv-t').value).replace(',', '.')); return isNaN(v) ? null : v; };
  const resultat = () => (st.marche === 'non' || st.mange === 'non' || (temp() !== null && temp() >= 39.5)) ? 'creuser' : (st.marche && st.mange ? 'ok' : '');
  const majRes = () => { const r = resultat(), t = temp();
    z.querySelector('#bv-res').innerHTML = r === 'creuser' ? `<div class="alert b">Ça ne va pas${t !== null && t >= 39.5 ? ' (' + esc(String(t).replace('.', ',')) + ' °C)' : ''} : creuse plus, fais le diagnostic complet après avoir enregistré.</div>` : r === 'ok' ? '<div class="alert o">Ça va : rien de plus pour l\'instant.</div>' : ''; };
  z.querySelector('#bv-t').addEventListener('input', majRes);
  z.querySelectorAll('.bv-choix button').forEach(x => x.addEventListener('click', () => {
    const q = x.parentNode.dataset.q; st[q] = x.dataset.v; x.parentNode.querySelectorAll('button').forEach(y => y.setAttribute('aria-pressed', y === x));
    if (q === 'necessaire') z.querySelector('#bv-pq').classList.toggle('hide', st.necessaire !== 'non');
    majRes();
  }));
  const bd = z.querySelector('[data-dicter]');
  if (bd) bd.addEventListener('click', async () => {
    bd.disabled = true; bd.textContent = 'Je t\'écoute…';
    try { const t = await ctx.dicter({}); if (t) { const ta = z.querySelector('#bv-pqt'); ta.value = (ta.value ? ta.value + ' ' : '') + t; st.dicte = true; } }
    catch (e) { z.querySelector('#bv-cmsg').innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
    bd.disabled = false; bd.textContent = '🎤 Dire au lieu d\'écrire';
  });
  z.querySelector('[data-enr]').addEventListener('click', async e => {
    const msg = z.querySelector('#bv-cmsg'), pq = z.querySelector('#bv-pqt').value.trim(), t = temp();
    if (!st.marche || !st.mange) { msg.innerHTML = '<div class="alert b">Réponds : elle marche bien ? elle mange ?</div>'; return; }
    if (!st.necessaire) { msg.innerHTML = '<div class="alert b">Réponds : c\'était nécessaire de la revoir ?</div>'; return; }
    if (st.necessaire === 'non' && !pq) { msg.innerHTML = '<div class="alert b">Dis pourquoi (écrit ou dicté).</div>'; return; }
    if (t !== null && (t < 35 || t > 43)) { msg.innerHTML = '<div class="alert b">Température entre 35 et 43 °C.</div>'; return; }
    const faits = [...z.querySelectorAll('[data-fait]:checked')].map(c => rv.aFaire[+c.dataset.fait]);
    e.target.disabled = true;
    try {
      const r = await ctx.api('sante.revisite', {_ecriture: true, animal: b.numero, passage, raisons: rv.raisons || [], faits, marche: st.marche, temperature: t === null ? '' : t, mange: st.mange,
        resultat: resultat(), necessaire: st.necessaire, pourquoi: pq, dicte: st.dicte});
      const creuse = resultat() === 'creuser';
      msg.innerHTML = `<div class="alert o">${r && r.enAttente ? 'Pas de réseau : envoyé dès que possible.' : 'Enregistré.'}${creuse ? ' Maintenant, le diagnostic complet.' : ''}</div>`;
      setTimeout(creuse ? creuser : fini, 700);
    } catch (x) { e.target.disabled = false; msg.innerHTML = `<div class="alert w">${esc(/inconnue/i.test(x.message || '') ? 'La base n\'est pas encore à jour pour garder ce contrôle.' : (x.message || x))}</div>`; }
  });
  z.scrollIntoView({block: 'start', behavior: 'smooth'});
}
/* « Signaler un bovin » : numéro, vache / génisse / veau, ce qui inquiète ; diagnostic tout de suite ou pour plus tard */
function formSignaler(z, ctx, apres) {
  const {esc} = ctx, ARB = A.arbres, M = (ARB && ARB.MOTIFS) || [], st = {cat: 'vache', motifs: []};
  z.innerHTML = `<div class="card bv-sig"><h3>Signaler un bovin</h3>
    <label for="bv-num">Numéro</label><input id="bv-num" inputmode="numeric" autocomplete="off" placeholder="ex. 3550">
    <div class="bv-choix" data-g="cat">${['vache', 'génisse', 'veau'].map(c => `<button type="button" class="btn petit" data-v="${c}" aria-pressed="${c === 'vache'}">${c}</button>`).join('')}</div>
    <div class="mut">Ce qui t'inquiète (plusieurs possibles)</div>
    <div class="bv-choix" data-g="motifs">${M.map(m => `<button type="button" class="btn petit" data-v="${esc(m.id)}" aria-pressed="false">${esc(m.texte)}</button>`).join('')}</div>
    <label for="bv-rq">Remarque (facultatif)</label><input id="bv-rq" maxlength="140" autocomplete="off">
    ${ctx.dicteePossible && ctx.dicteePossible() ? '<div class="btns"><button type="button" class="btn" data-dire>🎤 Dire ce que tu vois</button></div>' : ''}
    <div id="bv-msg"></div>
    <div class="btns deux"><button type="button" class="btn pri" data-f="diag">Diagnostic maintenant</button><button type="button" class="btn" data-f="plus_tard">Pour plus tard</button></div></div>`;
  z.querySelectorAll('.bv-choix button').forEach(b => b.addEventListener('click', () => {
    const g = b.parentNode.dataset.g;
    if (g === 'cat') { st.cat = b.dataset.v; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }
    else { const v = b.dataset.v; st.motifs = st.motifs.includes(v) ? st.motifs.filter(x => x !== v) : st.motifs.concat(v); b.setAttribute('aria-pressed', st.motifs.includes(v)); }
  }));
  const dire = z.querySelector('[data-dire]');
  if (dire) dire.addEventListener('click', async () => {
    dire.disabled = true; dire.textContent = 'Je t\'écoute…';
    try { const t = await ctx.dicter({}); if (t) { const c = z.querySelector('#bv-rq'); c.value = ((c.value ? c.value + ' ' : '') + t).slice(0, 140); } }
    catch (e) { z.querySelector('#bv-msg').innerHTML = `<div class="alert w">${esc(e.message || e)}</div>`; }
    dire.disabled = false; dire.textContent = '🎤 Dire ce que tu vois';
  });
  z.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', async () => {
    const n = z.querySelector('#bv-num').value.trim(), rq = z.querySelector('#bv-rq').value.trim(), msg = z.querySelector('#bv-msg');
    if (!n) { msg.innerHTML = '<div class="alert b">Écris le numéro.</div>'; return; }
    const motifsTxt = st.motifs.map(id => (M.find(m => m.id === id) || {}).texte).filter(Boolean).join(', ');
    if (b.dataset.f === 'diag') {
      if (v6Ouverte(ctx)) return ctx.aller('sante', {diag6: {numero: n, cat: st.cat === 'génisse' ? 'genisse' : st.cat, source: 'signale', extra: null, phrase: rq}});
      if (st.cat === 'veau') return ctx.aller('sante', {nouveau: 1, numero: n});
      const cand = ARB ? ARB.candidatsDe(st.motifs, st.cat, null) : [];
      return ctx.aller('sante', {diag: {numero: n, cat: st.cat, dim: null, source: 'signale', candidats: cand, titre: cand.length ? 'À vérifier : ' + cand.map(c => c.nom).join(', ') : '', stat: '', raisons: [], pourquoi: [motifsTxt, rq].filter(Boolean), signes: {}}});
    }
    const alerteGrave = signaleGrave({motifs: st.motifs, remarque: rq}) ? SIGNE_GRAVE : '';   // santé 1 (SD-10) : même règle que pour une note
    b.disabled = true; msg.innerHTML = alerteGrave;
    try {
      const r = await ctx.api('sante.signaler', {_ecriture: true, animal: n, categorie: st.cat, motifs: st.motifs, motifs_txt: motifsTxt, remarque: rq, heure: ctx.heure()});
      msg.innerHTML = alerteGrave + `<div class="alert o">${r && r.enAttente ? 'Pas de réseau : envoyé dès que possible.' : 'Signalé : il apparaît dans la liste pour tout le monde.'}</div>`;
      BV = null; if (!(alerteGrave && r && r.enAttente)) setTimeout(apres, 700);   // sans réseau, la carte ne vient pas : la phrase reste à l'écran
    } catch (e) { b.disabled = false; msg.innerHTML = alerteGrave + `<div class="alert w">${esc(/inconnue/i.test(e.message || '') ? 'La base n\'est pas encore à jour pour garder un signalement : fais le diagnostic maintenant.' : (e.message || e))}</div>`; }
  }));
}

/* ---------- carte « Mes tâches du jour » de l'accueil ---------- */
A.tachesAccueil = async (carte, ctx) => {
  if (!['salarie', 'chauffeur', 'kevin'].includes(ctx.utilisateur.role)) { carte.classList.add('hide'); return; }
  let j; try { j = await jour(ctx); } catch (e) { carte.classList.add('hide'); return; }
  const T = j.taches || [], {esc} = ctx;
  carte.classList.toggle('hide', !T.length);
  const box = carte.querySelector('#taches');
  box.innerHTML = T.map(t => `<label class="tache ${t.fait ? 'ok' : ''}"><input type="checkbox" data-t="${esc(t.id)}" ${t.fait ? 'checked disabled' : ''}>
    <span class="t"><b>${esc(t.libelle)}</b><small>${t.fait ? 'fait par ' + esc(t.fait.par) + ' à ' + esc(t.fait.a) : esc(t.detail)}</small></span>
    ${t.vue && !t.fait ? `<button class="btn petit" type="button" data-aller="${esc(t.vue)}">Ouvrir</button>` : ''}</label>`).join('');
  box.querySelectorAll('input[data-t]').forEach(c => c.addEventListener('change', async () => {
    if (!c.checked) return; c.disabled = true;
    const r = await ecrire(ctx, 'tache', {id: c.dataset.t});
    if (r && !r.enAttente) A.tachesAccueil(carte, ctx);
  }));
};

/* ---------- mode démo des actions v0.2 (chiffres de la mélangeuse et d'Horizon, 03/12/2026 vers 7 h ; aucun prix) ---------- */
const heure = () => new Date().toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
const DEMO_JOUR = {
  utilisateur: {prenom: 'Kevin', role: 'kevin', melangeuse: true}, maj: '03/12/2026 07:00',
  reglage: {source: 'feuille', date_feuille: (d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'))(new Date()), date: '03/12/2026', vaches: '204', pctCalcule: '54,2%', pctRetenu: '70,0%', pctVeille: '65,3%', augeVide: '12:00', distribAujourdhui: '12:00', bouses: '', rumination: '556', lait50200: '47,1', concentreRobot: '5,11'},
  ration: [['Paille de blé', 1.30, 1.48], ['Maïs silo 4', 6.33, 15.98], ['Maïs Plémy', 5.00, 13.97], ['Herbe silo 2', 3.80, 15.83], ['Tourteau de soja 48', 3.20, 3.64], ['Farine de maïs', 0.80, 0.93], ['Minéral vache silo 8 VIS 1', 1.55, 1.63], ['Kaolin', 0.20, 0.20], ['Concentré robot', 4.57, 5.20]].map(a => ({aliment: a[0], kgMS: a[1], kgBrut: a[2]})),
  alertes: [{niveau: 'b', texte: 'Minéral : aucune valeur archivée le 02/12 (0,34 kg/VL le 01/12). Pesée à vérifier.'}, {niveau: 'w', texte: 'Analyses de MS à refaire : maïs silo 4 (20/11), Maïs Plémy (28/10), herbe silo 2 (01/11).'}],
  taches: [{id: 'refus', libelle: 'Refus de tous les lots', detail: 'avant de charger la mélangeuse', vue: 'refus', fait: null}, {id: 'buvee_matin', libelle: 'Buvées des veaux, matin', detail: '', vue: '', fait: null}, {id: 'bottes', libelle: 'Bottes coupées', detail: 'foin, paille : nombre et ration en remarque', vue: '', fait: null}],
  refus: null,
  sante: {genere: new Date(Date.now() - 2 * 3600e3).toISOString(), passage: '13h', vaches: [
    {numero: '3602', nom: 'Démo', categorie: 'vache en lactation', lactation: 2, jours: 2, robot: '103', niveau: 82, changement: 'Nouvelle', criteres: ['Inactif', "Temps d'absence"],
      pourquoi: ['Inactive depuis 18 h', 'Pas venue au robot depuis 30 h', 'Ingestion presque nulle depuis hier (courbe Horizon)', 'Vêlage il y a 2 jours'],
      mesures: {jours: ['j-5', 'j-4', 'j-3', 'j-2', 'j-1'], rumination: [520, 540, 500, 390, 90], ingestion: [260, 110, 120, 150, 10], lait: [null, null, null, 5, null], temp_lait_max: [null, null, null, 36, null], dernieres_24h: {rumination: 150, ingestion: 5, lait: null, temp_lait_max: null}},
      /* v0.6.0 : bloc « v6 » de la liste santé (B.6), inventé pour la démo */
      v6: {poids_kg: 680, poids_date: null, gestante: false, gestation_j: null, tarie: false, lot: 'VL', au_robot: true, propylene_robot: null, cellules: null, quartiers: {}, activite: null, alertes_robot: ['Inactive', "Temps d'absence"], mammites_lactation: 0, derniere_mammite: null}},
    {numero: '4521', nom: 'Praline', categorie: 'vache en lactation', lactation: 3, jours: 12, robot: '102', niveau: 45, changement: 'Nouvelle', criteres: ['Chute de lait'], pourquoi: ['Rumination en baisse de 30 %', 'Lait −14 % en 24 h (28 kg)'],
      vueMatin: true, revoir: {heure: '13:05', raisons: ['lait de la dernière traite à 62 % de sa normale', 'rumination encore en baisse sur 4 h'], aFaire: ['écouter la panse']},
      v6: {poids_kg: 700, poids_date: null, gestante: true, gestation_j: 143, tarie: false, lot: 'VL', au_robot: true, propylene_robot: null, cellules: null, quartiers: {}, activite: null, alertes_robot: ['Chute de lait'], mammites_lactation: 0, derniere_mammite: null}},
    {numero: '3987', categorie: 'vache en lactation', lactation: 2, jours: 140, robot: '104', niveau: 18, criteres: ['Conductivité AvG', 'Chute de lait'], pourquoi: ['Conductivité avant gauche en alerte', 'Lait −12 % en 24 h (31 kg)'],
      revoir: {heure: '13:05', raisons: ['conductivité avant gauche en hausse depuis ce matin']},
      v6: {poids_kg: 650, poids_date: null, gestante: false, gestation_j: null, tarie: false, lot: 'VL', au_robot: true, propylene_robot: null, cellules: null, quartiers: {AVG: {conductivite: null, temperature: null, alerte: true}}, activite: null, alertes_robot: ['Conductivité AvG'], mammites_lactation: 0, derniere_mammite: null}}],
    suivi: [{numero: '3375', normale: {lait: 34, rumination: 560, temp_lait_max: 38.6}, mesures: {jours: ['j-5', 'j-4', 'j-3', 'j-2', 'j-1'], rumination: [480, 500, 540, 560, 570], ingestion: [200, 210, 230, 240, 250], lait: [27, 29, 31, 32, 33], temp_lait_max: [39.4, 38.9, 38.7, 38.6, 38.6], dernieres_24h: {rumination: 575, ingestion: 252, lait: 33.5, temp_lait_max: 38.6}}}],
    laitSepare: [], rappels: []}
};
/* ---------- v0.6.1 (lot b) : démo des cartes d'attention (blocs « attention » comme les calcule SanteAttention.gs ; tout INVENTÉ) ---------- */
const hIlYa = h => new Date(Date.now() - h * 3600e3).toISOString();
const ATT = (ligne, o) => Object.assign({v: 1, ligne, maladie: null, quartier: null, quartier_txt: '', gravite: null, grave_si: [], cause: null, fraiche: null, retard_h: null,
  etat: 'liste', aggrave: null, temperatures_obligatoires: false, diagnostic_obligatoire: false, note_possible: true, derniere_note: null, temperatures: null, notes: [],
  chiffres: [], donnes: [], aimants: [], fait: null, reforme: null}, o || {});
const MAM = (q, qt, grav, o) => ATT('Suspicion mammite · ' + qt + ' · ' + (grav === 'grave' ? 'grave' : 'légère'), Object.assign({maladie: 'mammite', quartier: q, quartier_txt: qt, gravite: grav, diagnostic_obligatoire: grav === 'grave'}, o || {}));
const V6D = (o) => Object.assign({poids_kg: 650, poids_date: null, gestante: false, gestation_j: null, tarie: false, lot: 'VL', au_robot: true, propylene_robot: null, cellules: null, quartiers: {}, activite: null, alertes_robot: [], mammites_lactation: 0, derniere_mammite: null}, o || {});
const NOTE_7002 = {quand: hIlYa(26), fait_le: hIlYa(26), prenom: 'Elise', motif: 'note', source: 'vocal', statut: 'compris', categorie: 'a_surveiller', texte: 'un peu de grumeaux à l\'avant droit, je la surveille',
  texte_propre: 'Grumeaux légers à l\'avant droit, à surveiller.', message: 'Note prise : à surveiller.', actions: [], date_depart: ''};
const DEMO_ATTENTION = {
  '3602': ATT('Fraîche vêlée (2 j) · pas venue au robot depuis 30 h · BHB à J4 à J8', {fraiche: {jours: 2, ingestion_pct: null, bhb: 'BHB à J4 à J8', retard_h: 30}, cause: {type: 'fraiche', jours: 2}, retard_h: 30}),
  '4521': ATT('Fraîche vêlée (12 j) · règles des fraîches · BHB à J14 à J21', {fraiche: {jours: 12, ingestion_pct: null, bhb: 'BHB à J14 à J21', retard_h: null}, cause: {type: 'fraiche', jours: 12}}),
  '3987': MAM('AVG', 'avant gauche', 'legere')
};
const DEMO_VACHES_V061 = [
  {numero: '6643', categorie: 'vache en lactation', lactation: 4, jours: 210, robot: '101', niveau: 22, criteres: ['Conductivité ArG'], pourquoi: ['Conductivité arrière gauche en hausse'],
    v6: V6D({poids_kg: 690, quartiers: {AVG: {conductivite: 5.0, temperature: null, alerte: false}, AVD: {conductivite: 5.1, temperature: null, alerte: false}, ARG: {conductivite: 6.4, temperature: null, alerte: true}, ARD: {conductivite: 5.0, temperature: null, alerte: false}}, alertes_robot: ['Conductivité ArG']}),
    attention: MAM('ARG', 'arrière gauche', 'legere')},
  {numero: '6592', categorie: 'vache en lactation', lactation: 2, jours: 95, robot: '104', niveau: 30, criteres: ['Chute de lait', "Temps d'absence"], pourquoi: ['Lait −35 % en 24 h', 'Pas venue au robot depuis 19 h'],
    v6: V6D({alertes_robot: ['Chute de lait']}),
    attention: ATT('Chute de lait due au retard au robot (19 h). La ramener.', {cause: {type: 'retard_robot', heures: 19, texte: 'Chute de lait due au retard au robot (19 h). La ramener.'}, retard_h: 19})},
  {numero: '6465', categorie: 'vache en lactation', lactation: 3, jours: 6, robot: '102', niveau: 25, criteres: ['Performance fraîche vêlée'], pourquoi: ['Ingestion en baisse'],
    v6: V6D({poids_kg: 710}),
    attention: ATT('Fraîche vêlée (6 j) · ingestion à 64 % des fraîches saines · BHB à faire (J4 à J8)', {fraiche: {jours: 6, ingestion_pct: 64, bhb: 'BHB à faire (J4 à J8)', retard_h: null}, cause: {type: 'fraiche', jours: 6}})},
  {numero: '7001', categorie: 'vache en lactation', lactation: 3, jours: 60, robot: '103', niveau: 60, criteres: ['Conductivité ArD', 'Chute de lait'], pourquoi: ['Conductivité arrière droit en alerte', 'Lait −55 % en 24 h'],
    v6: V6D({quartiers: {ARD: {conductivite: 6.9, temperature: null, alerte: true}}, alertes_robot: ['Conductivité ArD']}),
    attention: MAM('ARD', 'arrière droit', 'grave', {grave_si: ['lait des 24 h à 45 % de sa normale'], prediag: {texte: 'Mammite possible, arrière droit', source: 'regles', autres: []},
      chiffres: [{nom: 'Lait', texte: 'Lait : 45 % de sa normale'}]})},
  {numero: '7002', categorie: 'vache en lactation', lactation: 2, jours: 180, robot: '101', niveau: 35, criteres: ['Conductivité AvD', 'Chute de lait'], pourquoi: ['Conductivité avant droit en hausse', 'Lait −30 % en 24 h'],
    v6: V6D({quartiers: {AVD: {conductivite: 6.1, temperature: null, alerte: true}}, alertes_robot: ['Conductivité AvD', 'Chute de lait']}),
    attention: MAM('AVD', 'avant droit', 'legere', {etat: 'aggrave', aggrave: {raisons: ['lait à 62 % de sa normale', 'nouvelle alerte du robot (chute de lait)'], depuis: {quand: NOTE_7002.quand, prenom: 'Elise'}},
      temperatures_obligatoires: true, diagnostic_obligatoire: true, note_possible: false, derniere_note: NOTE_7002, notes: [NOTE_7002]})}
];
/* champ « assistant » posé par le serveur de l'assistant (lot e) quand la liste n'a pas encore l'état des cartes (att.etat) */
const hCourte = h => { const d = new Date(Date.now() - h * 3600e3); return p2i(d.getDate()) + '/' + p2i(d.getMonth() + 1) + ' ' + p2i(d.getHours()) + ':' + p2i(d.getMinutes()); };
const sansEtat = a => { delete a.etat; return a; };
DEMO_VACHES_V061.push(
  {numero: '6610', categorie: 'vache en lactation', lactation: 6, jours: 320, robot: '102', niveau: 15, criteres: ['Chute de lait'], pourquoi: ['Lait −20 % en 24 h'], v6: V6D(),
    attention: sansEtat(ATT('À examiner · Lait −20 % en 24 h')),
    assistant: {reformee: true, depart: null, alertes_coupees: true, diagnostic_obligatoire: false, depuis: null, note: {id: 'DA1', quand: hCourte(5), par: 'Kevin', categorie: 'reforme_depart', statut: 'compris', texte: 'Réformée, part à la boucherie.'}}},
  {numero: '6611', categorie: 'vache en lactation', lactation: 2, jours: 75, robot: '103', niveau: 20, criteres: ['Rumination'], pourquoi: ['Rumination en baisse de 40 %'], v6: V6D(),
    attention: sansEtat(ATT('À examiner · Rumination en baisse de 40 %')),
    assistant: {reformee: false, depart: null, alertes_coupees: false, diagnostic_obligatoire: true, depuis: hCourte(1), note: {id: 'DA2', quand: hCourte(1), par: 'Alexis', categorie: 'grave', statut: 'en_attente', texte: 'elle ne mange plus'}}});
const DEMO_VUES = [{numero: '5120', etat: 'vue', derniere: {quand: hIlYa(3), prenom: 'Matteo', motif: 'note', statut: 'compris', categorie: 'deja_vue', texte_propre: 'Déjà vue hier, va mieux.'},
  notes: [{quand: hIlYa(3), fait_le: hIlYa(3), prenom: 'Matteo', motif: 'note', source: 'texte', statut: 'compris', categorie: 'deja_vue', texte: 'vu hier elle va mieux', texte_propre: 'Déjà vue hier, va mieux.', message: 'Note prise.', actions: [], date_depart: ''}]}];
DEMO_JOUR.sante.vaches.forEach(v => { if (DEMO_ATTENTION[v.numero]) v.attention = DEMO_ATTENTION[v.numero]; });
DEMO_JOUR.sante.vaches.push(...DEMO_VACHES_V061);
DEMO_JOUR.sante.attention_vues = DEMO_VUES;
/* notes et températures de la démo (session), appliquées comme le ferait santeAttentionPour_ (SanteAttention.gs) */
const DEMO_NOTES = [];
const DEMO_VIANDE = {'6643': 4, '6465': 'jamais'};                   // soins de démo : délai viande dans 4 jours (bloque un départ lundi) ; « jamais »
const sansAccent = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const isoJour = d => d.getFullYear() + '-' + p2i(d.getMonth() + 1) + '-' + p2i(d.getDate());
function demoDateDepart(t) {
  const m = /(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain)/.exec(t); if (!m) return null;
  const d = new Date(); d.setHours(12, 0, 0, 0);
  if (m[1] === 'demain') { d.setDate(d.getDate() + 1); return isoJour(d); }
  const k = JOURS_SEM.indexOf(m[1]); let n = (k - d.getDay() + 7) % 7; if (n === 0) n = 7; d.setDate(d.getDate() + n); return isoJour(d);
}
/* FAUX serveur de assistant.note pour la démo (contrat du brief v0.6.1) : quelques mots suffisent, aucune API appelée.
   sessionStorage « arvorik_demo_api » = « panne » : l'API ne répond pas (note en attente). */
function demoNote(d, ctx) {
  const t = sansAccent(d.texte), u = (ctx && ctx.utilisateur) || {}, id = 'DN' + Date.now().toString(36);
  let panne = false; try { panne = sessionStorage.getItem('arvorik_demo_api') === 'panne'; } catch (e) { panne = false; }
  let rep;
  /* v0.6.1 : un signe nié (« pas couchée », « n'a pas de fièvre ») ne compte pas ; « ne mange plus » reste grave (comme le serveur) */
  const tg = t.replace(/[.,;:!?]+/g, ' | ').replace(/(^|\s)(pas|jamais|aucune?|sans|ni|n'est plus|n'a plus)( (du tout|de|d'|eu|ete|tres|trop))* ?(couchee|chaude|fievre|abattue)/g, ' ');
  const motsGraves = /couchee|ne mange plus|abattue|ne se leve|chaude|fievre/.test(tg);
  if (panne) rep = motsGraves ? {statut: 'en_attente', note_id: id, texte_propre: '', categorie: 'grave', date_depart: null, actions: ['prevenir'], prevenir: ['Kevin', 'Xavier'], message: 'Note gardée. Elle a l\'air grave : diagnostic obligatoire, Kevin et Xavier sont prévenus.', delai_viande: null}
    : {statut: 'en_attente', note_id: id, texte_propre: '', categorie: null, date_depart: null, actions: [], prevenir: [], message: 'Note gardée. Claude la relira.', delai_viande: null};
  else if (/reforme|depart|\bpart\b|vendue|boucher/.test(t)) {
    const dep = demoDateDepart(t), jv = DEMO_VIANDE[String(d.animal)], fin = typeof jv === 'number' ? new Date(Date.now() + jv * 864e5) : null;
    const finTxt = fin ? isoJour(fin) + ' 18:00' : jv === 'jamais' ? 'jamais' : null;
    rep = {statut: 'compris', note_id: id, texte_propre: 'Réformée' + (dep ? ', départ le ' + jourTxt(dep) : '') + '.', categorie: 'reforme_depart', date_depart: dep,
      actions: ['arreter_diagnostic', 'couper_alertes', 'prevenir'], prevenir: ['Kevin', 'Xavier'], message: 'Notée réformée' + (dep ? ', départ ' + jourTxt(dep) : '') + '. Alertes coupées.',
      delai_viande: finTxt ? {fin: finTxt, bloque_depart: finTxt === 'jamais' || !dep || finTxt.slice(0, 10) >= dep} : null};
  } else if (motsGraves) rep = {statut: 'compris', note_id: id, texte_propre: 'Signes graves : ' + String(d.texte).slice(0, 80) + '.', categorie: 'grave', date_depart: null, actions: ['prevenir'], prevenir: ['Kevin', 'Xavier'], message: 'Grave : diagnostic obligatoire.', delai_viande: null};
  else rep = {statut: 'compris', note_id: id, texte_propre: String(d.texte).charAt(0).toUpperCase() + String(d.texte).slice(1, 120) + '. À surveiller.', categorie: 'a_surveiller', date_depart: null, actions: [], prevenir: [], message: 'Note prise : à surveiller.', delai_viande: null};
  DEMO_NOTES.push({animal: String(d.animal), quand: new Date().toISOString(), fait_le: new Date(d._cree || Date.now()).toISOString(), prenom: u.prenom || 'démo', motif: d.motif === 'autre' ? 'autre' : 'note', source: d.source === 'vocal' ? 'vocal' : 'texte',
    texte: String(d.texte || ''), texte_propre: rep.texte_propre, categorie: rep.categorie, statut: rep.statut, message: rep.message, actions: rep.actions, date_depart: rep.date_depart || ''});
  return rep;
}
function demoTemperatures(d, ctx) {
  const n = x => { const v = parseFloat(String(x === undefined || x === null ? '' : x).replace(',', '.')); return isNaN(v) ? null : v; }, tr = n(d.temperature_rectale), tv = n(d.temperature_vaginale);
  if (tr === null || tv === null || tr < 35 || tr > 43 || tv < 35 || tv > 43) throw new Error('Les deux températures, rectale et vaginale, entre 35 et 43 °C.');
  DEMO_NOTES.push({animal: String(d.animal), quand: new Date().toISOString(), prenom: ((ctx && ctx.utilisateur) || {}).prenom || 'démo', motif: 'temperatures', statut: 'compris',
    texte_propre: 'T° rectale ' + String(tr).replace('.', ',') + ' °C · T° vaginale ' + String(tv).replace('.', ',') + ' °C', texte: '', categorie: null, actions: []});
  return {enregistre: true};
}
/* la démo applique les notes de la session à la liste (même règle que le serveur, en plus court) ; trace pour Kevin et Xavier */
function demoAttentionPour(j, u) {
  const S = j.sante || {}, dir = u.role === 'kevin' || u.prenom === 'Xavier';
  const garde = [], vues = (S.attention_vues || []).slice();
  (S.vaches || []).forEach(v => {
    const a = v.attention, l = DEMO_NOTES.filter(x => x.animal === String(v.numero));
    if (a && l.length) {
      const e = l[l.length - 1];
      a.notes = (a.notes || []).concat(l);
      if (e.motif === 'temperatures') Object.assign(a, {etat: 'liste', temperatures_obligatoires: false, note_possible: true, diagnostic_obligatoire: a.gravite === 'grave', temperatures: {quand: e.quand, prenom: e.prenom, texte: e.texte_propre}, derniere_note: null});
      else {
        a.derniere_note = e;
        if (e.categorie === 'grave') Object.assign(a, {etat: 'grave_note', gravite: 'grave', temperatures_obligatoires: true, diagnostic_obligatoire: true, note_possible: false});
        else if (e.statut !== 'compris') a.etat = 'en_attente';
        else if (e.categorie === 'reforme_depart' || (e.actions || []).includes('couper_alertes')) a.etat = 'sortie';
        else if (a.gravite !== 'grave') a.etat = 'vue';
      }
    }
    if (a && !dir) a.notes = [];
    if (a && (a.etat === 'vue' || a.etat === 'sortie')) vues.push({numero: String(v.numero), etat: a.etat, derniere: a.derniere_note, notes: a.notes}); else garde.push(v);
  });
  S.vaches = garde;
  S.attention_vues = vues.map(x => dir ? x : Object.assign({}, x, {notes: []}));
  return j;
}
let DJ = null;
const dj = () => DJ || (DJ = JSON.parse(JSON.stringify(DEMO_JOUR)));
const copie = u => { const j = JSON.parse(JSON.stringify(dj())); j.utilisateur = {prenom: u.prenom, role: u.role, melangeuse: ['kevin', 'chauffeur'].includes(u.role) || ['Matteo', 'Alexis'].includes(u.prenom)}; return j; };
/* déclarations du module « vaches_voir » faites ici (les constantes plus haut sont prêtes) : réglages et démo des actions v0.6.1 */
A.integres.vaches_voir.reglages = REGLAGES_ATTENTION;
A.integres.vaches_voir.demo = {temperatures: demoTemperatures, 'vaches_voir.temperatures': demoTemperatures};
/* démo de assistant.note : seulement si le module assistant (lot e) n'en a pas déjà une */
function brancherDemoNote() {
  const m = A.modules && A.modules.assistant;
  if (m && m.demo && typeof m.demo === 'object' && typeof m.demo.note !== 'function') { m.demo.note = demoNote; m.demo['assistant.note'] = demoNote; }
}
/* santé 2 : outils donnés à modules/sante_alertes.js */
const OUTILS_BV = {diag6, dossierDiag, dejaTraitee, formNote, etatAttention, traceNotes, quandTxt, jj, prediag: prediagTel};
A.demoLegacy = {
  jour: (d, u) => demoAttentionPour(copie(u), u),
  tache: (d, u) => { const t = dj().taches.find(x => x.id === d.id); if (t) t.fait = {par: u.prenom, a: heure()}; return copie(u); }
};
})();
