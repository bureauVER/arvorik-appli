/* Module « Mélangeuse » (v0.4) – Ferme d'Arvorik.
   Écran du chauffeur : bandeau des refus (« attends, ne charge pas avant… »), plan de chargement
   par tournée dans l'ordre imposé, chrono, pesée en NET (tare à chaque ingrédient, R12), photo de
   l'écran lue automatiquement et corrigeable, tolérance ±2 % (±5 % pour les petits ingrédients, R9),
   temps de mélange imposé 5 min (R11), distribution. Ration ajustée toute seule aux refus des VL (R13).
   Aussi : validation de la ration par Kevin au plus tard 8 h 30, sinon ration de la veille ajustée aux
   refus (R8) ; chauffeur du jour lu dans le planning de Kevin (R7) ; bouses notées par le salarié des
   vaches, à défaut par le chauffeur (R14) ; MS des fourrages.
   La ration vient du Sheet « Logiciel mélangeuse ARVORIK » en LECTURE SEULE (côté Apps Script).
   L'appli écrit seulement dans la base de la ferme : Chargements, Consommations_jour, Bouses,
   MS_fourrages, Plans validés, Chauffeur du jour. Aucun prix, aucune donnée de la ferme ici (démo fictive).
   Maquette : Melangeuse. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

/* ---------- outils ---------- */
const esc0 = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const hFr = s => { if (!s) return '—'; const [h, m] = String(s).split(':'); return Number(h) + ' h ' + pad(Number(m) || 0); };
/* l'arrondi des kilos, le même à l'écran et dans ce qui est noté : à 0,5 kg sous 100 kg (minéral), au kg au-delà */
const arrKg = n => Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 2) / 2;
const kg = n => (n === null || n === undefined || isNaN(n)) ? '—' : arrKg(n).toLocaleString('fr-FR');
const pct1 = n => (n > 0 ? '+' : '') + n.toLocaleString('fr-FR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + ' %';
const nombre = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const minutesDe = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };
/* v0.5.9 : temps du chargement sans les pauses (mélangeuse éteinte) */
const pauseMs = ch => (ch.pauseMs || 0) + (ch.pauseDebut ? Date.now() - ch.pauseDebut : 0);
const chronoMs = ch => (ch.fin || Date.now()) - ch.debut - pauseMs(ch);
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const LOT_NOM = {VL_BREHAND: 'VL', PREPA: 'Prépa vêlage', BOX2: 'Box 2', BOX3: 'Box 3', TAR_MAGUELO: 'Maguelo taries', GEN_HANGAR: 'Génisses hangar', GEN_PLEMY: 'Génisses Plémy'};

function reglages(ctx) {
  const r = (k, d) => (ctx && typeof ctx.reglage === 'function') ? ctx.reglage(k, d) : d;
  const n = (k, d) => { const v = Number(String(r(k, d)).replace(',', '.')); return isFinite(v) && v >= 0 ? v : d; };
  return {
    tolerance: n('melangeuse.tolerance_pct', 2),                 // ±2 % par ingrédient (proposé)
    tolerancePetits: n('melangeuse.tolerance_petits_pct', 5),    // R9 : ±5 % pour les petits ingrédients (minéral, additifs)
    petitsKg: n('melangeuse.petits_kg', 100),                    // « petit ingrédient » : cible sous 100 kg, ou additif d'un lot
    petitsCodes: String(r('melangeuse.petits_codes', '')).split(/[,;]\s*/).map(x => x.trim()).filter(Boolean),   // codes toujours « petits »
    limite: String(r('melangeuse.heure_limite', '08:30')),       // R8 : validation au plus tard 8 h 30
    sansValidation: String(r('melangeuse.sans_validation', 'veille')),   // R8 : ration de la veille, ajustée aux refus | attendre
    msJours: String(r('melangeuse.ms_jours', '1,4')).split(/[,;]\s*/).map(Number).filter(x => x >= 0 && x <= 6),   // R10 : au moins 1 fois/semaine (le responsable d'élevage cale les jours)
    melange: n('melangeuse.temps_melange_min', 3),               // R11 ; v0.5.9 (Kevin, 10/12) : 3 min au minimum (au lieu de 5)
    lecture: String(r('melangeuse.lecture', 'net')),             // R12 : l'écran affiche le NET, tare à chaque ingrédient
    ajusterRefus: String(r('melangeuse.ajuster_refus', 'oui')),  // R13 : oui = tout seul | proposer | non
    photos: String(r('melangeuse.photos', 'presque')),
    photosPesee: String(r('melangeuse.photos_pesee', 'oui')),  // v0.5.6b : photo de l'écran OBLIGATOIRE avant de taper le chiffre (Kevin, 07/12)
    pasBalance: n('melangeuse.pas_balance_kg', 5),             // v0.5.12 : la balance affiche de 5 en 5 kg (unités 0 ou 5) : aide la lecture de la photo
    gardeAuto: String(r('melangeuse.garde_auto', 'oui')) !== 'non',   // v0.6.7 (Kevin, 26/12) : un poids bien lu se garde tout seul ; non = « C'est bon »
    lecteur2: String(r('melangeuse.lecteur2', 'oui')) !== 'non',      // v0.6.7 : 2e lecture par le serveur en cas de doute ; non = coupée
    cap: n('melangeuse.vl_max_kg', 10000),                     // v0.6.1 (Kevin, 20/12) : 10 000 kg au plus par mélangeuse dans les calculs (avant 10 500)
    capMax: n('melangeuse.vl_max_ajuste_kg', 11000),           // Kevin, 28/12 : jusqu'à 11 000 kg, seulement après une erreur de chargement
    partNord: n('melangeuse.part_nord_pct', 35),
    mineralPct: n('melangeuse.mineral_alerte_pct', 5),          // secours seulement (moteur sans mineralPlus)
    consignes: r('melangeuse.consignes_chargement', ''),       // consignes de mélange et écarts acceptés par aliment (Kevin, 01/01)
    codesFibre: String(r('melangeuse.codes_fibre', '')),
    heureMin: String(r('melangeuse.vl_heure_min', '07:30'))    // v0.6.1 : 1re distribution au plus tôt (avertissement sur la page « Avant la mélangeuse »)
  };
}

/* Proposition du jour : règles validées par Kevin les 02 et 03/12 (reprises de la v0.2). */
function regleRation(bouses, rum) {
  if (!bouses) return {t: 'i', h: 'En attente des bouses', p: 'Pas encore de réponse sur les bouses ce matin.'};
  if (rum === null || rum === undefined || rum === '') return {t: 'i', h: 'Rumination manquante', p: 'Pas de rumination lue : pas de proposition.'};
  rum = Number(rum);
  if (bouses === 'liquides' && rum < 560) return {t: 'w', h: 'Ajouter de la fibre', p: `Bouses liquides et rumination ${rum} min (sous 560) : ajouter de la paille ou du foin, de 100 g à 2 kg/VL.`};
  if (bouses === 'liquides') return {t: 'w', h: 'Cas non tranché : je ne décide pas', p: `Bouses liquides avec une rumination correcte (${rum} min). Pas de règle validée.`};
  if (bouses === 'dures' && rum >= 560 && rum <= 580) return {t: 'w', h: 'Cas non tranché : je ne décide pas', p: `Bouses dures et rumination entre 560 et 580 (${rum} min). Pas de règle validée.`};
  if (rum > 580) return {t: 'i', h: 'Retirer de la fibre ?', p: `Rumination ${rum} min : retirer au moins 200 g de fibre si l'ingéré est sous 26,5 kg MS/VL.`};
  return {t: 'o', h: 'Pas de changement proposé', p: `Bouses ${bouses}, rumination ${rum} min : aucune règle ne demande de changer la ration.`};
}

/* Refus d'une tournée → bandeau pour le chauffeur */
function bandeauRefus(t, refus) {
  const lots = t.lots || [], vus = lots.map(c => ({code: c, r: refus && refus[c]})), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const faits = vus.filter(x => x.r);
  if (!faits.length) return {niveau: 'gris', titre: 'Refus pas encore saisis', texte: 'Personne n\'a encore fait les refus de ' + lots.map(c => LOT_NOM[c]).join(', ') + '.'};
  const maintenant = faits.filter(x => x.r.typeChauffeur === 'maintenant');
  const attente = faits.filter(x => x.r.pasAvant && (x.r.typeChauffeur === 'pas_avant' || x.r.typeChauffeur === 'avance'));
  const src = faits[faits.length - 1].r;
  const qui = `Message des refus · ${src.prenom}, ${hFr(src.heure)}`;
  /* v0.5.9 (Kevin, 10/12) : plus de « attends, ne charge pas avant… » : on dit jusqu'à quand il reste de la ration */
  const jetes = faits.filter(x => x.r.chauffe === 'oui' || x.r.paille === 'oui');
  if (jetes.length) return {niveau: 'vert', qui, titre: 'Refus jetés : prépare maintenant', texte: jetes.map(x => `${LOT_NOM[x.code]} : ${x.r.chauffe === 'oui' ? 'ça chauffait' : 'surtout de la paille'}`).join(' · ') + (t.heure ? '. Distribution prévue vers ' + hFr(t.heure) + '.' : '.')};
  const avecFin = faits.filter(x => x.r.fin);
  if (avecFin.length) {
    const fin = avecFin.map(x => x.r.fin).sort()[0], encore = minutesDe(fin) > nowMin;
    return {niveau: encore ? 'orange' : 'vert', qui, titre: encore ? `Il reste de la ration jusqu'à ${hFr(fin)}` : `La ration des refus est finie depuis ${hFr(fin)}`,
      texte: (avecFin.length > 1 ? avecFin.map(x => `${LOT_NOM[x.code]} : jusqu'à ${hFr(x.r.fin)}`).join(' · ') + '. ' : '') + (t.heure ? 'Distribution prévue vers ' + hFr(t.heure) + ' (planning des mélangeuses).' : '')};
  }
  if (maintenant.length) return {niveau: 'vert', qui, titre: 'Prépare maintenant', texte: maintenant.map(x => `${LOT_NOM[x.code]} : ${x.r.message}`).join(' ')};
  if (attente.length) {
    const pasAvant = attente.map(x => x.r.pasAvant).sort()[0], encore = minutesDe(pasAvant) > nowMin;
    const fins = attente.map(x => `${LOT_NOM[x.code]} : refus jusqu'à ${hFr(x.r.fin)}`).join(' · ');
    return {niveau: encore ? 'orange' : 'vert', qui, pasAvant, attendre: encore,
      titre: encore ? `Attends : ne charge pas avant ${hFr(pasAvant)}` : `Tu peux charger (c'était « pas avant ${hFr(pasAvant)} »)`,
      texte: fins + '. Distribution prévue vers ' + hFr(attente.map(x => x.r.fin).sort()[0]) + '.'};
  }
  return {niveau: 'vert', qui, titre: 'Refus faits', texte: faits.map(x => `${LOT_NOM[x.code]} : ${x.r.consigne}`).join(' · ')};
}

/* VL : les refus disent quand l'auge sera vide ; la feuille a peut-être une autre heure.
   Heures à couvrir jusqu'à la distribution de demain → facteur sur les cibles (proposé au chauffeur). */
function facteurRefus(t, refus) {
  const r = refus && refus.VL_BREHAND;
  if (t.id.indexOf('VL') !== 0 || !r || !r.fin || !t.demain || !t.heuresACouvrir) return null;
  const fin = minutesDe(r.fin), demain = minutesDe(t.demain);
  if (fin === null || demain === null) return null;
  const hRefus = (demain + 1440 - fin) / 60, f = hRefus / t.heuresACouvrir;
  if (!(f > 0.5 && f < 1.5) || Math.abs(f - 1) < 0.02) return null;
  return {facteur: Math.round(f * 1000) / 1000, finRefus: r.fin, augeFeuille: t.augeVide, hRefus, hFeuille: t.heuresACouvrir};
}

/* Consommations par lot d'une tournée (côté appli pour l'affichage ; la base recalcule à l'identique) */
function consommations(t, nets) {
  const out = {};
  t.lignes.forEach((l, i) => {
    const net = nets[i]; if (net === null || net === undefined) return;
    const parts = l.lot ? {[l.lot]: 1} : (t.repartition || {});
    Object.keys(parts).forEach(c => { (out[c] = out[c] || []).push({code: l.code, aliment: l.aliment, kg: net * parts[c], ms: l.ms}); });
  });
  return out;
}

/* ---------- photo : bloc du socle, ou secours minimal ---------- */
const RAISONS = ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'];
function photoEtape(ctx, el, o) {
  if (ctx && typeof ctx.photoEtape === 'function') return ctx.photoEtape(el, Object.assign({envoyer: false}, o));   // le module garde la photo
  return new Promise(res => {
    el.innerHTML = `<label class="mg-phb"><input type="file" accept="image/*" capture="environment" hidden>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l2-3h4l2 3"/></svg><span>${esc0(o.titre || 'Prendre la photo')}</span></label>
      ${o.obligatoire === 'oui' ? '' : `<select class="mg-raison" aria-label="Pas de photo : pourquoi ?"><option value="">Pas de photo ? Choisis pourquoi</option>${RAISONS.map(r => `<option>${r}</option>`).join('')}</select>`}`;
    el.querySelector('input').addEventListener('change', async ev => {
      if (!ev.target.files[0]) return;
      const p = ctx && ctx.photo ? await ctx.photo(ev.target) : null;
      let lu = null;
      if (p && o.lireChiffre && ctx.lireChiffre && o.surChange) o.surChange({photo: p, raison: null, choixExemple: null, chiffreLu: null, lecture: 'en_cours'});
      if (o.lireChiffre && ctx && ctx.lireChiffre && p) { try { lu = await ctx.lireChiffre(p, {afficheur: o.afficheur, pas: o.pas, secours: o.secours}); } catch (e) {} }
      el.querySelector('span').textContent = 'Photo prise ' + hFr(hm(new Date()));
      const fin = {photo: p, raison: null, choixExemple: null, chiffreLu: lu};
      if (o.surChange) o.surChange(fin);
      res(fin);
    });
    el.querySelector('select')?.addEventListener('change', ev => { if (ev.target.value) res({photo: null, raison: ev.target.value, choixExemple: null, chiffreLu: null}); });
  });
}

/* ---------- état ---------- */
const CLE_LOCAL = 'arvorik_mel_v03';   // chargement en cours, gardé sur le téléphone (aucun prix)
/* E.onglet = la page de l'écran : boutons (4 gros boutons) | chargement | controle, avant, commande, detail, valider (Kevin seul) */
const E = {plan: null, onglet: 'boutons', tournee: null, ch: null, minuteur: null};
const PAGES_KEVIN = /^(controle|avant|commande|detail|valider)$/;
let CTX = null, EL = null;
const api = (a, d) => CTX.api('melangeuse.' + a, d || {});
const kevin = ctx => /^(kevin|admin)$/.test(((ctx && ctx.utilisateur) || {}).role || '');
const prenom = () => ((CTX && CTX.utilisateur) || {}).prenom || '';
const store = {
  lire() { try { const o = JSON.parse(localStorage.getItem(CLE_LOCAL) || 'null'); return o && o.date === aujourdhui() ? o : null; } catch (e) { return null; } },
  ecrire(o) { try { o ? localStorage.setItem(CLE_LOCAL, JSON.stringify(o)) : localStorage.removeItem(CLE_LOCAL); } catch (e) {} }
};

/* réponse d'une saisie : un plan complet remplace le plan ; « gardé sur le téléphone » (pas de réseau) ne le remplace jamais */
const adopter = r => { if (r && r.tournees) poserPlan(r); return !!(r && r.enAttente); };

/* ---------- v0.6.3 : mélangeuses finies sur CE téléphone ----------
   Marquées « faites » tout de suite, même si le serveur ne le sait pas encore (réponse en route, pas de réseau, vieux plan gardé).
   E.brut = plan reçu ; E.plan = le même, avec ces mélangeuses faites. Une marque partie s'efface devant un plan plus récent qu'elle. */
const CLE_FAITS = 'arvorik_mel_faits_v1';
function faitsLocaux() {
  if (!E.faits) { try { E.faits = JSON.parse(localStorage.getItem(CLE_FAITS) || 'null'); } catch (e) {} }
  if (!E.faits || E.faits.date !== aujourdhui()) E.faits = {date: aujourdhui(), l: []};
  return E.faits.l;
}
const garderFaits = () => { try { localStorage.setItem(CLE_FAITS, JSON.stringify(E.faits)); } catch (e) {} };
const nbFaits = P => Object.keys((P && P.faits) || {}).length;
const planDuJour = P => P && P.heure && (!P.date || P.date === aujourdhui());
/* la fin est arrivée au serveur : son plan (heure du serveur) la compte ; tout plan plus vieux ne la compte pas */
const faitParti = (f, plan) => { f.env = 'parti'; f.planH = plan && plan.heure || hm(new Date()); f.planN = plan && plan.heure ? nbFaits(plan) : 0; };
function noterFait(ch, t, env, plan) {
  const l = faitsLocaux(), f = {finId: ch.finId, tournee: t.id, chauffeur: prenom(), fin: hm(new Date(ch.fin)), duree: Math.round(((ch.finChargementIngr || ch.fin) - ch.debut - (ch.pauseMs || 0)) / 60000),
    hors: ch.lignes.filter(x => x && x.hors).length, total: ch.lignes.reduce((a, x) => a + (x ? x.net : 0), 0), prepa: t.autreLot ? Math.round(Number(ch.autreKg) || 0) : 0, env, refus: ''};
  if (env === 'parti') faitParti(f, plan);
  if (!l.some(x => x.finId === f.finId)) l.push(f);
  garderFaits();
}
function poserPlan(P) { E.brut = P; E.plan = avecFaits(P); suivreAjust((P || {}).vl); }
/* les heures ajoutées : l'écran suit le serveur dès que le plan arrive, avant le premier dessin */
function suivreAjust(V) { if (V && V.mode === 'semaine' && (E.ajustDate !== V.date || E.ajust === undefined || E.ajustSrv !== (Number(V.ajustH) || 0))) { E.ajust = E.ajustSrv = Number(V.ajustH) || 0; E.ajustDate = V.date; } }
/* le plan reçu, avec les mélangeuses finies sur ce téléphone */
function avecFaits(P) {
  if (!P || !P.tournees) return P;
  const manque = faitsLocaux().filter(f => {
    if ((P.faits || {})[f.tournee] || !P.tournees.some(t => t.id === f.tournee)) return false;
    return f.env !== 'parti' || !planDuJour(P) || P.heure < f.planH || (P.heure === f.planH && nbFaits(P) < f.planN);
  });
  if (!manque.length) return P;
  const Q = JSON.parse(JSON.stringify(P)); Q.faits = Q.faits || {};
  manque.forEach(f => {
    if (Q.faits[f.tournee]) return;
    Q.faits[f.tournee] = Object.assign({local: true}, f);
    /* page « Avant la mélangeuse » et 10 t : cette mélangeuse est déjà à l'auge */
    const V = Q.vl, t = Q.tournees.find(x => x.id === f.tournee), m = V && t.calcul === 'appli' && (V.melangeuses || []).find(x => !x.fait && x.num === (Number(String(t.id).replace(/\D/g, '')) || 1));
    if (!m) return;
    m.fait = true; m.total = f.total; m.chauffeur = f.chauffeur;
    V.resteACharger = Math.max(0, (Number(V.resteACharger) || 0) - f.total);
    if (f.prepa) V.prepaJour = 0;
    if (V.stock) V.stock.kg = (Number(V.stock.kg) || 0) + Math.max(0, f.total - f.prepa);
  });
  return Q;
}
const GARDE_TXT = 'Gardé sur le téléphone : ça partira tout seul au retour du réseau.';

/* ---------- v0.6.3 : pesée en cours (photo, chiffre lu, chiffre tapé) ----------
   Gardée dès la photo prise : l'état dans le chargement (ch.sais, localStorage), la photo dans le coffre du module (IndexedDB).
   ch.sais = {i, ph (n° de photo), etat: '' | 'lecture' | 'lu' | 'pas_lu' | 'non', lu: {nombre, confiance}, tape, val, raison, essais (photos
   illisibles de suite), essaye (appareil photo ouvert), perdue, nonGardee}. Un chiffre lu ne vit qu'avec SA photo.
   v0.6.7 : etat 'verif' (2e lecteur demandé) ; brut {nombre, confiance} = ce que le téléphone a lu, même pas montré ; l2 = réponse du 2e lecteur
   ({nombre} ou 'absent') ; prec = chiffre de la photo d'avant, resté sans 2e lecteur ; cas 'A' à 'D' ; auto = se garde tout seul. */
const CLE_PHOTO = 'pesee_en_cours', IDS = new WeakMap();   // objet photo → son n°
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const PREFIXE_LS = 'arvorik_mel_';
const coffre = () => (CTX && CTX.coffre) || {ecrire: async (k, v) => localStorage.setItem(PREFIXE_LS + k, JSON.stringify(v)), lire: async k => JSON.parse(localStorage.getItem(PREFIXE_LS + k) || 'null')};
const saisieVide = i => ({i, ph: '', etat: '', lu: null, tape: false, val: '', raison: '', essais: 0, essaye: false});
const saisieDe = (ch, i) => ch.sais && ch.sais.i === i ? ch.sais : (ch.sais = saisieVide(i));
const photoDe = S => S.ph && E.photo && E.photo.id === S.ph ? E.photo.photo : null;
/* page rechargée : la photo revient du coffre (au plus 2 s d'attente ; en retard, l'écran se refait) */
function reprendrePhoto() {
  const ch = E.ch, S = ch && !ch.fini && ch.sais;
  if (!S || !S.ph || photoDe(S)) return Promise.resolve();
  let tard = false;
  const lecture = coffre().lire(CLE_PHOTO).then(x => {
    if (!x || x.ph !== S.ph || !x.photo || E.photo && E.photo.id !== S.ph) return;
    IDS.set(x.photo, x.ph); E.photo = {id: x.ph, photo: x.photo};
    if (tard && E.ch && E.ch.sais && (E.ch.sais.ph === x.ph || E.ch.sais.perdue)) { if (!E.ch.sais.ph) E.ch.sais = S; delete E.ch.sais.perdue; dessiner(); }
  }).catch(() => {});
  return Promise.race([lecture, new Promise(r => setTimeout(() => { tard = true; r(); }, 2000))]);
}
/* tout ce qui vient du bloc photo passe ici, même si l'écran a été refait entre-temps (Stop, Réduire, réponse du serveur) */
/* ---------- v0.6.7 : un chiffre n'est montré que s'il est sûr (règle des 4 cas) ----------
   lu = {nombre, confiance} du téléphone, qui ne connaît pas le poids prévu ; l2 = undefined (pas encore demandé), 'absent' (pas de réseau,
   trop long, serveur pas à jour) ou {nombre} ; prec = chiffre de la photo d'avant, resté sans 2e lecteur.
   A : sûr et proche du prévu. B : les deux lecteurs d'accord. C : pas lu, ou pas d'accord. D : pas de 2e lecteur : il faut 2 photos pareilles.
   → {cas, montre, garde, verif} ; garde : se garde tout seul (cas A et B ; cas D : le chauffeur regarde la balance et confirme). */
const CONF_SURE = 80, PRES_PCT = 25, PRES_KG = 10, DELAI_LECTEUR2 = 8000, LARGEUR_LECTEUR2 = 1200;
function choisirLecture(lu, prevu, l2, prec) {
  const n = lu && typeof lu.nombre === 'number' && isFinite(lu.nombre) ? lu.nombre : null;
  if (n === null) return {cas: 'C', montre: false, garde: false};
  if (l2 && typeof l2 === 'object') return l2.nombre === n ? {cas: 'B', montre: true, garde: true} : {cas: 'C', montre: false, garde: false};
  if (Number(lu.confiance) >= CONF_SURE && prevu > 0 && Math.abs(n - prevu) <= Math.max(PRES_KG, prevu * PRES_PCT / 100)) return {cas: 'A', montre: true, garde: true};
  if (l2 !== 'absent') return {cas: 'B', montre: false, garde: false, verif: true};
  return {cas: 'D', montre: prec === n, garde: false};
}
/* le chiffre que la balance doit montrer pour l'aliment en cours */
function prevuAffiche(t, ch, s) {
  if (ch.raj) return baseRajout(ch.raj) + ch.raj.kg;
  const i = ch.i, mel = finMelange(t), c = compenser(t, ch, ciblesBase(t, ch), s).cibles[i];
  return s.lecture !== 'net' && i <= mel && !t.lignes[i].avant ? cumulAvant(ch, i, mel) + c : c;
}
/* décide avec ce qu'on sait : après la lecture, après le 2e lecteur, ou quand la photo change d'aliment */
function trancher(ch) {
  const S = ch.sais, t = ch.t || (E.vue && E.vue.t), s = reglages(CTX);
  if (!S || !S.ph || !S.brut || !t || !t.lignes[S.i]) return;
  const prevu = prevuAffiche(t, ch, s), c = choisirLecture(S.brut, prevu, s.lecteur2 ? S.l2 : 'absent', S.prec);
  const vise = ch.raj ? ch.lignes[ch.raj.i].net + ch.raj.kg : compenser(t, ch, ciblesBase(t, ch), s).cibles[ch.i];
  const j = S.brut.nombre === null ? null : juger(t, ch, ch.i, cibleJugee(t, ch, ch.i, vise, s), S.brut.nombre - prevu + vise, s);
  /* v0.6.7 (décision du 26/12) : gardé tout seul seulement dans l'écart accepté ; en dessous : « Il manque… » le demande ; au-dessus : « Retire… » si on peut
     retirer, sinon « C'est bon » ou « Corriger » avant tout recalcul */
  S.cas = c.cas; S.auto = c.garde && s.gardeAuto && !(j && j.etat === 'trop' && !j.retirer); S.lu = null; S.manque = S.trop = false;
  if (c.verif) { S.etat = 'verif'; verifier(ch); return; }
  if (c.montre) { S.etat = 'lu'; S.lu = {nombre: S.brut.nombre, confiance: S.brut.confiance}; S.essais = 0; S.rate = false; if (!S.val) S.tape = false; return; }
  S.etat = 'pas_lu';
  if (!S.rate) { S.rate = true; S.essais = (S.essais || 0) + 1; }
  if (S.essais >= 2) S.tape = true;                                      // 2e photo sans chiffre sûr : on tape, la photo est gardée
}
/* 2e lecteur (serveur) : la photo seule, JAMAIS le poids prévu ; 8 s au plus */
function verifier(ch) {
  const ph = ch.sais.ph, p = photoDe(ch.sais);
  if (!p || E.verif === ph) return;
  E.verif = ph;
  const demande = !navigator.onLine ? Promise.resolve('absent') : Promise.race([
    Promise.resolve().then(() => CTX.reduirePhoto ? CTX.reduirePhoto(p, LARGEUR_LECTEUR2) : {base64: p.base64, type: p.type, largeur: p.largeur, hauteur: p.hauteur}).then(photo => api('lire', {photo})).then(r => {
      /* il n'a pas pu lire (coupé, sans clé, en panne, crédit du mois atteint) : comme sans réseau. « pas lu » : raison absente ou autre */
      if (!r || r.plafond || r.nombre === undefined || (r.nombre === null && /^(delai|arrete|pause|cle|credit|reseau|claude)$/.test(String(r.raison)))) return 'absent';
      return {nombre: typeof r.nombre === 'number' && !r.negatif && r.complet !== false ? r.nombre : null};
    }).catch(() => new Promise(ok => setTimeout(() => ok('absent'), 300))),   // 0,3 s : une page qui se recharge coupe l'appel, elle ne doit pas noter « absent »
    new Promise(ok => setTimeout(() => ok('absent'), DELAI_LECTEUR2))]);
  demande.then(l2 => {
    if (E.verif === ph) E.verif = null;
    const C = E.ch, S = C && C.id === ch.id && C.sais;
    if (!S || S.ph !== ph || S.etat !== 'verif') return;                 // photo reprise, ou aliment changé entre-temps
    S.l2 = l2; trancher(C); store.ecrire(C);
    if (E.zone && E.peindre) E.peindre();
  });
}
function recevoirPhoto(id, i, zone, r) {
  const ch = E.ch;
  if (!r || !ch || ch.id !== id || ch.i !== i || ch.fini || ch.lignes[i] && !(ch.raj && ch.raj.i === i) || E.enEnvoi) return;
  let S = saisieDe(ch, i);
  if (!r.photo) { if (r.raison && !S.ph && !photoObligatoire(ch.t || (E.vue && E.vue.t))) { S.raison = r.raison; store.ecrire(ch); } return; }
  if (!IDS.has(r.photo)) {
    /* nouvelle photo : l'ancien chiffre (lu ou tapé) est vidé tout de suite, et la photo est gardée avant la lecture */
    const ph = nid(); IDS.set(r.photo, ph); E.photo = {id: ph, photo: r.photo};
    ch.sais = S = Object.assign(saisieVide(i), {ph, etat: 'lecture', essais: S.essais, prec: S.cas === 'D' && S.brut ? S.brut.nombre : null});
    ch.vu = null; if (EL) EL.querySelectorAll('#mg-garde').forEach(b => b.remove());
    const p = r.photo;
    Promise.resolve().then(() => coffre().ecrire(CLE_PHOTO, {ch: ch.id, i, ph, photo: {base64: p.base64, type: p.type, largeur: p.largeur, hauteur: p.hauteur}}))
      .catch(() => { if (E.ch && E.ch.sais && E.ch.sais.ph === ph) { E.ch.sais.nonGardee = true; if (E.peindre) E.peindre(); } });
  } else if (IDS.get(r.photo) !== S.ph) return;        // lecture en retard d'une photo déjà remplacée
  if (r.lecture !== 'en_cours' && S.etat === 'lecture') {
    const c = r.chiffreLu, n = !c || r.lecture === 'pas_lu' ? null : c.lu !== undefined && c.lu !== null ? c.lu : c.nombre;
    if (r.lecture === 'non' || (r.lecture === undefined && !c)) { S.etat = 'non'; S.tape = true; }
    else { S.brut = {nombre: typeof n === 'number' && isFinite(n) ? n : null, confiance: c && Number(c.confiance) || 0}; trancher(ch); }
  }
  store.ecrire(ch);
  if (EL && !dixAnnulable(ch)) EL.querySelectorAll('#mg-annuler10').forEach(b => b.remove());   // photo prise : plus d'annulation, donc plus de bouton
  if (E.zone && E.zone === zone && E.peindre) E.peindre(); else if (E.zone) dessiner();
}
/* pesée des vaches : photo obligatoire pour tout le monde, le réglage « non » ne compte plus */
const photoObligatoire = t => { const s = reglages(CTX); return !!(t && estVL(t)) || s.photosPesee !== 'non' && s.photos !== 'non'; };

/* ---------- v0.6.3 : où en est chaque envoi (gardé sur le téléphone, parti, à corriger) ---------- */
function suivreEnvoi(d, etat) {
  if (!d) return;
  if (d.action === 'messages.envoyer') { const c0 = E.ch || store.lire(); if (c0 && c0.msgK && c0.msgK._id && c0.msgK._id === d._id) { c0.msgK.etat = etat === 'parti' || etat === 'garde' ? etat : 'echec'; store.ecrire(c0); majMsgK(); } return; }
  if (d.action === 'photos.enregistrer') { const c1 = E.ch || store.lire(), x = c1 && c1.decl; if (x && x._id === d._id) { x.env = etat; store.ecrire(c1); const z = EL && EL.querySelector('#mg-declare'); if (z) z.outerHTML = declareHtml(c1); } return; }
  if (!/^melangeuse\.(pesee|corriger|fin)$/.test(d.action)) return;
  const fin = d.action === 'melangeuse.fin', plan = fin && etat === 'parti' && d.reponse && d.reponse.tournees ? d.reponse : null;
  if (fin) {
    const l = faitsLocaux(), f = l.find(x => x.finId === d._id);
    if (f) {
      if (etat === 'laisse') l.splice(l.indexOf(f), 1);
      else if (etat === 'parti') faitParti(f, plan);
      else { f.env = etat; f.refus = String(d.erreur || ''); }
      garderFaits();
    }
    if (plan || E.brut) poserPlan(plan || E.brut);
    signaler();
  }
  const ch = E.ch || store.lire(), x = ch && (ch.finId && ch.finId === d._id ? ch : lignesEnvoyees(ch).find(l => l._id === d._id));
  if (x) { x.env = etat; x.refus = etat === 'refus' ? String(d.erreur || '') : ''; store.ecrire(ch); }
  if (!EL || !document.body.contains(EL) || !(E.plan || E.ch)) return;
  if (E.ch && !E.ch.fini) { majEtats(); return; }                       // un chargement est en cours : on ne redessine pas sous les doigts
  if (fin && !(EL.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) && /^(boutons|chargement|detail|avant)$/.test(E.onglet)) dessiner();
  else majEtats();
}
if (typeof document !== 'undefined' && document.addEventListener)
  [['envoye', 'parti'], ['refuse', 'refus'], ['reessai', 'garde'], ['abandon', 'laisse']].forEach(([ev, etat]) => document.addEventListener('arvorik:' + ev, e => suivreEnvoi(e.detail, etat)));
/* pesées en place, et annulations pas encore remplacées par une nouvelle pesée */
const lignesEnvoyees = ch => (ch.lignes || []).filter(Boolean).concat(Object.values(ch.annul || {}));
/* à l'ouverture : l'état affiché suit ce qui est vraiment encore dans le téléphone */
async function verifierEnvois() {
  if (!CTX || !CTX.saisiesGardees) return;
  try {
    const m = new Map((await CTX.saisiesGardees()).map(x => [x._id, x])), ch = E.ch;
    const suivre = (x, id) => {
      if (!id || !x.env || x.env === 'laisse' || x.env === 'parti') return;
      const g = m.get(id); x.env = !g ? (x.env === 'refus' ? 'laisse' : 'parti') : g.refus ? 'refus' : 'garde'; x.refus = g ? g.refus : '';
    };
    if (ch) { suivre(ch, ch.finId); lignesEnvoyees(ch).forEach(l => suivre(l, l._id));
      if (ch.decl && ch.decl._id) suivre(ch.decl, ch.decl._id);
      const k = ch.msgK; if (k && k.etat === 'garde' && k._id && !m.has(k._id)) k.etat = 'parti';
      store.ecrire(ch); }
    const l = faitsLocaux(); l.forEach(f => { const avant = f.env; suivre(f, f.finId); if (f.env === 'parti' && avant !== 'parti') faitParti(f, null); });
    E.faits.l = l.filter(f => f.env !== 'laisse'); garderFaits();
    if (E.brut) poserPlan(E.brut);
  } catch (e) {}
}
/* serveur d'avant la 0.6.4 : il ne connaît pas « corriger » ; la correction attend sur le téléphone */
function vieuxServeur() {
  const v = /(\d+)\.(\d+)\.(\d+)/.exec(String(CTX && typeof CTX.versionServeur === 'function' ? CTX.versionServeur() || '' : ''));
  return !!v && (v[1] * 1e6 + v[2] * 1e3 + Number(v[3])) < 6004;
}
const envTxt = x => x.env === 'garde' && x.corr && navigator.onLine && vieuxServeur() ? 'Gardé sur le téléphone, partira quand le serveur sera à jour' : x.env === 'parti' ? 'Parti' : x.env === 'garde' ? 'Gardé sur le téléphone' + (navigator.onLine ? ', envoi en cours' : ', partira au retour du réseau')
  : x.env === 'refus' ? 'À corriger, gardé sur le téléphone' : x.env === 'laisse' ? 'Pas envoyé (laissé tomber)' : '';
const poidsTxt = l => kg(l.net) + ' kg' + (l.marque ? ' (' + l.marque + ')' : l.raison === 'pas chargé' ? ' (pas chargé)' : '');
/* sous l'aliment en cours : le dernier aliment pesé (poids, marque, envoi) et ce que le serveur a refusé */
function etatsHtml(t, ch) {
  const nom = i => t.lignes[i] ? t.lignes[i].aliment : '';
  const L = ch.lignes.map((l, i) => l && {l, nom: nom(i), txt: poidsTxt(l)}).filter(Boolean).concat(Object.keys(ch.annul || {}).map(i => ({l: ch.annul[i], nom: nom(i), txt: 'annulé'})));
  const der = L.slice().sort((a, b) => (a.l.ev || a.l.seq || 0) - (b.l.ev || b.l.seq || 0)).pop();
  return L.filter(x => x.l.env === 'refus').map(x => `<div class="mg-note w"><b>À corriger · ${esc0(x.nom)} : ${esc0(x.txt)}.</b> Le serveur a répondu : « ${esc0(x.l.refus)} ». Gardé sur le téléphone. <button class="mg-btn mg-voir" type="button" data-corriger>Voir</button></div>`).join('')
    + (der && der.l.env && der.l.env !== 'refus' ? `<div class="mg-dernier">${esc0(der.nom)} : <b>${esc0(der.txt)}</b> · ${esc0(envTxt(der.l))}</div>` : '');
}
function majEtats() {
  if (!EL || !E.vue || !E.ch) return;
  const z = EL.querySelector('#mg-etats'), g = EL.querySelector('.mg-grille');
  if (z) z.innerHTML = etatsHtml(E.vue.t, E.ch);
  if (g) g.innerHTML = ENTETE_GRILLE + lignesGrille(E.vue.t, E.ch, E.vue.cibles);
}
const ENTETE_GRILLE = '<div class="mg-h">#</div><div class="mg-h">Aliment</div><div class="mg-h d">Cible kg</div><div class="mg-h d">Pesé kg</div>';

async function charger() {
  E.chargeA = Date.now(); E.planErreur = false;
  try { poserPlan(await api('plan')); }
  catch (e) { E.planErreur = true; if (CTX.bandeau) CTX.bandeau('Mélangeuse : ' + e.message); }
  signaler();
  return E.plan;
}

/* v0.6.3 : la garde ou l'envoi traîne : on le dit (l'écran n'est jamais figé sans un mot) */
const patienter = () => { const m = setTimeout(() => msg('Un instant : je garde et j\'envoie…', 'i'), 900); return () => clearTimeout(m); };
/* saisie ni gardée ni envoyée : ce qui est à l'écran reste, et on dit quoi faire */
const echecTxt = (e, quoi, papier, refaire) => e && e.memoire
  ? `${quoi} ni gardé ni envoyé : ${e.message}, et le réseau ne passe pas. Note sur un papier : ${papier}. Libère de la place dans le téléphone (vieilles vidéos, photos) ou attends le réseau, puis ${refaire}. Ne ferme pas l'appli.`
  : `${quoi} pas envoyé : ${String(e.message).replace(/[.\s]+$/, '')}. Rien n'est perdu, tout est encore à l'écran : ${refaire}.`;

/* prévient le socle que la tuile d'accueil peut changer (tuile() est synchrone) */
function signaler() { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'melangeuse'}})); } catch (e) {} }

function tourneeCourante() {
  const P = E.plan; if (!P || !P.tournees || !P.tournees.length) return null;
  return P.tournees.find(t => t.id === E.tournee) || P.tournees.find(t => !(P.faits || {})[t.id]) || P.tournees[0];
}

/* ---------- rendu ---------- */
function rendre(el, ctx) {
  CTX = ctx; EL = el; el.classList.add('mg');
  E.ch = reprendre063(store.lire()); if (E.ch) E.tournee = E.ch.tournee;
  E.zone = null; E.peindre = null; if (!ctx.redessin) E.avis = '';
  /* la page demandée (« page ») n'est suivie qu'une fois par demande (jeton « t »). À l'ouverture : le chargement en cours (sauf réduit),
     sinon la page demandée (Kevin), sinon les 4 boutons. Un redessin garde la page où on est. */
  const pa = (ctx && ctx.params) || {}; let direct = null;
  const demande = pa.page && pa.t && pa.t !== E.jetonAvant ? pa.page : '';
  if (demande) E.jetonAvant = pa.t;
  if (!ctx.redessin || demande) {
    E.question = null; E.suite = null;
    E.onglet = E.ch && !E.ch.fini && !E.reduit ? 'chargement' : demande && kevin(ctx) && PAGES_KEVIN.test(demande) ? demande : 'boutons';
    if (demande === 'avant') E.av = null;
  }
  if (demande === 'bouses') ctx.aller('bouses');
  if (demande === 'ms') ctx.aller('matiere');
  /* v0.6.5 : ouverte depuis la carte « Ta mélangeuse est prête » (sauf si un chargement est en cours) ; vu = ce que la carte montrait : si le plan a changé, la page le dit ;
     direct : il commence tout de suite (la carte ne le demande plus : direct = false) */
  if (demande === 'charger' && (!E.ch || E.ch.fini)) { E.tournee = pa.tournee || null; direct = pa.direct === true ? pa : null; if (!direct && pa.vu) verifierCarte(pa.vu); }
  /* v0.6.7 : l'écran se redessine tout seul pendant la vérification du plan : on attend la même réponse, on ne commence qu'une fois */
  if (direct) E.depart = {pa: direct, neuf: verifierPlan()}; else if (!ctx.redessin && !(E.depart && pa.t && E.depart.pa.t === pa.t)) E.depart = null;   // rouvert par l'appli (sa connexion arrive en retard) : « Commencer » n'est pas oublié
  const dep = E.depart;
  /* 0.7.3 : plan gardé de plus de 5 min : on demande la ration au serveur avant de montrer des kilos (sauf chargement en cours) */
  const vieux = !ctx.redessin && !dep && !(E.ch && !E.ch.fini) && planPerime();
  if (vieux) E.cherche = true; else if (!ctx.redessin) E.cherche = false;
  el.dataset.page = E.onglet;
  el.innerHTML = `<div class="mg-corps"><p class="${E.cherche ? 'mg-cherche' : 'mg-mut'}" role="status">${dep ? 'Je vérifie le plan…' : E.cherche ? CHERCHE_TXT : 'Chargement de la ration…'}</p></div>`;
  if (!E.minuteur) E.minuteur = setInterval(tic, 1000);
  el.addEventListener('click', e => { const b = e.target.closest('[data-cori]'); if (b) ouvrirCorriger(Number(b.dataset.cori)); });
  el.addEventListener('click', e => { const b = e.target.closest('[data-avis-raj], [data-voircalcul]'); if (b) toucherAvis(b); });
  el.addEventListener('click', e => { if (e.target.closest('[data-corriger]')) { E.reduit = true; E.onglet = 'boutons'; pleinEcran(false); CTX.aller('appli'); } });
  const neuf = dep ? dep.neuf : E.cherche ? (vieux || !E.recherche ? (E.recherche = chercherRation()) : E.recherche) : charger();
  Promise.all([neuf, reprendrePhoto(), verifierEnvois()]).then(([v]) => {
    if (dep && E.depart !== dep) { if (EL === el) dessiner(); return; }
    if (dep && EL !== el) return;                                            // redessiné entre-temps : c'est le dernier qui commence
    dessiner(); if (dep) { E.depart = null; return commencerDirect(dep.pa, v); }
    if (E.avis) avisVu();
  });
}

/* ---------- 0.7.3 : la ration à jour ----------
   ctx.ration (socle) : code(), confirmeLe() (dernière fois où le serveur a confirmé), actualiser(), ecouter(). Socle d'avant : rien ne change.
   À l'ouverture, plan gardé de plus de 5 min : « Je cherche… », 12 s au plus ; sans réponse ou sans réseau : les derniers chiffres, dits « pas vérifiés ».
   « arvorik:ration » : un plan neuf. Pendant un chargement il vaut pour la mélangeuse suivante ; sinon le socle redessine l'écran. */
const CHERCHE_TXT = 'Je cherche la ration à jour…', PERIME_MS = 5 * 60000, CHERCHE_MS = 12000;
const socleRation = () => (CTX && CTX.ration) || null;
function confirmeMs() {
  let v = null; try { const r = socleRation(); v = r && r.confirmeLe ? r.confirmeLe() : null; } catch (e) {}
  if (v instanceof Date) v = v.getTime();
  const n = typeof v === 'string' && !/^\d+$/.test(v) ? Date.parse(v) : Number(v);
  return isFinite(n) && n > 0 ? n : 0;
}
const codeSocle = () => { try { const r = socleRation(); return (r && r.code && r.code()) || ''; } catch (e) { return ''; } };
function planPerime() {
  const r = socleRation(); if (!r || !r.actualiser) return false;
  const t = confirmeMs();
  return t ? Date.now() - t > PERIME_MS : !CTX.demo;
}
async function chercherRation() {
  const depart = Date.now(), avant = confirmeMs(), confirme = () => confirmeMs() >= depart - 1000;
  let lecture = null;
  E.pasVerifie = null;
  if (navigator.onLine) {
    let fini = 0; const note = () => { fini = Date.now(); };
    try { Promise.resolve(socleRation().actualiser()).then(note, note); } catch (e) { note(); }   // le pouls part avant toute autre lecture
    lecture = charger();                                                                          // le socle la fait attendre le même pouls (12 s, pas deux fois)
    while (!confirme() && Date.now() - depart < CHERCHE_MS && !(fini && Date.now() - fini > 1500)) await new Promise(r => setTimeout(r, 200));
  }
  await (lecture || charger());
  if (!confirme()) E.pasVerifie = {depuis: depart, h: avant ? hm(new Date(avant)) : (E.plan || {}).heure || ''};
  E.cherche = false; E.recherche = null;
  return E.plan;
}
const pasVerifieHtml = () => E.pasVerifie && confirmeMs() < E.pasVerifie.depuis ? `<div class="mg-note w mg-pasverif" id="mg-pasverif" role="alert"><b>Chiffres de ${hFr(E.pasVerifie.h)}, pas vérifiés.</b></div>` : '';
const changeeHtml = ch => ch && !ch.fini && ch.changee ? '<div class="mg-note i" role="status"><b>Ration changée par Kevin : elle vaut pour la prochaine mélangeuse.</b></div>' : '';
/* vrai pendant un chargement ou une saisie commencée : le socle ne redessine pas sous les doigts.
   Ouvrir un onglet ne suffit pas : sinon le code et les kilos affichés restent vieux. */
function occupe() {
  const ch = E.ch && E.ch.date === aujourdhui() ? E.ch : store.lire();
  if ((ch && !ch.fini) || E.enEnvoi || E.lance) return true;
  /* effectif tapé mais pas validé (écran « Préparer », rangé dans la mélangeuse) */
  const eff = typeof document !== 'undefined' && document.querySelector && document.querySelector('.pp-lot-saisie input');
  if (eff && eff.value !== eff.defaultValue) return true;
  const a = typeof document !== 'undefined' && document.activeElement;
  if (EL && a && EL.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return true;
  if (!EL || !document.body.contains(EL)) return false;
  if (E.onglet === 'commande') return !!(A.commande && A.commande.brouillon && A.commande.brouillon());
  if (E.onglet === 'detail' && E.ordreEdit) return true;
  if (E.onglet === 'valider') return !!(EL.querySelector('#mg-vcom') || {}).value;
  if (E.onglet === 'avant') return !!((E.av && E.av.touche) || pasEnregistre(true));
  return !!pasEnregistre(true);
}
function rationNeuve(d) {
  const P = d && d.plan; if (!P || !P.tournees) return;
  const code = d.code || P.code || '', ch = E.ch && E.ch.date === aujourdhui() ? E.ch : store.lire();
  poserPlan(P.code || !code ? P : Object.assign({}, P, {code}));
  E.pasVerifie = null; signaler();
  if (!ch || ch.fini || !code || !ch.code) return;                      // hors chargement : le socle redessine et dit « La ration vient de changer. »
  ch.changee = code !== ch.code; store.ecrire(ch);
  const z = EL && document.body.contains(EL) && EL.querySelector('#mg-changee'); if (z) z.innerHTML = changeeHtml(ch);
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('arvorik:ration', e => rationNeuve(e.detail));

/* ---------- v0.6.7 : prises pour d'autres fichiers (contrat dans docs/melangeuse.md) ; sans eux, rien ne change ---------- */
const commandeVisible = ctx => { const x = A.commande; if (!x || typeof x.rendre !== 'function') return false; try { return typeof x.visible === 'function' ? !!x.visible(ctx) : kevin(ctx); } catch (e) { return false; } };
function prise(el, nom) {
  const z = document.createElement('div'); el.replaceChildren(z);           // un bloc neuf à chaque dessin : pas d'écouteurs qui s'empilent
  try { A[nom].rendre(z, CTX, E.plan); }
  catch (e) { console.error(nom + ' :', e); el.innerHTML = '<div class="mg-note b">Cette partie ne s\'ouvre pas. Le reste de la mélangeuse marche.</div>'; }
}
/* demarrer : ouvre « Je charge » avec cette tournée ; faux si un chargement est déjà en cours, ou si l'écran de la mélangeuse n'est pas ouvert */
A.melPont = {
  demarrer(t, facteur, note) {
    if (!t || !E.plan || !EL || !document.body.contains(EL) || (E.ch && !E.ch.fini)) return false;
    E.tournee = t.id; demarrer(t, facteur, note); return !!(E.ch && !E.ch.fini);   // faux aussi : commencée ailleurs, la page le demande d'abord
  },
  poserPlan(P) { if (P && P.tournees) { E.eff = null; poserPlan(P); signaler(); } return E.plan; },   // les effectifs aussi sont relus
  tourneeVL, avantCalcul, prochaineVL
};

function dessiner() {
  if (!EL) return;
  E.zone = null; E.peindre = null; E.attente = null;
  /* à chaque dessin : les pages de Kevin ne restent jamais à quelqu'un d'autre (l'état survit à un changement de personne) */
  if (!kevin(CTX)) { if (PAGES_KEVIN.test(E.onglet)) E.onglet = 'boutons'; E.ajust = E.ajustSrv; }
  if (E.onglet === 'chargement' && !E.ch) E.onglet = 'boutons';
  if (E.onglet === 'commande' && !commandeVisible(CTX)) E.onglet = 'controle';
  if (E.onglet !== 'boutons') E.question = null;
  let c = EL.querySelector('.mg-corps'); if (!c) return;
  EL.dataset.page = E.onglet;
  if (E.onglet !== 'chargement') pleinEcran(false);
  if (PAGES_KEVIN.test(E.onglet)) {
    const vers = E.onglet === 'controle' ? 'boutons' : 'controle';
    c.innerHTML = `<button class="mg-btn mg-retour-page" id="mg-retour-page" type="button">‹ ${vers === 'boutons' ? 'Mélangeuse' : 'Contrôle'}</button><div class="mg-page"></div>`;
    c.querySelector('#mg-retour-page').addEventListener('click', () => allerPage(vers));
    c = c.querySelector('.mg-page');
  }
  if (E.cherche && /^(boutons|detail|avant)$/.test(E.onglet)) { c.innerHTML = `<p class="mg-cherche" role="status">${CHERCHE_TXT}</p>`; return; }
  if (E.onglet === 'boutons') return dessinerBoutons(c);
  if (E.onglet === 'chargement') return dessinerChargement(c);   // s'ouvre même sans plan : la copie de la tournée est dans le chargement
  if (!E.plan) { c.innerHTML = '<div class="mg-note b">Ration illisible pour le moment. Réessaie dans un instant.</div>'; return; }
  if (E.onglet === 'controle') return dessinerControle(c);
  if (E.onglet === 'commande') return prise(c, 'commande');
  if (E.onglet === 'valider') return dessinerValider(c);
  if (E.onglet === 'avant') return dessinerAvant(c);
  dessinerChargement(c);                                          // « detail »
}
function allerPage(page) { if (page === 'avant') E.av = null; E.onglet = page; E.question = null; dessiner(); window.scrollTo(0, 0); }
/* plan de secours : un chargement en cours dans le téléphone s'ouvre et se finit même sans aucun plan. Jamais gardé comme un vrai plan. */
const planSecours = () => E.plan || (E.ch && E.ch.t ? {date: aujourdhui(), tournees: [E.ch.t], faits: {}} : null);

/* ---------- 0.7.4 : les 4 gros boutons ---------- */
/* ce que la ration est multipliée : refus (tournées de la feuille) ou heures ajoutées. Le même pour le bouton et pour le chargement. */
function facteurDe(t, P = E.plan) {
  const fr = t.calcul === 'appli' ? null : facteurRefus(t, (P || {}).refus);
  return fr && reglages(CTX).ajusterRefus === 'oui' ? fr.facteur : ajFac(t);
}
/* les kilos que l'écran de chargement montrera : même calcul, sur un chargement qui n'a encore rien */
function kgDe(t, P) {
  const s = reglages(CTX), f = facteurDe(t, P);
  const vide = {facteur: f, lignes: t.lignes.map(() => null), annul: {}, nCorr: {}, seq: 0, fini: false, etapes: [], avantFait: {}, regles: reglesDe(s, null), brutVache: sommeBrut(P.vl) || null};
  const c = compenser(t, vide, t.lignes.map(l => l.cible * f), s);
  return c.charge + c.reste;
}
const cleVL = id => id === 'VL1' ? 'VL' : id;   // « VL » devient « VL1 » quand une 2e mélangeuse s'ajoute : c'est la même
/* une ligne par bouton : {cle, nom, t, fait, commencee, etat} */
function listeB4(P) {
  const T = P.tournees || [], estV = t => /^VL/.test(String(t.id)), vl = T.filter(estV), ligne = (cle, nom, t) => ({cle, nom, t: t || null});
  const L = vl.length ? vl.map((t, i) => ligne(t.id, vl.length === 1 ? 'VL' : 'VL ' + (Number(String(t.id).replace(/\D/g, '')) || i + 1), t)) : [ligne('VL', 'VL')];
  L.push(ligne('PREMIX', 'Prémix', T.find(t => t.id === 'PREMIX')), ligne('PLEMY', 'Plémy', T.find(t => t.id === 'PLEMY')));
  T.filter(t => !estV(t) && t.id !== 'PREMIX' && t.id !== 'PLEMY').forEach(t => L.push(ligne(t.id, t.court || t.titre || t.id, t)));
  const ch = E.ch && !E.ch.fini ? E.ch : null;
  let sien = ch && (L.find(x => x.cle === ch.tournee) || L.find(x => cleVL(x.cle) === cleVL(ch.tournee)));
  if (ch && !sien) { sien = ligne(ch.tournee, (ch.t || {}).court || (ch.t || {}).titre || ch.tournee, ch.t); L.unshift(sien); }   // jamais de chargement perdu de vue
  L.forEach(x => {
    x.fait = (P.faits || {})[x.cle] || null;
    x.commencee = x.fait ? null : commenceeDe({id: x.cle}, P);
    x.etat = x === sien ? 'en_cours' : x.fait ? 'faite' : x.commencee ? 'commencee' : !x.t || !(x.t.lignes || []).length ? 'rien' : 'a_faire';
  });
  return L;
}
const nomB4 = id => { const x = E.plan && listeB4(E.plan).find(y => y.cle === id); return x ? x.nom : 'VL'; };
function detailB4(x, P) {
  if (x.etat === 'en_cours') return 'En cours';
  if (x.etat === 'faite') {
    const f = x.fait, env = f.local && f.env !== 'parti' ? envTxt(f) : '';
    return esc0('Faite' + (f.fin ? ' à ' + hFr(f.fin) : '') + (f.total ? ' · ' + kg(f.total) + ' kg' : '')) + (env ? `<small>${esc0(env)}</small>` : '');
  }
  if (x.etat === 'commencee') { const c = x.commencee; return esc0(`Commencée par ${memeNom(c.par, prenom()) ? 'toi' : c.par || 'quelqu\'un'} à ${hFr(c.heure)}`); }
  if (x.etat === 'rien') return 'Rien aujourd\'hui';
  return esc0(kg(kgDe(x.t, P)) + ' kg' + (x.t.heure ? ' · ' + hFr(x.t.heure) : ''));
}
/* les raisons de demander avant de charger : déjà faite, commencée ailleurs, ration refusée par Kevin. Aucune : on charge, sans rien dire. */
function motifsB4(x, P) {
  const m = [], c = x.commencee, f = x.fait;
  if (f) m.push(`${x.nom} est déjà faite${f.fin ? ' à ' + hFr(f.fin) : ''}${f.total ? ' (' + kg(f.total) + ' kg)' : ''}.`);
  else if (c) m.push(`${x.nom} est déjà commencée par ${memeNom(c.par, prenom()) ? 'toi' : c.par || 'quelqu\'un'} à ${hFr(c.heure)}.`);
  if ((P.validation || {}).etat === 'refusee') m.push('Kevin a demandé de changer la ration.');
  return m;
}
function questionHtml(x, P) {
  if (E.question.encours) {
    const s = listeB4(P).find(y => y.etat === 'en_cours');
    return s ? `<div class="mg-note w mg-question" id="mg-encours" role="alert"><b>Tu as un chargement en cours (${esc0(s.nom)}). Finis-le d'abord.</b><button class="mg-grand orange" id="mg-yretourner" type="button">Y retourner</button></div>` : '';
  }
  const m = motifsB4(x, P);
  if (!m.length) return '';
  const sansAliment = x.fait && !(x.t && (x.t.lignes || []).length);   // le serveur rend une mélangeuse des vaches faite sans ses aliments
  const fin = sansAliment ? (kevin(CTX) ? 'Pour en refaire une : Contrôle › Commande.' : 'Pour en refaire une, demande à Kevin.')
    : x.fait ? 'Tu en refais une ? Elle sera comptée en plus.' : 'Tu la charges quand même ?';
  return `<div class="mg-note w mg-question" id="mg-question" role="alertdialog"><b>${esc0(m.join(' ') + ' ' + fin)}</b>
    <div class="mg-2">${sansAliment ? '' : '<button class="mg-grand orange" id="mg-q-oui" type="button">Oui</button>'}<button class="mg-grand gris" id="mg-q-non" type="button">${sansAliment ? 'Fermer' : 'Non'}</button></div></div>`;
}
function dessinerBoutons(c) {
  const P = planSecours();
  if (!P || !P.tournees) { c.innerHTML = '<div class="mg-note b">Ration illisible pour le moment. Réessaie dans un instant.</div><div id="mg-msg"></div>'; return; }
  const L = listeB4(P), v = P.validation || {}, V = P.vl || {}, pr = V.prepa || {};
  const q = E.question, qx = q && (L.find(x => x.cle === q.cle) || {cle: q.cle, nom: 'VL', t: null, fait: null, commencee: commenceeDe({id: q.cle}, P)});
  const qh = q ? questionHtml(qx, P) : '';
  if (q && !qh) E.question = null;                                 // plus de raison de demander
  c.innerHTML = pasVerifieHtml()
    + (v.etat === 'refusee' ? `<div class="mg-note b" id="mg-refusee" role="alert"><b>Kevin a demandé de changer la ration</b>${v.commentaire ? ' : « ' + esc0(v.commentaire) + ' »' : ''}.</div>` : '')
    + (E.avis ? `<div class="mg-note w" id="mg-avis" role="status"><b>${esc0(E.avis)}</b></div>` : '')
    + (V.erreur ? `<div class="mg-note b">Ration VL pas calculée : ${esc0(V.erreur)}</div>` : '')
    + (pr.manque ? `<div class="mg-note w" id="mg-prepamanque"><b>${esc0(pr.alerte || 'Box 3 : nombre de vaches pas rempli.')}</b>${CTX.voit && CTX.voit('prepa') ? '<button class="mg-btn mg-haut" id="mg-nombre" type="button">Mettre le nombre</button>' : ''}</div>` : '')
    + (qh && !L.includes(qx) ? qh : '')
    + L.map(x => `<div class="mg-b4-l"><button class="mg-b4" type="button" data-b4="${esc0(x.cle)}" data-etat="${x.etat}"${x.etat === 'rien' || E.lance ? ' disabled' : ''}><b>${x.etat === 'faite' ? '✓ ' : ''}${esc0(x.nom)}</b><span class="mg-b4-d">${detailB4(x, P)}</span></button>${x === qx ? qh : ''}</div>`).join('')
    + '<div id="mg-msg"></div>'
    + (kevin(CTX) ? '<button class="mg-btn mg-controle" id="mg-controle" type="button">Contrôle</button>' : '');
  c.querySelectorAll('.mg-b4').forEach(b => b.addEventListener('click', () => toucherB4(b.dataset.b4, b)));
  c.querySelector('#mg-controle')?.addEventListener('click', () => allerPage('controle'));
  c.querySelector('#mg-nombre')?.addEventListener('click', () => CTX.aller('prepa'));
  c.querySelector('#mg-q-non')?.addEventListener('click', () => { E.question = null; E.suite = null; dessiner(); });
  c.querySelector('#mg-yretourner')?.addEventListener('click', () => revenirChargement());
  c.querySelector('#mg-q-oui')?.addEventListener('click', () => {
    if (E.lance || !E.question) return;
    const cle = E.question.cle, x = listeB4(planSecours()).find(y => y.cle === cle), suite = E.suite;
    E.question = null; E.suite = null;
    if (x && x.commencee) E.malgre = x.commencee.id;
    /* « Oui » refait le geste demandé (10 t, page « Avant »…), avec ses kilos */
    if (suite && suite.tournee === cle && Date.now() - suite.a < 300000 && !(x && x.fait)) { dessiner(); return suite.refaire(); }
    if (!x || !x.t) { dessiner(); return; }
    dessiner();
    lancerB4(x.t, EL.querySelector(`.mg-b4[data-b4="${x.cle}"]`), {sansConfirm: !!x.fait});
  });
}
function revenirChargement() { E.reduit = false; E.question = null; E.onglet = 'chargement'; dessiner(); window.scrollTo(0, 0); }
const montrerQuestion = () => EL.querySelector('#mg-question, #mg-encours')?.scrollIntoView({block: 'nearest'});
function toucherB4(cle, bouton) {
  if (E.lance) return;
  const P = planSecours(), x = P && listeB4(P).find(y => y.cle === cle);
  if (!x) return;
  if (x.etat === 'en_cours') return revenirChargement();
  if (E.ch && !E.ch.fini) { E.question = {cle, encours: true}; dessiner(); montrerQuestion(); return; }
  if (x.etat === 'rien') return;
  if (motifsB4(x, P).length) { E.question = {cle}; E.suite = null; dessiner(); montrerQuestion(); return; }
  lancerB4(x.t, bouton);
}
/* un toucher = un chargement : les boutons sont bloqués pendant la préparation, et se débloquent si rien n'a démarré (la raison est à l'écran) */
async function lancerB4(t, bouton, o) {
  if (E.lance) return;
  E.lance = true; E.question = null; E.frChoix = null; E.tournee = t.id;
  EL.querySelectorAll('.mg-b4').forEach(b => { b.disabled = true; });
  try { await preparer(t, bouton, false, Object.assign({vu: true}, o)); }
  catch (e) { msgVu(e.message); }
  finally { E.lance = false; if (EL && EL.dataset.page === 'boutons') EL.querySelectorAll('.mg-b4').forEach(b => { b.disabled = b.dataset.etat === 'rien'; }); }
}

/* ---------- 0.7.4 : « Contrôle » (Kevin) ---------- */
function dessinerControle(c) {
  const P = E.plan, etat = (P.validation || {}).etat, attend = !!etat && etat !== 'auto' && (etat !== 'validee' || rjChange(P));
  const L = [CTX.voit && CTX.voit('preparer') ? ['preparer', 'Préparer'] : null, ['avant', 'Avant la mélangeuse'],
    commandeVisible(CTX) ? ['commande', 'Commande, mélangeuse pleine ou déjà faite'] : null, ['detail', 'Détail du jour'], attend ? ['valider', 'Valider'] : null].filter(Boolean);
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Réservé à Kevin</div><h2>Contrôle</h2></div>`
    + L.map(([k, n]) => `<button class="mg-btn mg-ligne-c" type="button" data-c="${k}">${esc0(n)}</button>`).join('');
  c.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => (b.dataset.c === 'preparer' ? CTX.aller('preparer', {t: Date.now()}) : allerPage(b.dataset.c))));
}

/* v0.6.4 : analyses de matière sèche pas lues par le serveur (ms_alerte ; absent avant la 0.6.4 : rien). vl : écran des vaches, on ne dit
   que les aliments de leur ration. La ration des génisses vient telle quelle de la feuille : pas d'avertissement sur leurs tournées. */
const MS_ALERTE_TXT = 'Analyse des matières sèches pas lue.';
/* les aliments à citer, ou null : rien à dire */
function msAlerteAliments(A, vl) {
  if (!A) return null;
  const tous = A.aliments || [], al = tous.filter(a => !vl || a.vl !== false);
  return tous.length && !al.length ? null : al;
}
function msAlerteHtml(A, kev, vl) {
  const al = msAlerteAliments(A, vl);
  if (!al) return '';
  const liste = al.map(a => `${a.nom} ${Number(a.ms_utilisee).toLocaleString('fr-FR', {maximumFractionDigits: 1})} %`).join(', ');
  return `<div class="mg-note w mg-msal" role="status"><b>${MS_ALERTE_TXT}</b> La ration est calculée avec les valeurs de base${liste ? ' : ' + esc0(liste) : ''}. <b>${kev ? 'Vérifie l\'onglet Analyse MS.' : 'Préviens Kevin.'}</b></div>`;
}

/* l'écran « Ration » montre la même alerte (modules/ration.js) */
A.msAlerteHtml = msAlerteHtml;

/* les tournées du jour. Avec 2 mélangeuses de vaches ou plus : chacune sur sa ligne, avec ses kilos, son heure, « faite à … » */
function pucesHtml(P, t) {
  const liste = P.tournees.filter(x => /^VL/.test(String(x.id))).length > 1;
  return P.tournees.map(x => {
    const f = (P.faits || {})[x.id], jour = liste && /^VL/.test(String(x.id));
    const total = f ? f.total : Math.round(kgPlan(x) * ajFac(x));
    const detail = jour ? [total ? kg(total) + ' kg' : '', f ? (f.fin ? 'faite à ' + hFr(f.fin) : 'faite') : x.heure ? hFr(x.heure) : ''].filter(Boolean).join(' · ') : '';
    return `<button class="mg-puce${x.id === t.id ? ' on' : ''}${f ? ' fait' : ''}${jour ? ' mg-jour' : ''}" data-t="${esc0(x.id)}"><span>${f ? '✓ ' : ''}${esc0(x.court || x.titre)}</span>${detail ? `<b>${esc0(detail)}</b>` : ''}</button>`;
  }).join('');
}

/* bandeau de validation de la ration */
function bandeauValidation(P, s) {
  const v = P.validation || {};
  if (v.etat === 'auto') return '';
  if (v.etat === 'validee') return `<div class="mg-note ok"><b>Ration validée par ${esc0(v.par)} à ${hFr(v.a)}.</b>${v.compoChangee ? ' Attention : la ration a changé dans la mélangeuse depuis.' : ''}</div>`;
  if (v.etat === 'attente' && kevin(CTX)) return `<div class="mg-note w"><b>Tu n'as pas encore validé la ration</b> (limite ${hFr(s.limite)}). Après ${hFr(s.limite)} sans validation : ${s.sansValidation === 'attendre' ? 'le chauffeur attend ton feu vert' : 'ration de la veille'}.
    <div style="margin-top:8px"><button class="mg-btn" id="mg-vers-valider">Valider la ration</button></div></div>`;
  if (v.etat === 'attente') return `<div class="mg-note w"><b>Kevin n'a pas encore validé la ration</b> (limite ${hFr(s.limite)}). Après ${hFr(s.limite)} sans validation : ${s.sansValidation === 'attendre' ? 'on attend son feu vert' : 'ration de la veille'}.</div>`;
  if (v.etat === 'veille') return `<div class="mg-note w"><b>Pas de validation avant ${hFr(s.limite)} : on charge la ration de la veille, ajustée aux refus</b>${v.dateRation ? ' (validée le ' + esc0(v.dateRation) + ')' : ''}.</div>`;
  if (v.etat === 'attendre') return `<div class="mg-note b"><b>Attends le feu vert de Kevin.</b> Pas de validation de la ration ce matin.</div>`;
  if (v.etat === 'refusee') return `<div class="mg-note b"><b>Kevin a demandé de modifier la ration</b>${v.commentaire ? ' : « ' + esc0(v.commentaire) + ' »' : ''}. Attends la nouvelle ration.</div>`;
  return `<div class="mg-note w"><b>Aucune ration validée en mémoire</b> : c'est la ration de la mélangeuse.</div>`;
}

/* « chargement » : le chargement en cours en plein écran, ou son résumé. « detail » (Kevin) : le détail du jour. */
function dessinerChargement(c) {
  const s = reglages(CTX), grand = E.onglet === 'chargement', P = grand ? planSecours() || {tournees: [], faits: {}} : E.plan;
  if (grand && !E.ch.fini) E.reduit = false;
  /* v0.5.6 : pendant un chargement, la tournée est figée (copie gardée sur le téléphone) : un recalcul ne la change pas */
  /* v0.6.1 : un chargement fini dont la tournée a changé de nom au recalcul (ex. « VL » → « VL1 » quand une 2e mélangeuse s'ajoute) reste affiché.
     v0.6.3 : fini, il garde aussi sa copie : le plan du serveur rend une mélangeuse faite SANS ses aliments (la liste et « Distribué par lot » se vidaient) */
  if (grand) E.tournee = E.ch.tournee;
  const t = E.ch && E.ch.t && (!E.tournee || E.tournee === E.ch.tournee) ? E.ch.t : tourneeCourante();
  if (!t) { c.innerHTML = '<div class="mg-note">Pas de chargement prévu.</div>'; return; }
  E.tournee = t.id;
  let ch = E.ch && E.ch.tournee === t.id ? E.ch : null;
  const fait = (P.faits || {})[t.id];
  const appli = t.calcul === 'appli';
  const br = bandeauRefus(t, P.refus), fr = appli ? null : facteurRefus(t, P.refus);
  const facteur = ch ? ch.facteur || 1 : facteurDe(t, P);
  const comp = compenser(t, ch, t.lignes.map(l => l.cible * facteur), s), cibles = comp.cibles;
  comp.fini = !!(ch && ch.fini);
  /* un avis sans rien à faire ne reste que jusqu'à la pesée suivante : sinon il cache la liste, où l'on change d'ordre */
  const der = ch ? ch.lignes.map((l, i) => l && {i, s: l.seq || 0}).filter(Boolean).sort((a, b) => b.s - a.s)[0] : null;
  comp.dernier = der && comp.m4 && comp.m4.parRang && comp.m4.parRang[der.i] ? comp.m4.parRang[der.i].code : '';
  E.vue = {t, cibles};
  /* v0.5.6b (Kevin, 07/12) : pendant le chargement, MODE CHARGEMENT en plein écran (sans les bandeaux de l'appli) */
  const enCours = ch && !ch.fini && ch.phase !== 'fini';
  pleinEcran(grand && enCours);
  if (grand && enCours) {
    /* v0.6.4, écran 3 : la liste (on touche l'aliment qu'on charge), puis l'aliment en cours et son gros bouton photo.
       « mg-seul » : un écran à part (corriger, trop chargé, pause) ; « mg-devant » : photo prise, mélange ou distribution : la carte passe au-dessus de la liste */
    const seul = !!(ch.pauseDebut || ch.cor || ch.trop || ch.decl && ch.decl.ouvert);
    c.innerHTML = `<div class="mg-mode${seul ? ' mg-seul' : ''}${ch.phase === 'melange' || ch.phase === 'distribution' || ch.phase === 'avant' ? ' mg-devant' : ''}">
      <div class="mg-mode-haut"><span><b>${esc0(t.court || t.titre)}</b> · ${esc0(prenom())}</span><span class="mg-mode-chrono" id="mg-chrono">${mmss(chronoMs(ch))}</span>
        ${ch.phase === 'pesee' || ch.phase === 'melange' || ch.phase === 'avant' ? `<button class="mg-mode-reduire mg-stop" id="mg-stop" type="button">${ch.pauseDebut ? '⏸️ En pause' : '⏸️ Stop'}</button>` : ''}
        ${teteHtml(ch)}</div>
      <div id="mg-changee">${changeeHtml(ch)}</div>
      <div class="mg-compte" id="mg-compte"><span>Chargé <b>${kg(comp.charge)} kg</b></span><span>Reste <b>${kg(comp.reste)} kg</b></span></div>
      ${box3Html(t)}${ch.seq ? '' : (((t.commandeLot || {}).messages) || []).map(m => `<div class="mg-note w">${esc0(m)}</div>`).join('')}${msAlerteHtml(ch.msAlerte, kevin(CTX), true)}${ch.planVieux && !ch.seq ? `<div class="mg-note w" id="mg-planvieux">${esc0(ch.planVieux)}</div>` : ''}
      ${gardeHtml(t, ch)}<div id="mg-desaccords" role="status">${desaccordsHtml(t, ch)}</div>
      ${infoHtml()}${seul ? '' : recalculHtml(comp)}
      ${seul ? '' : blocDix(ch.dix)}${seul ? '' : annulerDixHtml(ch)}
      <details class="mg-plan mg-mode-plan" open><summary>Plan : ${t.lignes.length} aliments · ${kg(comp.charge + comp.reste)} kg</summary>
        <div class="mg-grille mg-liste">${ENTETE_GRILLE}${lignesGrille(t, ch, cibles)}</div></details>
      <div id="mg-action"></div><div id="mg-msg"></div><div id="mg-etats" aria-live="polite">${etatsHtml(t, ch)}</div>${seul ? '' : declareHtml(ch)}
    </div>`;
    c.querySelector('#mg-declarer')?.addEventListener('click', () => { ch.decl = Object.assign({texte: ''}, ch.decl, {ouvert: true}); store.ecrire(ch); dessiner(); window.scrollTo(0, 0); });
    c.querySelector('.mg-mode-haut').addEventListener('click', e => {
      if (e.target.closest('#mg-reduire')) { E.reduit = true; E.onglet = 'boutons'; dessiner(); window.scrollTo(0, 0); }
      else if (e.target.closest('#mg-retour')) { if (rienCommence(E.ch)) oublier(); else majTete(); }   // revérifié au toucher
    });
    brancherDix(c.querySelector('.mg-mode'), 0);
    c.querySelector('#mg-annuler10')?.addEventListener('click', annulerDix);
    c.querySelector('#mg-stop')?.addEventListener('click', () => { if (!ch.pauseDebut) { ch.pauseDebut = Date.now(); ch.pauses = (ch.pauses || 0) + 1; store.ecrire(ch); dessiner(); } });
    brancherListe(c, t, ch);
    dessinerAction(c.querySelector('#mg-action'), t, ch, cibles, s);
    return;
  }
  if (grand) {                                                     // fini : une page courte
    c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Mélangeuse · ${esc0(prenom())}</div><h2>${esc0(t.court || t.titre)}</h2></div>
      <div id="mg-desaccords" role="status">${desaccordsHtml(t, ch)}</div><div id="mg-action"></div><div id="mg-msg"></div><div id="mg-etats" aria-live="polite">${etatsHtml(t, ch)}</div>`;
    dessinerFini(c.querySelector('#mg-action'), t, ch);
    return;
  }
  const animaux = t.animaux ? ' · ' + t.animaux : '';
  const bloque = (P.validation || {}).etat === 'attendre' || (P.validation || {}).etat === 'refusee';

  let html = `<div class="mg-tete"><div class="mg-mut">Mélangeuse · ${esc0(prenom())}</div><h2>${esc0(t.titre)}${esc0(animaux)}</h2></div>
    ${pasVerifieHtml()}<div id="mg-changee">${changeeHtml(ch)}</div>
    <div class="mg-puces">${pucesHtml(P, t)}</div>
    <div class="mg-chauffeur"><span>Chauffeur du jour : <b>${esc0(P.chauffeur || 'pas choisi')}</b>${SOURCE_CH[P.chauffeurSource] ? ' <small>(' + SOURCE_CH[P.chauffeurSource] + ')</small>' : P.chauffeurVeille ? ' <small>(comme hier)</small>' : ''}</span>
      ${P.chauffeur !== prenom() || P.chauffeurVeille ? `<button class="mg-btn" id="mg-moi">C'est moi</button>` : ''}
      ${kevin(CTX) && (P.personnes || []).length ? `<select id="mg-choix" class="mg-sel" aria-label="Choisir le chauffeur"><option value="">Choisir…</option>${P.personnes.map(p => `<option>${esc0(p)}</option>`).join('')}</select>` : ''}</div>
    ${enCours ? '' : box3Html(t)}${bandeauValidation(P, s)}
    <div class="mg-refus ${br.niveau}">${br.qui ? `<div class="mg-rq">${esc0(br.qui)}</div>` : ''}<div class="mg-rt">${esc0(br.titre)}</div><div class="mg-rx">${esc0(br.texte)}</div></div>`;
  /* R14 : bouses notées le matin par le salarié des vaches ; à défaut, le chauffeur les note avant de charger */
  const lotB = (t.lots || []).find(x => x === 'VL_BREHAND');   // v0.5.6b : bouses des VL seulement (Kevin, 07/12)
  if (lotB && !(P.bouses || {})[lotB] && !fait)
    html += `<div class="mg-note w"><b>Bouses ${esc0(LOT_NOM[lotB])} pas encore notées</b>${roleTxt((P.roles || {}).vaches) ? ' par ' + esc0(roleTxt(P.roles.vaches)) + ' (salarié des vaches)' : ''}. Si personne ne l'a fait, c'est toi.
      <div style="margin-top:8px"><button class="mg-btn" id="mg-vers-bouses">Noter les bouses</button></div></div>`;

  if (fr && !ch && s.ajusterRefus === 'proposer' && !fait)
    html += `<div class="mg-note i" id="mg-fr">Les refus des VL finissent vers <b>${hFr(fr.finRefus)}</b> ; la mélangeuse compte l'auge vide à <b>${hFr(fr.augeFeuille)}</b>.
      Cibles × ${fr.facteur.toLocaleString('fr-FR')} (${pct1((fr.facteur - 1) * 100)}) ?
      <div class="mg-2" style="margin-top:8px"><button class="mg-btn" data-fr="oui">Ajuster aux refus</button><button class="mg-btn" data-fr="non">Garder la mélangeuse</button></div></div>`;
  else if (facteur !== 1 && appli && P.vl && P.vl.mode === 'semaine') html += `<div class="mg-note i"><b>Aperçu : ${hSigne((Number(E.ajust) || 0) - (Number(P.vl.ajustH) || 0))} sur cette mélangeuse (${pct1((facteur - 1) * 100)})</b>. Il part avec « Préparer la mélangeuse ».</div>`;
  else if (facteur !== 1) html += `<div class="mg-note i"><b>Ration ajustée toute seule aux refus : ${pct1((facteur - 1) * 100)}</b>${fr ? ` (les refus VL finissent vers ${hFr(fr.finRefus)} au lieu de ${hFr(fr.augeFeuille)})` : ''}.</div>`;
  const deja = !ch && !fait ? commenceeDe(t) : null;
  if (deja) html += `<div class="mg-note w" id="mg-commencee"><b>${esc0(commenceeTxt({commencee: deja}))}</b></div>`;
  if (appli && !ch) html += carteVL(P, t);
  if (ch) html += (enCours ? msAlerteHtml(ch.msAlerte, kevin(CTX), true) : '') + gardeHtml(t, ch) + `<div id="mg-desaccords" role="status">${desaccordsHtml(t, ch)}</div>` + infoHtml() + recalculHtml(comp);

  if (enCours) html += `<button class="mg-grand" id="mg-agrandir" type="button">Revenir au chargement en grand</button>`;
  html += `<div class="mg-chrono"><div><div class="mg-mut">Chrono du chargement</div><div class="mg-big" id="mg-chrono">${ch ? mmss(chronoMs(ch)) : '00:00'}</div></div>
    ${reglesDe(s) ? '' : `<div class="mg-tol">Tolérance<br><b>± ${s.tolerance.toLocaleString('fr-FR')} %</b><br><small>petits : ± ${s.tolerancePetits.toLocaleString('fr-FR')} %</small></div>`}</div>
    ${tempsTxt(P, t) ? `<div class="mg-mut">${esc0(tempsTxt(P, t))}</div>` : ''}`;

  if (!ch && !fait && t.lignes.length) html += avantDepartHtml(t, cibles, s);

  /* plan de chargement */
  const ordreLibre = appli && !ch && !fait && t.lignes.length > 1;
  if (ordreLibre && E.ordreEdit) html += blocOrdre(t);
  html += `<div class="mg-plan"><div class="mg-pt">Plan de chargement${ordreLibre && !E.ordreEdit ? ' <button class="mg-btn mg-petit" id="mg-ordre">Changer l\'ordre</button>' : ''}</div><div class="mg-grille${ch ? ' mg-liste' : ''}">${ENTETE_GRILLE}`;
  html += lignesGrille(t, ch, cibles);
  const totCible = cibles.reduce((a, x) => a + (x || 0), 0);
  html += `</div>${t.lignes.length ? `<div class="mg-kv"><span>Total ${ch ? 'à charger' : 'prévu'}</span><b>${kg(totCible)} kg</b></div>` : ''}</div>${enCours ? annulerDixHtml(ch) : ''}<div id="mg-action"></div><div id="mg-msg"></div>${ch ? `<div id="mg-etats" aria-live="polite">${etatsHtml(t, ch)}</div>` : ''}`;
  if (fait && !ch) html = (fait.source === 'feuille'
    ? `<div class="mg-note ok"><b>Mélangeuse faite dans l'ancienne feuille</b>${fait.chauffeur ? ' par ' + esc0(fait.chauffeur) : ''}${fait.fin ? ' (' + hFr(fait.fin) + ')' : ''} : ${kg(fait.total)} kg. L'appli en tient compte.</div>`
    : `<div class="mg-note ok"><b>Chargement fait</b> par ${esc0(fait.chauffeur)} : fini à ${hFr(fait.fin)}, ${fait.duree} min, ${fait.hors ? fait.hors + ' écart(s) hors tolérance' : 'écarts dans la tolérance'}${fait.total ? ', ' + kg(fait.total) + ' kg' : ''}.${fait.local ? ` <span class="mg-envoi">${esc0(envTxt(fait))}.</span>` : ''}</div>`) + html;
  c.innerHTML = html + '<button class="mg-lien2" id="mg-valider-lien" type="button">Ration à valider</button>';
  c.querySelector('#mg-valider-lien').addEventListener('click', () => allerPage('valider'));

  c.querySelector('.mg-puces').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; if (E.ch && !E.ch.fini && E.ch.tournee !== b.dataset.t) { msg('Finis d\'abord le chargement en cours (' + E.ch.tournee + ').', 'w'); return; } E.tournee = b.dataset.t; dessiner(); });
  c.querySelector('#mg-annuler10')?.addEventListener('click', annulerDix);
  c.querySelector('#mg-moi')?.addEventListener('click', () => choisirChauffeur(prenom()));
  c.querySelector('#mg-vers-bouses')?.addEventListener('click', () => CTX.aller('bouses'));
  c.querySelector('#mg-vers-valider')?.addEventListener('click', () => allerPage('valider'));
  c.querySelector('#mg-choix')?.addEventListener('change', e => { if (e.target.value) choisirChauffeur(e.target.value); });
  c.querySelector('#mg-ordre')?.addEventListener('click', () => { E.ordreEdit = true; dessiner(); });
  c.querySelector('#mg-agrandir')?.addEventListener('click', revenirChargement);
  brancherOrdre(c, t);
  if (ch) brancherListe(c, t, ch);
  if (!ch) brancherDepart(c, t, cibles, s);
  brancherVL(c);
  brancherAjust(c);
  c.querySelectorAll('.mg-vl .mg-d2').forEach(z => { const b0 = z.querySelector('[data-q2]'); if (b0) brancherMel2(z, (q, m) => choisirMel2(q, b0.dataset.deja, m), () => dessiner()); });
  c.querySelectorAll('[data-fr]').forEach(b => b.addEventListener('click', () => { E.frChoix = b.dataset.fr; E.frFacteur = fr.facteur; demarrer(t, b.dataset.fr === 'oui' ? fr.facteur : 1, b.dataset.fr === 'oui' ? 'ajusté aux refus' : 'mélangeuse gardée'); }));

  const zone = c.querySelector('#mg-action');
  if (!ch && !t.lignes.length) { zone.innerHTML = fait ? '' : '<div class="mg-note">Rien à charger pour cette mélangeuse.</div>'; return; }
  if (!ch) {
    const semaine = appli && P.vl && P.vl.mode === 'semaine';
    const alMS = estVL(t) ? msAlerteHtml(P.ms_alerte, kevin(CTX), true) : '';
    zone.innerHTML = (E.avis ? `<div class="mg-note w" id="mg-avis" role="status"><b>${esc0(E.avis)}</b></div>` : '') + (fait ? alMS + `<button class="mg-grand gris" id="mg-go">Recommencer un chargement</button>`
      : (semaine ? `<button class="mg-lien2" id="mg-avant" type="button">Avant la mélangeuse : vaches, heures, refus visés ›</button>` : '') + alMS
      + (deja ? `<div class="mg-note w" id="mg-deja" role="alert"><b>${esc0(dejaTxt(deja))}</b></div>` : '')
      + `<button class="mg-grand${br.attendre || deja ? ' orange' : ''}" id="mg-go" ${bloque ? 'disabled' : br.attendre || deja || (fr && s.ajusterRefus === 'proposer') ? '' : 'data-direct'}>${deja ? 'Je charge quand même' : semaine ? 'Préparer la mélangeuse' : br.attendre ? 'Commencer quand même (avant ' + hFr(br.pasAvant) + ')' : 'Commencer le chargement'}</button>`
      + (semaine && !deja ? `<button class="mg-grand noir" id="mg-10t" type="button" ${bloque ? 'disabled' : ''}>Mélangeuse de ${tonnes(P.vl.cap || s.cap)}</button>` : ''));
    zone.querySelector('#mg-avant')?.addEventListener('click', () => allerPage('avant'));
    zone.querySelector('#mg-10t')?.addEventListener('click', () => lancerDix(false));
    zone.querySelector('#mg-go').addEventListener('click', ev => {
      const suite = E.suite; E.suite = null;
      if (deja) { E.malgre = deja.id; if (suite && suite.tournee === t.id && Date.now() - suite.a < 300000) return suite.refaire(); }
      preparer(t, ev.target);
    });
    return;
  }
  dessinerAction(zone, t, ch, cibles, s);
}

/* le bouton « Préparer la mélangeuse » / « Commencer le chargement » (et, v0.6.5, « Commencer » de la carte « prête » : direct = true) :
   enregistre l'ajustement et l'ordre s'ils ont changé, puis commence. direct : si l'ajustement ne s'enregistre pas, la page reste ouverte et le dit. */
/* un nombre de vaches changé à l'écran mais pas enregistré : la mélangeuse partirait avec l'ancien ; box = regarder aussi « Prépa box 3 » */
const pasEnregistre = box => (box && A.prepaBox && A.prepaBox.aEnregistrer ? A.prepaBox.aEnregistrer() : '')
  || (A.preparer && A.preparer.aEnregistrer && EL && EL.querySelector('.pp-lot-saisie') ? A.preparer.aEnregistrer() : '');
async function preparer(t, bouton, direct, o = {}) {
  const P = E.plan, s = reglages(CTX), fait = (P.faits || {})[t.id], appli = t.calcul === 'appli', semaine = appli && P.vl && P.vl.mode === 'semaine', fr = appli ? null : facteurRefus(t, P.refus);
  const reste = fait ? '' : pasEnregistre(semaine); if (reste) { (direct || o.vu ? msgVu : msg)(reste, 'w'); return; }
  if (fait && !o.sansConfirm && !confirm(`${t.court || t.titre} : déjà faite${fait.fin ? ' à ' + hFr(fait.fin) : ''}. Recommencer un chargement ? Il sera compté en plus.`)) return;
  if (E.ordreEdit) enregistrerOrdre(t);
  let tt = t, fac = fr && s.ajusterRefus === 'oui' ? fr.facteur : (E.frChoix === 'oui' ? E.frFacteur : 1), note = fr ? (s.ajusterRefus === 'oui' || E.frChoix === 'oui' ? 'ajusté aux refus' : 'mélangeuse gardée') : (appli ? 'calculée par l\'appli (refus ' + ((P.vl || {}).refus ? 'notés' : 'pas encore notés') + ')' : '');
  if (semaine && !fait) {
    const d = (Number(E.ajust) || 0) - (Number(P.vl.ajustH) || 0);
    if (d) {
      if (bouton) { bouton.disabled = true; (bouton.querySelector('.mg-b4-d') || bouton).textContent = 'Recalcul…'; }
      try { const np = await api('vljour', {_ecriture: true, ajustH: E.ajust === 0 ? 'auto' : E.ajust}); if (np && np.tournees) { poserPlan(np); tt = np.tournees.find(x => x.id === t.id) || np.tournees.find(x => x.calcul === 'appli' && !x.faitAilleurs && !(np.faits || {})[x.id]) || t; fac = 1; } else fac = ajFac(t); }
      catch (e) {
        if (direct) { dessiner(); msgVu('Ajustement pas enregistré (' + e.message + ').', 'w'); return; }
        fac = ajFac(t); msg('Ajustement pas enregistré (' + e.message + ') : appliqué à cette mélangeuse seulement.', 'w');
      }
      note += ' · ' + hSigne(E.ajust);
    }
  }
  demarrer(tt, fac, note);
}
/* v0.6.5 (zéro toucher de plus) : « Commencer » sur une carte sûre = le bouton de cette page, touché pour le chauffeur. La page est déjà dessinée ;
   on ne commence que si son bouton est libre et sans question en suspens (data-direct), sur CETTE mélangeuse, avec un plan toujours sûr.
   v0.6.7 : le plan est redemandé au toucher (verifierPlan). Pareil que sur la carte : ça commence. Changé : la page reste ouverte et le dit.
   Pas de réponse : on part sur le plan gardé, et l'écran le dit ; si la réponse finit par venir, différente, avant la première photo, le chargement s'arrête là. */
const VERIF_PLAN_MS = 5000;
async function verifierPlan() {
  E.planErreur = false; E.chargeA = Date.now();                               // tic() ne relit pas le plan pendant ce temps
  const o = {neuf: false};
  o.lecture = api('plan', {_frais: Date.now()}).then(x => x && x.tournees ? x : null, () => null);
  let m; const x = navigator.onLine ? await Promise.race([o.lecture, new Promise(r => { m = setTimeout(() => r(null), VERIF_PLAN_MS); })]) : null;
  clearTimeout(m);
  if (x) { poserPlan(x); signaler(); o.neuf = true; }
  else if (!E.plan) await charger();
  return o;
}
const kgPlan = t => Math.round((t && t.lignes || []).reduce((a, l) => a + (Number(l.cible) || 0), 0));
/* ce que la carte a montré, à comparer : {tournee, total, aliments: [nom]} ; → '' (pareil) ou la phrase à dire.
   Même mélangeuse, mêmes aliments, total à 1 % près (le calcul bouge d'un rien avec l'heure) : pareil, et on charge les kilos du plan neuf. */
function planChange(vu) {
  const P = E.plan, x = P && P.prete, L = P && P.tournees || [], fini = 'Le plan vient de changer. Regarde avant de commencer.';
  if (!P || P.date !== aujourdhui()) return fini;
  const t0 = L.find(y => y.id === vu.tournee); if (t0 && (t0.faitAilleurs || (P.faits || {})[t0.id])) return 'Cette mélangeuse est déjà faite.';
  const c = commenceeTxt(x); if (c) return c;
  const t = x && L.find(y => y.id === x.tournee);                              // « VL » peut devenir « VL1 » quand le plan passe à 2 mélangeuses
  if (!t || x.sure !== true) return fini;
  if (!memeNom(x.pour, prenom())) return `Le chauffeur du jour a changé : ${x.pour}.`;
  if (plusTard(P, t)) return fini;
  const n = kgPlan(t), noms = (t.lignes || []).filter(l => l.cible > 0).map(l => l.aliment).join('|');
  if (Math.abs(n - vu.total) > vu.total * 0.01) return `Le plan vient de changer : ${kg(n)} kg au lieu de ${kg(vu.total)} kg. Regarde, puis touche « ${nomB4(t.id)} ».`;
  return t === t0 && noms === (vu.aliments || []).join('|') ? '' : fini;
}
/* la page ouverte par la carte s'affiche tout de suite avec le plan gardé ; un plan neuf est demandé en même temps. Il a changé depuis la carte :
   la page prend les nouveaux kilos et le dit ; pas de réponse : elle dit que le plan n'est pas à jour. Rien ne démarre. Un chargement commencé ou un nombre en cours de saisie n'est pas touché. */
async function verifierCarte(vu) {
  const libre = () => E.plan && EL && EL.isConnected && E.onglet === 'boutons' && !(E.ch && !E.ch.fini) && !E.lance && !pasEnregistre(true);
  const vieux = () => { if (libre()) aviser(`Plan de ${hFr(E.plan.heure)}, pas à jour : ${navigator.onLine ? 'le serveur ne répond pas' : 'pas de réseau'}.`); }, m = setTimeout(vieux, VERIF_PLAN_MS);
  const x = await api('plan', {_frais: Date.now()}).then(y => y && y.tournees ? y : null, () => null); clearTimeout(m);
  if (!x) return vieux();
  if (!libre()) return;
  E.avis = ''; poserPlan(x); signaler(); const d = planChange(vu); if (d) aviser(d); else dessiner();
}
async function commencerDirect(pa, v) {
  const id = pa.tournee, P = E.plan, x = P && P.prete;
  if (!P || (E.ch && !E.ch.fini)) return;
  const dit = v.neuf && pa.vu ? planChange(pa.vu) : '';
  if (dit) { aviser(dit); return; }
  const t = (P.tournees || []).find(y => y.id === id), b = EL && EL.isConnected && EL.querySelector(`.mg-b4[data-b4="${id}"][data-etat="a_faire"]`);
  /* jamais de départ tout seul s'il y a une question : ration refusée, ajustement aux refus à choisir */
  if (!b || E.planErreur || !t || P.date !== aujourdhui() || (P.validation || {}).etat === 'refusee' || t.calcul !== 'appli' && reglages(CTX).ajusterRefus === 'proposer' && facteurRefus(t, P.refus) || !x || x.tournee !== id || x.sure !== true || !memeNom(x.pour, prenom()) || plusTard(P, t) || commenceeTxt(x)) return;
  try { await preparer(t, b, true); } catch (e) { dessiner(); msgVu(e.message); return; }
  const ch = E.ch; if (v.neuf || !ch || ch.fini) return;
  ch.planVieux = `Plan de ${hFr(P.heure)}, pas à jour : ${navigator.onLine ? 'le serveur ne répond pas' : 'pas de réseau'}.`; store.ecrire(ch); dessiner();
  v.lecture.then(y => {
    if (!y || !E.ch || E.ch.id !== ch.id || !E.ch.planVieux) return;
    const touche = E.ch.seq || (E.ch.sais && E.ch.sais.ph) || E.enEnvoi; poserPlan(y); signaler();
    const d = planChange({tournee: t.id, total: kgPlan(t), aliments: t.lignes.filter(l => l.cible > 0).map(l => l.aliment)});
    if (!d) { E.ch.planVieux = ''; store.ecrire(E.ch); if (!touche) dessiner(); return; }
    if (touche || E.ch.pauseDebut || E.ch.decl) return;                       // déjà commencé pour de bon : le chargement garde ses kilos
    E.ch = null; store.ecrire(null); E.tournee = id; aviser(d);
  });
}
/* la phrase reste au-dessus du bouton, même si l'écran se redessine tout seul, jusqu'au départ ou jusqu'à ce qu'on revienne sur l'écran */
const avisVu = () => requestAnimationFrame(() => requestAnimationFrame(() => EL && EL.querySelector('#mg-avis')?.scrollIntoView({block: 'center'})));
function aviser(t) { E.avis = t; dessiner(); avisVu(); }
/* v0.6.7 : le serveur a déjà des pesées de cette mélangeuse, faites ailleurs que dans le chargement de ce téléphone */
function commenceeTxt(x) {
  const c = x && x.commencee, ch = E.ch || store.lire();
  if (!c || (ch && ch.id === c.id)) return '';
  return (memeNom(c.par, prenom()) ? 'Tu as' : (c.par || 'Quelqu\'un') + ' a') + ` commencé cette mélangeuse à ${hFr(c.heure)}.` + (c.pasFinie ? ` Pas finie (${c.pasFinie.n} aliment${c.pasFinie.n > 1 ? 's' : ''} sur ${c.pasFinie.sur}, ${kg(c.pasFinie.kg)} kg).` : '');
}
/* deux téléphones sur la même mélangeuse : celle-ci est-elle commencée ailleurs ? (chauffeur du jour choisi ou pas) */
function commenceeDe(t, P = E.plan) {
  if (!P || !t || P.date !== aujourdhui() || (P.faits || {})[t.id]) return null;
  const c = (P.commencees || {})[t.id] || ((P.prete || {}).tournee === t.id ? P.prete.commencee : null);
  return c && commenceeTxt({commencee: c}) ? c : null;
}
const dejaTxt = c => `Déjà commencée par ${c.par || 'quelqu\'un'} à ${hFr(c.heure)}.`;
/* pas encore vue et passée outre : les 4 boutons posent la question au lieu de démarrer ; « Oui » démarre. Jamais bloquant. */
function retenue(t, refaire) {
  const c = !(E.plan.faits || {})[t.id] && commenceeDe(t);
  if (!c || E.malgre === c.id) return false;
  E.suite = refaire ? {tournee: t.id, refaire, a: Date.now()} : null;   // « Je charge quand même » refait le geste demandé, avec ses kilos
  E.onglet = 'boutons'; E.question = {cle: t.id}; E.tournee = t.id; dessiner(); montrerQuestion();
  return true;
}
/* la page était ouverte avant le départ de l'autre téléphone : le plan est relu SANS faire attendre. Rien de pesé ici : on revient à la page, qui le dit.
   Déjà une photo ou une pesée : le chargement continue, avec la phrase. */
async function verifierDeja(ch, t) {
  if (!navigator.onLine) return;
  const y = await api('plan', {_frais: Date.now()}).then(x => x && x.tournees ? x : null, () => null);
  if (!y || !E.ch || E.ch.id !== ch.id || E.ch.fini) return;
  const c = commenceeDe(t, y);
  if (!c || E.malgre === c.id) return;
  if (E.ch.seq || (E.ch.sais && (E.ch.sais.ph || E.ch.sais.essaye)) || E.enEnvoi || E.ch.decl || E.ch.pauseDebut || E.ch.dix) { E.ch.planVieux = dejaTxt(c); store.ecrire(E.ch); return; }
  const refaire = () => demarrer(t, ch.facteur, ch.noteRefus);
  E.ch = null; store.ecrire(null); poserPlan(y); signaler(); retenue(t, refaire);
}
/* v0.6.7 : 2e mélangeuse du jour, pas encore l'heure (ou heure inconnue) : jamais de départ en un toucher */
const deuxieme = t => /^VL[2-9]/.test(String(t && t.id));
function plusTard(P, t) { const h = minutesDe(t && t.heure), d = new Date(); return deuxieme(t) && !(h !== null && h <= d.getHours() * 60 + d.getMinutes()); }
/* le message est en bas d'une longue page : on l'amène à l'écran (personne n'a touché le bouton d'à côté) */
function msgVu(texte, niveau) { msg(texte, niveau); EL.querySelector('#mg-msg')?.scrollIntoView({block: 'center'}); }

/* ---------- v0.5.6 : ration VL calculée par l'appli ---------- */
const n1v = n => n === null || n === undefined || isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 1});
const dateFr = d => d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '';
/* v0.6.4 (Kevin, 25/12) : trop d'un aliment → on garde les proportions, les aliments RESTANTS montent, plafond 11 000 kg
   (réglage melangeuse.vl_max_ajuste_kg ; la tournée le porte dans plafondMax). On rejoue les pesées dans l'ordre RÉEL (seq) :
   - à chaque « trop », les cibles du reste sont fixées ; elles ne bougent plus jusqu'au « trop » suivant (un manque ne se rattrape pas) ;
   - déjà au plafond et nouveau « trop » : le reste redescend vers le plan de départ, jamais en dessous ; si même le plan de départ ne
     tient plus sous le plafond : on dit les kilos de trop (drapeau « appelle » ; seulement sans recalcul.js). Un écart dans la tolérance ne déclenche jamais rien, même si le total
     dépasse alors le plafond de quelques kilos (la balance va de 5 en 5) ;
   - equilibre « impossible » : il faudrait dépasser le plafond (besoin = kg qu'il faudrait).
   Une pesée corrigée garde son rang : corrigée ou annulée, tout est rejoué et on retrouve les cibles d'avant. */
function compenser(t, ch, base, s) {
  /* tournée des vaches : le recalcul sous contraintes (modules/recalcul.js). Absent ou refusé : comme avant. */
  const r = recalculDe(t, ch, s);
  if (r) return {cibles: r.cibles, charge: r.charge, total: r.total, reste: r.total - r.charge, compromis: r.compromis, m4: r,
    k: 1, kr: 1, cause: '', causeI: -1, prevuTrop: 0, trop: [], plafond: false, plafondKg: 0, equilibre: 'possible', appelle: false, besoin: 0};
  return compenserAvant(t, ch, base, s);
}
const sommeBrut = V => ((V && V.base) || []).reduce((a, b) => a + (Number(b.kgBrut) || 0), 0);
function recalculDe(t, ch, s) {
  const R = A.recalcul;
  if (!ch || !t || t.calcul !== 'appli' || !R || typeof R.calculer !== 'function') return null;
  s = s || reglages(CTX);
  ch.sansComplement = !!(ch.melangeFin || ch.distribDebut);
  try {
    /* règles du chargement (copiées au début) et, pour un aliment sans règle, l'ancienne tolérance des deux côtés */
    const ecart = (l, i, cible) => { const k = toleranceKg(t, l, cible, s); return {moins: k, plus: k}; };
    return R.calculer(t, ch, {regles: reglesDe(s, ch), vaches: estVL(t), ecart, capMax: s.capMax, mineralPct: s.mineralPct, codesFibre: s.codesFibre, brutVache: ch.brutVache || sommeBrut(E.plan && E.plan.vl) || undefined});
  } catch (e) { console.error('recalcul :', e); return null; }
}
const codeDe = (l, i) => String(l.code || '') || 'L' + i;   // le même que dans recalcul.js
function compenserAvant(t, ch, base, s) {
  const prevu = base.reduce((a, x) => a + x, 0);
  const out = {cibles: base.slice(), k: 1, kr: 1, cause: '', causeI: -1, prevuTrop: 0, trop: [], plafond: false, plafondKg: 0, equilibre: 'possible', appelle: false, besoin: 0, charge: 0, reste: prevu, total: prevu};
  if (!ch) return out;
  const L = ch.lignes || [], rang = i => Number(L[i].seq) || i + 1, C = out.cibles;
  const faits = base.map((c, i) => i).filter(i => L[i]).sort((a, b) => rang(a) - rang(b)), vus = new Set();
  const plafond = Math.max(Number(t.plafondMax) || (s && s.capMax) || 11000, prevu);
  const resteDe = X => X.reduce((a, c, j) => a + (vus.has(j) ? 0 : c), 0);
  let kMax = 1;
  faits.forEach(i => {
    const net = Number(L[i].net) || 0;
    vus.add(i); out.charge += net;
    if (t.calcul !== 'appli' || !(base[i] > 0) || !(net > C[i] + toleranceKg(t, t.lignes[i], C[i], s))) {
      if (out.appelle && out.charge + resteDe(C) <= plafond + 0.5) out.appelle = false;   // un manque a refait de la place
      return;
    }
    const k = net / base[i], resteBase = resteDe(base);
    out.appelle = out.charge + resteBase > plafond + 0.5;
    out.k = k; out.cause = t.lignes[i].aliment; out.causeI = i; out.prevuTrop = C[i]; out.trop.push(i); kMax = Math.max(kMax, k);
    const kr = resteBase > 0 ? Math.max(1, Math.min(k, (plafond - out.charge) / resteBase)) : 1;
    if (resteBase > 0) { out.kr = kr; base.forEach((c, j) => { if (!vus.has(j)) C[j] = c * kr; }); }
    if (resteBase > 0 ? kr < k - 1e-9 : out.charge > plafond) { out.plafond = true; out.plafondKg = plafond; }
  });
  out.reste = base.reduce((a, c, i) => a + (L[i] ? 0 : C[i]), 0);
  out.total = out.charge + out.reste;
  if (out.plafond) { out.equilibre = 'impossible'; out.besoin = prevu * kMax; }
  faits.forEach(i => { if (L[i].cible !== undefined) C[i] = L[i].cible; });   // aliment chargé : la cible montrée au moment de sa pesée
  return out;
}
/* faut-il l'écran 6 ? Pesée : seulement si CET aliment est un « trop » (hors tolérance) qui change le reste ou ne tient pas.
   Correction, annulation : seulement si la liste des « trop » change, ou si la mélangeuse passe le plafond alors qu'avant non. */
function ouvreEcranTrop(avant, apres, i, geste, bouge) {
  if (!apres.trop.length) return false;
  if (geste === 'peser') return apres.trop.includes(i) && (bouge || apres.appelle);
  return (bouge && (apres.trop.join() !== avant.trop.join() || apres.trop.includes(i))) || (apres.appelle && !avant.appelle);
}
function carteVL(P, t) {
  const V = P.vl;
  if (!V) return '';
  if (V.erreur) return `<div class="mg-note b">Ration VL pas calculée : ${esc0(V.erreur)}</div>`;
  if (V.mode === 'semaine') return carteVLSemaine(P, t);
  const R = V.rythme || {}, h = V.heures || {}, pr = V.precedent, nbTxt = V.nb > 1 ? V.nb + ' mélangeuses' : '1 mélangeuse';
  const mels = (V.melangeuses || []).map(m => `<span>Mélangeuse ${m.num}${m.heure ? ' · ' + hFr(m.heure) : ''}</span><b>${kg(m.total)} kg${m.fait ? (m.source === 'feuille' ? ' ✓ ancienne feuille' : ' ✓') : ''}</b>`).join('');
  const rythme = !R.connu ? '' : R.jourPremix ? `Jour prémix génisses + Plémy : 1 seule mélangeuse VL (${kg(V.cap)} kg au plus).`
    : R.demainPremix ? `Demain (${dateFr(R.prochain)}) : prémix génisses + Plémy, 1 seule mélangeuse VL de ${kg(V.cap)} kg au plus : l'avance se charge aujourd'hui.` : `Prochain prémix génisses : ${dateFr(R.prochain)}.`;
  return `<div class="mg-carte mg-vl"><div class="mg-q">Ration VL du jour : ${kg(V.total)} kg</div>
    <div class="mg-mut">${esc0(V.vaches)} vaches (${esc0(V.vachesSource)}) · ration de base ${n1v(V.baseTotal)} kg brut/VL (validée par Kevin) · <b>${n1v(V.pct)} %</b>${V.pctForce ? ' (forcé par Kevin)' : ''}</div>
    ${V.refus ? `<div class="mg-note ok">Refus notés par ${esc0(V.refus.prenom)} à ${hFr(V.refus.heure)} : auge vide vers <b>${hFr(V.refus.augeVide)}</b>${h.refusJetes ? ' (refus jetés)' : ''}. Ration recalculée.</div>`
      : `<div class="mg-note w"><b>Refus VL pas encore notés</b> : ration provisoire (vitesse d'hier sur 24 h). Elle se recalcule dès que les refus sont notés.</div>`}
    <div class="mg-kv">
      ${pr ? `<span>Hier ${dateFr(pr.date)}${pr.source === 'feuille' ? ' (ancienne feuille)' : pr.deuxSources ? ' (appli + feuille)' : ''}</span><b>${kg(pr.kg)} kg · ${n1v(pr.pct)} %</b>
      <span>Mangé de ${hFr(pr.debutMange)} à l'auge vide</span><b>${V.heuresCouvertes ? n1v(V.heuresCouvertes) + ' h' : '—'}</b>` : ''}
      <span>Les VL mangent</span><b>${n1v(V.consoVL24)} kg/VL/24 h</b>
      <span>À couvrir : ${hFr(h.debutMange)} → demain ${hFr(h.demain)}</span><b>${n1v(h.aCouvrir)} h + ${n1v(V.marge * 100)} %</b>
      ${V.anticipation ? `<span>Avance pour demain</span><b>+ ${kg(V.anticipation)} kg</b>` : ''}
      ${mels}
    </div>
    <div class="mg-mut">${esc0(rythme)} ${nbTxt}${V.nbChoisi ? ' (choisi)' : ' (automatique)'}.</div>
    ${(V.avertissements || []).map(a => `<div class="mg-note w">${esc0(a)}</div>`).join('')}
    <details class="mg-vlreg"><summary>Heures, nombre de mélangeuses${kevin(CTX) ? ', % du jour' : ''}</summary>
      <div class="mg-vlf">
        <label>Mélangeuse 1 : distribution vers<input type="time" data-vl="mel1" value="${esc0(h.mel1 || '')}"></label>
        <label>Mélangeuse 2 : distribution vers<input type="time" data-vl="mel2" value="${esc0(h.mel2 || '')}"></label>
        <label>Demain, 1re distribution<input type="time" data-vl="demain" value="${esc0(h.demain || '')}"></label>
        <label>Nombre de mélangeuses<select data-vl="nb"><option value="auto">Automatique (${esc0(V.nbAuto)})</option>${[1, 2, 3].map(n => `<option value="${n}"${V.nbChoisi && V.nb === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        ${kevin(CTX) ? `<label>% du jour forcé (vide = calcul : ${n1v(V.pctCalcule)} %)<input inputmode="decimal" data-vl="pctForce" value="${V.pctForce ? esc0(String(V.pctForce).replace('.', ',')) : ''}"></label>` : ''}
        ${pr ? `<label>Hier : % vraiment distribué (actuel ${n1v(pr.pct)} %)<input inputmode="decimal" data-vl="pctVeille" value=""></label>
        <label>Hier : heure de la 1re distribution (actuel ${hFr(pr.debut)})<input type="time" data-vl="debutVeille" value=""></label>` : ''}
        <button class="mg-btn" id="mg-vlok">Recalculer</button>
      </div></details></div>`;
}
function brancherVL(c) {
  const b = c.querySelector('#mg-vlok'); if (!b) return;
  b.addEventListener('click', async () => {
    const V = E.plan.vl || {}, h = V.heures || {}, val = k => { const x = c.querySelector(`[data-vl="${k}"]`); return x ? String(x.value || '').trim() : ''; };
    const d = {_ecriture: true};
    ['mel1', 'mel2', 'demain'].forEach(k => { if (val(k) && val(k) !== h[k]) d[k] = val(k); });   // v0.5.9 : en mode semaine, seulement mel1
    const nb = val('nb');
    if (nb === 'auto') { if (V.nbChoisi) d.nb = 'auto'; }
    else if (nb && (!V.nbChoisi || Number(nb) !== V.nb)) d.nb = nb;
    if (kevin(CTX)) { const pf = val('pctForce'); if (pf ? nombre(pf) !== V.pctForce : V.pctForce) d.pctForce = pf || 'auto'; }
    if (val('pctVeille')) d.pctVeille = val('pctVeille');
    if (val('debutVeille')) d.debutVeille = val('debutVeille');
    if (Object.keys(d).length === 1) { msg('Rien de changé.', 'i'); return; }
    b.disabled = true;
    try { const garde = adopter(await api('vljour', d)); dessiner(); if (garde) msg(GARDE_TXT + ' La ration sera recalculée ensuite.', 'w'); else msg('Ration recalculée.', 'ok'); }
    catch (e) { b.disabled = false; msg(e.message); }
  });
}

/* =====================================================================
   v0.5.9 (Kevin, 10 et 12/12) : tableau de décision (kg MS / VL), ± heures, planning des mélangeuses de la semaine.
   Partagés avec l'écran des refus (A.vlUI). Téléphone : colonnes courtes, le conseil sous l'aliment ;
   ordinateur (≥ 1024 px) : noms complets, colonne « Conseil d'après les refus », planning détaillé.
   ===================================================================== */
const estPC = () => { try { return window.matchMedia('(min-width:1024px)').matches; } catch (e) { return false; } };
const n1f = n => n === null || n === undefined || isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const hSigne = h => (h > 0 ? '+' : h < 0 ? '−' : '') + Math.abs(h).toLocaleString('fr-FR') + ' h';
const JOUR_LONG = {dim: 'dimanche', lun: 'lundi', mar: 'mardi', mer: 'mercredi', jeu: 'jeudi', ven: 'vendredi', sam: 'samedi'};
/* « jusqu'à 10 h 51 », « jusqu'à demain 6 h 30 » */
function jusquaTxt(hhmm, joursPlus) { return `jusqu'à ${joursPlus >= 2 ? 'après-demain ' : joursPlus >= 1 ? 'demain ' : ''}${hFr(hhmm)}`; }
function vlFacteur(V, ajust) { const d = (Number(ajust) || 0) - (Number(V.ajustH) || 0); return V.totalVL > 0 ? Math.max(0, (V.totalVL + d * V.C) / V.totalVL) : 1; }
function tableauVL(V, ajust, o) {
  const T = V && V.tableau; o = o || {};
  if (!T) return '';
  if (T.erreur) return `<div class="mg-note w">Tableau de décision pas calculé : ${esc0(T.erreur)}</div>`;
  const large = estPC(), fac = vlFacteur(V, ajust), d = (Number(ajust) || 0) - (Number(V.ajustH) || 0), aj = Number(ajust) || 0;
  const heures = V.heuresAujourdhui * fac, kgVL = V.totalVL * fac;
  const hTxt = Math.round(heures) + ' h';
  const tete = large ? ['Aliment', 'Nutritionniste', 'Choix de Kevin', 'Réel 5 derniers jours', 'Prévu aujourd\'hui (' + hTxt + ' de ration)', 'Conseil d\'après les refus'] : ['Aliment', 'Vitalac', 'Kevin', '5 j', 'Auj. ' + hTxt];
  const ligne = l => `<div class="vt-a">${esc0(l.aliment)}</div><div class="d">${n1f(l.nutri)}</div><div class="d">${n1f(l.kevin)}</div><div class="d">${n1f(l.reel5)}</div><div class="d vt-auj">${n1f(l.auj * fac)}</div>`
    + (large ? `<div class="vt-c">${esc0(l.conseil || '')}</div>` : (l.conseil ? `<div class="vt-cs">${esc0(l.conseil)}</div>` : ''));
  const tot = T.totaux || {};
  return `<div class="vt-bloc"><div class="mg-pt">Tableau de décision <small>(kg MS par vache${large ? ' ; nutritionniste : ' + esc0(T.nutritionniste) : ''})</small></div>
    <div class="vt${large ? ' large' : ''}">${tete.map((h, i) => `<div class="vt-h${i && i < 5 ? ' d' : ''}">${esc0(h)}</div>`).join('')}
      ${T.lignes.map(ligne).join('')}
      <div class="vt-a vt-t">Total</div><div class="d vt-t">${n1f(tot.nutri)}</div><div class="d vt-t">${n1f(tot.kevin)}</div><div class="d vt-t">${n1f(tot.reel5)}</div><div class="d vt-t vt-auj">${n1f(tot.auj * fac)}</div>${large ? '<div></div>' : ''}</div>
    <div class="vt-heures"><div>Aujourd'hui : <b>${kg(kgVL)} kg</b> pour les VL${V.prepaJour ? ` + ${kg(V.prepaJour)} kg prépa` : ''} = <b>${n1f(heures)} h</b> de ration${aj ? ` <span class="etiq ${aj > 0 ? 'vert' : 'orange'}">${hSigne(aj)}</span>` : ''}</div>
      <div class="vt-pm" role="group" aria-label="Ajouter ou retirer des heures de ration aujourd'hui">
        <button class="mg-btn" data-ajh="-1" type="button">−1 h</button><button class="mg-btn" data-ajh="1" type="button">+1 h</button><button class="mg-btn" data-ajh="2" type="button">+2 h</button>${aj ? '<button class="mg-btn" data-ajh="0" type="button">Comme prévu</button>' : ''}</div>
      ${d && o.aide ? `<div class="mg-mut">${esc0(o.aide)}</div>` : ''}
      ${(Math.max(0, kgVL - (Number(V.dejaCharge) || 0)) + (Number(V.prepaJour) || 0)) / Math.max(1, (V.melangeuses || []).filter(m => !m.fait).length || 1) > (V.cap || reglages(CTX).cap) + 1 ? '<div class="mg-note w">Trop pour les mélangeuses prévues (' + kg(V.cap || reglages(CTX).cap) + ' kg au plus chacune) : il faudrait une mélangeuse de plus.</div>' : ''}</div>
    ${(T.conseils || []).length ? `<div class="vt-cg">${T.conseils.map(c => `<div>• ${esc0(c)}</div>`).join('')}</div>` : ''}</div>`;
}
function semaineVL(V) {
  const S = V && V.semaine; if (!S || !S.length) return '';
  const large = estPC();
  const tete = large ? ['Jour', 'Mélangeuses', 'Distribution', 'kg par mélangeuse', 'dont prépa', 'Encore à l\'auge'] : ['Jour', 'Mél.', 'Distrib.', 'kg', 'Reste'];
  const lignes = S.map(j => {
    const nb = j.nb, deja = j.deja || 0, kgTxt = (deja ? deja + ' faite' + (deja > 1 ? 's' : '') + (j.mels.length ? ' + ' : '') : '') + j.mels.map(x => kg(x)).join(' + ');
    const cls = j.aujourdhui ? ' vs-auj' : j.compte ? '' : ' vs-hors';
    return `<div class="vs-j${cls}">${esc0(large ? (JOUR_LONG[j.jour] || j.jour) : j.jour)} ${esc0(j.date.slice(8, 10))}${j.premix ? ' <small title="Plémy + prémix génisses">P</small>' : ''}</div>
      <div class="d${cls}">${'●'.repeat(nb)}</div><div class="d${cls}">${j.heure ? hFr(j.heure) + (j.heure2 && large ? ' et ' + hFr(j.heure2) : '') : '—'}</div>
      <div class="d${cls}">${kgTxt || '—'}</div>${large ? `<div class="d${cls}">${j.prepaKg ? kg(j.prepaKg) : ''}</div>` : ''}<div class="d${cls}">${j.resteH === null || j.resteH === undefined ? '' : n1f(j.resteH) + ' h'}</div>`;
  }).join('');
  return `<div class="vs-bloc"><div class="mg-pt">Planning des mélangeuses <small>(${V.nbSemaine} mélangeuse${V.nbSemaine > 1 ? 's' : ''} sur 7 jours, recalculé à chaque refus)</small></div>
    <div class="vs${large ? ' large' : ''}">${tete.map((h, i) => `<div class="vt-h${i ? ' d' : ''}">${esc0(h)}</div>`).join('')}${lignes}</div>
    <div class="mg-mut">« Reste » = ration encore à l'auge juste avant la distribution. P = jour de Plémy et du prémix génisses (une seule mélangeuse VL).</div></div>`;
}
/* prépa arrêtée ou à la ration de Maguelo : le serveur donne « mode » ; sans « mode » (part sur la mélangeuse des vaches, ou ancien serveur) : rien ne change */
const prepaArretTxt = pr => !pr || !pr.mode || pr.mode === 'vl' ? '' : pr.mode === 'maguelo' ? 'Prépa : ration de Maguelo, rien sur la mélangeuse des vaches' : 'Prépa arrêtée : rien sur la mélangeuse des vaches';
function carteVLSemaine(P, t) {
  const V = P.vl, ap = V.appetit || {}, st = V.stock || {}, pr = V.prepa || {}, h = V.heures || {};
  suivreAjust(V);
  const mels = (V.melangeuses || []).map(m => `<span>Mélangeuse ${m.num}${m.heure ? ' · distribution ' + hFr(m.heure) : ''}</span><b>${kg(m.total)} kg${m.prepaKg ? ' (dont ' + kg(m.prepaKg) + ' prépa)' : ''}${m.fait ? (m.source === 'feuille' ? ' ✓ ancienne feuille' : ' ✓') : ''}</b>`).join('');
  return `<div class="mg-carte mg-vl"><div class="mg-q">Ration VL d'aujourd'hui : ${kg(V.total)} kg${V.nb > 1 ? ' · ' + V.nb + ' mélangeuses' : ' · 1 mélangeuse'}</div>
    ${V.refus ? `<div class="mg-note ok">Refus notés par ${esc0(V.refus.prenom)} à ${hFr(V.refus.heure)}${V.refus.chauffe === 'oui' || V.refus.paille === 'oui' ? ' (refus jetés)' : ''} : il reste de la ration <b>${jusquaTxt(st.jusqua, st.joursPlus)}</b>. Planning recalculé.</div>`
      : `<div class="mg-note w"><b>Refus VL pas encore notés ce matin</b> : planning provisoire (${esc0(st.source || '')}). Ration à l'auge estimée ${jusquaTxt(st.jusqua, st.joursPlus)}.</div>`}
    <div class="mg-kv">${mels}</div>${prepaArretTxt(pr) ? `<div class="mg-mut" data-prepa-mode>${prepaArretTxt(pr)}</div>` : pr.mode === 'vl' && !pr.manque ? `<div class="mg-mut" data-prepa-mode>Prépa : ${pr.vaches} vache${pr.vaches > 1 ? 's' : ''} (${esc0(pr.source)}). Pas le bon nombre ? Change-le dans « Avant la mélangeuse ».</div>` : ''}
    ${blocDeuxieme(V)}
    ${tableauVL(V, E.ajust, {aide: 'Le changement part avec « Préparer la mélangeuse » ; le reste de la semaine se recalcule.'})}
    ${semaineVL(V)}
    ${(V.avertissements || []).map(a => `<div class="mg-note w">${esc0(a)}</div>`).join('')}
    <details class="mg-vlreg"><summary>Comment c'est calculé</summary><div class="mg-kv">
      <span>Vaches</span><b>${esc0(V.vaches)} (${esc0(V.vachesSource)})</b>
      <span>Les VL mangent</span><b>${n1f(ap.kgVacheJour)} kg brut/VL/j (${n1f(ap.pct)} % de la ration de base)</b>
      <span>Appétit</span><b>${esc0(ap.source || '')}</b>
      <span>Consommation avec ${n1v((V.marge || 0) * 100)} % de refus</span><b>${kg(V.C)} kg/h</b>
      <span>À l'auge maintenant</span><b>${kg(st.kg)} kg = ${n1f(st.heures)} h</b>
      <span>Prépa vêlage</span><b>${pr.manque ? esc0(pr.alerte || 'box 3 : nombre de vaches pas rempli, rien n\'est gardé') : pr.mode && pr.mode !== 'vl' && pr.note ? esc0(pr.note) : pr.vaches || pr.box ? `${pr.vaches} vaches (${esc0(pr.source)}) × ${n1f(pr.kgBrutVache)} kg brut × ${pr.jours} j = ${kg(pr.kg)} kg, prochaine part le ${dateFr(pr.prochaine)}` : 'nombre de vaches inconnu'}</b>
      <span>Ration de base</span><b>${n1v(V.baseTotal)} kg brut/VL (Ration_100)</b>
      </div>
      <div class="mg-mut">Le moins de mélangeuses possible sur 7 jours (au plus ${kg(V.cap)} kg chacune ; jusqu'à ${kg(V.capMax)} kg seulement après une erreur de chargement), puis le moins de vieille ration à l'auge. Lundi, mercredi, vendredi : une seule mélangeuse VL. Heures de distribution entre 9 h 30 et 11 h 30. 2e mélangeuse : à la suite le matin ou le soir (Kevin choisit).</div></details>
    <details class="mg-vlreg"><summary>Changer aujourd'hui : heure, nombre de mélangeuses${kevin(CTX) ? ', % forcé' : ''}</summary>
      <div class="mg-vlf">
        <label>1re mélangeuse : distribution vers<input type="time" data-vl="mel1" value="${esc0(h.mel1 || '')}"></label>
        <label>Nombre de mélangeuses aujourd'hui<select data-vl="nb"><option value="auto">Automatique (${esc0(V.nbAuto)})</option>${[1, 2, 3].map(n => `<option value="${n}"${V.nbChoisi && V.nb === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        ${kevin(CTX) ? `<label>Appétit forcé, % de la ration de base (vide = mesuré : ${n1f(ap.pct)} %)<input inputmode="decimal" data-vl="pctForce" value="${V.pctForce ? esc0(String(V.pctForce).replace('.', ',')) : ''}"></label>` : ''}
        <button class="mg-btn" id="mg-vlok">Recalculer</button>
      </div></details></div>`;
}
/* v0.6.1 : le planning prévoit une 2e mélangeuse aujourd'hui : à la suite le matin ou le soir, Kevin choisit */
function blocDeuxieme(V) {
  const d = V && V.deuxieme; if (!d || !d.faut || d.deja > 1) return '';
  const peut = peutChoisirMel2(CTX), h2 = minutesDe(d.heureChoisie);
  return `<div class="mg-note i mg-d2"><b>2e mélangeuse aujourd'hui</b> (≈ ${kg(d.kg)} kg${d.heure ? ', vers ' + hFr(d.heure) : ''})${d.quand ? ' : ' + quand2Txt(d.quand, h2) + ' (choix de Kevin).' : peut ? ' : à la suite, ou à l\'heure que tu choisis ?' : '. Kevin choisit : à la suite ou à une autre heure.'}
    ${peut ? choixMel2Html(d.quand, h2, d.deja) : ''}</div>`;
}
/* ±h : aperçu en direct sur la prochaine mélangeuse ; enregistré avec « Préparer la mélangeuse » */
function brancherAjust(c) {
  c.querySelectorAll('[data-ajh]').forEach(b => b.addEventListener('click', () => {
    const x = Number(b.dataset.ajh); E.ajust = x === 0 ? 0 : Math.max(-6, Math.min(12, (Number(E.ajust) || 0) + x)); dessiner();
  }));
}
/* facteur à appliquer à la prochaine mélangeuse VL (pas encore commencée) pour l'aperçu des ± heures */
function ajFac(t) {
  const P = E.plan, V = P && P.vl;
  if (!V || V.mode !== 'semaine' || t.calcul !== 'appli' || t.commande) return 1;   // v0.6.7 : les kilos préparés par Kevin ne bougent pas
  const prochaine = (P.tournees || []).find(x => x.calcul === 'appli' && !x.faitAilleurs && !(P.faits || {})[x.id]);
  if (!prochaine || prochaine.id !== t.id) return 1;
  const d = (Number(E.ajust) || 0) - (Number(V.ajustH) || 0); if (!d) return 1;
  const tot = t.lignes.reduce((a, l) => a + (l.cible || 0), 0), cap = Number(V.cap) || reglages(CTX).cap;
  const f = tot > 0 ? Math.max(0, (tot + d * V.C) / tot) : 1;
  return tot > 0 ? Math.min(f, Math.max(1, cap / tot)) : 1;   // v0.6.1 : jamais plus de 10 000 kg sur la mélangeuse
}
A.vlUI = {tableau: tableauVL, semaine: semaineVL, jusqua: jusquaTxt};

/* =====================================================================
   v0.6.1 (Kevin, 20/12/2026) – PAGE « AVANT LA MÉLANGEUSE » ET « MÉLANGEUSE DE 10 T »
   Après les refus, avant le chargement. Tout est déjà rempli (planning des mélangeuses), tout se change à la main
   (gros champs, pavé numérique, boutons − / +). Le TÉLÉPHONE recalcule tout de suite, sans attendre le serveur ;
   la base garde le choix (onglet VL_jour) et le planning de la semaine le reprend.
   Même modèle que Melangeuse.gs : C = appétit (kg brut/VL/h) × vaches × (1 + refus visés) ;
   à l'auge à la distribution = ration à l'auge (refus) − C × temps jusqu'à la distribution ;
   heures de ration = kg pour les VL ÷ C ; la ration tient jusqu'à = distribution + (à l'auge + kg VL) ÷ C.
   Ce qu'on a tapé en dernier (heures de ration OU jusqu'à quand) est gardé ; le reste suit.
   10 000 kg au plus par mélangeuse (réglage melangeuse.vl_max_kg) ; la part des prépas vêlage est sur la 1re.
   Mélangeuse de 10 t : part tout de suite (même chemin que « Préparer la mélangeuse ») ; l'appli dit s'il faut une
   2e mélangeuse ; si oui : « à la suite le matin » ou « le soir », Kevin choisit (gardé : VL_jour.mel2_quand).
   ===================================================================== */
function avantCalcul(e) {
  const n = x => { const v = Number(x); return isFinite(v) ? v : 0; };
  const v = Math.max(0, n(e.vaches)), marge = Math.max(0, n(e.margePct)) / 100, C = Math.max(0, n(e.cvH)) * v * (1 + marge);
  const cap = n(e.cap) > 0 ? n(e.cap) : 10000, hD = n(e.hD), tRef = n(e.tRef);
  const resteD = Math.max(0, n(e.stockKg) - C * Math.max(0, hD - tRef) / 60);
  /* box 3 compté par le serveur : ses kilos à lui (pas de vaches × kg × jours ici) */
  const prepaKg = !e.prepaAujourdhui ? 0 : e.prepaBox && e.prepaKg !== undefined ? Math.round(Math.max(0, n(e.prepaKg))) : Math.round(Math.max(0, n(e.prepaVaches)) * n(e.prepaKgVache) * Math.max(1, n(e.prepaJours) || 1));
  let K = e.cible === 'heures' ? Math.max(0, n(e.heures)) * C : Math.max(0, C * (n(e.jusqua) - hD) / 60 - resteD);
  K = Math.round(K);
  const H = C > 0 ? K / C : 0, fin = C > 0 ? hD + (resteD + K) / C * 60 : hD;
  const nb = Math.max(1, Math.min(3, Math.round(n(e.nb)) || 1)), total = K + prepaKg, mels = [];
  let r = total;
  for (let i = 0; i < nb; i++) { const q = Math.min(cap, r); mels.push(Math.round(q)); r -= q; }
  const manque = Math.max(0, Math.round(r)), charge = mels.reduce((a, x) => a + x, 0);
  const finReel = C > 0 ? hD + (resteD + Math.max(0, charge - prepaKg)) / C * 60 : hD;
  /* mélangeuse de 10 t : il faut une 2e mélangeuse si le besoin du jour (VL + prépa) dépasse une mélangeuse pleine */
  const dix = {faut: total > cap + 0.5, kg2: Math.max(0, Math.round(total - cap)), fin: C > 0 ? hD + (resteD + Math.max(0, cap - prepaKg)) / C * 60 : hD};
  /* 2e mélangeuse le soir : la 1re doit tenir jusque-là */
  const hSoir = e.hSoir === undefined || e.hSoir === null || e.hSoir === '' ? null : n(e.hSoir);
  const vide1 = C > 0 ? hD + (resteD + Math.max(0, mels[0] - prepaKg)) / C * 60 : hD;
  const trouSoir = nb >= 2 && e.quand === 'soir' && hSoir !== null && vide1 < hSoir - 1 ? {vers: vide1, heures: (hSoir - vide1) / 60} : null;
  return {C, resteD: Math.round(resteD), resteDH: C > 0 ? resteD / C : 0, K, H, fin, finReel, prepaKg, total, mels, nb, manque, cap, dix, trouSoir, faut2e: total > cap + 0.5};
}
/* « 9:30 », « 9h30 », « 930 », « 9 » → minutes ; null si incomplet ou faux */
function lireHeure(s) {
  const t = String(s ?? '').trim().replace(/\s/g, '');
  let m = /^(\d{1,2})[:hH]?(\d{2})$/.exec(t), h, mi;
  if (m) { h = Number(m[1]); mi = Number(m[2]); } else if ((m = /^(\d{1,2})[:hH]?$/.exec(t))) { h = Number(m[1]); mi = 0; } else return null;
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}
const hhmmMin = x => { const m = ((Math.round(x) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
/* minutes depuis aujourd'hui 0 h → « 10 h 30 », « demain 6 h 10 », « mardi 22/12 à 9 h » */
function quandTxt(min, dateAuj) {
  const j = Math.floor(Math.round(min) / 1440), h = hFr(hhmmMin(min));
  if (j <= 0) return h;
  if (j === 1) return 'demain ' + h;
  if (j === 2) return 'après-demain ' + h;
  const d = new Date((dateAuj || aujourdhui()) + 'T12:00:00'); d.setDate(d.getDate() + j);
  return JOURS[d.getDay()] + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' à ' + h;
}
function isoPlusMin(dateAuj, min) {
  const d = new Date((dateAuj || aujourdhui()) + 'T12:00:00'); d.setDate(d.getDate() + Math.floor(Math.round(min) / 1440));
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hhmmMin(min);
}
const tonnes = cap => (Number(cap) / 1000).toLocaleString('fr-FR', {maximumFractionDigits: 1}) + ' t';
const peutChoisirMel2 = ctx => kevin(ctx) || !!(((ctx && ctx.utilisateur) || {}).responsable);
/* v0.6.1 (Kevin, 20/12 à 21 h) : la 2e mélangeuse se fait « à la suite » ou « à l'heure que je choisis » (n'importe quand dans la
   journée) : plus d'heure fixe le soir. En interne, « soir » = « à l'heure choisie » (nom gardé) ; l'heure est à part (mel2Heure). */
const QUAND = {matin: 'à la suite', soir: 'à l\'heure choisie'};
const quand2Txt = (quand, hMin) => !quand ? '' : quand === 'soir' ? (hMin === null || hMin === undefined ? 'heure à choisir' : 'à ' + hFr(hhmmMin(hMin))) : QUAND.matin;
let MEL2_OUVERT = false;   // « À l'heure que je choisis » touché, heure pas encore donnée : le champ d'heure reste affiché
function choixMel2Html(quand, hMin, deja) {
  const h = quand !== 'soir' || hMin === null || hMin === undefined ? '' : hhmmMin(hMin), ouvert = quand === 'soir' || MEL2_OUVERT;
  return `<div class="mg-2"><button type="button" class="mg-btn" data-q2="matin" data-deja="${deja || 0}" aria-pressed="${quand === 'matin' && !MEL2_OUVERT}">À la suite</button>`
    + `<button type="button" class="mg-btn" data-q2="soir" data-deja="${deja || 0}" aria-pressed="${ouvert}">À l'heure que je choisis</button></div>`
    + (ouvert ? `<label class="mg-h2">Heure de la 2e mélangeuse<input type="time" data-h2 value="${h}"></label>` : '');
}
/* branche les 2 boutons et le champ d'heure d'une zone ; surChoix(quand, minutes | null) n'est appelé qu'avec un choix complet */
function brancherMel2(z, surChoix, redessiner) {
  z.querySelectorAll('[data-q2]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.q2 === 'matin') { MEL2_OUVERT = false; surChoix('matin', null); return; }
    MEL2_OUVERT = true;
    const i0 = z.querySelector('[data-h2]');
    if (i0 && minutesDe(i0.value) !== null) { surChoix('soir', minutesDe(i0.value)); return; }
    redessiner('soir');
  }));
  z.querySelectorAll('[data-h2]').forEach(i => i.addEventListener('change', () => { const m = minutesDe(i.value); if (m !== null) surChoix('soir', m); }));
}
/* la prochaine mélangeuse VL à faire (tournée du serveur) */
function prochaineVL(P) { return ((P && P.tournees) || []).find(x => x.calcul === 'appli' && !x.faitAilleurs && !((P.faits || {})[x.id])) || null; }
/* état de la page, tout rempli d'après le planning du serveur */
function avantInitial(P) {
  const V = P.vl || {}, s = reglages(CTX), st = V.stock || {}, pr = V.prepa || {}, ap = V.appetit || {}, d2 = V.deuxieme || {};
  const mels = V.melangeuses || [], deja = mels.filter(m => m.fait).length, restants = mels.filter(m => !m.fait);
  const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const hD = minutesDe(restants[0] && restants[0].heure) ?? minutesDe((V.heures || {}).mel1) ?? Math.ceil((nowMin + 20) / 5) * 5;
  const e = {date: V.date || aujourdhui(), deja, vaches: Number(V.vaches) || 0, vachesHorizon: V.vachesHorizon || V.vaches, vachesSource: V.vachesHorizonSource || V.vachesSource || '',
    cvH: Number(ap.kgVacheH) || (Number(ap.kgVacheJour) || 0) / 24, margePct: Math.round((Number(V.marge) || 0) * 1000) / 10,
    stockKg: Number(st.kg) || 0, tRef: minutesDe(V.heure) ?? nowMin, hD,
    prepaVaches: Number(pr.vaches) || 0, prepaKgVache: Number(pr.kgBrutVacheExact) || Number(pr.kgBrutVache) || 0, prepaJours: Number(pr.jours) || 2,
    prepaBox: pr.box || 0, prepaManque: !!pr.manque, prepaKg: pr.kg === undefined ? undefined : Number(pr.kg) || 0, prepaAlerte: pr.alerte || '', prepaNote: pr.mode && pr.mode !== 'vl' ? pr.note || '' : '', prepaAujourdhui: (Number(V.prepaJour) || 0) > 0, prepaProchaine: pr.prochaine || '',
    nb: Math.max(1, Math.min(2, restants.length || 1)), cap: Number(V.cap) || s.cap, capMax: Number(V.capMax) || s.capMax,
    hSoir: minutesDe(d2.heureChoisie), hMin: minutesDe(V.heureMin || s.heureMin), quand: d2.quand || '', cible: 'heures', heures: 0, jusqua: 0};
  const kVL = Math.max(0, (Number(V.resteACharger) || 0) - (Number(V.prepaJour) || 0)), r0 = avantCalcul(Object.assign({}, e, {heures: 0}));
  e.heures = r0.C > 0 ? kVL / r0.C : 0;
  const r = avantCalcul(e);
  e.jusqua = Math.round(r.fin); e.heures = Math.round(r.H * 10) / 10; e.cible = 'jusqua';
  e.ref = {vaches: e.vaches, margePct: e.margePct, prepaVaches: e.prepaVaches, nb: e.nb, hD: e.hD, K: r.K, quand: e.quand, hSoir: e.hSoir};
  return e;
}
/* la page a-t-elle été changée à la main ? (sinon rien n'est envoyé : le planning reste automatique) */
function avantChange(e) {
  const R = e && e.ref; if (!R) return false;
  const r = avantCalcul(e);
  return e.vaches !== R.vaches || e.margePct !== R.margePct || e.prepaVaches !== R.prepaVaches || e.nb !== R.nb || e.hD !== R.hD || Math.abs(r.K - R.K) > 5 || (e.quand || '') !== (R.quand || '') || (e.quand === 'soir' && (e.hSoir ?? null) !== (R.hSoir ?? null));
}
function valeursAvant(e) {
  const r = avantCalcul(e), o = {avant: 1, vaches: e.vaches, margePct: e.margePct, ...(e.prepaBox ? {} : {prepaVaches: e.prepaVaches}), heures: Math.round(r.H * 100) / 100,
    jusqua: isoPlusMin(e.date, r.fin), nb: Math.min(3, e.deja + e.nb)};
  o[e.deja ? 'mel2' : 'mel1'] = hhmmMin(e.hD);
  if (e.nb >= 2 && peutChoisirMel2(CTX)) {
    if (e.quand === 'matin') o.mel2Quand = 'matin';
    else if (e.quand === 'soir' && e.hSoir !== null && e.hSoir !== undefined) { o.mel2Quand = 'soir'; o.mel2Heure = hhmmMin(e.hSoir); }   // sans heure : rien n'est envoyé
  }
  return o;
}
/* la part de la prépa d'une mélangeuse fabriquée par le téléphone : paille, ZeoBooster et box au prorata kilos gardés / besoin
   (même règle que le serveur, mel_autrePrepa_). Serveur d'avant (pas de parBox) : comme avant, sans guidage. */
function autrePrepa(pr, p) {
  const a = {code: 'PREPA', nom: 'Prépa vêlage', kg: Math.round(p), vaches: pr.vaches || 0, jours: pr.jours || 2};
  if (!Array.isArray(pr.parBox) || !pr.parBox.length) return a;
  const besoin = Number(pr.kg) || 0, autre = besoin > 0 && Math.abs(a.kg - besoin) > 1, f = autre ? Math.min(1, a.kg / besoin) : 1;
  const part = v => Math.round((Number(v) || 0) * f * 10) / 10, m = Number(String(CTX && CTX.reglage ? CTX.reglage('melangeuse.prepa_melange_min', 3) : 3).replace(',', '.'));
  Object.assign(a, {nom: 'les box 2 et 3', paille: part(pr.paille), zeo: part(pr.zeo), melangeMin: m >= 0 ? m : 3});
  const tout = pr.parBox.reduce((x, b) => x + (Number(b.kg) || 0), 0), voulu = autre ? Math.round(a.kg + a.paille + a.zeo) : tout;
  const dernier = pr.parBox.reduce((d, b, i) => Number(b.kg) > 0 ? i : d, pr.parBox.length - 1);
  let reste = voulu;
  a.parBox = pr.parBox.map((b, i) => {
    const k = !autre ? Number(b.kg) || 0 : i === dernier ? reste : Math.round((Number(b.kg) || 0) * voulu / (tout || 1));
    if (i !== dernier) reste -= k;
    return {box: b.box, vaches: b.vaches, kg: k};
  });
  return a;
}
/* les phrases d'après les vaches, avec les kilos de paille et de ZeoBooster de cette mélangeuse */
function etapesPrepa(pr, a) {
  const l = (pr.etapes || []).slice(), fr = v => String(v).replace('.', ',');
  if (a.parBox && l.length && (a.paille !== pr.paille || a.zeo !== pr.zeo)) l[0] = 'Ajouter ' + fr(a.paille) + ' kg de paille' + (a.zeo > 0 ? ' et ' + fr(a.zeo) + ' kg de ZeoBooster' : ' (pas de ZeoBooster)');
  return ['Garder ' + a.kg + ' kg pour ' + (a.parBox ? 'les box 2 et 3' : 'la prépa vêlage'), 'Distribuer le reste aux VL'].concat(l);
}
/* tournée VL de N kg (prépa comprise) : aliments dans les proportions de la mélangeuse prévue, dans le même ordre */
function tourneeVL(P, t, totalKg, prepaKg, titre) {
  const V = P.vl || {}, s = reglages(CTX), cap = Number(V.cap) || s.cap, capMax = Number(V.capMax) || s.capMax;
  const arr = x => x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;
  const tot = t && t.lignes ? t.lignes.reduce((a, l) => a + (l.cible || 0), 0) : 0;
  let lignes;
  if (tot > 0) lignes = t.lignes.map(l => Object.assign({}, l, {cible: arr(l.cible * totalKg / tot)}));
  else {
    const base = (V.base || []).filter(b => b.kgBrut > 0), bt = base.reduce((a, b) => a + b.kgBrut, 0), ordre = (V.ordre || []).map(x => x.cle);
    lignes = base.map(b => ({code: b.code || '', aliment: b.aliment, cible: bt > 0 ? arr(totalKg * b.kgBrut / bt) : 0, ms: b.ms || '', cle: b.cle}))
      .sort((a, b) => (ordre.indexOf(a.cle) < 0 ? 99 : ordre.indexOf(a.cle)) - (ordre.indexOf(b.cle) < 0 ? 99 : ordre.indexOf(b.cle)));
  }
  lignes = lignes.filter(l => l.cible > 0.5);
  /* les arrondis ne font jamais passer la mélangeuse au-dessus des kg voulus (10 000 kg au plus) */
  const exces = Math.round((lignes.reduce((a, l) => a + l.cible, 0) - totalKg) * 10) / 10;
  if (exces > 0 && lignes.length) { const g = lignes.reduce((a, l) => l.cible > a.cible ? l : a, lignes[0]); g.cible = Math.round((g.cible - exces) * 10) / 10; }
  const total = lignes.reduce((a, l) => a + l.cible, 0), p = prepaKg > 0 ? Math.min(prepaKg, total) : 0, pr = V.prepa || {}, v = Number(V.vaches) || (t && t.animaux) || 0;
  const autre = p ? autrePrepa(pr, p) : null, id = t ? t.id : 'VL', x = Object.assign({}, t || {id, court: 'VL', lots: ['VL_BREHAND'], jours: 1, calcul: 'appli'}, {
    titre: 'Vaches laitières' + (titre ? ' · ' + titre : (t && t.titre && t.titre.indexOf('·') > 0 ? ' ·' + t.titre.split('·').slice(1).join('·') : '')),
    lignes, animaux: v, plafond: cap, plafondMax: capMax, faitAilleurs: null, calcul: 'appli',
    lots: p ? ['VL_BREHAND', 'PREPA'] : ['VL_BREHAND'], joursLots: p ? {PREPA: pr.jours || 2} : {},
    repartition: p && total > 0 ? {VL_BREHAND: Math.round((total - p) / total * 10000) / 10000, PREPA: Math.round(p / total * 10000) / 10000} : {VL_BREHAND: 1},
    animauxLots: p ? {VL_BREHAND: v, PREPA: pr.vaches || 0} : {VL_BREHAND: v},
    autreLot: autre,
    etapesFin: autre ? etapesPrepa(pr, autre) : ['Distribuer aux VL'].concat(pr.note && !((V.prepaJour || 0) > 0) ? [pr.note] : [])});
  return x;
}

/* --- la page --- */
const CHAMPS_AV = {
  vaches: {lab: 'Vaches à la traite', mode: 'numeric', pas: 1},
  hD: {lab: 'Distribution vers', mode: 'numeric', pas: 15, heure: true},
  heures: {lab: 'Heures de ration', mode: 'decimal', pas: 1},
  fin: {lab: 'La ration tiendra jusqu\'à', mode: 'numeric', pas: 30, heure: true},
  marge: {lab: 'Refus visés (%)', mode: 'decimal', pas: 0.5},
  prepa: {lab: 'Prépa vêlage (nombre de vaches)', mode: 'numeric', pas: 1}
};
function champAv(k, aide) {
  const c = CHAMPS_AV[k];
  return `<div class="av-l" data-champ="${k}"><label class="av-lab" for="av-${k}">${esc0(c.lab)}${aide ? ` <small>${aide}</small>` : ''}</label>
    <div class="av-pm"><button class="av-b" type="button" data-pas="${k}" data-sens="-1" aria-label="${esc0(c.lab)} : moins">−</button>
    <input id="av-${k}" class="mg-champ av-in" inputmode="${c.mode}" autocomplete="off" enterkeyhint="done">
    <button class="av-b" type="button" data-pas="${k}" data-sens="1" aria-label="${esc0(c.lab)} : plus">+</button></div></div>`;
}
function dessinerAvant(c) {
  const P = E.plan, V = P.vl;
  const tete = `<div class="mg-tete"><div class="mg-mut">Après les refus, avant le chargement · ${esc0(prenom())}</div><h2>Avant la mélangeuse</h2></div>`;
  if (!V || V.erreur || V.mode !== 'semaine') { c.innerHTML = tete + `<div class="mg-note">${V && V.erreur ? 'Ration VL pas calculée : ' + esc0(V.erreur) : 'Cette page sert quand l\'appli fait le planning des mélangeuses VL.'}</div>`; return; }
  /* nouveau calcul du serveur (rechargement) : les chiffres tapés à la main restent ; seules les données de base suivent */
  if (!E.av || E.av.date !== V.date) { E.av = avantInitial(P); E.avV = V; }
  else if (E.avV !== V) {
    const n0 = avantInitial(P);
    if (!E.av.touche) E.av = n0;
    else ['stockKg', 'tRef', 'cvH', 'prepaKg', 'prepaAlerte', 'prepaNote', 'prepaKgVache', 'prepaJours', 'prepaAujourdhui', 'prepaProchaine', 'cap', 'capMax', 'hSoir', 'hMin', 'deja', 'vachesHorizon', 'vachesSource', 'ref'].concat(n0.prepaBox ? ['prepaBox', 'prepaManque', 'prepaVaches'] : []).forEach(k => { E.av[k] = n0[k]; });   // v0.6.8 : box 3 compté : son nombre passe avant celui de la page
    E.avV = V;
  }
  const e = E.av, st = V.stock || {}, d2 = V.deuxieme || {}, enCours = E.ch && !E.ch.fini;
  const refus = V.refus ? `<div class="mg-note ok">Refus notés par ${esc0(V.refus.prenom)} à ${hFr(V.refus.heure)} : il reste de la ration <b>${jusquaTxt(st.jusqua, st.joursPlus)}</b>.</div>`
    : `<div class="mg-note w"><b>Refus VL pas encore notés ce matin</b> : chiffres provisoires.</div>`;
  const faites = (V.melangeuses || []).filter(m => m.fait);
  c.innerHTML = tete + refus
    + (enCours ? `<div class="mg-note w"><b>Un chargement est en cours (${esc0(E.ch.tournee)}).</b> Finis-le d'abord ; ces chiffres sont pour la suite.</div>` : '')
    + (faites.length ? `<div class="mg-note i">${faites.length} mélangeuse${faites.length > 1 ? 's' : ''} déjà faite${faites.length > 1 ? 's' : ''} aujourd'hui (${faites.map(m => kg(m.total) + ' kg').join(' + ')}). Les chiffres ci-dessous sont pour la suite.</div>` : '')
    + `<div class="av">
      ${champAv('vaches', '<span id="av-vh"></span>')}
      ${champAv('hD', 'heure estimée')}
      <div class="av-l"><div class="av-lab">Mélangeuses ${faites.length ? 'encore à faire ' : ''}aujourd'hui</div>
        <div class="mg-2 av-nb">${[1, 2].map(x => `<button type="button" class="mg-choix" data-nb="${x}">${x}</button>`).join('')}</div></div>
      ${champAv('heures', 'pour les VL, sans la prépa')}
      <div class="av-l"><div class="av-lab">La ration tiendra jusqu'à</div>
        <div class="mg-3 av-jour">${['Aujourd\'hui', 'Demain', 'Après-demain'].map((x, i) => `<button type="button" class="mg-choix" data-jour="${i}">${x}</button>`).join('')}</div>
        <div class="av-pm"><button class="av-b" type="button" data-pas="fin" data-sens="-1" aria-label="Jusqu'à : moins">−</button>
          <input id="av-fin" class="mg-champ av-in" inputmode="numeric" autocomplete="off" enterkeyhint="done" aria-label="La ration tiendra jusqu'à (heure)">
          <button class="av-b" type="button" data-pas="fin" data-sens="1" aria-label="Jusqu'à : plus">+</button></div></div>
      ${champAv('marge', '')}
      ${(V.prepa || {}).mode ? `<div class="mg-mut" data-prepa-mode>${prepaArretTxt(V.prepa) || `Prépa vêlage (box 2 et 3) : ${V.prepa.manque ? esc0(V.prepa.alerte) : `${V.prepa.vaches} vache${V.prepa.vaches > 1 ? 's' : ''} <small id="av-ph"></small>`}`}</div>${V.prepa.mode === 'vl' && A.prepaBox ? '<div data-prepabox></div>' : ''}` : champAv('prepa', '<span id="av-ph"></span>')}
    </div>
    <div class="av-res" id="av-res" aria-live="polite"></div>
    ${msAlerteHtml((E.plan || {}).ms_alerte, kevin(CTX), true)}
    <button class="mg-grand" id="av-go" type="button">Préparer la mélangeuse</button>
    <button class="mg-grand noir" id="av-10t" type="button">Mélangeuse de ${tonnes(e.cap)}</button>
    <button class="mg-lien2" id="av-auto" type="button">Remettre le calcul de l'appli</button>
    <div id="mg-msg"></div>`;
  avantMaj(c);
  const zp = c.querySelector('[data-prepabox]');   // box 3 en prépa : vaches de chaque box, vues quand et par qui, à corriger là
  if (zp) try { A.prepaBox.rendre(zp, CTX, P, true); } catch (x) { console.error('prépa :', x); zp.innerHTML = '<div class="mg-note w">Les vaches des box ne s\'affichent pas ici : préviens Kevin.</div>'; }
  const lire = (k, x) => {
    if (CHAMPS_AV[k].heure) return lireHeure(x);
    const v = nombre(x); return v === null || v < 0 ? null : v;
  };
  const poser = (k, v) => {
    if (k === 'vaches') { if (v >= 1 && v <= 2000) e.vaches = Math.round(v); else return false; }
    else if (k === 'hD') e.hD = v;
    else if (k === 'heures') { if (v > 96) return false; e.heures = v; e.cible = 'heures'; }
    else if (k === 'fin') { e.jusqua = Math.floor(e.jusqua / 1440) * 1440 + v; e.cible = 'jusqua'; }
    else if (k === 'marge') { if (v > 20) return false; e.margePct = Math.round(v * 10) / 10; }
    else if (k === 'prepa') { if (v > 200) return false; e.prepaVaches = Math.round(v); }
    return true;
  };
  c.querySelectorAll('.av-in').forEach(inp => {
    const k = inp.id.slice(3);
    inp.addEventListener('input', () => { e.touche = true; const v = lire(k, inp.value); inp.classList.toggle('ko', v === null && inp.value.trim() !== ''); if (v !== null && poser(k, v)) avantMaj(c, inp.id); });
    inp.addEventListener('change', () => avantMaj(c));
    inp.addEventListener('focus', () => { try { inp.select(); } catch (x) {} });
  });
  c.querySelectorAll('[data-pas]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.pas, sens = Number(b.dataset.sens), pas = CHAMPS_AV[k].pas * sens; e.touche = true;
    if (k === 'vaches') e.vaches = Math.max(1, e.vaches + pas);
    else if (k === 'hD') e.hD = Math.max(0, Math.min(1439, e.hD + pas));
    else if (k === 'heures') { e.heures = Math.max(0, Math.round((avantCalcul(e).H + pas) * 10) / 10); e.cible = 'heures'; }
    else if (k === 'fin') { e.jusqua = Math.max(0, Math.round(avantCalcul(e).fin / 15) * 15 + pas); e.cible = 'jusqua'; }
    else if (k === 'marge') e.margePct = Math.max(0, Math.min(20, Math.round((e.margePct + pas) * 10) / 10));
    else if (k === 'prepa') e.prepaVaches = Math.max(0, e.prepaVaches + pas);
    avantMaj(c);
  }));
  c.querySelectorAll('[data-nb]').forEach(b => b.addEventListener('click', () => { e.touche = true; e.nb = Number(b.dataset.nb); if (e.nb < 2) e.quand = ''; avantMaj(c); }));
  c.querySelectorAll('[data-jour]').forEach(b => b.addEventListener('click', () => { e.touche = true; const r = avantCalcul(e); e.jusqua = Number(b.dataset.jour) * 1440 + (((Math.round(r.fin) % 1440) + 1440) % 1440); e.cible = 'jusqua'; avantMaj(c); }));
  c.querySelector('#av-go').addEventListener('click', () => avantPreparer());
  c.querySelector('#av-10t').addEventListener('click', () => lancerDix(true));
  c.querySelector('#av-auto').addEventListener('click', async ev => {
    ev.target.disabled = true;
    try { const np = await api('vljour', {_ecriture: true, vaches: 'auto', margePct: 'auto', prepaVaches: 'auto', heures: 'auto', jusqua: 'auto', nb: 'auto', mel1: 'auto', mel2: 'auto', dixT: 'auto', ...(peutChoisirMel2(CTX) ? {mel2Quand: 'auto'} : {})});   // mel2Quand « auto » efface aussi l'heure choisie
      if (np && np.tournees) poserPlan(np); E.av = null; dessiner(); msg('Calcul de l\'appli remis.', 'ok'); }
    catch (x) { ev.target.disabled = false; msg(x.message); }
  });
}
/* recalcul immédiat : les champs (sauf celui qu'on tape) et le résultat */
function avantMaj(c, sauf) {
  const e = E.av; if (!e || !c.querySelector('#av-res')) return;
  const r = avantCalcul(e);
  if (e.cible === 'heures') e.jusqua = Math.round(r.fin); else e.heures = Math.round(r.H * 10) / 10;
  const val = {vaches: String(e.vaches), hD: hhmmMin(e.hD), heures: (Math.round(r.H * 10) / 10).toLocaleString('fr-FR'), fin: hhmmMin(r.fin),
    marge: e.margePct.toLocaleString('fr-FR'), prepa: String(e.prepaVaches)};
  Object.keys(val).forEach(k => { const i = c.querySelector('#av-' + k); if (i && i.id !== sauf) { i.value = val[k]; i.classList.remove('ko'); } });
  const jour = Math.max(0, Math.min(2, Math.floor(Math.round(r.fin) / 1440)));
  c.querySelectorAll('[data-jour]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.jour) === jour));
  c.querySelectorAll('[data-nb]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.nb) === e.nb));
  const vh = c.querySelector('#av-vh'); if (vh) vh.textContent = e.vachesHorizon && e.vachesHorizon !== e.vaches ? `${e.vachesSource || 'Horizon'} : ${e.vachesHorizon}` : (e.vachesSource || 'Horizon');
  const ph = c.querySelector('#av-ph'); if (ph) ph.textContent = e.prepaAujourdhui ? `= ${kg(r.prepaKg)} kg gardés sur la 1re mélangeuse (${e.prepaJours} jours)` : `pas de part prépa aujourd'hui${e.prepaProchaine ? ' (prochaine le ' + dateFr(e.prepaProchaine) + ')' : ''}`;
  const peut = peutChoisirMel2(CTX);
  const lignesMel = r.mels.map((m, i) => `<span>Mélangeuse ${e.deja + i + 1}${i === 0 ? ' · ' + hFr(hhmmMin(e.hD)) : e.quand ? ' · ' + quand2Txt(e.quand, e.hSoir) : ''}${i === 0 && r.prepaKg ? ' <small>(dont ' + kg(r.prepaKg) + ' prépa)</small>' : ''}</span><b>${kg(m)} kg</b>`).join('');
  const notes = [];
  if (r.manque > 0) notes.push(`<div class="mg-note b"><b>Trop pour ${r.nb} mélangeuse${r.nb > 1 ? 's' : ''}</b> (${kg(r.cap)} kg au plus chacune) : il manque ${kg(r.manque)} kg. La ration tiendrait seulement jusqu'à ${quandTxt(r.finReel, e.date)}.${r.nb < 2 ? ' Il faut une 2e mélangeuse.' : ''}</div>`);
  if (r.nb >= 2 && !r.faut2e) notes.push(`<div class="mg-note i">Tout tient dans 1 mélangeuse (${kg(r.cap)} kg au plus).</div>`);
  if ((r.faut2e || r.nb >= 2) && e.deja === 0) {
    notes.push(`<div class="mg-note i mg-d2"><b>2e mélangeuse${e.quand ? ' : ' + quand2Txt(e.quand, e.hSoir) : ''}</b>${peut ? '' : ' · Kevin choisit : à la suite ou à une autre heure.'}
      ${peut ? choixMel2Html(e.quand, e.hSoir, e.deja) : ''}</div>`);
  }
  if (r.trouSoir) notes.push(`<div class="mg-note w">La 1re mélangeuse ne tient pas jusqu'à ${hFr(hhmmMin(e.hSoir))} : auge vide vers ${quandTxt(r.trouSoir.vers, e.date)}.</div>`);
  if (e.hMin !== null && e.hMin !== undefined && e.hD < e.hMin) notes.push(`<div class="mg-note w">Distribution avant ${hFr(hhmmMin(e.hMin))} : plus tôt que la 1re distribution permise.</div>`);
  if (e.cible === 'jusqua' && r.K === 0 && r.resteD > 0) notes.push(`<div class="mg-note i">La ration à l'auge suffit déjà jusque-là.</div>`);
  c.querySelector('#av-res').innerHTML = `<div class="av-tot"><span>À charger</span><b>${kg(r.mels.reduce((a, x) => a + x, 0))} kg</b></div>
    <div class="mg-mut">${kg(r.K)} kg pour les VL${r.prepaKg ? ' + ' + kg(r.prepaKg) + ' kg pour la prépa vêlage' : ''} · ${kg(r.C)} kg/h (${n1v(e.margePct)} % de refus visés)</div>
    <div class="mg-kv">${lignesMel}<span>Encore à l'auge à ${hFr(hhmmMin(e.hD))}</span><b>${heuresTxtAv(r.resteDH)} (≈ ${kg(r.resteD)} kg)</b>
      <span>La ration tiendra jusqu'à</span><b>${quandTxt(r.manque > 0 ? r.finReel : r.fin, e.date)}</b></div>${notes.join('')}`;
  /* 2e mélangeuse : « à la suite » ou « à l'heure que je choisis » (le champ d'heure reste ouvert tant que l'heure n'est pas donnée) */
  const z2 = c.querySelector('#av-res .mg-d2');
  if (z2 && peut) brancherMel2(z2, (q, m) => { e.touche = true; e.quand = q; e.hSoir = q === 'soir' ? m : null; e.nb = Math.max(2, e.nb); avantMaj(c); },
    () => { e.touche = true; e.quand = 'soir'; e.nb = Math.max(2, e.nb); avantMaj(c); const i = c.querySelector('#av-res [data-h2]'); if (i) i.focus(); });
  const go = c.querySelector('#av-go');
  if (go) { go.textContent = 'Préparer la mélangeuse · ' + kg(r.mels[0]) + ' kg'; go.disabled = !(r.mels[0] >= 1) || !!(E.ch && !E.ch.fini); }
  const dixB = c.querySelector('#av-10t'); if (dixB) dixB.disabled = !!(E.ch && !E.ch.fini);
}
const heuresTxtAv = h => { const m = Math.round(h * 60 / 5) * 5; return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : ''); };
/* « Préparer la mélangeuse » depuis la page : la 1re mélangeuse part tout de suite, la base garde les réglages */
async function avantPreparer() {
  const P = E.plan, e = E.av; if (!P || !e) return;
  if (E.ch && !E.ch.fini) { msg('Finis d\'abord le chargement en cours (' + E.ch.tournee + ').', 'w'); return; }
  const reste = pasEnregistre(true); if (reste) { msg(reste, 'w'); return; }
  const r = avantCalcul(e), t = prochaineVL(P), change = avantChange(e);
  if (t && retenue(t, avantPreparer)) return;
  const tt = !change && t ? t : tourneeVL(P, t, r.mels[0], r.prepaKg, null);
  E.tournee = tt.id;
  demarrer(tt, 1, change ? 'page « Avant la mélangeuse »' : 'calculée par l\'appli');
  if (!change) return;
  try { const np = await api('vljour', Object.assign({_ecriture: true}, valeursAvant(e))); if (np && np.tournees) poserPlan(np); }
  catch (x) { msg('Réglages pas enregistrés : ' + x.message + ' (la mélangeuse part quand même).', 'w'); }
}
/* « Mélangeuse de 10 t » : tout de suite 10 000 kg (même chemin que « Préparer la mélangeuse ») ; puis : faut-il une 2e mélangeuse ? */
async function lancerDix(depuisAvant) {
  const P = E.plan, V = P && P.vl; if (!V || V.mode !== 'semaine') return;
  if (E.ch && !E.ch.fini) { msg('Finis d\'abord le chargement en cours (' + E.ch.tournee + ').', 'w'); return; }
  const reste = pasEnregistre(true); if (reste) { msg(reste, 'w'); return; }
  const e = depuisAvant && E.av && E.av.date === V.date ? E.av : avantInitial(P), r = avantCalcul(e), t = prochaineVL(P);
  if (t && retenue(t, () => lancerDix(depuisAvant))) return;
  if (!confirm(`Lancer une mélangeuse de ${kg(e.cap)} kg ?`)) return;   // v0.6.3 : rien ne part (ni ne change) avant ce oui
  const tt = tourneeVL(P, t, e.cap, r.prepaKg, 'mélangeuse de ' + tonnes(e.cap));
  const dix = {num: e.deja + 1, faut: e.deja === 0 && r.dix.faut, kg2: r.dix.kg2, fin: r.dix.fin, quand: e.quand || '', date: e.date, hSoir: e.hSoir, avant: reglagesServeur(V), t: tonnes(e.cap)};
  E.tournee = tt.id;
  demarrer(tt, 1, 'mélangeuse de ' + tonnes(e.cap));
  E.ch.dix = dix; store.ecrire(E.ch); dessiner();
  const envoi = Object.assign({_ecriture: true, dixT: dix.num}, depuisAvant && avantChange(e) ? valeursAvant(e) : {});
  dix.change = Object.keys(envoi); store.ecrire(E.ch); E.planAvant10 = E.brut;
  try {
    const np = await (E.dixEnvoi = api('vljour', envoi));
    if (np && np.vl && !np.vl.erreur && np.tournees) {
      poserPlan(np); const d2 = np.vl.deuxieme;
      if (d2 && E.ch && E.ch.dix === dix && dix.num === 1) { dix.faut = !!d2.faut; dix.kg2 = d2.kg || 0; dix.heure2 = d2.heure || ''; dix.serveur = true; if (d2.quand) { dix.quand = d2.quand; dix.hSoir = minutesDe(d2.heureChoisie); } store.ecrire(E.ch); }
      dessiner();
    }
  } catch (x) { msg('Pas envoyé : ' + x.message + ' (la mélangeuse part quand même).', 'w'); }
}
/* v0.6.3 : « Annuler la 10 t », tant que rien n'est pesé. Le serveur sait déjà le faire (melangeuse.vljour, « auto » = choix effacé) :
   on lui redonne les réglages du jour d'avant, seulement ceux que la 10 t a changés. */
function reglagesServeur(V) {
  const a = Object.assign({}, V.params, V.avant), d2 = V.deuxieme || {}, v = x => x === undefined || x === null || x === '' ? 'auto' : x;
  const o = {vaches: v(a.vaches), margePct: v(a.margePct), prepaVaches: v(a.prepaVaches), heures: v(a.heures), jusqua: v(a.jusqua), nb: v(a.nb), mel1: v(a.heure || a.mel1), mel2: v(a.heure2 || a.mel2),
    ajustH: Number(V.ajustH) || 'auto', dixT: Number(a.dixNum) || 'auto', mel2Quand: v(d2.quand)};
  if (d2.quand === 'soir') o.mel2Heure = d2.heureChoisie;
  return o;
}
function retourAvant10(a, change) {
  const o = {};
  change.forEach(k => { if (a[k] !== undefined) o[k] = a[k]; });
  if (o.heures !== undefined) o.ajustH = a.ajustH;                     // les heures de la page effacent les « ± heures » (et l'inverse)
  if (o.mel2Quand === 'soir') o.mel2Heure = a.mel2Heure;
  return o;
}
const dixAnnulable = ch => !!(ch && ch.dix && ch.dix.avant && !ch.fini && !ch.seq && !(ch.lignes || []).some(Boolean) && !(ch.sais && ch.sais.ph));
const annulerDixHtml = ch => dixAnnulable(ch) ? '<button class="mg-btn" id="mg-annuler10" type="button">Annuler la ' + esc0(ch.dix.t) + '</button>' : '';
async function annulerDix() {
  const ch = E.ch; if (E.enEnvoi) return;
  if (!dixAnnulable(ch)) { dessiner(); msg('Une photo ou une pesée est déjà prise : la mélangeuse continue.', 'w'); return; }
  E.enEnvoi = true; if (E.zone) E.zone.inert = true;                   // pas de pesée pendant qu'on annule
  EL.querySelectorAll('#mg-annuler10').forEach(b => { b.disabled = true; b.textContent = 'J\'annule…'; });
  const envoi = Object.assign({_ecriture: true}, retourAvant10(ch.dix.avant, ch.dix.change || ['dixT']));
  let garde;
  try {
    try { await E.dixEnvoi; } catch (x) {}                             // l'annulation part toujours après le lancement
    garde = adopter(await api('vljour', envoi));
  } catch (x) { E.enEnvoi = false; dessiner(); msg('Pas annulé : ' + x.message, 'w'); return; }
  E.enEnvoi = false;
  if (garde && E.planAvant10) poserPlan(E.planAvant10);                  // sans réseau : le plan connu avant le lancement
  E.ch = null; store.ecrire(null); E.tournee = null; E.dixEnvoi = null; E.planAvant10 = null; dessiner(); window.scrollTo(0, 0);
  msg(garde ? 'Mélangeuse de ' + ch.dix.t + ' annulée sur ce téléphone. ' + GARDE_TXT : 'Mélangeuse de ' + ch.dix.t + ' annulée : le plan d\'avant est revenu.', garde ? 'w' : 'ok');
}
/* 2e mélangeuse : « à la suite » ou « à l'heure que je choisis » (heureMin, en minutes) ; Kevin choisit (gardé dans la base, repris par le planning) */
async function choisirMel2(quand, deja, heureMin) {
  if (!peutChoisirMel2(CTX)) { msg('C\'est Kevin qui choisit.', 'w'); return; }
  const h = quand === 'soir' && heureMin !== null && heureMin !== undefined ? heureMin : null;
  if (quand === 'soir' && h === null) { MEL2_OUVERT = true; dessiner(); return; }   // l'heure d'abord : rien n'est envoyé sans elle
  MEL2_OUVERT = false;
  if (E.ch && E.ch.dix) { E.ch.dix.quand = quand; E.ch.dix.hSoir = h; E.ch.dix.change = [...new Set((E.ch.dix.change || []).concat('mel2Quand', 'nb'))]; store.ecrire(E.ch); }
  if (E.av) { E.av.quand = quand; E.av.hSoir = h; E.av.nb = Math.max(2, E.av.nb); }
  dessiner();
  try { const np = await api('vljour', {_ecriture: true, mel2Quand: quand, ...(h !== null ? {mel2Heure: hhmmMin(h)} : {}), nb: Math.max(2, Number(deja) || 0)}); if (np && np.tournees) { poserPlan(np); if (!(E.ch && !E.ch.fini)) dessiner(); } }   // la 2e mélangeuse du jour : 2 en tout
  catch (x) { msg('Choix pas enregistré : ' + x.message, 'w'); }
}
/* bloc « 2e mélangeuse » : après une mélangeuse de 10 t (chargement en cours ou fini) */
function blocDix(dix) {
  if (!dix || dix.num !== 1) return '';
  const peut = peutChoisirMel2(CTX);
  if (!dix.faut) return `<div class="mg-note i mg-d2"><b>Mélangeuse de 10 t</b> : la ration tiendra jusqu'à ${quandTxt(dix.fin, dix.date)}. Pas besoin d'une 2e mélangeuse aujourd'hui.</div>`;
  return `<div class="mg-note w mg-d2"><b>Il faut une 2e mélangeuse aujourd'hui</b> (≈ ${kg(dix.kg2)} kg)${dix.quand ? ' : ' + quand2Txt(dix.quand, dix.hSoir) + '.' : peut ? '. Quand ?' : '. Kevin choisit : à la suite ou à une autre heure.'}
    ${peut ? choixMel2Html(dix.quand, dix.hSoir, 0) : ''}</div>`;
}
function brancherDix(z, deja) { z.querySelectorAll('.mg-d2').forEach(z2 => brancherMel2(z2, (q, m) => choisirMel2(q, deja, m), () => choisirMel2('soir', deja, null))); }

/* ordre de chargement : choisi sur le téléphone, gardé pour le lendemain (Kevin, 07/12) */
function blocOrdre(t) {
  return `<div class="mg-plan mg-ordre"><div class="mg-pt">Ordre de chargement <small>(gardé pour les prochaines fois)</small></div>
    ${t.lignes.map((l, i) => `<div class="mg-ord"><span><b>${i + 1}.</b> ${esc0(l.aliment)}</span>
      <button class="mg-fl" data-haut="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Monter ${esc0(l.aliment)}">↑</button>
      <button class="mg-fl" data-bas="${i}" ${i === t.lignes.length - 1 ? 'disabled' : ''} aria-label="Descendre ${esc0(l.aliment)}">↓</button></div>`).join('')}
    <div class="mg-ordok"><button class="mg-btn" id="mg-ordok">OK, garder cet ordre</button></div></div>`;
}
const cleL = l => l.cle || String(l.code || '').toUpperCase() || String(l.aliment || '').toLowerCase();
function appliquerOrdre(cles) {
  ((E.plan && E.plan.tournees) || []).forEach(x => { if (x.calcul !== 'appli') return; x.lignes.sort((a, b) => { const i = cles.indexOf(cleL(a)), j = cles.indexOf(cleL(b)); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); }); });
}
function brancherOrdre(c, t) {
  const bouger = (i, d) => { const L = t.lignes, j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; appliquerOrdre(L.map(cleL)); dessiner(); };
  c.querySelectorAll('[data-haut]').forEach(b => b.addEventListener('click', () => bouger(Number(b.dataset.haut), -1)));
  c.querySelectorAll('[data-bas]').forEach(b => b.addEventListener('click', () => bouger(Number(b.dataset.bas), 1)));
  c.querySelector('#mg-ordok')?.addEventListener('click', () => { enregistrerOrdre(t); E.ordreEdit = false; dessiner(); msg('Ordre gardé : il revient la prochaine fois.', 'ok'); });
}
async function enregistrerOrdre(t) {
  const ordre = t.lignes.map(cleL);
  E.ordreEdit = false;
  try { await api('ordre', {_ecriture: true, ordre, sansPlan: true}); } catch (e) { msg('Ordre pas enregistré : ' + e.message + ' (il est gardé pour ce chargement).', 'w'); }
}

/* v0.6.3 : comment le poids a été pris : « lu » (sur la photo, confirmé), « tapé » (photo gardée), « tapé, sans photo » */
const marqueHtml = r => { const m = r.marque || (r.raison === 'pas chargé' ? 'pas chargé' : ''); return (m ? ` <small class="mg-marque${m === 'lu' ? ' lu' : ''}">${esc0(m)}</small>` : '') + (r.env === 'refus' ? ' <small class="mg-marque refus">à corriger</small>' : ''); };
/* lignes de la grille du plan de chargement */
function lignesGrille(t, ch, cibles) {
  return t.lignes.map((l, i) => {
    const r = ch && ch.lignes[i], cur = ch && !ch.fini && i === ch.i && ch.phase === 'pesee' && (!r || !!ch.raj && ch.raj.i === i);
    const cls = cur ? 'cur' : r ? 'fait' : '', d = ch ? ` data-ligne="${i}"` : '';
    const nom = `${esc0(l.aliment)}${l.lot ? ` <small>(${esc0(LOT_NOM[l.lot] || l.lot)})</small>` : ''}`;
    return `<div class="${cls}"${d}>${i + 1}</div><div class="${cls}"${d}>${ch ? `<button type="button" class="mg-al"${cur ? ' aria-current="true"' : ''}>${nom}</button>` : nom}</div><div class="${cls} d"${d}>${kg(cibles[i])}</div>
      <div class="${cls} d ${r ? (r.hors ? 'ko' : 'ok') : ''}"${d}>${r ? '✔ ' + kg(r.net) + marqueHtml(r) : cur ? '…' : ''}</div>`;
  }).join('');
}
/* mode chargement : on cache les bandeaux du haut et du bas de l'appli */
function pleinEcran(oui) { try { document.body.classList.toggle('mg-plein', !!oui); } catch (e) {} }
const SOURCE_CH = {planning: 'planning', manuel: "choisi aujourd'hui", veille: 'comme hier'};
const roleTxt = r => Array.isArray(r) ? r.join(', ') : (r || '');
/* « Habituel : chargement 20 min · mélange 6 min » (médianes de la base, R3) */
function tempsTxt(P, t) { const x = (P.tempsRef || {})[String(t.id).replace(/\d+$/, '')]; return x ? `Habituel : chargement ${x.chargement} min · mélange ${x.melange} min` : ''; }
function msg(texte, niveau) { const z = EL && EL.querySelector('#mg-msg'); if (z) z.innerHTML = texte ? `<div class="mg-note ${niveau || 'b'}">${esc0(texte)}</div>` : ''; }

async function choisirChauffeur(p) {
  let garde; try { garde = adopter(await api('chauffeur', {_ecriture: true, prenom: p})); } catch (e) { msg(e.message); return; }
  dessiner(); if (garde) msg(GARDE_TXT, 'w');
}

function demarrer(t, facteur, noteRefus) {
  if (retenue(t, () => demarrer(t, facteur, noteRefus))) return;
  E.onglet = 'chargement'; E.question = null; E.suite = null;
  const v = (E.plan.validation || {}).etat;
  E.ch = {date: aujourdhui(), tournee: t.id, id: 'C' + Date.now().toString(36) + '-' + t.id, debut: Date.now(), i: 0, phase: 'pesee', facteur: facteur || 1,
    code: E.plan.code || codeSocle(), noteRefus: noteRefus || '', ration: v === 'validee' ? 'validée' : v === 'veille' ? 'veille' : v === 'attente' ? 'pas encore validée' : (v || ''),
    regles: reglesDe(reglages(CTX), null), lignes: t.lignes.map(() => null), brutVache: sommeBrut(E.plan.vl) || null, versionRation: E.plan.versionRation || '', sourceRation: E.plan.sourceRation || '', balance: null, seq: 0, nCorr: {}, annul: {}, etapes: [], fini: false, avantFait: {}, msAlerte: estVL(t) && E.plan.ms_alerte || null, t: JSON.parse(JSON.stringify(t))};
  E.ordreEdit = false; E.reduit = false; E.info = null; E.avis = '';
  store.ecrire(E.ch); dessiner(); window.scrollTo(0, 0);
  verifierDeja(E.ch, t);
}

/* =====================================================================
   v0.6.4 (Kevin, 25/12) : « Je charge » en liste. On touche l'aliment qu'on charge, dans l'ordre qu'on veut ; un aliment est proposé
   d'avance. Dans le chargement gardé (ch) :
     seq     nombre de pesées faites ; chaque pesée garde son rang (ligne.seq), même corrigée ;
     nCorr   {i: n} dernier n° de correction envoyé pour l'aliment i (melangeuse.corriger : le plus grand n gagne) ;
     annul   {i: {_id, env}} pesée annulée, pas encore refaite ;
     cor     {i, edite, val, envoi} écran « corriger » ouvert ; trop : écran « trop chargé » pas encore lu ; msgK : message à Kevin.
   ===================================================================== */
/* chargement commencé en 0.6.3 : les pesées déjà faites l'ont été dans l'ordre de la liste */
function reprendre063(ch) {
  if (!ch || !ch.lignes) return ch;
  if (ch.seq === undefined) { ch.seq = 0; ch.lignes.forEach(l => { if (l) l.seq = ++ch.seq; }); }
  ch.nCorr = ch.nCorr || {}; ch.annul = ch.annul || {};
  return ch;
}
const finMelange = t => t.melangeApres !== undefined && t.melangeApres !== null ? t.melangeApres : t.lignes.length - 1;
/* premier aliment pas encore fait (les additifs, après le mélange, viennent en dernier et dans l'ordre) */
const prochain = (t, ch) => { const i = t.lignes.findIndex((l, k) => !ch.lignes[k]); return i < 0 ? t.lignes.length : i; };
const ciblesBase = (t, ch) => t.lignes.map(l => l.cible * (ch.facteur || 1));
/* où en est-on ? Le mélange vient quand TOUS les aliments d'avant mélange sont faits (chargés ou « pas chargé ») */
function avancer(ch, t) {
  if (ch.raj && ch.lignes[ch.raj.i]) { ch.i = ch.raj.i; ch.phase = 'pesee'; return; }   // complément en cours : on reste sur cet aliment
  ch.raj = null;
  const n = prochain(t, ch), S = ch.sais, enCours = S && S.ph && !ch.lignes[S.i];   // une photo attend sa réponse : on reste sur cet aliment
  ch.i = enCours ? S.i : n;
  if (n <= finMelange(t) && n < t.lignes.length) {
    ch.phase = 'pesee';
    if (!ch.distribDebut) ch.melangeDebut = ch.melangeFin = ch.finChargement = ch.finChargementIngr = null;   // pesée annulée après le mélange : on remélange
  } else if (!ch.melangeFin && !ch.distribDebut) {
    if (ch.phase !== 'melange') { ch.phase = 'melange'; ch.melangeDebut = Date.now(); ch.finChargementIngr = Date.now(); }
  } else if (n < t.lignes.length) ch.phase = 'pesee';
  else { ch.phase = 'distribution'; ch.finChargement = ch.finChargement || Date.now(); ch.finChargementIngr = ch.finChargementIngr || Date.now(); }
}
function dessinerAction(zone, t, ch, cibles, s) {
  if (ch.pauseDebut) dessinerPause(zone, t, ch);
  else if (ch.decl && ch.decl.ouvert && !ch.fini) ecranDeclarer(zone, t, ch);
  else if (ch.cor && !ch.fini) ecranCorriger(zone, t, ch, cibles, s);
  else if (ch.trop && !ch.fini) ecranTrop(zone, t, ch, cibles);
  else if (ch.phase === 'pesee') dessinerPesee(zone, t, ch, cibles, s);
  else if (ch.phase === 'avant') dessinerEtapeAvant(zone, t, ch);
  else if (ch.phase === 'melange') dessinerMelange(zone, t, ch, s);
  else if (ch.phase === 'distribution') dessinerDistribution(zone, t, ch);
  else if (ch.phase === 'fini') dessinerFini(zone, t, ch);
}
/* 0.7.4 : un chargement où rien n'est commencé s'abandonne (« ‹ Retour ») ; dès que quelque chose l'est, on ne peut plus que « Réduire » */
const rienCommence = ch => !!ch && !ch.fini && !ch.seq && !(ch.lignes || []).some(Boolean) && !(ch.sais && (ch.sais.ph || ch.sais.val)) && !ch.pauseDebut && !ch.pauses && !(ch.etapes || []).length
  && !(ch.decl && (ch.decl.ouvert || ch.decl.ph || ch.decl.texte || ch.decl.env || ch.decl._id || Object.keys(ch.decl.choix || {}).length)) && !ch.raj && !ch.dix && !E.enEnvoi;
const teteHtml = ch => rienCommence(ch) ? '<button class="mg-mode-reduire mg-tete-b" id="mg-retour" type="button">‹ Retour</button>' : '<button class="mg-mode-reduire mg-tete-b" id="mg-reduire" type="button">Réduire</button>';
function majTete() { const b = EL && EL.querySelector('.mg-tete-b'); if (b && E.ch && (b.id === 'mg-retour') !== rienCommence(E.ch)) b.outerHTML = teteHtml(E.ch); }
/* le chargement vide est oublié : rien n'est envoyé, et aucune réponse en retard ne le ressuscite (elles vérifient toutes son numéro) */
function oublier() {
  clearTimeout(E.sonnerie);
  E.ch = null; store.ecrire(null); E.photo = null; E.malgre = null; E.suite = null; E.depart = null; E.info = null; E.finTot = null; E.tournee = null;
  E.onglet = 'boutons'; dessiner(); window.scrollTo(0, 0); signaler();
}
/* v0.6.7 : le poids qui vient d'être gardé tout seul, en gros, avec « Corriger » : il reste jusqu'à la photo suivante */
function gardeHtml(t, ch) {
  const i = ch.vu, l = typeof i === 'number' && ch.lignes[i];
  if (!l || ch.fini || ch.cor || ch.pauseDebut || ch.phase === 'distribution') return '';
  return `<div class="mg-garde" id="mg-garde" role="status"><div><span>${esc0(t.lignes[i].aliment)}</span><b>${kg(l.net)} kg</b><small>✔ lu et gardé</small></div><button class="mg-btn" type="button" data-cori="${i}">Corriger</button></div>`;
}
/* v0.6.7 : le serveur a relu les photos de ce chargement : là où il n'est pas d'accord, on le dit. Le poids n'est jamais changé tout seul. */
function desaccordsHtml(t, ch) {
  const L = ch.ctrl && ch.ctrl.desaccords || [];
  return L.map(d => {
    const i = Number(d.ordre) - 1, l = ch.lignes[i];
    if (!l || !t.lignes[i] || l.corr || Math.round(l.net) !== Math.round(d.retenu) || typeof d.relu !== 'number') return '';   // corrigé depuis
    return `<div class="mg-note w mg-des"><b>${esc0(t.lignes[i].aliment)} : ${kg(d.retenu)} noté, la photo semble dire ${kg(d.relu)}. Regarde.</b> ${ch.fini ? 'Déjà envoyé, préviens Kevin.' : `<button class="mg-btn mg-voir" type="button" data-cori="${i}">Corriger</button>`}</div>`;
  }).join('');
}
function ouvrirCorriger(i) {
  const ch = E.ch; if (!ch || ch.fini || ch.pauseDebut || E.enEnvoi || !ch.lignes[i]) return;
  if (ch.raj) { ch.raj = null; ch.sais = null; E.photo = null; }
  E.info = null; ch.cor = {i, edite: false, val: ''}; store.ecrire(ch); dessiner(); window.scrollTo(0, 0);
}
/* tout est chargé et parti : le serveur relit les photos, une fois, pendant le mélange. Rien n'attend sa réponse.
   Redemandé (3 fois au plus) seulement si le réseau a coupé, ou si le serveur dit qu'il lui en reste à relire (restent). */
function controler() {
  const ch = E.ch; if (!ch || !CTX || !navigator.onLine || !reglages(CTX).lecteur2 || E.ctrl === ch.id) return;
  const k = ch.ctrl || (ch.ctrl = {n: 0});
  if (k.fait || k.n >= 3 || Date.now() - (k.a || 0) < 20000 || !ch.lignes.length || !ch.lignes.every(l => l && l.env !== 'garde') || !ch.lignes.some(l => l.marque)) return;
  k.n++; k.a = Date.now(); E.ctrl = ch.id; store.ecrire(ch);
  const fin = f => { E.ctrl = null; const C = E.ch; if (!C || C.id !== ch.id || !C.ctrl) return; f(C.ctrl); store.ecrire(C); const z = EL && EL.querySelector('#mg-desaccords'); if (z) z.innerHTML = desaccordsHtml(C.t || E.vue.t, C); };
  api('controler', {id: ch.id}).then(r => fin(c => { c.fait = !(r && r.restent > 0); c.desaccords = r && Array.isArray(r.desaccords) ? r.desaccords : []; }),
    e => fin(c => { if (/inconnue/i.test(String(e && e.message))) c.fait = true; }));   // serveur pas à jour : on ne redemande pas
}

/* ---------- v0.6.7 (Kevin, 25/12) : « J'ai déjà chargé des aliments sans photo » ----------
   UNE photo + UN vocal ou un texte, envoyés à Kevin. v0.6.7 (Kevin, 26/12) : on touche les aliments déjà dedans ; l'appli compte les kilos PRÉVUS,
   marqués « déclaré » (ni pesé, ni tapé), une ligne par aliment (melangeuse.pesee). Comme pesés au poids prévu : mêmes règles des 10 000 / 10 500 kg,
   « Corriger » et « Annuler » jusqu'à « Terminé ». Kevin est prévenu une fois.
   ch.decl = {ouvert, texte, choix: {i: 1}, ph (n° de photo), _id, env, photoOk, aliments: [{nom, kg}]}. */
const CLE_DECL = 'declare';
/* ce qu'on peut déclarer : les aliments d'avant le mélange, pas encore faits */
const declarables = (t, ch) => t.lignes.map((l, i) => i).filter(i => i <= finMelange(t) && !ch.lignes[i] && !t.lignes[i].avant && t.lignes[i].cible > 0);
const declareHtml = ch => {
  const d = ch.decl, t = ch.t || (E.vue && E.vue.t); if (d && d.env) return `<div class="mg-note w" id="mg-declare"><b>Déjà chargé sans photo : déclaré, à voir par Kevin.</b> « ${esc0(d.texte)} » · ${esc0(envTxt(d))}. Kilos prévus, comptés : ${(d.aliments || []).map(a => esc0(a.nom) + ' ' + kg(a.kg) + ' kg').join(', ')}.</div>`;
  return ch.phase === 'pesee' && t && declarables(t, ch).length ? '<button class="mg-lien2" id="mg-declarer" type="button">J\'ai déjà chargé des aliments sans photo</button>' : '';
};
function ecranDeclarer(zone, t, ch) {
  const comp0 = compenser(t, ch, ciblesBase(t, ch), reglages(CTX)), cib = comp0.cibles, peut = declarables(t, ch), choisis = () => peut.filter(i => (ch.decl.choix || {})[i]);
  const d = ch.decl, vocal = CTX.dicteePossible && CTX.dicteePossible(), photo = () => d.ph && E.declPhoto && E.declPhoto.id === d.ph ? E.declPhoto.photo : null;
  zone.innerHTML = `<div class="mg-q mg-q6">Déjà chargé sans photo</div>
    <div class="mg-carte"><div class="mg-q">1. Une photo</div><div class="mg-ct5">La balance, ou l'intérieur de la mélangeuse.</div>
      <img class="mg-declph hide" id="mg-declimg" alt="Ta photo"><button class="mg-btn mg-haut" id="mg-declphoto" type="button">Prendre la photo</button></div>
    <div class="mg-carte"><label class="mg-q" for="mg-decltxt">2. ${vocal ? 'Dis ou écris' : 'Écris'} ce qui est dedans</label>
      <textarea class="mg-champ" id="mg-decltxt" rows="3" maxlength="500" placeholder="Exemple : le foin et l'orge sont déjà dedans">${esc0(d.texte || '')}</textarea>
      ${vocal ? '<button class="mg-btn mg-haut" id="mg-declvoix" type="button">🎤 Dire</button><div class="mg-ct5">Relis avant d\'envoyer.</div>' : ''}</div>
    <div class="mg-carte"><div class="mg-q">3. Touche les aliments déjà dedans</div>${peut.map(i => `<button class="mg-choix mg-decal" type="button" data-decal="${i}" aria-pressed="${!!(d.choix || {})[i]}"><span>${esc0(t.lignes[i].aliment)}</span><b>${kg(cib[i])} kg</b></button>`).join('')}
      <div class="mg-ct5">L'appli compte ces kilos : ceux qui étaient prévus.</div></div>
    <div class="mg-note w">Kevin verra la photo et ton explication. Il peut te dire de corriger.</div>
    <button class="mg-grand" id="mg-declok" type="button" disabled>Envoyer à Kevin</button><button class="mg-btn mg-haut" id="mg-declretour" type="button">Retour</button>`;
  const q = x => zone.querySelector(x), txt = q('#mg-decltxt'), ok = q('#mg-declok');
  const maj = () => {
    const p = photo(), im = q('#mg-declimg'); if (p) im.src = 'data:' + (p.type || 'image/jpeg') + ';base64,' + p.base64;
    im.classList.toggle('hide', !p); q('#mg-declphoto').textContent = p ? 'Reprendre la photo' : 'Prendre la photo';
    ok.disabled = !p || txt.value.trim().length < 3 || !choisis().length;
  };
  maj();
  if (d.ph && !photo()) coffre().lire(CLE_DECL).then(x => { if (x && x.ph === d.ph) { E.declPhoto = {id: x.ph, photo: x.photo}; if (document.body.contains(zone) && q('#mg-declimg')) maj(); } }).catch(() => {});
  txt.addEventListener('input', () => { d.texte = txt.value; store.ecrire(ch); maj(); });
  zone.querySelectorAll('[data-decal]').forEach(b => b.addEventListener('click', () => { const i = b.dataset.decal, c = d.choix = d.choix || {}; if (c[i]) delete c[i]; else c[i] = 1; b.setAttribute('aria-pressed', !!c[i]); store.ecrire(ch); maj(); }));
  q('#mg-declphoto').addEventListener('click', async () => {
    let p; try { p = await CTX.photo(); } catch (e) { msg(e.message, 'w'); return; }
    if (!p) return;
    const x = {base64: p.base64, type: p.type, largeur: p.largeur, hauteur: p.hauteur};
    d.ph = nid(); E.declPhoto = {id: d.ph, photo: x}; store.ecrire(ch); if (q('#mg-declimg')) maj();
    coffre().ecrire(CLE_DECL, {ph: d.ph, photo: x}).catch(() => {});
  });
  q('#mg-declvoix')?.addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Je t\'écoute…';
    try { const v = await CTX.dicter(); if (v) { txt.value = (txt.value.trim() ? txt.value.trim() + ' ' : '') + v; d.texte = txt.value; store.ecrire(ch); maj(); } } catch (x) { msg(x.message, 'w'); }
    b.disabled = false; b.textContent = '🎤 Dire';
  });
  q('#mg-declretour').addEventListener('click', () => { d.ouvert = false; store.ecrire(ch); dessiner(); window.scrollTo(0, 0); });
  ok.addEventListener('click', async () => {
    const p = photo(), texte = txt.value.trim(); if (!p || E.enEnvoi) return;
    const L = choisis(); if (!L.length) return;
    d.texte = texte; d._id = d._id || nid(); d.aliments = d.aliments || []; E.enEnvoi = true; zone.inert = true;
    const stop = patienter(), s = reglages(CTX); let rep;
    /* la photo d'abord, puis une ligne par aliment ; tout est gardé dans le téléphone avant de partir. Refait après un échec : les mêmes _id, rien n'est compté deux fois */
    try {
      if (!d.photoOk) { rep = await CTX.api('photos.enregistrer', {_ecriture: true, _file: true, _id: d._id, module: 'melangeuse', cle: 'declare_' + t.id, ref: ch.id, photo: p, raison: 'déclaré, à voir par Kevin : ' + texte}); d.photoOk = rep && rep.enAttente ? 'garde' : 'parti'; store.ecrire(ch); }
      for (const i of L) {
        const net = Math.max(1, arrKg(cib[i])), refaite = ch.nCorr[i] > 0, ids = d.ids = d.ids || {}, x = ids[i] = ids[i] || (refaite ? envoiCorrection(ch, i, null, false, net) : {_id: nid()});
        const l = lignePesee(t, i, net, cib[i], s, {transfert: transfertDe(comp0, i), saisi: net, marque: 'déclaré', seq: ch.seq + 1, raison: 'déclaré : ' + texte, _id: x._id}); if (refaite) l.corr = true;
        store.ecrire(ch);
        const rl = await api(refaite ? 'corriger' : 'pesee', Object.assign({_ecriture: true, _file: true, _id: x._id}, champsPesee(t, ch, i, l, null), refaite ? {n: x.n, annule: false} : {}));
        l.env = rl && rl.enAttente ? 'garde' : 'parti'; l.ev = ch.ev = Math.max(ch.ev || 0, ch.seq) + 1;
        ch.seq = l.seq; ch.lignes[i] = l; ch.balance = null; delete ch.annul[i]; delete d.choix[i]; d.aliments.push({nom: t.lignes[i].aliment, kg: net});
        if (ch.sais && ch.sais.i === i) { ch.sais = null; E.photo = null; }
        store.ecrire(ch);
      }
    } catch (e) { stop(); E.enEnvoi = false; dessiner(); msg('Pas envoyé : ' + e.message + '. Ta photo et ton texte sont encore là.', 'w'); return; }
    stop(); E.enEnvoi = false;
    d.env = d.env || d.photoOk; d.ouvert = false; ch.vu = null; avancer(ch, t);
    const dits = d.aliments.map(a => `${a.nom} ${kg(a.kg)} kg`).join(', ');
    E.info = {n: 'w', t: `${dits} : déclaré, kilos prévus.`}; store.ecrire(ch);
    if (!kevin(CTX) && CTX.messages && CTX.messages.envoyer)
      Promise.resolve().then(() => CTX.messages.envoyer({a: 'kevin', texte: `Mélangeuse ${t.court || t.titre}, ${prenom()} : des aliments déjà chargés sans photo. « ${texte} ». L'appli a compté les kilos prévus : ${dits}. À voir : la photo est dans Administration › Photos.`, lien: 'melangeuse', heures: false})).catch(() => msg('Message à Kevin pas parti.', 'w'));
    dessiner(); window.scrollTo(0, 0);
  });
}
/* le box 3 enlevé du prémix (le serveur le dit), ou un plan d'un autre jour qui le sert encore : jamais distribué sans le dire */
const box3Txt = t => t.alerte || ((E.plan || {}).date !== aujourdhui() && (t.lots || []).includes('BOX3') ? 'Mode des box 2 et 3 pas connu : vérifie avant de distribuer.' : '');
const box3Html = t => box3Txt(t) ? `<div class="mg-note b" id="mg-box3" role="alert"><b>${esc0(box3Txt(t))}</b></div>` : '';
/* ligne du haut : ce qui vient d'être noté (« 170 kg pour 164 prévus. Noté, rien ne change. ») */
const infoHtml = () => E.info ? `<div class="mg-note ${E.info.n}" id="mg-info" role="status">${esc0(E.info.t)}</div>` : '';
/* ce que le calcul a à dire, sans rien bloquer : les phrases viennent de recalcul.js ; « Compléter » rouvre l'aliment ; « Voir le calcul » */
function recalculM4Html(comp) {
  const avis = (comp.m4.avis || []).filter(a => comp.fini || a.n === 'b' || a.rajout || !a.code || a.code === comp.dernier || comp.m4.parRang.some(x => x && x.code === a.code && x.charge === null));
  if (!avis.length) return '';
  return `<div id="mg-recalc" class="mg-avisrc">${avis.map(a => `<div class="mg-note ${a.n === 'b' ? 'b' : 'w'}"><b>${esc0(a.texte)}</b>${a.rajout && !(comp.fini) ? `<button class="mg-btn mg-voir" type="button" data-avis-raj="${Number(a.rajout.i)}" data-kg="${Number(a.rajout.kg)}">Compléter</button>` : ''}</div>`).join('')}
    ${comp.fini ? '' : '<button class="mg-lien2" type="button" data-voircalcul>Voir le calcul</button>'}</div>`;
}
function toucherAvis(b) {
  const ch = E.ch; if (!ch || ch.fini || ch.pauseDebut || E.enEnvoi) return;
  if (b.dataset.avisRaj !== undefined) return ouvrirRajout(ch, Number(b.dataset.avisRaj), Number(b.dataset.kg));
  E.info = null; ch.trop = {m4: true, voir: true}; store.ecrire(ch); dessiner(); window.scrollTo(0, 0);
}
const recalculHtml = comp => comp.m4 ? recalculM4Html(comp) : comp.appelle ? `<div class="mg-note w"><b>${kg(comp.total - comp.plafondKg)} kg de plus que ${kg(comp.plafondKg)} kg.</b> Le reste est gardé au plan de départ.</div>`
  : comp.k > 1 && comp.reste > 0 ? `<div class="mg-note w"><b>Recalculé en direct :</b> ${esc0(comp.cause)} ${pct1((comp.k - 1) * 100)}, le reste ${pct1((comp.kr - 1) * 100)}${comp.plafond ? ` (${kg(comp.plafondKg)} kg au plus)` : ''}.</div>` : '';
function brancherListe(c, t, ch) {
  const g = c.querySelector('.mg-liste'); if (!g) return;
  g.addEventListener('click', e => { const b = e.target.closest('[data-ligne]'); if (b) toucherLigne(t, ch, Number(b.dataset.ligne)); });
}
function toucherLigne(t, ch, i) {
  if (E.enEnvoi || ch.pauseDebut) return;
  if (ch.fini) { msg('Déjà envoyé, préviens Kevin.', 'w'); return; }
  /* un poids attend à l'écran (question, ou « C'est bon » pas touché) et le chauffeur passe à un autre aliment, en un seul toucher : la photo suit
     seulement si ce poids convient à l'aliment touché et pas à celui en cours ; sinon il est noté sur l'aliment en cours, puis l'autre s'ouvre */
  const att = i !== ch.i && !ch.lignes[i] && i <= finMelange(t) && ch.phase === 'pesee' && !ch.cor && !ch.trop && E.attente && E.attente();
  if (att) {
    const s = reglages(CTX), cible = compenser(t, ch, ciblesBase(t, ch), s).cibles[i];
    const net = s.lecture !== 'net' && !t.lignes[i].avant ? att.v - cumulAvant(ch, i, finMelange(t)) : att.v;
    if (ch.raj || att.etat === 'ok' || juger(t, ch, i, cible, net, s).etat !== 'ok') { att.noter(i); return; }
  }
  if (ch.raj) {
    if (i === ch.raj.i) return;
    if (ch.sais && ch.sais.ph) { msg(`D'abord le complément : ${t.lignes[ch.raj.i].aliment}.`, 'w'); return; }
    ch.raj = null; ch.sais = null;
  }
  E.info = null;
  if (ch.lignes[i]) { ch.trop = null; ch.cor = {i, edite: false, val: ''}; store.ecrire(ch); dessiner(); window.scrollTo(0, 0); return; }
  if (i > finMelange(t) && (i !== prochain(t, ch) || ch.phase === 'melange')) { msg('D\'abord les autres aliments et le mélange.', 'w'); return; }
  if (i === ch.i) return;
  /* photo déjà prise : elle montre ce qui vient d'être chargé, elle suit l'aliment choisi */
  const S = ch.sais;
  ch.i = i; ch.phase = 'pesee';
  if (S && S.ph) { S.i = i; S.envoi = null; S.manque = S.trop = false; delete S.complete; delete S.retire; if (S.brut && !S.val) { S.tape = false; trancher(ch); } }   // v0.6.7 : même chiffre, comparé au poids prévu du bon aliment
  store.ecrire(ch); dessiner();
}

const cibleDepartDe = (t, ch, i) => Math.round((Number(t.lignes[i].cible) || 0) * (ch.facteur || 1) * 10) / 10;
/* ce qui part au serveur pour une pesée (« pesee » et « corriger » : mêmes champs) */
const champsPesee = (t, ch, i, l, photo, lecture) => ({id: ch.id, tournee: t.id, ordre: i + 1, seq: l.seq, code: t.lignes[i].code, aliment: t.lignes[i].aliment, lot: t.lignes[i].lot || '', cible: arrKg(l.cible), lu: l.lu, saisi: l.saisi,
  net: l.net, ecart: l.ecart, horsTolerance: l.hors, tolerance: l.tol, lecture: lecture || 'net', corrige: l.corrige, heure: l.heure, photo: photo || null, raison: l.raison,
  cibleDepart: cibleDepartDe(t, ch, i), ms: t.lignes[i].ms, versionRation: ch.versionRation || '', sourceRation: ch.sourceRation || '', commandeId: (t.commande || {}).id || '',
  marque: l.marque, confiance: l.confiance === undefined ? '' : l.confiance, cas: l.cas || '', sur: t.lignes.length, luTel: l.luTel === undefined ? '' : l.luTel, exemple: l.marque ? 'poids ' + l.marque : '', ration: ch.ration, chauffeur: prenom()});   // exemple : pour un serveur d'avant la 0.6.4
/* une pesée prête à être gardée : écart et tolérance calculés sur la cible montrée (tolérance envoyée en % de la cible) */
function lignePesee(t, i, net, cible, s, o) {
  /* l'écart accepté du côté où l'on est (en % de la cible) ; la limite elle-même est acceptée */
  const e = ecartsDe(t, t.lignes[i], i, cible, s), d = net - cible, tolKg = d < 0 ? e.moins : e.plus;
  return Object.assign({net: Math.max(0, arrKg(net)), cible: Math.round(cible * 10) / 10, transfert: 0, lu: null, saisi: null, ecart: cible > 0 ? Math.round((net - cible) / cible * 1000) / 10 : 0,
    tol: cible > 0 ? Math.round(tolKg / cible * 1000) / 10 : 0, hors: cible > 0 && Math.abs(d) > tolKg + 1e-9, heure: hm(new Date()), raison: '', corrige: false, marque: ''}, o);
}
/* même geste refait après un échec : même n° et même _id (compté une fois) ; autre poids : nouveau n° */
function envoiCorrection(ch, i, memo, annule, net) {
  if (!memo || memo.annule !== annule || memo.net !== net) { ch.nCorr[i] = (ch.nCorr[i] || 0) + 1; memo = {n: ch.nCorr[i], _id: nid(), annule, net}; }
  return memo;
}
/* la ligne d'information : les kilos qui restent ont changé (sinon rien) */
const changeTxt = total => `Les kilos qui restent ont changé : ${kg(total)} kg en tout.`;
const bougent = (avant, apres, rest) => rest.some(k => Math.abs(avant.cibles[k] - apres.cibles[k]) > 0.5);
const restants = (t, ch, i) => t.lignes.map((x, k) => k).filter(k => !ch.lignes[k] && k !== i);
/* une pesée vient d'être notée, corrigée ou annulée : calcul refait. Aucun écran ne s'ouvre tout seul : les avis du calcul s'affichent en haut.
   (secours, sans recalcul.js : l'ancien écran « trop chargé ») */
function suite(ch, t, s, i, avant, geste) {
  ch.raj = null;
  const ap = compenser(t, ch, ciblesBase(t, ch), s), l = ch.lignes[i], nom = t.lignes[i].aliment;
  const rest = restants(t, ch, i), bouge = bougent(avant, ap, rest);
  avancer(ch, t);
  if (geste === 'annuler' && i <= finMelange(t) && !(ch.sais && ch.sais.ph)) ch.i = i;
  ch.trop = null; E.info = null;
  if (!ap.m4 && ouvreEcranTrop(avant, ap, i, geste, bouge)) {
    ch.trop = {i: ap.causeI, net: ch.lignes[ap.causeI].net, prevu: ap.prevuTrop, avant: rest.map(k => [k, avant.cibles[k]])};
    if (ch.msgK && ch.msgK.etat === 'echec') ch.msgK = null;
    return;
  }
  const dire = (n, txt) => { const x = [txt, bouge ? changeTxt(ap.total) : ''].filter(Boolean).join(' '); if (x) E.info = {n, t: x}; };
  if (geste === 'annuler') dire('i', `${nom} : annulé, pas chargé.`);
  else if (geste === 'rajouter') dire('ok', `${nom} : complément noté, ${kg(l.net)} kg en tout.`);
  else if (geste === 'corriger') dire('ok', `${nom} : corrigé, ${kg(l.net)} kg.`);
  else if (l.raison === 'pas chargé') dire('w', `${nom} : pas chargé, noté.`);
  else if (!ap.m4 && l.hors) dire('w', `${nom} : ${kg(l.net)} kg pour ${kg(l.cible)} prévus. Noté.`);   // tournées sans recalcul : aucun avis pour le dire
  else dire('ok', '');
}

/* ---------- écran 5 : corriger ou annuler une pesée (jusqu'à « Terminé ») ---------- */
function ecranCorriger(zone, t, ch, cibles, s) {
  const K = ch.cor, i = K.i, l = ch.lignes[i];
  if (!l) { ch.cor = null; store.ecrire(ch); dessiner(); return; }
  const nom = t.lignes[i].aliment;
  /* un complément proposé, pas encore rajouté : il se retrouve en touchant l'aliment */
  const comp = compenser(t, ch, ciblesBase(t, ch), s), c = comp.m4 && comp.m4.parRang && comp.m4.parRang[i];
  const rajout = c && c.complement ? c.aCharger : 0;
  zone.innerHTML = `<div class="mg-carte mg-e5"><div class="mg-q">${esc0(nom)}</div><div class="mg-kg5">${kg(l.net)} <span>kg</span></div><div class="mg-ct5">chargé ✔${marqueHtml(l)}</div></div>
    ${K.edite ? `<div class="mg-carte"><label class="mg-lab" for="mg-cor">Le bon poids, en kg</label><input id="mg-cor" class="mg-champ" inputmode="numeric" autocomplete="off" value="${esc0(K.val)}">
      <button class="mg-grand" id="mg-corok" type="button">Garder ce poids</button></div>`
    : `${rajout ? `<button class="mg-grand" id="mg-corrajout" type="button">Rajouter ${kg(rajout)} kg</button>` : ''}<button class="mg-btn mg-haut" id="mg-corpoids" type="button">Corriger le poids</button><button class="mg-btn mg-haut mg-rouge" id="mg-corannul" type="button">Annuler (pas chargé)</button>
      <div class="mg-ct5">L'appli recalcule ce qu'il reste à charger.</div>`}
    <button class="mg-btn mg-haut" id="mg-corretour" type="button">Retour</button>`;
  zone.inert = !!E.enEnvoi;
  const inp = zone.querySelector('#mg-cor');
  zone.querySelector('#mg-corretour').addEventListener('click', () => { ch.cor = null; store.ecrire(ch); dessiner(); window.scrollTo(0, 0); });
  zone.querySelector('#mg-corrajout')?.addEventListener('click', () => ouvrirRajout(ch, i, rajout));
  zone.querySelector('#mg-corpoids')?.addEventListener('click', () => { K.edite = true; store.ecrire(ch); dessiner(); EL.querySelector('#mg-cor')?.focus(); });
  zone.querySelector('#mg-corannul')?.addEventListener('click', () => corrigerPesee(t, ch, i, null, s));
  inp?.addEventListener('input', () => { K.val = inp.value; store.ecrire(ch); });
  zone.querySelector('#mg-corok')?.addEventListener('click', () => {
    const v = nombre(inp.value);
    if (v === null || v < 0 || v > 20000) { msg('Tape d\'abord le poids.', 'w'); return; }
    corrigerPesee(t, ch, i, v, s);
  });
}
/* poids = null : annuler. La correction est gardée dans la file du téléphone, puis envoyée ; la pesée d'origine n'est jamais effacée au serveur */
async function corrigerPesee(t, ch, i, poids, s) {
  if (E.enEnvoi) return;
  const annule = poids === null, vieux = ch.lignes[i], avant = compenser(t, ch, ciblesBase(t, ch), s), nom = t.lignes[i].aliment;
  /* la cible montrée et le transfert d'origine restent ceux de la première pesée */
  const l = lignePesee(t, i, annule ? 0 : poids, vieux.cible === undefined ? avant.cibles[i] : vieux.cible, s, Object.assign({transfert: vieux.transfert || 0}, annule ? {raison: 'annulé'} : {saisi: poids, corrige: true, marque: 'tapé, sans photo', raison: 'tapé, sans photo : correction'}));
  l.seq = vieux.seq;
  const m = ch.cor.envoi = envoiCorrection(ch, i, ch.cor.envoi, annule, l.net); l._id = m._id; l.corr = true;
  store.ecrire(ch);
  E.enEnvoi = true; if (EL) EL.querySelector('#mg-action').inert = true;
  const stop = patienter(); let rep;
  try { rep = await api('corriger', Object.assign({_ecriture: true, _file: true, _id: m._id}, champsPesee(t, ch, i, l, null), {n: m.n, annule})); }
  catch (e) { stop(); E.enEnvoi = false; dessiner(); msg(echecTxt(e, 'Correction :', annule ? `${nom}, annulé` : `${nom}, ${kg(l.net)} kg`, 'touche à nouveau'), 'w'); return; }
  stop(); E.enEnvoi = false;
  const C = E.ch && E.ch.id === ch.id ? E.ch : ch;
  l.env = rep && rep.enAttente ? 'garde' : 'parti'; l.ev = C.ev = Math.max(C.ev || 0, C.seq) + 1;
  if (C.balanceI === i) C.balance = null;   // poids tapé ou annulé : on ne sait plus ce que la balance montrait
  C.cor = null; if (C.vu === i) C.vu = null; C.nCorr[i] = Math.max(C.nCorr[i] || 0, m.n);
  if (annule) { C.lignes[i] = null; if (C.vu === i) C.vu = null; C.annul[i] = {_id: l._id, env: l.env, corr: true, ev: l.ev}; } else C.lignes[i] = l;
  suite(C, t, s, i, avant, annule ? 'annuler' : 'corriger');
  store.ecrire(C); dessiner(); window.scrollTo(0, 0);
}

/* ---------- écran 6 : trop d'un aliment, « avant → après » ---------- */
const MSGK = {envoi: 'Message à Kevin : envoi en cours…', garde: 'Message à Kevin : gardé sur le téléphone, pas encore parti.', parti: 'Message à Kevin : parti.', echec: 'Message à Kevin : pas parti.', doute: 'Message à Kevin : pas sûr qu\'il soit parti.'};
/* l'état vrai : celui du message de CET écran (trop.msg) ; sinon on dit que Kevin a été prévenu d'un écart d'avant, et à quelle heure */
function msgKTxt(ch) {
  const k = ch && ch.msgK; if (!k) return '';
  const etat = k.etat === 'envoi' && E.msgKEnRoute !== k.j ? 'doute' : k.etat;
  if (ch.trop && !ch.trop.msg) return !ch.trop.plafond || etat === 'echec' ? '' : `Pas de nouveau message. Celui de ${hFr(k.h)}, pour un écart d'avant, est ${etat === 'parti' ? 'parti' : 'encore sur le téléphone'}.`;
  return etat === 'garde' && navigator.onLine ? 'Message à Kevin : gardé sur le téléphone, envoi en cours.' : MSGK[etat] || '';
}
function majMsgK() { const z = EL && EL.querySelector('#mg-msgk'); if (z) z.textContent = msgKTxt(E.ch); }
/* un message par chargement, plus un seul autre si la mélangeuse passe le plafond (grave) ; jamais à soi-même */
function prevenirKevin(ch, texte, grave) {
  if (ch.trop.msg || (ch.msgK && (!grave || ch.msgK.grave)) || kevin(CTX) || !CTX.messages || typeof CTX.messages.envoyer !== 'function') return;
  const j = nid(), base = {j, h: hm(new Date()), grave: !!grave};
  ch.msgK = Object.assign({etat: 'envoi'}, base); ch.trop.msg = true; E.msgKEnRoute = j; store.ecrire(ch);
  /* la réponse d'un premier message, arrivée en retard, ne touche pas à l'état du deuxième */
  const noter = x => { const C = E.ch && E.ch.id === ch.id ? E.ch : ch; if (!C.msgK || C.msgK.j !== j) return; C.msgK = Object.assign(x, base); if (C === E.ch) store.ecrire(C); majMsgK(); };
  Promise.resolve().then(() => CTX.messages.envoyer({a: 'kevin', texte, lien: 'melangeuse', heures: false}))
    .then(r => noter(r && r.enAttente ? {etat: 'garde', _id: r._id} : {etat: 'parti'}), () => noter({etat: 'echec'}));
}
function ecranTrop(zone, t, ch, cibles) {
  const r = recalculDe(t, ch, reglages(CTX));
  /* l'écran du calcul ne vient que de « Voir le calcul » : un écran resté ouvert d'avant la mise à jour se ferme */
  if (r && ch.trop.voir) return ecranRecalcul(zone, t, ch, r);
  if (r || ch.trop.m4) { ch.trop = null; store.ecrire(ch); dessiner(); return; }
  const T = ch.trop, comp = compenser(t, ch, ciblesBase(t, ch), reglages(CTX)), nom = t.lignes[T.i].aliment, plaf = kg(comp.plafondKg);
  /* ce que fait le reste, par rapport à ce qui était affiché juste avant */
  const d = T.avant.reduce((a, [k, v]) => a + cibles[k] - v, 0), sens = !T.avant.length ? '' : d > 0.5 ? 'monte' : d < -0.5 ? 'baisse' : 'egal';
  T.plafond = comp.plafond;
  /* au-delà du plafond, rien ne dilue l'excès : on le dit en kilos, et par vache */
  const trop = comp.appelle ? Math.max(0, T.net - T.prevu) : 0, parVache = trop && Number(t.animaux) > 0 ? ` (${n1v(trop / t.animaux)} kg par vache)` : '';
  const phrase = `${nom} : ${kg(T.net)} kg pour ${kg(T.prevu)} prévus.`, besoin = kg(Math.round(comp.besoin / 50) * 50);
  if (comp.plafond) prevenirKevin(ch, `Mélangeuse ${t.court || t.titre}, ${prenom()}, ${hFr(hm(new Date()))}. ${phrase} ` + (comp.appelle ? `La mélangeuse ferait ${kg(comp.total)} kg, plus que ${plaf} kg : ${nom} en trop de ${kg(trop)} kg${parVache}. Le reste est gardé au plan de départ.`
    : `L'équilibre complet n'est pas possible sans dépasser ${plaf} kg (il faudrait environ ${besoin} kg). ${{monte: 'Le reste est monté, total', baisse: 'Le reste a baissé pour tenir, total'}[sens] || 'Total'} ${kg(comp.total)} kg.`), comp.appelle);
  zone.innerHTML = `<div class="mg-q mg-q6">${esc0(phrase)}</div>
    ${comp.appelle ? `<div class="mg-note w mg-gn"><b>${esc0(nom)} : ${kg(trop)} kg de trop${parVache}.</b> ${{baisse: 'Le reste revient au plan de départ. ', egal: 'Le reste est gardé au plan de départ. ', monte: 'Le reste est au plan de départ. '}[sens] || ''}La mélangeuse fera ${kg(comp.total)} kg, plus que ${plaf} kg. Continue le chargement.</div>`
    : comp.plafond ? `<div class="mg-note w mg-gn">L'équilibre complet n'est pas possible sans dépasser ${plaf} kg (il faudrait environ ${besoin} kg).${sens === 'baisse' ? ` Le reste baisse pour tenir ${plaf} kg.` : ''}</div>`
      : `<div class="mg-note ok mg-gn">Le reste ${sens === 'baisse' ? 'baisse' : 'monte'} dans les mêmes proportions.</div>`}
    <div class="mg-mk" id="mg-msgk" aria-live="polite">${esc0(msgKTxt(ch))}</div>
    <div class="mg-carte">${T.avant.length ? `<div class="mg-q">Ce qu'il te reste à charger</div>
      <table class="mg-tab mg-t6"><thead><tr><th scope="col">Aliment</th><th scope="col" class="d">Avant</th><th scope="col" class="d">Après</th></tr></thead><tbody>
      ${T.avant.map(([k, v]) => `<tr><td>${esc0(t.lignes[k].aliment)}</td><td class="d">${kg(v)}</td><td class="d"><b>${kg(cibles[k])} kg</b></td></tr>`).join('')}</tbody></table>` : ''}
      <div class="mg-tot6"><b>Total mélangeuse</b><b>${kg(comp.total)} kg</b></div></div>
    <button class="mg-grand" id="mg-compris" type="button">J'ai compris, je continue</button>`;
  zone.querySelector('#mg-compris').addEventListener('click', () => { ch.trop = null; store.ecrire(ch); dessiner(); window.scrollTo(0, 0); });
}

function ecranRecalcul(zone, t, ch, r) {
  const garder = () => { ch.trop = {m4: true, voir: true}; store.ecrire(ch); dessiner(); };
  A.recalcul.ecran(zone, r, {
    rajouter: (i, x) => ouvrirRajout(ch, i, x),
    plusPossible: garder, stock: garder,
    continuer: () => { ch.trop = null; store.ecrire(ch); dessiner(); window.scrollTo(0, 0); }
  });
}

/* ---------- complément accepté : la pesée de l'aliment se rouvre ----------
   On ajoute SANS remettre la balance à zéro, puis photo. ch.balance = ce que la balance montrait à la dernière pesée :
   nouveau poids = poids déjà noté + (photo − ch.balance). Il part par « corriger ». ch.raj = {i, kg, base, zero}. */
const baseRajout = raj => raj.zero || raj.base === null || raj.base === undefined ? 0 : raj.base;
function ouvrirRajout(ch, i, x) {
  const S = ch.sais;
  if (!ch.lignes[i] || !(x > 0)) return;
  if (S && S.ph && !ch.lignes[S.i]) { msg('D\'abord garde le poids de la photo en cours.', 'w'); return; }
  ch.raj = {i, kg: arrKg(x), base: typeof ch.balance === 'number' ? ch.balance : null};
  ch.i = i; ch.phase = 'pesee'; ch.trop = null; ch.cor = null; ch.sais = null; E.photo = null; ch.vu = null; E.info = null;
  store.ecrire(ch); dessiner(); window.scrollTo(0, 0);
}
function fermerRajout(t, ch, plus) {
  const i = ch.raj.i;
  const s = reglages(CTX), avant = compenser(t, ch, ciblesBase(t, ch), s);
  if (plus) { const l = ch.nonCompletables = ch.nonCompletables || [], c = codeDe(t.lignes[i], i); if (!l.includes(c)) l.push(c); }
  ch.raj = null; ch.sais = null; E.photo = null; avancer(ch, t); ch.trop = null;
  const ap = compenser(t, ch, ciblesBase(t, ch), s);
  E.info = bougent(avant, ap, restants(t, ch, i)) ? {n: 'ok', t: changeTxt(ap.total)} : null;
  store.ecrire(ch); dessiner(); window.scrollTo(0, 0);
}

/* ---------- minéral, nord / sud ---------- */
function estMineral(t, l, i) {
  const c = (t.categories && t.categories[codeDe(l, i)]) || l.categorie;
  return c ? c === 'mineral' : /min[ée]ral|1700|vitacarte/i.test(l.aliment || '');
}
/* « pas plus de X kg » (cible + 2 %, arrondie en dessous), ou null */
function mineralPlusDe(cible, s) {
  const M = window.ARV_MOTEUR;
  if (!M || !(cible > 0)) return null;
  if (typeof M.mineralPlus === 'function') return M.mineralPlus(cible, reglesDe(s));
  return typeof M.mineralMax === 'function' ? M.mineralMax(cible, s.mineralPct) : null;   // moteur d'avant
}
function mineralTxt(cible, s) {
  const x = mineralPlusDe(cible, s);
  return x === null ? null : 'pas plus de ' + x.toLocaleString('fr-FR') + ' kg';
}
/* partage de la distribution des vaches : la commande de Kevin, sinon 35 / 65 ; ch.nord = le nord tapé par le chauffeur */
function nordSudDe(t, total, choisi, s) {
  total = Math.round(total);
  if (!estVL(t) || !(total > 0)) return null;
  const cmd = t.commande && t.commande.nordKg !== '' && t.commande.nordKg !== null && t.commande.nordKg !== undefined ? Number(t.commande.nordKg) : NaN;
  let nord = typeof choisi === 'number' ? choisi : cmd;
  if (!isFinite(nord)) {
    const M = window.ARV_MOTEUR, r = M && typeof M.nordSud === 'function' ? M.nordSud({totalKg: total, partNordPct: s.partNord}) : null;
    if (!r || !r.ok) return null;
    nord = r.nordKg;
  }
  nord = Math.min(total, Math.max(0, Math.round(nord)));
  return {total, nord, sud: total - nord};
}
/* part des vaches sur la balance : le chargé moins ce qu'on garde pour le box 3 */
const partVaches = (t, ch) => ch.lignes.reduce((a, x) => a + (x ? x.net : 0), 0) - (t.autreLot ? Math.round(Number(ch.autreKg === undefined ? t.autreLot.kg : ch.autreKg) || 0) : 0);
const nordSudCh = (t, ch) => nordSudDe(t, partVaches(t, ch), ch.nord, reglages(CTX));

/* ---------- en haut, avant de commencer : effectifs, minéral au plus, « Partager » ---------- */
const LOTS_EFF = ['VL_BREHAND', 'BOX2', 'BOX3', 'BOX_VELAGE', 'TAR_MAGUELO', 'GEN_HANGAR', 'GEN_PLEMY', 'PORCHERIE'];
function avantDepartHtml(t, cibles, s) {
  const mins = estVL(t) ? t.lignes.map((l, i) => estMineral(t, l, i) ? [l.aliment, mineralTxt(cibles[i], s)] : null).filter(x => x && x[1]) : [];
  return `<div id="mg-depart"><div data-eff></div>${mins.map(x => `<div class="mg-note w mg-minmax"><b>${mins.length > 1 ? esc0(x[0]) : 'Minéral'} : ${x[1]}.</b></div>`).join('')}<div data-partager></div></div>`
    + (((t.commandeLot || {}).messages) || []).map(m => `<div class="mg-note w">${esc0(m)}</div>`).join('');
}
function brancherDepart(c, t, cibles, s) {
  const zp = c.querySelector('#mg-depart [data-partager]');
  if (!zp) return;
  if (A.partager && typeof A.partager.bouton === 'function' && window.ARV_MOTEUR && typeof window.ARV_MOTEUR.message === 'function' && t.lignes.length) {
    const lignes = t.lignes.map((l, i) => ({nom: l.aliment, kg: cibles[i]})), total = cibles.reduce((a, x) => a + (x || 0), 0);
    const d = {titre: t.titre || t.court, total, lignes};
    const m = estVL(t) ? t.lignes.findIndex((l, i) => estMineral(t, l, i)) : -1;
    const max = m >= 0 ? mineralPlusDe(cibles[m], s) : null;
    if (max !== null) d.mineral = {max};
    const ns = nordSudDe(t, total - (t.autreLot ? Number(t.autreLot.kg) || 0 : 0), undefined, s);
    if (ns) { d.nordKg = ns.nord; d.sudKg = ns.sud; }
    try { A.partager.bouton(zp, CTX, d); } catch (e) { console.error('partager :', e); }
  }
  effectifsDepart(c.querySelector('#mg-depart [data-eff]'), t);
}
async function effectifsDepart(z, t) {
  const P = A.preparer;
  if (!z || !P || typeof P.effectifs !== 'function') return;
  const codes = [...new Set((t.lots || []).concat(t.autreLot ? [t.autreLot.code] : []).map(x => x === 'PREPA' ? 'BOX3' : x))].filter(x => LOTS_EFF.includes(x));
  if (!codes.length) return;
  try {
    /* la mélangeuse se redessine souvent : on ne redemande pas avant 2 minutes. Serveur sans les effectifs : rien n'est montré. */
    if (!E.eff || E.eff.date !== aujourdhui() || Date.now() - E.eff.a > 120000) E.eff = {date: aujourdhui(), a: Date.now(), lu: CTX.api('effectifs.jour', {})};
    const donnees = await E.eff.lu;
    if (!document.body.contains(z) || !donnees || !(donnees.lots || Array.isArray(donnees))) return;
    await P.effectifs(z, CTX, codes, {donnees, change: (code, v, parti) => { E.eff = null; if (parti) charger().then(() => { if (!E.ch || E.ch.fini) dessiner(); }); }});
    z.classList.add('mg-carte', 'pp');
  } catch (e) { E.eff = null; }
}

function cumulAvant(ch, i, mel) { let c = 0; for (let k = 0; k <= mel; k++) c += k !== i && ch.lignes[k] ? ch.lignes[k].net : 0; return c; }
/* Le plan affiche le cumul cible (« total à afficher ») ; la pesée réelle remplace la cible au fur et à mesure. */
function estPetit(l, cible, s) { return cible < s.petitsKg || estAdditif(l) || s.petitsCodes.includes(l.code); }
function toleranceDe(l, cible, s) { return estPetit(l, cible, s) ? s.tolerancePetits : s.tolerance; }
/* v0.6.4 : tolérance en kg. Aliments des vaches : le % ou 10 kg, le plus grand des deux. Additif (ZeoBooster…) : ± 5 %, sans les 10 kg
   (sinon un sac oublié passerait en vert). Autres lots : le %. */
const TOL_VL_KG = 10;
const estAdditif = l => !!l.lot || /z[ée]o|booster|kaolin|additif/i.test(String(l.aliment || ''));
const estVL = t => t.calcul === 'appli' || (t.lots || []).includes('VL_BREHAND');
const plancherVL = (t, l) => estVL(t) && !estAdditif(l);
const toleranceKg = (t, l, cible, s) => Math.max(cible * toleranceDe(l, cible, s) / 100, plancherVL(t, l) ? TOL_VL_KG : 0);

/* ---------- consignes de mélange et écarts acceptés (Kevin, 01/01/2027) : les règles sont dans le moteur (calculs/moteur/chargement.js) ---------- */
/* les règles d'un chargement : celles copiées à son début (ch.regles), sinon le réglage du moment ; null si le moteur ne les connaît pas */
function reglesDe(s, ch = E.ch) {
  const M = window.ARV_MOTEUR;
  if (!M || typeof M.reglesChargement !== 'function') return null;
  return ch && !ch.fini && ch.regles || M.reglesChargement(s.consignes);
}
function regleDe(t, l, i, s) {
  const M = window.ARV_MOTEUR, R = reglesDe(s);
  if (!R || typeof M.regleAliment !== 'function') return null;
  return M.regleAliment({code: l.code, nom: l.aliment, aliment: l.aliment, categorie: (t.categories && t.categories[codeDe(l, i)]) || l.categorie, lot: l.lot}, {vaches: estVL(t)}, R);
}
/* LA seule source des écarts acceptés : la règle de l'aliment, sinon l'ancienne tolérance des deux côtés */
function ecartsDe(t, l, i, cible, s) {
  const regle = regleDe(t, l, i, s), e = regle && window.ARV_MOTEUR.ecartsAliment(regle, cible, reglesDe(s));
  if (e) return {moins: e.moins, plus: e.plus, regle};
  const k = toleranceKg(t, l, cible, s);
  return {moins: k, plus: k, regle: null};
}
/* un poids net de l'aliment i face à sa cible : {etat: 'ok' | 'manque' | 'trop', kg, retirer}. retirer : premier aliment dans la cuve, ou minéral */
function juger(t, ch, i, cible, net, s) {
  if (!(cible > 0)) return {etat: 'ok', kg: 0, retirer: false};
  const e = ecartsDe(t, t.lignes[i], i, cible, s);
  const premier = !ch.lignes.some((x, k) => k !== i && x && x.net > 0);
  if (e.regle) { const j = window.ARV_MOTEUR.jugerPesee({cible, net, regle: e.regle, premier}, reglesDe(s)); if (j) return j; }
  const d = net - cible, etat = d < -e.moins - 1e-9 ? 'manque' : d > e.plus + 1e-9 ? 'trop' : 'ok';
  return {etat, kg: etat === 'ok' ? 0 : Math.abs(d), retirer: false};
}
/* complément : il est jugé sur la cible montrée à la première pesée ; sauf si on n'a pas pu tout demander (stock, plafond) : sur ce qu'on a demandé */
function cibleJugee(t, ch, i, vise, s) {
  const l = ch.raj && ch.lignes[ch.raj.i];
  if (!l || l.cible === undefined) return vise;
  return vise < l.cible - ecartsDe(t, t.lignes[i], i, l.cible, s).moins ? vise : l.cible;
}
const transfertDe = (comp, i) => comp.m4 && comp.m4.parRang && comp.m4.parRang[i] && Number(comp.m4.parRang[i].transfert) || 0;
/* la consigne de mélange, encadrée, sous l'aliment et ses kilos */
const consigneHtml = regle => regle && regle.consigne ? `<div class="mg-consigne ${regle.consigne.includes('OFF') ? 'off' : 'on'}">${esc0(regle.consigne)}</div>` : '';

/* aliment en cours : photo de la balance, chiffre lu, écart (écrans 3 et 4) */
function dessinerPesee(zone, t, ch, cibles, s) {
  if (ch.raj && ch.lignes[ch.raj.i]) ch.i = ch.raj.i; else ch.raj = null;
  if (!ch.raj && (!t.lignes[ch.i] || ch.lignes[ch.i])) { avancer(ch, t); store.ecrire(ch); if (ch.phase !== 'pesee') { dessiner(); return; } }
  const i = ch.i, l = t.lignes[i], raj = ch.raj, deja = raj ? ch.lignes[i].net : 0;
  if (l.avant && !ch.avantFait[i] && !raj) { ch.phase = 'avant'; store.ecrire(ch); return dessinerEtapeAvant(zone, t, ch); }
  /* après une distribution partielle (ex. additif de la prépa), le total affiché ne suit plus le cumul : on lit le net */
  /* complément : la balance montre un total ; net = chiffre lu − (ce qu'elle montrait − ce qui était noté pour cet aliment) */
  const mel = finMelange(t), parTotal = !!raj || s.lecture !== 'net' && i <= mel && !l.avant;
  /* vise : ce qu'on demande de charger ; cible : ce sur quoi le poids est jugé (la même chose, sauf pour un complément) */
  const vise = raj ? deja + raj.kg : cibles[i], avant = raj ? baseRajout(raj) - deja : cumulAvant(ch, i, mel), totalCible = avant + vise,
    cible = cibleJugee(t, ch, i, vise, s), e = ecartsDe(t, l, i, cible, s), base = parTotal ? avant : 0,
    estMin = !!e.regle && e.regle.id === 'mineral', max = estMin ? mineralPlusDe(cible, s) : null,
    mineral = !e.regle && estVL(t) && estMineral(t, l, i) ? mineralTxt(cible, s) : null, pct = toleranceDe(l, cible, s);
  /* ce qui est bon : en kilos pour un aliment à consigne, sinon l'ancienne tolérance */
  const bonHtml = raj || !e.regle ? '' : estMin ? (max === null ? '' : `<div class="mg-ct mg-minmax mg-bonde"><b>Pas plus de ${kg(base + max)} kg.</b></div>`)
    : `<div class="mg-ct mg-bonde">Bon de ${kg(base + cible - e.moins)} à ${kg(base + cible + e.plus)} kg.</div>`;
  /* v0.5.6b (Kevin, 07/12) : photo de l'écran OBLIGATOIRE avant de pouvoir taper le chiffre (pas de triche) */
  const photoOblig = photoObligatoire(t);
  zone.innerHTML = `<div class="mg-cours mg-gros">
    <div class="mg-etape">Aliment ${i + 1} sur ${t.lignes.length}${estPetit(l, cible, s) ? ' · petit ingrédient' : ''}</div>
    <div class="mg-tete3"><div class="mg-alim">${esc0(l.aliment)}${l.lot ? ` <small>(${esc0(LOT_NOM[l.lot] || l.lot)})</small>` : ''}</div>
      <div class="mg-kg">${kg(parTotal ? totalCible : vise)} <span>kg</span></div></div>
    ${consigneHtml(e.regle)}
    <div class="mg-ct">${raj ? (baseRajout(raj) ? `<b>Ajoute ${kg(raj.kg)} kg, sans remettre à zéro.</b> La balance montrait ${kg(raj.base)} : elle doit montrer ${kg(totalCible)}. Puis la photo.` : `<b>Fais la tare (zéro), ajoute ${kg(raj.kg)} kg</b>, puis la photo.`) : parTotal ? `La pesée doit afficher ce total (dont ${kg(vise)} kg à charger).` : 'Fais la tare (zéro), charge, puis la photo.'}${raj || e.regle ? '' : ` Tolérance ± ${pct.toLocaleString('fr-FR')} %${plancherVL(t, l) ? `, ${TOL_VL_KG} kg au moins` : ''}.`}</div>
    ${bonHtml}${mineral ? `<div class="mg-ct mg-minmax"><b>Minéral : ${mineral}.</b></div>` : ''}
    ${raj && baseRajout(raj) ? '<button class="mg-lien" id="mg-raz" type="button">La balance était revenue à zéro</button>' : ''}
    <div class="mg-ph" data-photo></div>
    <div class="mg-lu" id="mg-lu" aria-live="polite"></div>
    <div id="mg-ecart" class="mg-ecart"></div><div id="mg-manque" class="mg-manque"></div>
    <div class="mg-panne" id="mg-panne"></div>
    <div class="mg-saisie" id="mg-saisie"><label class="mg-lab" for="mg-val">${parTotal ? 'Total affiché par la balance, en kg' : 'Poids affiché par la balance, en kg'}</label>
      <input id="mg-val" class="mg-champ" inputmode="${vise < 100 ? 'decimal' : 'numeric'}" autocomplete="off" disabled>
      <button class="mg-blanc" id="mg-ok" type="button" disabled>Garder ce poids</button></div>
    ${raj ? '<button class="mg-lien" id="mg-plus" type="button">Je ne peux plus en rajouter</button><button class="mg-lien" id="mg-rajretour" type="button">Retour</button>' : '<button class="mg-lien" id="mg-zero" type="button">Pas chargé (0 kg)</button>'}</div>`;
  const inp = zone.querySelector('#mg-val'), bOk = zone.querySelector('#mg-ok'), mode = zone.closest('.mg-mode');
  /* v0.6.3 : l'écran se peint d'après la pesée gardée (ch.sais) : Stop, Réduire, un appel ou un rechargement ne perdent rien */
  const lu = zone.querySelector('#mg-lu'), panne = zone.querySelector('#mg-panne'), manque = zone.querySelector('#mg-manque');
  let S = saisieDe(ch, i), RAISONS_OUVERT = false;
  if (S.ph && !photoDe(S)) { ch.sais = S = Object.assign(saisieVide(i), {perdue: true}); store.ecrire(ch); }
  zone.inert = !!E.enEnvoi;
  const calc = () => {
    const v = nombre(inp.value), z = zone.querySelector('#mg-ecart');
    if (v === null) { z.textContent = ''; bOk.disabled = true; return null; }
    const net = parTotal ? v - avant : v;
    if (raj && net <= deja) { z.className = 'mg-ecart ko'; z.textContent = `La balance ne montre rien de plus${baseRajout(raj) ? ' qu\'avant (' + kg(raj.base) + ' kg)' : ''}. Ajoute, puis reprends la photo.`; bOk.disabled = true; return null; }
    const j = juger(t, ch, i, cible, net, s), hors = j.etat !== 'ok', reste = t.calcul === 'appli' && !estMin && ch.lignes.some((x, k) => !x && k !== i);
    z.className = 'mg-ecart ' + (hors ? 'ko' : 'ok');
    z.textContent = net < 0 ? 'Le total est plus petit que le cumul déjà chargé : vérifie le chiffre.'
      : !hors ? `Prévu ${kg(cible)} kg · OK` : net < cible ? `Prévu ${kg(cible)} kg · hors tolérance : il manque ${kg(cible - net)} kg`
        : `Prévu ${kg(cible)} kg · hors tolérance : ${kg(net - cible)} kg de trop${reste ? ' : si tu le gardes, les aliments suivants seront augmentés pour garder la ration' : ''}`;
    bOk.disabled = net < 0 || (!photoDe(S) && !S.raison && photoOblig);
    return {v, net, hors, etat: j.etat, kg: j.kg, retirer: j.etat === 'trop' && j.retirer};
  };
  const taper = raison => { S.tape = true; S.val = ''; S.manque = S.trop = false; if (raison) S.raison = raison; store.ecrire(ch); peindre(); inp.focus(); };
  const peindre = () => {
    S = saisieDe(ch, i); majTete();
    const photo = photoDe(S), libre = S.tape || (!S.ph && !photoOblig);
    if (raj && S.etat === 'lu' && S.auto && S.lu.nombre - avant <= deja) S.auto = false;
    if (mode) { const la = !!S.ph || S.tape; if (la && !mode.classList.contains('mg-devant')) window.scrollTo(0, 0); mode.classList.toggle('mg-devant', la); }
    zone.querySelector('.mg-gros').classList.toggle('mg-e4', !!S.ph);
    zone.querySelector('#mg-saisie').classList.toggle('hide', !libre || !!S.manque || !!S.trop);
    inp.disabled = !libre;
    inp.value = libre ? S.val : S.etat === 'lu' ? String(arrKg(S.lu.nombre)) : '';
    inp.placeholder = libre && !S.ph && !S.raison ? kg(parTotal ? totalCible : vise) : '';
    const x = calc();
    /* une question gardée qui ne va plus avec le poids (cible ou premier aliment changés) est oubliée */
    if (x && (S.manque && x.etat !== 'manque' || S.trop && !x.retirer)) { S.manque = S.trop = false; store.ecrire(ch); }
    const auto = S.etat === 'lu' && !S.tape && S.auto && !S.manque && !S.trop;
    if (S.etat === 'lecture') lu.textContent = 'Je lis la photo…';
    else if (S.etat === 'verif') { lu.textContent = 'Je vérifie…'; verifier(ch); }
    else if (S.etat === 'lu' && !S.tape) {
      /* v0.5.9 (Kevin, 10/12) : « J'ai lu 2 915 kg » → C'est bon / Je tape le poids ; v0.6.4 : le nom de l'aliment à côté du chiffre */
      /* v0.6.7 (Kevin, 26/12) : un poids sûr se garde tout seul ; « C'est bon » reste pour le cas D, ou si la garde a échoué */
      lu.innerHTML = `<div class="mg-jailu">J'ai lu <b>${kg(S.lu.nombre)} kg</b> · ${esc0(l.aliment)}${S.cas === 'D' ? '<div class="mg-regarde">Regarde bien la balance.</div>' : ''}</div>
        ${S.manque || S.trop || auto ? '' : '<button class="mg-blanc mg-bon" id="mg-bon" type="button">C\'est bon</button><button class="mg-btn mg-haut" id="mg-tape" type="button">' + (S.cas === 'D' ? 'Je tape le poids' : 'Corriger') + '</button>'}`;
      lu.querySelector('#mg-bon')?.addEventListener('click', () => valider());
      lu.querySelector('#mg-tape')?.addEventListener('click', () => taper(''));
    } else if (S.etat === 'pas_lu') lu.innerHTML = S.tape ? 'Je n\'arrive pas à lire. <b>Tape le poids affiché sur la balance.</b> La photo est gardée.' : '<b>Je n\'arrive pas à lire. Reprends la photo.</b>';
    else if (S.tape) lu.textContent = S.ph ? 'Tape le chiffre net affiché sur la pesée.' : 'Tape le chiffre net affiché sur la pesée. Il sera marqué « tapé, sans photo ».';
    else lu.textContent = S.perdue ? 'La photo n\'a pas pu être gardée. Reprends-la.' : S.complete ? `Ajoute ${kg(S.complete)} kg, sans remettre à zéro. Puis reprends la photo.`
      : S.retire ? `Retire ${kg(S.retire)} kg${estMin ? ' au seau' : ''}, sans remettre à zéro. Puis reprends la photo.` : '';
    if (S.nonGardee && photo) lu.insertAdjacentHTML('beforeend', '<div class="mg-note w">Mémoire du téléphone pleine : la photo n\'est pas encore gardée. Valide avant de fermer l\'appli.</div>');
    /* appareil en panne : seulement après avoir essayé la photo ; jamais montré dans le cas normal */
    const bloque = S.essaye && !S.tape && (!S.ph ? photoOblig : S.etat === 'pas_lu');
    panne.innerHTML = !bloque ? '' : S.ph ? '<button class="mg-lien" type="button" data-panne="tape">Je ne peux pas reprendre la photo : je tape le poids</button>'
      : !RAISONS_OUVERT ? '<button class="mg-lien" type="button" data-panne="ouvrir">L\'appareil photo ne marche pas</button>'
        : `<div class="mg-q2">Pourquoi pas de photo ?</div><div class="mg-raisons">${RAISONS_PESEE.map(x => `<button class="mg-btn" type="button" data-raison="${esc0(x)}">${esc0(x)}</button>`).join('')}</div>`;
    const corr = '<button class="mg-btn mg-haut" id="mg-tape" type="button">Corriger</button>';
    manque.innerHTML = S.manque && x ? `<div class="mg-q2">Il manque ${kg(x.kg)} kg : complète</div><button class="mg-blanc" type="button" data-manque="complete">Je complète</button><button class="mg-btn mg-haut" type="button" data-manque="continue">Je continue</button>${corr}`
      : S.trop && x ? `<div class="mg-q2 mg-retire${estMin ? ' rouge' : ''}">Retire ${kg(x.kg)} kg${estMin ? ' au seau' : ''}</div><button class="mg-blanc" type="button" data-manque="retire">J'ai retiré : nouvelle photo</button><button class="mg-btn mg-haut" type="button" data-manque="garde">Je garde ${kg(x.net)} kg</button>${corr}` : '';
    zone.querySelector('#mg-ecart').classList.toggle('hide', !!manque.innerHTML);   // la question dit déjà tout
    manque.querySelector('#mg-tape')?.addEventListener('click', () => taper(''));
    if (auto) garderSeul(S.ph);
  };
  /* le chiffre est d'abord PEINT à l'écran (2 images), puis gardé. Écran éteint ou appli cachée : ça attend que le chauffeur le voie. */
  const garderSeul = ph => {
    if (E.auto === ph) return;
    E.auto = ph;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (E.auto === ph) E.auto = null;
      const C = E.ch && E.ch.sais;
      if (E.zone !== zone || !document.body.contains(zone)) { if (E.zone && E.peindre) E.peindre(); return; }   // écran refait entre-temps
      if (document.hidden) { garderSeul(ph); return; }
      if (!zone.getClientRects().length) return;                              // le chauffeur est sur un autre écran : rien n'est gardé, le chiffre l'attend
      if (C && C === S && S.ph === ph && S.etat === 'lu' && S.auto && !S.tape && !S.manque && !S.trop && !E.enEnvoi) valider();
    }));
  };
  panne.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.raison) taper(b.dataset.raison); else if (b.dataset.panne === 'tape') taper(''); else { RAISONS_OUVERT = true; peindre(); }
  });
  /* manque : le chauffeur complète (nouvelle photo, sans tare) ou continue ; trop : il retire (nouvelle photo) ou garde */
  manque.addEventListener('click', e => {
    const b = e.target.closest('[data-manque]'); if (!b || E.enEnvoi) return;
    if (b.dataset.manque === 'continue') { valider({manqueVu: true}); return; }
    if (b.dataset.manque === 'garde') { valider({tropVu: true}); return; }
    const x = calc();
    ch.sais = Object.assign(saisieVide(i), b.dataset.manque === 'retire' ? {retire: x ? arrKg(x.kg) : 0} : {complete: x ? arrKg(x.kg) : 0}, S.raison ? {tape: true, raison: S.raison} : {});
    E.photo = null; store.ecrire(ch); dessiner(); window.scrollTo(0, 0);
  });
  inp.addEventListener('input', () => { S.val = inp.value; store.ecrire(ch); calc(); majTete(); });
  const bloc = zone.querySelector('[data-photo]');
  bloc.addEventListener('click', e => { if (e.target.closest('button, label') && !S.essaye && (!S.ph || S.etat === 'pas_lu')) { S.essaye = true; store.ecrire(ch); peindre(); } });
  const recevoir = r => recevoirPhoto(ch.id, i, zone, r);
  E.zone = zone; E.peindre = peindre;
  peindre();
  const titre = 'Photo de la balance · ' + l.aliment;
  photoEtape(CTX, bloc, {cle: `pesee_${t.id}_${i + 1}`, titre, aide: 'Le chiffre bien droit, sans reflet.',
    obligatoire: photoOblig ? 'oui' : 'non', lireChiffre: true, afficheur: '7seg', pas: s.pasBalance, surChange: recevoir,
    photoInitiale: photoDe(S), dejaLue: S.etat !== 'lecture'})
    .then(recevoir).catch(() => {});
  const bPhoto = bloc.querySelector('.pe-prendre span'); if (bPhoto && !S.ph) bPhoto.textContent = titre;   // bloc du socle : le nom de l'aliment sur le bouton
  /* v0.6.3 : la pesée est d'abord GARDÉE dans la file du téléphone (photo comprise), puis envoyée ; l'aliment suivant ne vient qu'après */
  const valider = async (o = {}) => {
    if (E.enEnvoi) return;
    const x = o.zero ? {v: parTotal ? avant : 0, net: 0, hors: cible > 0} : calc();
    if (!x || x.net < 0) { if (S.auto) { S.auto = false; store.ecrire(ch); peindre(); } return; }
    const photo = photoDe(S);
    if (!o.zero && !photo && !S.raison && photoOblig) { msg('Prends d\'abord la photo de l\'écran de pesée.', 'w'); return; }
    if (!o.zero && !o.manqueVu && x.etat === 'manque') { S.manque = true; S.trop = false; store.ecrire(ch); peindre(); return; }
    if (!o.zero && !o.tropVu && x.retirer) { S.trop = true; S.manque = false; store.ecrire(ch); peindre(); return; }
    if (raj && x.net <= deja) return;
    const luKg = photo && S.etat === 'lu' ? S.lu.nombre : null, marque = o.zero ? '' : !photo ? 'tapé, sans photo' : S.etat === 'lu' && !S.tape ? 'lu' : 'tapé';
    const avantComp = compenser(t, ch, ciblesBase(t, ch), s);
    /* un complément garde la cible montrée et le transfert de la première pesée */
    const prem = raj && ch.lignes[i].cible !== undefined ? ch.lignes[i] : null;
    const ligne = lignePesee(t, i, x.net, prem ? prem.cible : cible, s, {transfert: raj ? ch.lignes[i].transfert || 0 : transfertDe(avantComp, i), lu: luKg, saisi: x.v, marque, confiance: photo && S.brut ? S.brut.confiance : undefined, luTel: photo && S.brut && S.brut.nombre !== null ? S.brut.nombre : undefined, cas: photo ? S.cas : '', seq: raj ? ch.lignes[i].seq : ch.seq + 1, corrige: luKg !== null && Math.round(luKg) !== Math.round(x.v),
      raison: o.zero ? 'pas chargé' : photo ? (raj ? 'complément' : '') : 'tapé, sans photo' + (S.raison ? ' : ' + S.raison : '')});
    /* aliment déjà pesé puis annulé : le serveur ne prend plus de « pesee » pour lui, la nouvelle pesée part par « corriger » */
    const refaite = !!raj || ch.nCorr[i] > 0, m = refaite ? S.envoiCorr = envoiCorrection(ch, i, S.envoiCorr, false, ligne.net) : null;
    ligne._id = refaite ? m._id : S.envoi || (S.envoi = nid()); if (refaite) ligne.corr = true;
    const envoi = Object.assign({_ecriture: true, _file: true, _id: ligne._id}, champsPesee(t, ch, i, ligne, photo, parTotal ? 'total' : 'net'), refaite ? {n: m.n, annule: false} : {});
    store.ecrire(ch);
    E.enEnvoi = true; zone.inert = true;
    const stop = patienter(); let rep;
    try { rep = await api(refaite ? 'corriger' : 'pesee', envoi); }
    catch (e) { stop(); E.enEnvoi = false; S.auto = false; store.ecrire(ch); dessiner(); msg(echecTxt(e, 'Poids', `${l.aliment}, ${kg(ligne.net)} kg`, 'valide à nouveau'), 'w'); return; }
    stop(); E.enEnvoi = false;
    const C = E.ch && E.ch.id === ch.id ? E.ch : ch;                   // l'écran a pu être rouvert pendant ce temps
    ligne.env = rep && rep.enAttente ? 'garde' : 'parti'; ligne.ev = C.ev = Math.max(C.ev || 0, C.seq) + 1;
    if (!raj) C.seq = ligne.seq; C.lignes[i] = ligne; if (!o.zero) { C.balance = x.v; C.balanceI = i; } delete C.annul[i]; C.sais = null; E.photo = null;
    if (refaite) C.nCorr[i] = Math.max(C.nCorr[i] || 0, m.n);
    C.vu = marque === 'lu' ? i : null;
    suite(C, t, s, i, avantComp, raj ? 'rajouter' : 'peser');
    if (o.puis !== undefined && !C.lignes[o.puis]) { C.i = o.puis; C.phase = 'pesee'; }   // le chauffeur avait touché un autre aliment
    store.ecrire(C); dessiner(); window.scrollTo(0, 0);
  };
  /* un poids montré et pas encore noté (question, « C'est bon ») : toucherLigne le demande */
  E.attente = () => {
    const x = (S.manque || S.trop || S.etat === 'lu' && !S.tape) && calc();
    return x && x.net >= 0 && (photoDe(S) || S.raison || !photoOblig) ? {v: x.v, etat: x.etat, noter: j => valider({manqueVu: true, tropVu: true, puis: j})} : null;
  };
  bOk.addEventListener('click', () => valider());
  zone.querySelector('#mg-plus')?.addEventListener('click', () => { if (!E.enEnvoi) fermerRajout(t, ch, true); });
  zone.querySelector('#mg-rajretour')?.addEventListener('click', () => { if (!E.enEnvoi) fermerRajout(t, ch, false); });
  zone.querySelector('#mg-raz')?.addEventListener('click', () => { ch.raj.zero = true; if (S.ph && S.brut && !S.val) { S.tape = false; trancher(ch); } store.ecrire(ch); dessiner(); });
  zone.querySelector('#mg-zero')?.addEventListener('click', () => { if (confirm(`${l.aliment} : pas chargé du tout (0 kg) ?`)) valider({zero: true}); });
}
const RAISONS_PESEE = ['Appareil photo en panne', 'L\'appareil ne s\'ouvre pas', 'Écran de la balance abîmé'];

function dessinerEtapeAvant(zone, t, ch) {
  const l = t.lignes[ch.i];
  zone.innerHTML = `<div class="mg-cours"><div class="mg-cl">Avant l'ingrédient ${ch.i + 1} (${esc0(l.aliment)})</div><div class="mg-ct">${esc0(l.avant)}</div>
    <button class="mg-blanc" id="mg-av">C'est fait</button></div>`;
  zone.querySelector('#mg-av').addEventListener('click', () => { ch.avantFait[ch.i] = hm(new Date()); ch.etapes.push({etape: l.avant, heure: hm(new Date())}); ch.phase = 'pesee'; store.ecrire(ch); dessiner(); });
}

function dessinerMelange(zone, t, ch, s) {
  const reste = ch.melangeDebut + s.melange * 60000 - Date.now();
  zone.innerHTML = `<div class="mg-cours"><div class="mg-cl">Temps de mélange imposé : ${s.melange} min</div>
    <div class="mg-big" id="mg-mel">${mmss(Math.max(0, reste))}</div>
    <button class="mg-blanc" id="mg-melok" ${reste > 0 ? 'disabled' : ''}>${reste > 0 ? 'Mélange en cours…' : 'Mélange fini'}</button></div>`;
  zone.querySelector('#mg-melok').addEventListener('click', () => {
    ch.melangeFin = Date.now(); ch.finChargement = Date.now(); avancer(ch, t); E.info = null;
    store.ecrire(ch); dessiner();
  });
}

/* v0.5.9 (Kevin, 10/12) : ⏸️ Stop = mélangeuse éteinte ; le temps de pause est noté à part */
function dessinerPause(zone, t, ch) {
  zone.innerHTML = `<div class="mg-cours mg-pause"><div class="mg-cl">⏸️ Mélangeuse arrêtée</div>
    <div class="mg-big" id="mg-pausechrono">${mmss(Date.now() - ch.pauseDebut)}</div>
    <div class="mg-ct">Le chrono du chargement est arrêté. Le temps de pause est noté à part.</div>
    <button class="mg-grand" id="mg-rallume" type="button">▶️🚜 Je rallume et je continue ma ration</button></div>`;
  zone.querySelector('#mg-rallume').addEventListener('click', () => {
    const d = Date.now() - ch.pauseDebut;
    ch.pauseMs = (ch.pauseMs || 0) + d;
    if (ch.phase === 'melange' && ch.melangeDebut) ch.melangeDebut += d;   // le mélange reprend là où il s'était arrêté
    ch.pauseDebut = null; store.ecrire(ch); dessiner();
  });
}
/* v0.6.4 (Kevin, 25/12), écran 7 : toucher l'état de l'auge = la distribution commence ; « Terminé » = elle est finie (heures et durée
   enregistrées). « Ça chauffait ? » seulement s'il en restait, sans bloquer. Part gardée pour un autre lot (ex. la prépa vêlage prise sur
   la 1re mélangeuse VL) comme avant. */
const AUGE = {vide: 'vide', un_peu: 'il en restait un peu', beaucoup: 'il en restait beaucoup'};
/* v0.6.8 : après les vaches, la suite pour le box 3 (paille, ZeoBooster) reste à l'écran pendant et après la distribution (serveur d'avant) */
function suiteBox3(t, ch) {
  const l = !(t.autreLot && Array.isArray(t.autreLot.parBox)) && t.autreLot && Number(ch.autreKg) > 0 ? (t.etapesFin || []).slice(2) : [];
  return l.length ? `<div class="mg-note i" data-box3><b>Après les vaches :</b>${l.map(e => `<br>• ${esc0(e)}`).join('')}</div>` : '';
}

/* ---------- 0.7.3 : le chauffeur guidé pour la prépa (box 2 et 3) ----------
   Serveur à jour : autreLot porte parBox, paille, zeo, melangeMin. Étapes, toutes gardées dans le chargement (fermer puis rouvrir : la même) :
   garder (auge) → ch.distribDebut ; « Vaches servies » → ch.servi ; « C'est ajouté » → ch.ajoute ; minuteur → ch.melFini ; « Fait » par box → ch.boxFaits ;
   puis « Terminé ». Kilos gardés changés : paille, ZeoBooster et box à la même échelle. 0 kg gardé : plus rien de tout ça. */
const POUR_BOX = 'les box 2 et 3';
function guideDe(t, ch) {
  const al = t.autreLot; if (!al || !Array.isArray(al.parBox)) return null;
  const garde = Number(ch.autreKg === undefined ? al.kg : ch.autreKg) || 0;
  if (!(garde > 0) || !(Number(al.kg) > 0)) return null;
  const f = garde / Number(al.kg), tous = al.parBox.filter(b => Number(b.vaches) > 0), total = Math.round(al.parBox.reduce((a, b) => a + (Number(b.kg) || 0), 0) * f);
  let reste = total;
  const boxes = tous.map((b, i) => { const k = i === tous.length - 1 ? reste : Math.round((Number(b.kg) || 0) * f); reste -= k; return {box: b.box, vaches: Number(b.vaches), kg: k}; });
  const m = al.melangeMin === undefined || al.melangeMin === '' ? 3 : Number(al.melangeMin);
  return {garde, paille: arrKg((Number(al.paille) || 0) * f), zeo: arrKg((Number(al.zeo) || 0) * f), boxes, ms: (m > 0 ? m : 0) * 60000};
}
const ajouts = g => [g.paille > 0 ? `${kg(g.paille)} kg de paille` : '', g.zeo > 0 ? `${kg(g.zeo)} kg de ZeoBooster` : ''].filter(Boolean).join(' et ');
function garderTxt(g) {
  const q = [g.paille > 0 ? 'la paille' : '', g.zeo > 0 ? 'le ZeoBooster' : ''].filter(Boolean).join(' et ');
  return `N'oublie pas de garder ${kg(g.garde)} kg pour ${POUR_BOX}${q ? ', ajouter ' + q : ''}.`;
}
const noterEtape = (ch, etape, quand) => ch.etapes.push({etape, heure: hm(new Date(quand || Date.now()))});
/* l'étape en cours ; un minuteur fini pendant que l'appli était fermée est noté ici */
function etapePrepa(ch, g) {
  if (!ch.servi) return 'vaches';
  if (g.paille > 0 || g.zeo > 0) {
    if (!ch.ajoute) return 'ajout';
    if (!ch.melFini && g.ms) {
      if (Date.now() < ch.ajoute + g.ms) return 'minuteur';
      ch.melFini = ch.ajoute + g.ms; noterEtape(ch, 'Mélange prépa fini', ch.melFini); store.ecrire(ch);
    }
  }
  return g.boxes.some(b => !(ch.boxFaits || {})[b.box]) ? 'box' : 'fini';
}
/* à zéro : le téléphone vibre (même sur un autre écran de l'appli) et l'écran passe aux box */
function armerSonnerie(ch, g) {
  clearTimeout(E.sonnerie);
  E.sonnerie = setTimeout(() => {
    const C = E.ch; if (!C || C.id !== ch.id || C.fini || C.melFini) return;
    try { if (navigator.vibrate) navigator.vibrate([400, 200, 400]); } catch (e) {}
    if (EL && document.body.contains(EL) && /^(chargement|detail)$/.test(E.onglet)) dessiner();
  }, Math.max(0, ch.ajoute + g.ms - Date.now()) + 50);
}
/* la paille et le ZeoBooster donnés : notés une seule fois (id fixe du chargement), sans jamais bloquer */
function noterPrepa(t, ch, g) {
  if (!g.boxes.length) return;   // un nombre de vaches manque : le serveur n'a pas de part par box
  const id = 'ppd-' + ch.id, al = t.autreLot;
  Promise.resolve().then(() => CTX.api('prepa.donnee', {_ecriture: true, _file: true, _id: id, id, box: 'prepa', date: ch.date, heure: hm(new Date(ch.ajoute)),
    vaches: g.boxes.reduce((a, b) => a + b.vaches, 0), jours: al.jours, paille: g.paille, zeo: g.zeo}))
    .catch(e => { const C = E.ch && E.ch.id === ch.id ? E.ch : ch; C.prepaRefus = String(e && e.message || e); store.ecrire(C); msg('Paille et ZeoBooster pas notés : ' + C.prepaRefus + ' Continue. Préviens Kevin.', 'w'); });
}
const boxServis = (ch, g) => g.boxes.filter(b => (ch.boxFaits || {})[b.box]).map(b => `<div class="mg-lu">✔ Box ${esc0(b.box)} servi</div>`).join('');
/* « kg gardés » tapé : champ vide ou illisible = l'ancien nombre reste ; 0 se confirme (box, paille et minuteur disparaissent) */
const gardeAvant = champ => Math.max(0, nombre(champ.defaultValue) || 0);   // le nombre montré avant la saisie
function saisirGarde(champ, ch, pourQui) {
  const v = nombre(champ.value), avant = gardeAvant(champ);
  if (v === null || v < 0 || (v === 0 && avant > 0 && !confirm(`Tu ne gardes rien pour ${pourQui} ?`))) { ch.autreKg = avant; champ.value = String(avant); return false; }
  ch.autreKg = v; champ.defaultValue = champ.value; return true;
}
/* la question attend un instant après la sortie du champ : le toucher qui l'a fait quitter doit compter. Le bouton touché appelle d'abord valider(). */
function brancherGarde(champ, ch, pourQui, apres) {
  if (!champ) return () => {};
  let attente = null;
  const valider = () => { clearTimeout(attente); if (champ.isConnected) apres(saisirGarde(champ, ch, pourQui)); };
  champ.addEventListener('change', () => { attente = setTimeout(valider, 300); });
  return valider;
}
/* les écrans après « Vaches servies » */
function ecranPrepa(zone, t, ch, g, etape, couloirs) {
  const champ = `<label class="mg-lab" for="mg-autre">kg gardés (0 : pas de prépa)</label><input id="mg-autre" class="mg-champ" inputmode="numeric" autocomplete="off" value="${esc0(String(ch.autreKg))}">`;
  let h;
  if (etape === 'ajout') h = `<div class="mg-gros">Il reste environ ${kg(g.garde)} kg dans la mélangeuse. Ajoute ${ajouts(g)}.</div>
      <button class="mg-blanc" id="mg-ajoute" type="button">C'est ajouté</button>${champ}`;
  else if (etape === 'minuteur') h = `<div class="mg-cl">Mélange pour ${POUR_BOX}</div><div class="mg-minuteur" id="mg-prepachrono">${mmss(ch.ajoute + g.ms - Date.now() + 999)}</div>
      <button class="mg-lien" id="mg-passer" type="button">Passer</button>`;
  else if (etape === 'box') { const b = g.boxes.find(x => !(ch.boxFaits || {})[x.box]);
    h = `${boxServis(ch, g)}<div class="mg-gros mg-boite">Box ${esc0(b.box)} : ${kg(b.kg)} kg</div><div class="mg-lu">${b.vaches} vache${b.vaches > 1 ? 's' : ''}</div>
      <button class="mg-blanc" id="mg-boxfait" data-box="${esc0(b.box)}" type="button">Fait</button>`; }
  else h = `${boxServis(ch, g)}${finHtml()}`;
  zone.innerHTML = `<div class="mg-cours" data-prepa="${etape}">${h}</div>`;
  const refaire = () => { store.ecrire(ch); dessiner(); window.scrollTo(0, 0); };
  /* pas de redessin tant qu'il reste une prépa : le toucher qui fait quitter le champ (« C'est ajouté ») ne doit pas se perdre */
  const valider = brancherGarde(zone.querySelector('#mg-autre'), ch, POUR_BOX, ok => {
    if (!ok) return;
    const neuf = guideDe(t, ch); if (!neuf) return refaire();
    Object.assign(g, neuf); store.ecrire(ch); zone.querySelector('.mg-gros').textContent = `Il reste environ ${kg(g.garde)} kg dans la mélangeuse. Ajoute ${ajouts(g)}.`;
  });
  zone.querySelector('#mg-ajoute')?.addEventListener('click', () => {
    valider(); if (ch.ajoute || !(Number(ch.autreKg) > 0)) return;
    ch.ajoute = Date.now(); noterEtape(ch, `Ajouté : ${ajouts(g)}`); store.ecrire(ch); noterPrepa(t, ch, g); refaire();
  });
  zone.querySelector('#mg-passer')?.addEventListener('click', () => {
    if (!confirm('Le mélange n\'est pas fini. Passer quand même ?')) return;
    clearTimeout(E.sonnerie); ch.melFini = Date.now(); noterEtape(ch, 'Mélange prépa passé avant la fin'); refaire();
  });
  zone.querySelector('#mg-boxfait')?.addEventListener('click', e => {
    const b = g.boxes.find(x => String(x.box) === e.currentTarget.dataset.box);
    (ch.boxFaits = ch.boxFaits || {})[b.box] = Date.now(); noterEtape(ch, `Box ${b.box} : ${kg(b.kg)} kg`); refaire();
  });
  if (etape === 'minuteur') armerSonnerie(ch, g);
  brancherFin(zone, t, ch);
}
/* « Terminé » moins d'une minute après le début de la distribution : on redemande */
const finHtml = () => E.finTot ? `<div class="mg-gros">Tu viens de commencer à distribuer. C'est vraiment fini ?</div>
    <button class="mg-blanc" id="mg-finoui" type="button">Oui, c'est fini</button><button class="mg-blanc" id="mg-finnon" type="button">Non, je continue</button>`
  : '<button class="mg-blanc" id="mg-fin" type="button">Terminé</button>';
function brancherFin(zone, t, ch) {
  zone.querySelector('#mg-fin')?.addEventListener('click', () => {
    if (Date.now() - (ch.distribClic || ch.distribDebut || 0) < 60000) { E.finTot = ch.id; dessiner(); return; }
    terminer(t, ch);
  });
  zone.querySelector('#mg-finoui')?.addEventListener('click', () => { E.finTot = null; terminer(t, ch); });
  zone.querySelector('#mg-finnon')?.addEventListener('click', () => { E.finTot = null; dessiner(); });
}
function dessinerDistribution(zone, t, ch) {
  const etapes = t.etapesFin && t.etapesFin.length ? t.etapesFin : ['Distribuer'], al = t.autreLot, debut = ch.distribDebut;
  if (al && ch.autreKg === undefined) ch.autreKg = al.kg;
  if (E.finTot !== ch.id) E.finTot = null;
  const g = guideDe(t, ch), etape = g && debut ? etapePrepa(ch, g) : '', guidable = !!(al && Array.isArray(al.parBox));
  if (etape && etape !== 'vaches') return ecranPrepa(zone, t, ch, g, etape);
  const choix = (attr, liste, v) => liste.map(([k, x]) => `<button class="mg-choix" type="button" data-${attr}="${k}" aria-pressed="${v === k}">${esc0(x)}</button>`).join('');
  const auge = `<div class="mg-q2">Auge avant de distribuer</div><div class="mg-auge">${choix('auge', [['vide', 'Vide'], ['un_peu', 'Il en restait un peu'], ['beaucoup', 'Il en restait beaucoup']], ch.augeAvant)}</div>`;
  const ns = nordSudCh(t, ch);
  const couloirs = ns ? `<div class="mg-2 mg-ns">${[['nord', 'Nord'], ['sud', 'Sud']].map(([k, x]) => `<label class="mg-lab">${x} (kg)<input id="mg-${k}" class="mg-champ" inputmode="numeric" autocomplete="off" value="${ns[k]}"></label>`).join('')}</div>` : '';
  zone.innerHTML = !debut ? `<div class="mg-cours"><div class="mg-cl">Distribution</div>
      ${guidable ? `<div class="mg-gros" id="mg-garder">${g ? esc0(garderTxt(g)) : 'Distribue aux vaches.'}</div>` : etapes.map(e => `<div class="mg-ct">• ${esc0(e)}</div>`).join('')}
      ${al ? `<label class="mg-lab" for="mg-autre">kg gardés pour ${esc0(guidable ? POUR_BOX : al.nom)} (${esc0(al.vaches || '?')} vaches, ${esc0(al.jours)} jours)</label>
        <input id="mg-autre" class="mg-champ" inputmode="numeric" autocomplete="off" value="${esc0(String(ch.autreKg))}">
        <div class="mg-mut">0 si tu n'en gardes pas aujourd'hui.</div>` : ''}
      ${couloirs}${auge}<div class="mg-ct">Touche l'état de l'auge : la distribution commence.</div></div>`
    : `<div class="mg-cours"><div class="mg-cl">Distribution en cours depuis ${hFr(hm(new Date(debut)))}</div>
      <div class="mg-big" id="mg-distchrono">${mmss(Date.now() - debut)}</div>
      ${al ? `<div class="mg-ct">${kg(ch.autreKg)} kg gardés pour ${esc0(guidable ? POUR_BOX : al.nom)}.</div>` : ''}${suiteBox3(t, ch)}
      ${couloirs}${auge}
      ${ch.augeAvant && ch.augeAvant !== 'vide' ? `<div class="mg-q2">Ça chauffait ?</div><div class="mg-2">${choix('chauffe', [['oui', 'Oui'], ['non', 'Non']], ch.augeChauffe)}</div>` : ''}
      <div class="mg-q2">Heure de distribution</div><div class="mg-heure"><button class="mg-btn" type="button" data-hd="-15" aria-label="15 minutes plus tôt">−</button><b>${hFr(hm(new Date(debut)))}</b><button class="mg-btn" type="button" data-hd="15" aria-label="15 minutes plus tard">+</button></div>
      ${g && !ch.servi ? '<button class="mg-blanc" id="mg-servi" type="button">Vaches servies</button>' : finHtml()}</div>`;
  const refaire = () => { store.ecrire(ch); dessiner(); };
  const suivreGarde = () => {
    store.ecrire(ch);
    const n = nordSudCh(t, ch); if (n) ['nord', 'sud'].forEach(k => { const x = zone.querySelector('#mg-' + k); if (x) x.value = n[k]; });
    const m = zone.querySelector('#mg-garder'), gn = guideDe(t, ch); if (m) m.textContent = gn ? garderTxt(gn) : 'Distribue aux vaches.';
  };
  /* pendant la frappe : champ vide ou 0 = l'ancien nombre reste ; 0 n'est pris qu'après confirmation (champ quitté) */
  zone.querySelector('#mg-autre')?.addEventListener('input', e => { const v = nombre(e.target.value); ch.autreKg = v > 0 ? v : gardeAvant(e.target); suivreGarde(); });
  const valider = brancherGarde(zone.querySelector('#mg-autre'), ch, guidable ? POUR_BOX : al && al.nom, suivreGarde);
  /* nord et sud : en changer un change l'autre */
  ['nord', 'sud'].forEach(k => zone.querySelector('#mg-' + k)?.addEventListener('input', e => {
    const v = nombre(e.target.value), total = Math.round(partVaches(t, ch));
    if (v === null || v < 0 || v > total) return;
    ch.nord = k === 'nord' ? Math.round(v) : total - Math.round(v); store.ecrire(ch);
    const autre = zone.querySelector('#mg-' + (k === 'nord' ? 'sud' : 'nord')); if (autre) autre.value = total - Math.round(v);
  }));
  ['nord', 'sud'].forEach(k => zone.querySelector('#mg-' + k)?.addEventListener('change', e => { const n = nordSudCh(t, ch); if (n) e.target.value = n[k]; }));
  zone.querySelectorAll('[data-auge]').forEach(b => b.addEventListener('click', () => {
    valider();
    ch.augeAvant = b.dataset.auge; if (ch.augeAvant === 'vide') ch.augeChauffe = '';
    if (!ch.distribDebut) { ch.distribDebut = ch.distribClic = Date.now(); ch.etapes.push({etape: 'Début de la distribution', heure: hm(new Date())}); }
    refaire();
  }));
  zone.querySelectorAll('[data-chauffe]').forEach(b => b.addEventListener('click', () => { ch.augeChauffe = b.dataset.chauffe; refaire(); }));
  zone.querySelectorAll('[data-hd]').forEach(b => b.addEventListener('click', () => {
    ch.distribDebut = Math.min(Date.now(), Math.max(ch.debut, debut + Number(b.dataset.hd) * 60000));
    const e = ch.etapes.find(x => x.etape === 'Début de la distribution'); if (e) e.heure = hm(new Date(ch.distribDebut));
    refaire();
  }));
  zone.querySelector('#mg-servi')?.addEventListener('click', () => { if (ch.servi) return; ch.servi = Date.now(); noterEtape(ch, 'Vaches servies'); refaire(); window.scrollTo(0, 0); });
  brancherFin(zone, t, ch);
}

/* aucun aliment pesé, tous déclarés : la mélangeuse n'est jamais dite « pesée » */
const toutDeclare = ch => { const l = ch.lignes.filter(x => x && x.net > 0); return l.length > 0 && l.every(x => x.marque === 'déclaré'); };
async function terminer(t, ch) {
  if (E.enEnvoi) return;
  ch.finId = ch.finId || nid(); store.ecrire(ch);
  ch.fin = Date.now();
  const nets = ch.lignes.map(x => x ? x.net : 0);
  const duree = Math.round(((ch.finChargementIngr || ch.finChargement || ch.fin) - ch.debut - (ch.pauseMs || 0)) / 60000);   // 1er → dernier aliment (R3), sans les pauses
  const dureeMel = ch.melangeDebut && ch.melangeFin ? Math.round((ch.melangeFin - ch.melangeDebut) / 60000) : '';
  const envoi = {_ecriture: true, _file: true, _id: ch.finId, id: ch.id, tournee: t.id, date: ch.date, chauffeur: prenom(), debut: hm(new Date(ch.debut)), finChargement: hm(new Date(ch.finChargement || ch.fin)),
    fin: hm(new Date(ch.servi || ch.fin)), dureeChargementMin: duree, dureeMelangeMin: dureeMel, dureeTotaleMin: Math.round((ch.fin - ch.debut - (ch.pauseMs || 0)) / 60000), facteurRefus: ch.facteur, noteRefus: ch.noteRefus, ration: ch.ration,
    debutDistribution: ch.distribDebut ? hm(new Date(ch.distribDebut)) : '', dureeDistributionMin: ch.distribDebut ? Math.round(((ch.servi || ch.fin) - ch.distribDebut) / 60000) : '',
    pauseMin: ch.pauseMs ? Math.round(ch.pauseMs / 60000) : '', autreLot: t.autreLot ? {code: t.autreLot.code, kg: Math.round(Number(ch.autreKg) || 0)} : null, joursLots: t.joursLots || {},
    horsTolerance: ch.lignes.filter(x => x && x.hors).length,
    /* v0.6.4 : l'auge aussi dans etapes (un serveur plus ancien la garde là) */
    etapes: ch.etapes.concat(ch.augeAvant ? [{etape: 'Auge avant : ' + AUGE[ch.augeAvant] + (ch.augeChauffe ? ', ça chauffait : ' + ch.augeChauffe : ''), heure: hm(new Date(ch.distribDebut || ch.fin))}] : []),
    augeAvant: ch.augeAvant || '', augeChauffe: ch.augeChauffe || '', origine: toutDeclare(ch) ? 'déclarée' : 'pesée',
    commande: (t.commande || {}).id || '',                               // v0.6.7 : c'était la mélangeuse préparée par Kevin
    lignes: t.lignes.map((l, i) => ({ordre: i + 1, code: l.code, aliment: l.aliment, lot: l.lot || '', ms: l.ms, net: nets[i], cibleDepart: cibleDepartDe(t, ch, i)})),
    repartition: t.repartition || {}, animauxLots: t.animauxLots || {}, jours: t.jours || 1};
  /* refonte : ce qui a été demandé, les plafonds, et la distribution nord / sud */
  const s = reglages(CTX), dem = (t.commande || {}).demande || {}, ns = nordSudCh(t, ch);
  Object.assign(envoi, {mode: dem.mode || '', totalDemande: Math.round(Number(dem.totalKg) || t.lignes.reduce((a, l, i) => a + cibleDepartDe(t, ch, i), 0)), objectifFin: dem.cible || '',
    plafondPrevu: estVL(t) ? Number(t.plafond) || s.cap : '', plafondMax: estVL(t) ? Number(t.plafondMax) || s.capMax : '', versionRation: ch.versionRation || '', sourceRation: ch.sourceRation || ''});
  if (ns) { envoi.nordKg = ns.nord; envoi.sudKg = ns.sud; ch.ns = ns; }
  /* v0.6.3 : gardée dans le téléphone d'abord ; « fini » ne s'affiche qu'ensuite, avec l'état vrai de l'envoi */
  E.enEnvoi = true;
  const stop = patienter(); let garde, rep;
  try { rep = await api('fin', envoi); garde = adopter(rep); }
  catch (e) { stop(); E.enEnvoi = false; ch.fin = null; store.ecrire(ch); dessiner(); msg(echecTxt(e, 'Fin du chargement :', `${t.court || t.titre}, ${kg(nets.reduce((a, x) => a + x, 0))} kg, finie à ${hFr(envoi.fin)}`, 'touche à nouveau « Terminé »'), 'w'); return; }
  stop(); E.enEnvoi = false;
  const C = E.ch && E.ch.id === ch.id ? E.ch : ch;
  C.fin = ch.fin; C.finId = ch.finId; C.ns = ch.ns; C.phase = 'fini'; C.fini = true; C.env = garde ? 'garde' : 'parti';
  noterFait(C, t, C.env, rep && rep.tournees ? rep : null); if (E.brut) poserPlan(E.brut);
  store.ecrire(C); signaler(); dessiner();
}

function dessinerFini(zone, t, ch) {
  const hors = ch.lignes.filter(x => x && x.hors), tapes = ch.lignes.filter(x => x && /^tapé/.test(x.marque || '')).length, decl = ch.lignes.filter(x => x && x.marque === 'déclaré').length;
  const nets = ch.lignes.map(x => x ? x.net : 0), totN = nets.reduce((a, x) => a + x, 0);
  const tr = t.autreLot && totN > 0 ? Object.assign({}, t, {repartition: {VL_BREHAND: (totN - (ch.autreKg || 0)) / totN, [t.autreLot.code]: (ch.autreKg || 0) / totN}}) : t;
  const conso = consommations(tr, nets);
  const titre = {garde: 'Chargement gardé sur le téléphone' + (navigator.onLine ? ' : envoi en cours.' : ' : il partira au retour du réseau.'), refus: 'À corriger : le serveur a refusé la fin du chargement (« ' + (ch.refus || '') + ' »). Elle est gardée sur le téléphone.',
    laisse: 'Fin du chargement pas envoyée (laissée tomber).'}[ch.env] || 'Chargement enregistré.';
  zone.innerHTML = `<div class="mg-note ${ch.env === 'garde' ? 'i' : ch.env === 'refus' || ch.env === 'laisse' ? 'w' : 'ok'}"><div class="mg-etiq">Mélangeuse ${toutDeclare(ch) ? 'DÉCLARÉE' : 'PESÉE'} · ${kg(totN)} kg</div><b>${esc0(titre)}</b>${ch.env === 'refus' ? ' <button class="mg-btn mg-voir" type="button" data-corriger>Voir</button>' : ''} Durée ${Math.round(((ch.finChargement || ch.fin) - ch.debut - (ch.pauseMs || 0)) / 60000)} min jusqu'à la distribution${ch.pauseMs ? ' (+ ' + Math.round(ch.pauseMs / 60000) + ' min de pause)' : ''}${ch.distribDebut ? ', distribution ' + Math.round((ch.fin - ch.distribDebut) / 60000) + ' min' : ''}.
      ${hors.length ? hors.length + ' écart(s) hors tolérance.' : 'Tous les écarts dans la tolérance.'}
      ${ch.ns ? `Nord ${kg(ch.ns.nord)} kg, sud ${kg(ch.ns.sud)} kg.` : ''}
      ${tapes ? tapes + ' poids tapé' + (tapes > 1 ? 's' : '') + '.' : ''}${decl ? ' ' + decl + ' aliment' + (decl > 1 ? 's' : '') + ' déclaré' + (decl > 1 ? 's' : '') + ', pas pesé' + (decl > 1 ? 's' : '') + '.' : ''}${ch.augeAvant ? ' Auge avant : ' + AUGE[ch.augeAvant] + (ch.augeChauffe ? ', ça chauffait : ' + ch.augeChauffe : '') + '.' : ''}</div>
    ${suiteBox3(t, ch)}${ch.prepaRefus ? `<div class="mg-note w">Paille et ZeoBooster pas notés : ${esc0(ch.prepaRefus)} Préviens Kevin.</div>` : ''}
    <div class="mg-mut">Une erreur dans un poids ? Déjà envoyé, préviens Kevin.</div>
    <div class="mg-plan"><div class="mg-pt">Distribué par lot (kg brut)</div>${Object.keys(conso).map(c => `<div class="mg-kv"><span>${esc0(LOT_NOM[c] || c)}</span><b>${kg(conso[c].reduce((a, x) => a + x.kg, 0))} kg</b></div>`).join('')}</div>
    ${blocDix(ch.dix)}
    <button class="mg-grand" id="mg-suiv" type="button">Retour aux mélangeuses</button>`;
  brancherDix(zone, 0);
  zone.querySelector('#mg-suiv').addEventListener('click', () => {
    E.ch = null; store.ecrire(null); E.tournee = null; E.frChoix = null; E.onglet = 'boutons'; dessiner(); window.scrollTo(0, 0);
  });
}

/* chrono : une seule minuterie pour le module */
function tic() {
  if (!EL || !document.body.contains(EL)) { clearInterval(E.minuteur); E.minuteur = null; pleinEcran(false); return; }
  const ch = E.ch, z = EL.querySelector('#mg-chrono');
  controler();
  /* v0.5.6 : hors chargement, la ration se recalcule toute seule (refus notés, mélangeuse faite ailleurs) */
  if ((!ch || ch.fini) && /^(boutons|detail)$/.test(E.onglet) && !document.hidden && !E.recharge && !E.cherche && !E.lance && Date.now() - (E.chargeA || 0) > 120000
      && !(EL.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) && !(EL.querySelector('details[open]'))) {
    E.recharge = true;
    charger().then(() => { E.recharge = false; if (!E.ch || E.ch.fini) dessiner(); }).catch(() => { E.recharge = false; });
  }
  if (z && ch) z.textContent = mmss(chronoMs(ch));
  const zm = EL.querySelector('#mg-prepachrono'); if (zm && ch && ch.ajoute && ch.t) { const g = guideDe(ch.t, ch); if (g) { const r = ch.ajoute + g.ms - Date.now(); if (r <= 0) dessiner(); else zm.textContent = mmss(r + 999); } }
  if (E.pasVerifie && confirmeMs() >= E.pasVerifie.depuis) { E.pasVerifie = null; EL.querySelector('#mg-pasverif')?.remove(); }
  const zp = EL.querySelector('#mg-pausechrono'); if (zp && ch && ch.pauseDebut) zp.textContent = mmss(Date.now() - ch.pauseDebut);
  const zd = EL.querySelector('#mg-distchrono'); if (zd && ch && ch.distribDebut && !ch.fin) zd.textContent = mmss(Date.now() - ch.distribDebut);
  if (ch && ch.phase === 'melange' && !ch.pauseDebut) {
    const s = reglages(CTX), m = EL.querySelector('#mg-mel'), b = EL.querySelector('#mg-melok'), reste = ch.melangeDebut + s.melange * 60000 - Date.now();
    if (m) m.textContent = mmss(Math.max(0, reste));
    if (b && reste <= 0 && b.disabled) { b.disabled = false; b.textContent = 'Mélange fini'; }
  }
}

/* ---------- page « Valider » (Kevin, avant 8 h) ---------- */
function dessinerValider(c) {
  const P = E.plan, s = reglages(CTX), v = P.validation || {}, bVL = (P.bouses || {}).VL_BREHAND;
  const r = regleRation(bVL ? bVL.niveau : P.bousesFeuille, P.rumination);
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Réservé à Kevin · au plus tard ${hFr(s.limite)}</div><h2>Ration à valider</h2></div>
    ${bandeauValidation(P, s)}
    <div class="mg-carte"><div class="mg-q">Proposition du jour</div><div class="mg-note ${r.t === 'o' ? 'ok' : r.t === 'w' ? 'w' : 'i'}"><b>${esc0(r.h)}</b><br>${esc0(r.p)}</div>
      <div class="mg-kv"><span>Vaches à la traite</span><b>${esc0(P.vaches || '—')}</b><span>% du jour</span><b>${P.pct ? (P.pct * 100).toLocaleString('fr-FR', {maximumFractionDigits: 1}) + ' %' : '—'}</b>
      <span>Rumination</span><b>${esc0(P.rumination || '—')} min</b><span>Bouses VL</span><b>${esc0(bVL ? bVL.niveau + ' (' + bVL.prenom + ')' : P.bousesFeuille || '—')}</b></div></div>
    <div class="mg-carte"><div class="mg-q">Ration de base (100 %, par VL)</div>
      <table class="mg-tab"><thead><tr><th>Aliment</th><th class="d">kg MS</th><th class="d">kg brut</th></tr></thead><tbody>
      ${(P.ration || []).filter(a => a.kgMS || a.kgBrut).map(a => `<tr><td>${esc0(a.aliment)}</td><td class="d">${(a.kgMS || 0).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td><td class="d">${(a.kgBrut || 0).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</td></tr>`).join('')}
      </tbody></table><div class="mg-mut">Source : feuille mélangeuse (Ration_100), lecture seule.</div></div>
    ${blocRationJour(P)}
    <div class="mg-carte"><div class="mg-q">À charger aujourd'hui</div>${(P.tournees || []).map(t => `<div class="mg-kv"><span>${esc0(t.titre)}</span><b>${kg(t.lignes.reduce((a, l) => a + l.cible, 0))} kg</b></div>`).join('')}</div>
    <label class="mg-lab" for="mg-vcom">Commentaire (facultatif)</label><textarea id="mg-vcom" class="mg-champ" rows="2"></textarea>
    ${rjChange(P) ? `<div class="mg-2"><button class="mg-grand" data-d="Validée" data-choix="calculee">Valider la ration calculée</button><button class="mg-grand gris" data-d="Validée" data-choix="feuille">Valider la feuille</button></div>
      <div class="mg-2" style="margin-top:8px"><button class="mg-grand gris" data-d="À modifier">Modifier</button><button class="mg-grand rouge" data-d="Refusée">Refuser</button></div>`
      : `<div class="mg-3"><button class="mg-grand" data-d="Validée">Valider</button><button class="mg-grand gris" data-d="À modifier">Modifier</button><button class="mg-grand rouge" data-d="Refusée">Refuser</button></div>`}
    <div id="mg-msg"></div>`;
  c.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', async () => {
    const choix = b.dataset.choix || 'feuille';
    try { const garde = adopter(await api('valider', {_ecriture: true, decision: b.dataset.d, choix, proposition: r.h + ' – ' + r.p, commentaire: c.querySelector('#mg-vcom').value})); dessiner();
      if (garde) msg('Décision : ' + GARDE_TXT, 'w'); else msg('Ration ' + (choix === 'calculee' && b.dataset.d === 'Validée' ? 'calculée validée' : b.dataset.d.toLowerCase()) + ' à ' + hFr(hm(new Date())) + '.', b.dataset.d === 'Validée' ? 'ok' : 'w'); }
    catch (e) { msg(e.message); }
  }));
}

/* v0.5 : ration du jour CALCULÉE par la base (effectif Horizon, nouvelle MS) ; les refus l'ajustent au chargement (R13). Kevin choisit. */
const rjChange = P => !!(P.rationJour && P.rationJour.change && !(P.validation && P.validation.etat === 'validee'));
function blocRationJour(P) {
  const rj = P.rationJour;
  if (!rj) return '';
  if (rj.erreur) return `<div class="mg-note w">Ration du jour pas calculée : ${esc0(rj.erreur)}</div>`;
  const ef = rj.effectif || {}, vl = (P.tournees || []).find(t => String(t.id).indexOf('VL') === 0), fr = vl ? facteurRefus(vl, P.refus) : null;
  const lignesEff = `<span>Vaches (feuille)</span><b>${esc0(ef.feuille ?? '—')}</b><span>Vaches (Horizon)</span><b>${ef.horizon !== null && ef.horizon !== undefined ? esc0(ef.horizon) + (ef.date ? ' <small>(' + esc0(ef.date.slice(8, 10) + '/' + ef.date.slice(5, 7)) + ')</small>' : '') : '<small>' + esc0(ef.erreur || 'pas d\'export') + '</small>'}</b>`;
  const ms = (rj.ms || []).filter(x => x.nouvelle).map(x => `<span>${esc0(x.nom)}</span><b>${x.vigueur ? x.vigueur.toLocaleString('fr-FR') + ' %' : '—'} → ${x.nouvelle.toLocaleString('fr-FR')} %${x.applicable ? '' : ' <small>(pas prise)</small>'}${x.aVerifier ? ' <small class="mg-ko">à vérifier</small>' : ''}</b>`).join('');
  const tot = (rj.totaux || []).filter(t => t.feuille !== t.calculee).map(t => `<span>${esc0(t.titre)}</span><b>${kg(t.feuille)} → ${kg(t.calculee)} kg</b>`).join('');
  return `<div class="mg-carte"><div class="mg-q">Ration du jour calculée par l'appli</div>
    ${rj.change ? `<div class="mg-note i">${rj.changements.map(c => esc0(c.texte)).join('<br>')}</div>` : '<div class="mg-note ok">Rien à changer : effectif et MS de la feuille à jour.</div>'}
    <div class="mg-kv">${lignesEff}${ms}${tot}</div>
    ${fr ? `<div class="mg-mut">Refus VL : ration ajustée au chargement (${pct1((fr.facteur - 1) * 100)}).</div>` : ''}
    ${P.validation && P.validation.choix === 'calculee' ? '<div class="mg-note ok">Ration calculée validée : c\'est elle qu\'on charge.</div>' : ''}</div>`;
}

/* ---------- tuile d'accueil ---------- */
function tuile(ctx) {
  const P = E.plan;
  if (!P) { if (ctx && !E.tuileCharge) { CTX = CTX || ctx; E.tuileCharge = true; charger().catch(() => {}); } return {titre: 'Mélangeuse', sous: 'plan de chargement du jour', etat: 'a_faire'}; }
  const v = (P.validation || {}).etat, reste = (P.tournees || []).filter(t => !(P.faits || {})[t.id]);
  if (kevin(ctx) && v === 'attente') return {titre: 'Valider la ration', sous: 'avant ' + hFr(reglages(ctx).limite), etat: 'alerte', badge: '!'};
  if (!reste.length) return {titre: 'Mélangeuse', sous: 'tout est chargé', etat: 'ok'};
  const t = reste[0], br = bandeauRefus(t, P.refus);
  return {titre: 'Mélangeuse', sous: `${reste.length} chargement${reste.length > 1 ? 's' : ''} : ${reste.map(x => (x.court || x.titre) + (x.heure ? ' (' + hFr(x.heure) + ')' : '')).join(', ')}`,
    etat: v === 'attendre' || v === 'refusee' ? 'alerte' : 'a_faire', badge: reste.length};
}

/* ---------- v0.6.5 : « Ta mélangeuse est prête » (carte du socle) ----------
   await pret(ctx, {depuis}) → null, ou {pour, tournee, titre, sure, cause, alerte, aJour, heure, suite, aliments: [{nom, kg}], total, ouvrir()}.
   Elle demande TOUJOURS un plan neuf au serveur (demandé après « depuis », ms ; défaut : maintenant) et l'attend 8 s au plus. Sinon, ou sans
   réseau : le plan gardé, seulement s'il est d'AUJOURD'HUI, avec aJour: false et heure (celle du plan) ; suite = promesse de la carte à jour
   si la réponse finit par venir (undefined : elle n'est pas venue). Jamais d'erreur.
   null : autre personne que le chauffeur du jour, mélangeuse déjà faite ou commencée, serveur d'avant la 0.6.5 (pas de « prete »).
   sure: false = « provisoire » ; cause = 'refus' | 'validation' | null (inconnue) ; alerte = analyses pas lues. Mêmes kilos que les boutons et le chargement. */
const memeNom = (a, b) => { const f = x => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); return !!f(a) && f(a) === f(b); };
const PRET_ATTENTE_MS = 8000;
async function pret(ctx, o = {}) {
  if (!ctx || !ctx.utilisateur || !ctx.utilisateur.prenom) return null;
  CTX = CTX || ctx;
  let P = E.plan, neuf = false;
  /* l'écran Mélangeuse est ouvert : il pose son plan lui-même, on ne change pas le sien sous ses boutons */
  const recevoir = x => { P = avecFaits(x); if (!(EL && document.body.contains(EL))) { poserPlan(x); signaler(); } };
  const lecture = ctx.api('melangeuse.plan', {_frais: o.depuis || Date.now()}).then(x => { if (x && x.tournees) { recevoir(x); neuf = true; } return neuf; }, () => false);
  let m; const fini = await Promise.race([lecture.then(() => true), new Promise(r => { m = setTimeout(() => r(false), PRET_ATTENTE_MS); })]);
  clearTimeout(m);
  if (!neuf && !(P && P.date === aujourdhui())) { try { const x = await ctx.api('melangeuse.plan', {}); if (!neuf && x && x.tournees) recevoir(x); } catch (e) { /* rien de gardé */ } }
  const c = cartePour(ctx, P, neuf);
  if (c && !neuf && !fini) c.suite = lecture.then(ok => ok ? cartePour(ctx, P, true) : undefined);
  return c;
}
function cartePour(ctx, P, aJour) {
  const x = P && P.prete;
  if (!x || P.date !== aujourdhui() || !memeNom(x.pour, ctx.utilisateur.prenom)) return null;
  const t = (P.tournees || []).find(y => y.id === x.tournee), ch = E.ch || store.lire();
  if (!t || t.faitAilleurs || (P.faits || {})[t.id] || (ch && !ch.fini)) return null;
  const fr = t.calcul === 'appli' ? null : facteurRefus(t, P.refus), fac = fr && reglages(ctx).ajusterRefus === 'oui' ? fr.facteur : ajFac(t);
  const l = (t.lignes || []).map(y => ({nom: y.aliment, brut: (Number(y.cible) || 0) * fac})).filter(y => y.brut > 0);
  if (!l.length) return null;
  const total = Math.round(l.reduce((a, y) => a + y.brut, 0)), commencee = commenceeTxt(x), tard = plusTard(P, t), direct = x.sure === true && !commencee && !tard;
  return {pour: x.pour, tournee: t.id, titre: t.titre || t.court || '', sure: x.sure === true, commencee, deuxieme: deuxieme(t), prevue: deuxieme(t) && t.heure ? hFr(t.heure) : '', direct, cause: x.cause || null, alerte: [msAlerteAliments(P.ms_alerte, true) ? MS_ALERTE_TXT : '', ((P.vl || {}).prepa || {}).alerte || ''].filter(Boolean).join(' '), aJour, heure: hFr(P.heure),
    aliments: l.map(y => ({nom: y.nom, kg: Math.round(y.brut)})), total,
    ouvrir: () => ctx.aller('melangeuse', {page: 'charger', tournee: t.id, direct: false, t: Date.now(),   // jamais de départ en un toucher : le plan a pu changer depuis la carte. La page s'ouvre, le chauffeur touche « Préparer »
      vu: direct ? {tournee: t.id, total: kgPlan(t), aliments: (t.lignes || []).filter(y => y.cible > 0).map(y => y.aliment)} : null})};
}

/* ---------- mode démo : ration FICTIVE (aucune donnée de la ferme), sans aucun prix ---------- */
const D = A.demoAlim = A.demoAlim || {};
function demoPlan() {
  if (!D.mel) {
    const L = (code, aliment, cible, ms, lot, avant) => Object.assign({code, aliment, cible, ms}, lot ? {lot} : {}, avant ? {avant} : {});
    D.mel = {
      chauffeur: ((D.planning || {}).melangeuse || ['Léa'])[0], chauffeurSource: 'planning', roles: D.planning || {melangeuse: ['Léa'], refus: ['Paul'], vaches: ['Paul']}, rolesSource: 'planning (démo)',
      vaches: 100, pct: 0.9, rumination: 560, bousesFeuille: 'normales',
      personnes: ['Kevin', 'Léa', 'Paul', 'Marc'],
      tempsRef: {VL: {chargement: 20, melange: 6, n: 0, source: 'démo'}, PREMIX: {chargement: 15, melange: 6, n: 0, source: 'démo'}, PLEMY: {chargement: 10, melange: 5, n: 0, source: 'démo'}},
      ration: [['Paille', 1, 1.1], ['Ensilage de maïs', 12, 34], ['Ensilage d\'herbe', 4, 13], ['Correcteur azoté', 3, 3.4], ['Céréales', 1.5, 1.7], ['Minéral', 0.3, 0.3]].map(a => ({aliment: a[0], kgMS: a[1], kgBrut: a[2]})),
      tournees: [
        {id: 'VL', titre: 'Vaches laitières', court: 'VL', lots: ['VL_BREHAND'], animaux: 100, pct: 0.9, jours: 1, augeVide: '11:00', distribution: '11:00', demain: '10:00', heuresACouvrir: 23,
          repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: 100}, etapesFin: ['Distribuer aux VL'],
          lignes: [L('D001', 'Paille', 100, 88), L('D002', 'Ensilage de maïs', 3000, 35), L('D003', 'Ensilage d\'herbe', 1200, 30),
            L('D004', 'Correcteur azoté', 300, 88), L('D005', 'Céréales', 150, 86), L('D006', 'Minéral', 30, 95)]},
        {id: 'PREMIX', titre: 'Prémix génisses et taries', court: 'Prémix', lots: ['GEN_HANGAR', 'TAR_MAGUELO', 'PREPA'], jours: 2,
          repartition: {GEN_HANGAR: 0.5, TAR_MAGUELO: 0.3, PREPA: 0.2}, animauxLots: {GEN_HANGAR: 40, TAR_MAGUELO: 15, PREPA: 10}, melangeApres: 3,
          etapesFin: ['Distribuer la prépa'],
          lignes: [L('D002', 'Ensilage de maïs', 1500, 35), L('D003', 'Ensilage d\'herbe', 800, 30), L('D007', 'Foin', 500, 88), L('D001', 'Paille', 200, 88),
            L('D008', 'Additif prépa', 20, 90, 'PREPA', "Distribue d'abord aux génisses, puis aux taries.")]},
        {id: 'PLEMY', titre: 'Génisses gestantes', court: 'Génisses', lots: ['GEN_PLEMY'], animaux: 30, jours: 3, repartition: {GEN_PLEMY: 1}, animauxLots: {GEN_PLEMY: 30},
          etapesFin: ['Distribuer aux génisses'],
          lignes: [L('D007', 'Foin', 600, 88), L('D009', 'Concentré génisses', 90, 88), L('D002', 'Ensilage de maïs', 1000, 35)]}
      ],
      ms: {fourrages: [{code: 'D002', nom: 'Ensilage de maïs', ms: 35, date: 'démo', alerte: ''}, {code: 'D003', nom: 'Ensilage d\'herbe', ms: 30, date: 'démo'}], faites: {}},
      bouses: {}, faits: {}, validations: []
    };
  }
  const m = D.mel, now = new Date(), s = reglages(CTX), limite = minutesDe(s.limite) ?? 480;
  const v = m.validations.filter(x => x.date === aujourdhui()).pop();
  let validation;
  if (v && v.decision === 'Validée') validation = {etat: 'validee', par: v.par, a: v.a};
  else if (v) validation = {etat: 'refusee', par: v.par, a: v.a, commentaire: v.commentaire};
  else if (now.getHours() * 60 + now.getMinutes() < limite) validation = {etat: 'attente'};
  else validation = s.sansValidation === 'attendre' ? {etat: 'attendre'} : {etat: 'veille', dateRation: 'hier'};
  const refus = {};
  const R = D.refus && D.refus.lots;
  if (R) Object.keys(R).forEach(c => { if (R[c].dernier) refus[c] = R[c].dernier; });
  let tournees = m.tournees, vl = null, faits = m.faits;
  if (v && v.decision === 'Validée' && v.choix === 'calculee') { tournees = demoRationJour(m).tournees; validation.choix = 'calculee'; }
  /* v0.5.6 : ration VL calculée par l'appli (démo : réglage melangeuse.vl_calcul = appli) */
  if (/^appli/.test(String(CTX && typeof CTX.reglage === 'function' ? CTX.reglage('melangeuse.vl_calcul', 'feuille') : 'feuille'))) {
    const semaine = !/^jour$/.test(String(CTX && typeof CTX.reglage === 'function' ? CTX.reglage('melangeuse.vl_planning', 'semaine') : 'semaine'));
    const calc = semaine ? demoVLSemaine(m, refus) : demoVL(m, refus);
    vl = calc.vl; validation = {etat: 'auto'};
    tournees = calc.tournees.concat(m.tournees.filter(t => t.id !== 'VL'));
  }
  return JSON.parse(JSON.stringify({rationJour: kevin(CTX) ? demoRationJour(m) : null, vl, date: aujourdhui(), heure: hm(now), chauffeur: m.chauffeur, chauffeurSource: m.chauffeurSource, roles: m.roles, rolesSource: m.rolesSource,
    personnes: m.personnes, tempsRef: m.tempsRef, vaches: m.vaches, pct: m.pct, rumination: m.rumination, bousesFeuille: m.bousesFeuille,
    prete: demoPrete(tournees, faits, m.chauffeur, refus, validation),
    ration: m.ration, tournees, validation, refus, ms: m.ms, bouses: m.bouses, faits, source: 'démo (ration fictive)'}));
}
/* démo v0.6.5 : mêmes règles que le serveur (mel_prete_) */
function demoPrete(tournees, faits, pour, refus, v) {
  const t = /^(attendre|refusee)$/.test(v.etat) ? null : tournees.find(x => /^VL/.test(x.id) && !x.faitAilleurs && !(faits || {})[x.id] && x.lignes.length);
  const cause = !refus.VL_BREHAND ? 'refus' : v.etat === 'attente' ? 'validation' : null;
  return t && pour ? {pour, tournee: t.id, sure: !cause, cause} : null;
}
/* démo v0.6.5 : semaine INVENTÉE (hier : une pesée avec 2 poids tapés ; avant : des reprises) */
function demoSemaine(d) {
  const iso = x => x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()), auj = aujourdhui(), jours = [], compte = {total: 0, pesee: 0, declaree: 0, reprise: 0, autre: 0};
  const c = (tournee, etiquette, par, heure, total, tapes) => ({tournee, etiquette, par, heure, total, tapes: tapes || 0});
  for (const x = new Date((d.du || auj) + 'T12:00:00'); iso(x) <= (d.au || auj) && iso(x) <= auj; x.setDate(x.getDate() + 1)) {
    const age = Math.round((new Date(auj + 'T12:00:00') - x) / 864e5);
    const l = age === 0 ? [] : age === 1 ? [c('VL', 'pesée', 'Léa', '09:40', 4780, 2)] : age % 3 ? [c('VL', 'reprise', 'Léa', '10:05', 4900)] : [c('VL', 'reprise', 'Marc', '09:50', 4850), c('PREMIX', 'reprise', 'Marc', '11:20', 3020)];
    l.forEach(y => { compte.total++; compte[y.etiquette === 'pesée' ? 'pesee' : 'reprise']++; });
    jours.push({date: iso(x), chargements: l});
  }
  return {du: d.du || auj, au: d.au || auj, jours, compte};
}
/* démo v0.5.6 : même calcul que le serveur (Melangeuse.gs, mel_vlCalcul_), valeurs FICTIVES : hier 5 600 kg distribués à 10 h,
   mélangeuse de démo de 5 000 kg (5 500 kg au plus), demain jour prémix (une seule mélangeuse). */
const hhmmD = x => pad(Math.floor((((x % 1440) + 1440) % 1440) / 60)) + ':' + pad((((x % 1440) + 1440) % 1440) % 60);
const decalerJour = k => { const d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function demoVL(m, refus) {
  const P = m.vlParams || {}, cap = 5000, capMax = 5500, marge = 0.03, v = m.vaches, codes = ['D001', 'D002', 'D003', 'D004', 'D005', 'D006'], msD = [88, 35, 30, 88, 86, 95];
  const base = m.ration.map((a, i) => ({cle: codes[i], code: codes[i], aliment: a.aliment, kgBrut: a.kgBrut, ms: msD[i]}));
  const bt = base.reduce((x, b) => x + b.kgBrut, 0);
  const prec = {date: decalerJour(-1), debut: '10:00', debutMange: '10:00', kg: 5600, vaches: 100, source: 'appli'};
  prec.pct = Math.round(prec.kg / (bt * prec.vaches) * 1000) / 10;
  const rv = refus && refus.VL_BREHAND, auge = rv && minutesDe(rv.fin) !== null ? minutesDe(rv.fin) : null, avert = [];
  let rho = null, hc = null;
  if (auge !== null) { hc = (auge - (minutesDe(prec.debut) - 1440)) / 60; if (hc >= 12 && hc <= 48) rho = prec.kg / prec.vaches / hc; }
  if (!rho) rho = prec.kg / prec.vaches / 24;
  const faits = m.vlFaits || [];
  const d1 = minutesDe(P.mel1) ?? (faits.length ? minutesDe(faits[0].heure) : null) ?? 450, d2 = minutesDe(P.mel2) ?? 1020, dem = minutesDe(P.demain) ?? 450;
  const debutMange = auge !== null && auge > d1 && auge < d1 + 720 ? auge : d1, H = (dem + 1440 - debutMange) / 60;
  const pctCalc = rho * H * (1 + marge) / bt, pct = P.pctForce ? P.pctForce / 100 : pctCalc;
  const besoin = pct * bt * v, anticipation = Math.max(0, rho * 24 * (1 + marge) * v - cap), total = besoin + anticipation;
  const nbAuto = total > cap ? 2 : 1, nb = Number(P.nb) || nbAuto;
  let q1 = total / nb; if (nb === 2 && total - q1 > cap) q1 = total - cap;
  const parts = nb === 1 ? [total] : nb === 2 ? [q1, total - q1] : [total / 3, total / 3, total / 3];
  const deja = {}; let dejaT = 0; faits.forEach(f => { Object.keys(f.kg).forEach(c => { deja[c] = (deja[c] || 0) + f.kg[c]; }); dejaT += f.total; });
  const mels = faits.map((f, i) => ({num: i + 1, fait: true, source: 'appli', total: f.total, heure: f.heure, chauffeur: f.chauffeur}));
  const reste = Math.max(0, nb - faits.length);
  for (let j = 0; j < reste; j++) {
    const num = faits.length + j + 1, cib = {};
    base.forEach(b => { cib[b.cle] = j === reste - 1 ? Math.max(0, total * b.kgBrut / bt - (deja[b.cle] || 0) - mels.filter(x => !x.fait).reduce((a, x) => a + (x.cibles[b.cle] || 0), 0)) : parts[num - 1] * b.kgBrut / bt; });
    Object.keys(cib).forEach(c => { cib[c] = cib[c] >= 100 ? Math.round(cib[c]) : Math.round(cib[c] * 10) / 10; });
    mels.push({num, fait: false, cibles: cib, total: Math.round(Object.values(cib).reduce((a, x) => a + x, 0)), heure: num === 1 ? hhmmD(d1) : num === 2 ? hhmmD(d2) : ''});
  }
  const ordre = m.ordreVL || ['D001', 'D006', 'D005', 'D003', 'D004', 'D002'], nT = mels.length;
  const tournees = mels.map(x => ({id: nT > 1 ? 'VL' + x.num : 'VL', titre: 'Vaches laitières' + (nT > 1 ? ' · mélangeuse ' + x.num + ' sur ' + nT : ''), court: nT > 1 ? 'VL ' + x.num : 'VL',
    lots: ['VL_BREHAND'], animaux: v, pct: Math.round(pct * 1000) / 1000, jours: 1, repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: v}, etapesFin: ['Distribuer aux VL'],
    calcul: 'appli', heure: x.heure, plafond: cap, plafondMax: capMax,
    lignes: x.fait ? [] : base.map(b => ({code: b.code, aliment: b.aliment, cible: x.cibles[b.cle], ms: b.ms, cle: b.cle})).filter(l => l.cible > 0.5).sort((a, b) => ordre.indexOf(a.cle) - ordre.indexOf(b.cle)),
    faitAilleurs: x.fait ? {source: 'appli', total: x.total, heure: x.heure, chauffeur: x.chauffeur} : null}));
  if (!reste && total - dejaT > 0.05 * total) avert.push('Déjà chargé ' + Math.round(dejaT) + ' kg sur ' + Math.round(total) + ' kg (démo).');
  const vl = {date: aujourdhui(), vaches: v, vachesSource: 'Horizon (démo)', baseTotal: Math.round(bt * 100) / 100, marge, cap, capMax,
    refus: rv ? {prenom: rv.prenom, heure: rv.heure, augeVide: hhmmD(auge), kgRestant: rv.kgRestant} : null, precedent: prec,
    heuresCouvertes: hc === null ? null : Math.round(hc * 10) / 10, consoVL24: Math.round(rho * 24 * 100) / 100,
    heures: {mel1: hhmmD(d1), mel2: hhmmD(d2), demain: hhmmD(dem), debutMange: hhmmD(debutMange), aCouvrir: Math.round(H * 10) / 10},
    pctCalcule: Math.round(pctCalc * 1000) / 10, pctForce: P.pctForce || null, pct: Math.round(pct * 1000) / 10,
    besoin: Math.round(besoin), anticipation: Math.round(anticipation), total: Math.round(total), dejaCharge: Math.round(dejaT),
    rythme: {connu: true, jours: 2, jourPremix: false, demainPremix: true, prochain: decalerJour(1)}, nb, nbAuto, nbChoisi: !!Number(P.nb),
    melangeuses: mels.map(x => ({num: x.num, fait: x.fait, source: x.source || '', total: x.total, heure: x.heure, chauffeur: x.chauffeur || ''})), avertissements: avert};
  return {tournees, vl};
}
/* démo 0.7.3 : prépa des box 2 et 3 (INVENTÉ : paille et ZeoBooster en part de la ration gardée) */
function demoAutreLot(k, vaches) {
  const paille = Math.round(k * 0.2), zeo = Math.round(k * 0.08), total = k + paille + zeo, n2 = Math.floor(vaches * 0.4), k2 = vaches ? Math.round(total * n2 / vaches) : 0;
  return {code: 'PREPA', nom: 'les box 2 et 3', kg: k, vaches, jours: 2, paille, zeo, melangeMin: 3, parBox: [{box: 2, vaches: n2, kg: k2}, {box: 3, vaches: vaches - n2, kg: total - k2}]};
}
/* démo v0.5.9 : planning de la semaine FICTIF (100 vaches, mélangeuse de démo de 5 000 kg), même forme que le serveur (mel_vlCalculSemaine_).
   v0.6.1 : la mélangeuse de démo suit le réglage melangeuse.vl_max_kg s'il est donné (ex. 10 000 kg) ; avec ce réglage, ou après la page
   « Avant la mélangeuse » ou une mélangeuse de 10 t, la journée est calculée comme sur le téléphone (avantCalcul), valeurs FICTIVES. */
function demoVLSemaine(m, refus) {
  const reg = (k, d) => { const x = CTX && typeof CTX.reglage === 'function' ? CTX.reglage(k, d) : d; const v = Number(String(x).replace(',', '.')); return isFinite(v) && v > 0 ? v : d; };
  const P = m.vlParams || {}, cap = reg('melangeuse.vl_max_kg', 5000), capMax = Math.max(cap, reg('melangeuse.vl_max_ajuste_kg', cap === 5000 ? 5500 : Math.round(cap * 1.1))), marge = 0.03, v = m.vaches, codes = ['D001', 'D002', 'D003', 'D004', 'D005', 'D006'], msD = [88, 35, 30, 88, 86, 95];
  const base = m.ration.map((a, i) => ({cle: codes[i], code: codes[i], aliment: a.aliment, kgBrut: a.kgBrut, ms: msD[i], kgMS: a.kgMS}));
  const bt = base.reduce((x, b) => x + b.kgBrut, 0), C = Math.round(v * bt / 24 * (1 + marge) * 10) / 10, aj = Number(P.ajustH) || 0, rv = refus && refus.VL_BREHAND;
  const prepa = {vaches: 8, source: 'démo', kgMsVache: 10, kgBrutVache: 25, kgBrutVacheExact: 25, jours: 2, kg: 400, derniere: decalerJour(-2), prochaine: aujourdhui(), donneeAujourdhui: false};
  const faits = m.vlFaits || [], dejaT = faits.reduce((a, f) => a + f.total, 0);
  const plan = [[2, '09:30', [5000, 4200], 400], [1, '11:30', [5000], 0], [1, '11:30', [5000], 400], [1, '11:30', [5000], 0], [2, '09:30', [5000, 3900], 400], [1, '11:30', [5000], 0], [1, '11:30', [5000], 400], [2, '09:30', [5000, 2600], 0]];
  const reste = [1.2, 12.8, 8.1, 2.6, 0, 8.3, 3.5, 0], premix = d => [1, 3, 5].includes(new Date(Date.now() + d * 864e5).getDay());
  const jj = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
  const st = rv ? {kg: Math.round((Number(rv.resteMin) || 0) / 60 * C), heures: Math.round((Number(rv.resteMin) || 0) / 6) / 10, jusqua: rv.fin || '09:00', joursPlus: 0, source: 'refus (démo)'} : {kg: 280, heures: 1.2, jusqua: '09:10', joursPlus: 0, source: 'estimé (démo)', estime: true};
  /* v0.6.1 : journée calculée (mélangeuse de démo réglée, page « Avant la mélangeuse », mélangeuse de 10 t) */
  const calc = cap !== 5000 || ['vaches', 'margePct', 'prepaVaches', 'heures', 'mel2Quand', 'mel2Heure', 'dixT'].some(k => P[k] !== undefined);
  const vD = Number(P.vaches) || v, margeD = P.margePct !== undefined ? Number(P.margePct) / 100 : marge, C2 = calc ? Math.round(vD * bt / 24 * (1 + margeD) * 10) / 10 : C;
  if (P.prepaVaches !== undefined) { prepa.vaches = Number(P.prepaVaches); prepa.source = 'donné dans l\'appli'; prepa.kg = Math.round(prepa.vaches * 25 * 2); }
  (({paille, zeo, parBox}) => Object.assign(prepa, {paille, zeo, parBox}))(demoAutreLot(prepa.kg, prepa.vaches));   // comme le serveur : la mélangeuse de 10 t reste guidée
  const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes(), hD = minutesDe(P.mel1) ?? 570, dix = Number(P.dixT) === 1, hChoisie = minutesDe(P.mel2Heure), quand = P.mel2Quand === 'soir' ? (hChoisie !== null ? 'soir' : '') : (P.mel2Quand || '');
  let jour0 = null, deuxieme;
  if (calc) {
    const e = {vaches: vD, cvH: bt / 24, margePct: margeD * 100, stockKg: st.kg, tRef: nowMin, hD, prepaVaches: prepa.vaches, prepaKgVache: 25, prepaJours: 2, prepaAujourdhui: prepa.kg > 0,
      cap, nb: 1, cible: 'heures', heures: P.heures !== undefined ? Number(P.heures) : 24 + aj};
    let r = avantCalcul(e);
    const nbJour = Number(P.nb) || (r.total > cap ? 2 : 1);
    e.nb = nbJour; r = avantCalcul(e);
    const melsJour = r.mels.slice();
    if (dix) { melsJour[0] = cap; if (melsJour.length > 1) melsJour[1] = Math.max(0, Math.round(r.total - cap)); }
    const restants = melsJour.slice(faits.length), h2 = hhmmMin(quand === 'soir' ? Math.max(hChoisie, hD + 45) : hD + 45);   // heure choisie avant la 1re : à la suite
    jour0 = {nb: Math.max(nbJour, faits.length), heure: hhmmMin(hD), heure2: melsJour.length > 1 ? h2 : '', mels: restants, prepaKg: faits.length ? 0 : r.prepaKg, prepa: r.prepaKg, h2};
    deuxieme = {faut: (faits.length === 0 && (melsJour.length >= 2 || r.total > cap + 0.5)) || (faits.length === 1 && restants.length >= 1), kg: melsJour.length >= 2 ? melsJour[1] : Math.max(0, Math.round(r.total - cap)),
      heure: melsJour.length >= 2 ? h2 : '', quand, heureChoisie: quand === 'soir' ? hhmmMin(hChoisie) : '', heureSuite: hhmmMin(hD + 45), deja: faits.length};
  }
  const semaine = plan.map((x, d) => {
    if (d === 0 && jour0) return {date: decalerJour(0), jour: jj[now.getDay()], aujourdhui: true, premix: premix(0), nb: jour0.nb, deja: faits.length, heure: jour0.heure, heure2: jour0.heure2, soir: quand === 'soir', mels: jour0.mels, kgVL: 0, prepaKg: jour0.prepaKg, resteH: reste[0], compte: true};
    const mels = d === 0 ? x[2].slice(faits.length).map((k, i) => i === 0 ? Math.min(cap, k + aj * C) : k) : x[2];
    return {date: decalerJour(d), jour: jj[new Date(Date.now() + d * 864e5).getDay()], aujourdhui: d === 0, premix: premix(d), nb: premix(d) ? 1 : x[0], deja: d === 0 ? faits.length : 0, heure: x[1], heure2: x[0] > 1 ? '10:15' : '', mels: premix(d) ? [x[2][0]] : mels, kgVL: 0, prepaKg: x[3], resteH: reste[d], compte: d < 7};
  });
  const j0 = semaine[0], restants = j0.mels, prepaJ = jour0 ? jour0.prepaKg : (faits.length ? 0 : 400), totVL = dejaT + restants.reduce((a, k) => a + k, 0) - prepaJ;
  if (!deuxieme) deuxieme = {faut: !faits.length && restants.length >= 2, kg: restants[1] || 0, heure: restants.length >= 2 ? '10:15' : '', quand, heureChoisie: quand === 'soir' ? hhmmMin(hChoisie) : '', heureSuite: '10:15', deja: faits.length};
  const hRest = i => jour0 ? (i === 0 && !faits.length ? jour0.heure : jour0.h2) : (i === 0 && !faits.length ? '09:30' : '10:15');
  const mels = faits.map((f, i) => ({num: i + 1, fait: true, source: 'appli', total: f.total, heure: f.heure, chauffeur: f.chauffeur}))
    .concat(restants.map((k, i) => ({num: faits.length + i + 1, fait: false, total: Math.round(k), heure: hRest(i), prepaKg: i === 0 && !faits.length ? prepaJ : 0})));
  const ordre = m.ordreVL || ['D001', 'D006', 'D005', 'D003', 'D004', 'D002'], nT = mels.length, pv = prepa.vaches;
  const tournees = mels.map(x => ({id: nT > 1 ? 'VL' + x.num : 'VL', titre: 'Vaches laitières' + (nT > 1 ? ' · mélangeuse ' + x.num + ' sur ' + nT : ''), court: nT > 1 ? 'VL ' + x.num : 'VL',
    lots: x.prepaKg ? ['VL_BREHAND', 'PREPA'] : ['VL_BREHAND'], animaux: vD, jours: 1, joursLots: x.prepaKg ? {PREPA: 2} : {}, repartition: x.prepaKg ? {VL_BREHAND: (x.total - x.prepaKg) / x.total, PREPA: x.prepaKg / x.total} : {VL_BREHAND: 1},
    animauxLots: x.prepaKg ? {VL_BREHAND: vD, PREPA: pv} : {VL_BREHAND: vD}, autreLot: x.prepaKg ? demoAutreLot(x.prepaKg, pv) : null,
    etapesFin: x.prepaKg ? ['Garder ' + x.prepaKg + ' kg pour la prépa vêlage', 'Distribuer le reste aux VL'] : ['Distribuer aux VL'], calcul: 'appli', heure: x.heure, plafond: cap, plafondMax: capMax,
    lignes: x.fait ? [] : base.map(b => ({code: b.code, aliment: b.aliment, cible: Math.round(x.total * b.kgBrut / bt * 10) / 10, ms: b.ms, cle: b.cle})).filter(l => l.cible > 0.5).sort((a, b) => ordre.indexOf(a.cle) - ordre.indexOf(b.cle)),
    faitAilleurs: x.fait ? {source: 'appli', total: x.total, heure: x.heure, chauffeur: x.chauffeur} : null}));
  const paille = rv && rv.paille === 'oui', chauffe = rv && rv.chauffe === 'oui';
  const lignes = base.map(b => ({cle: b.cle, code: b.code, aliment: b.aliment, ms: b.ms, nutri: Math.round(b.kgMS * 0.95 * 100) / 100, kevin: b.kgMS, reel5: Math.round(b.kgMS * 0.97 * 100) / 100,
    auj: Math.round(totVL * b.kgBrut / bt / vD * b.ms / 100 * 100) / 100,
    conseil: paille && /paille|foin/i.test(b.aliment) ? 'Trié (refus surtout de fibre) : broie plus fin ou baisse un peu.' : chauffe && /ensilage/i.test(b.aliment) ? 'Ça chauffe : avance plus vite au silo, front propre.' : ''}));
  const som = k => Math.round(lignes.reduce((a, l) => a + l[k], 0) * 100) / 100;
  const vl = {mode: 'semaine', date: aujourdhui(), heure: hm(now), vaches: vD, vachesSource: P.vaches ? 'donné dans l\'appli' : 'Horizon (démo)', vachesHorizon: v, vachesHorizonSource: 'Horizon (démo)', base, baseTotal: Math.round(bt * 100) / 100, marge: margeD, cap, capMax,
    refus: rv ? {prenom: rv.prenom, heure: rv.heure, resteMin: rv.resteMin, finRation: rv.fin, chauffe: rv.chauffe, paille: rv.paille || ''} : null,
    appetit: {kgVacheJour: Math.round(bt * 10) / 10, kgVacheH: bt / 24, pct: 100, source: 'mesuré entre les refus (démo)', fenetres: []}, C: C2, consoVL24: bt, stock: st, prepa, semaine, nbSemaine: semaine.slice(0, 7).reduce((a, j) => a + j.nb, 0),
    total: Math.round(totVL + prepaJ), totalVL: Math.round(totVL), prepaJour: prepaJ, dejaCharge: Math.round(dejaT), resteACharger: Math.round(restants.reduce((a, k) => a + k, 0)),
    pct: Math.round(totVL / (bt * vD) * 1000) / 10, pctForce: P.pctForce || null, heuresAujourdhui: Math.round(totVL / C2 * 10) / 10, nb: nT, nbAuto: 2, nbChoisi: !!P.nb,
    melangeuses: mels, heures: {mel1: mels[faits.length] ? mels[faits.length].heure : '09:30', mel2: mels[faits.length + 1] ? mels[faits.length + 1].heure : ''}, ajustH: aj, ordre: [], params: P, avertissements: [], rythme: {connu: true, jourPremix: premix(0)},
    deuxieme, avant: {vaches: P.vaches || '', heures: P.heures === undefined ? '' : P.heures, dixNum: Number(P.dixT) || 0}, heureMin: '07:30',
    tableau: {lignes, totaux: {nutri: som('nutri'), kevin: som('kevin'), reel5: som('reel5'), auj: som('auj')}, nutritionniste: 'Vitalac (démo)', heuresAuj: Math.round(totVL / C2 * 10) / 10,
      conseils: paille ? ['Refus surtout de la paille ou du foin : les vaches trient.'] : chauffe ? ['Refus qui chauffent : moins d\'avance à l\'auge (−1 h).'] : rv ? ['Refus normaux : on garde le planning.'] : [], kgParHeure: Math.round(C2), vaches: vD}};
  return {tournees, vl};
}
A.demoAlim.vlSemaine = () => {
  try { demoPlan(); const refus = {}, R = D.refus && D.refus.lots; if (R) Object.keys(R).forEach(c => { if (R[c].dernier) refus[c] = R[c].dernier; }); return demoVLSemaine(D.mel, refus).vl; }
  catch (e) { return null; }
};
/* démo v0.5 : effectif « Horizon » inventé (104 vaches) et MS du maïs saisie dans l'appli → ration calculée (valeurs FICTIVES) */
function demoRationJour(m) {
  const effH = 104, fac = effH / m.vaches, msMais = (m.ms.faites.D002 && m.ms.faites.D002.ms) || null, rMs = msMais ? 35 / msMais : 1;
  const tournees = JSON.parse(JSON.stringify(m.tournees)), changements = [{type: 'effectif', texte: `Vaches à la traite : ${effH} dans Horizon (démo) au lieu de ${m.vaches} dans la feuille : ration VL × ${(Math.round(fac * 1000) / 1000).toLocaleString('fr-FR')}.`}];
  tournees.forEach(t => t.lignes.forEach(l => { if (t.id === 'VL') l.cible = Math.round(l.cible * fac); if (l.code === 'D002' && rMs !== 1) l.cible = Math.round(l.cible * rMs); }));
  tournees[0].animaux = effH;
  if (rMs !== 1) changements.push({type: 'ms', texte: `Ensilage de maïs : MS ${msMais.toLocaleString('fr-FR')} % (démo) au lieu de 35 % : kg brut × ${(Math.round(rMs * 1000) / 1000).toLocaleString('fr-FR')}.`});
  const totaux = tournees.map((t, i) => ({id: t.id, titre: t.titre, feuille: Math.round(m.tournees[i].lignes.reduce((a, l) => a + l.cible, 0)), calculee: Math.round(t.lignes.reduce((a, l) => a + l.cible, 0))}));
  return {change: true, changements, tournees, totaux, effectif: {feuille: m.vaches, horizon: effH, date: aujourdhui(), source: 'Horizon (démo)'},
    ms: msMais ? [{code: 'D002', nom: 'Ensilage de maïs', vigueur: 35, nouvelle: msMais, applicable: true, aVerifier: Math.abs(msMais - 35) > 5}] : [],
    ration100: m.ration.map(a => ({aliment: a.aliment, code: '', ms: null, kgMS: a.kgMS, kgBrut: a.kgBrut, change: false}))};
}
const demo = {
  plan: () => demoPlan(),
  chauffeur: d => { demoPlan(); D.mel.chauffeur = d.prenom; D.mel.chauffeurSource = 'manuel'; if (D.refus) { D.refus.chauffeur = d.prenom; D.refus.chauffeurSource = 'manuel'; } return demoPlan(); },
  pesee: () => ({recu: true}),
  /* v0.6.7 : 2e lecteur de la démo : il ne lit rien (aucune photo ne part) ; contrôle : aucun désaccord */
  lire: () => ({nombre: null, complet: false, negatif: false}),
  controler: () => ({relues: 0, desaccords: []}),
  corriger: () => ({recu: true}),
  fin: d => {
    demoPlan(); D.mel.faits[d.tournee] = {chauffeur: d.chauffeur, fin: d.fin, duree: d.dureeChargementMin, hors: d.horsTolerance};
    if (/^VL/.test(d.tournee) && /^appli/.test(String(CTX && CTX.reglage ? CTX.reglage('melangeuse.vl_calcul', 'feuille') : ''))) {
      const kgL = {}; let tot = 0; (d.lignes || []).forEach(l => { kgL[l.code] = (kgL[l.code] || 0) + (Number(l.net) || 0); tot += Number(l.net) || 0; });
      (D.mel.vlFaits = D.mel.vlFaits || []).push({kg: kgL, total: tot, heure: d.fin, chauffeur: d.chauffeur});
    }
    return demoPlan();
  },
  semaine: d => demoSemaine(d),
  ordre: d => { demoPlan(); D.mel.ordreVL = d.ordre; return {recu: true}; },
  vljour: d => {
    demoPlan(); const P = D.mel.vlParams = D.mel.vlParams || {};
    if (d.mel2Quand && d.mel2Quand !== 'auto' && !peutChoisirMel2(CTX)) throw new Error('C\'est Kevin qui choisit quand faire la 2e mélangeuse.');
    if (d.mel2Quand === 'soir' && minutesDe(d.mel2Heure) === null) throw new Error('2e mélangeuse : choisis l\'heure.');
    if (d.mel2Quand === 'auto' || d.mel2Quand === 'matin') delete P.mel2Heure;
    const nums = ['pctForce', 'ajustH', 'vaches', 'margePct', 'prepaVaches', 'heures', 'dixT', 'nb'];   // v0.6.1 : page « Avant la mélangeuse », 10 t, 2e mélangeuse
    ['mel1', 'mel2', 'demain', 'nb', 'pctForce', 'ajustH', 'vaches', 'margePct', 'prepaVaches', 'heures', 'jusqua', 'mel2Quand', 'mel2Heure', 'dixT'].forEach(k => { if (d[k] === 'auto') delete P[k]; else if (d[k] !== undefined && d[k] !== '') P[k] = nums.includes(k) ? nombre(d[k]) : d[k]; });
    if (d.ajustH !== undefined && d.heures === undefined) delete P.heures;
    if (d.heures !== undefined && d.heures !== 'auto' && d.ajustH === undefined) delete P.ajustH;
    return demoPlan();
  },
  bouses: d => { demoPlan(); D.mel.bouses[d.lot] = {niveau: d.niveau, prenom: prenom() || 'démo', heure: d.heure}; return demoPlan(); },
  ms: d => { demoPlan(); D.mel.ms.faites[d.code] = {ms: d.ms, prenom: prenom() || 'démo', heure: d.heure}; return demoPlan(); },
  valider: d => { demoPlan(); D.mel.validations.push({date: aujourdhui(), decision: d.decision, choix: d.choix, par: prenom() || 'Kevin', a: hm(new Date()), commentaire: d.commentaire}); return demoPlan(); }
};

A.modules.melangeuse = {
  titre: 'Mélangeuse',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="9" width="14" height="8" rx="2"/><path d="M17 12h3l1 3v2h-4"/><circle cx="7" cy="18" r="2"/><circle cx="15" cy="18" r="2"/><path d="M6 9V6h8v3"/></svg>',
  groupe: 'alim',
  roles: ['chauffeur', 'salarie', 'kevin'],
  remplace: ['pesee', 'question6h', 'validation'],   // écrans v0.2 (integres.js) que ce module remplace
  tuile, rendre,
  /* v0.6.7 : A.demoMel = {action: d => réponse} : actions de démo ajoutées par d'autres fichiers (chargés avant ou après) ; elles passent devant */
  demo: new Proxy(demo, {get: (o, k) => A.demoMel && typeof A.demoMel[k] === 'function' ? A.demoMel[k] : o[k]}), demoBase: demo,
  occupe,   // 0.7.3 : chargement ou saisie en cours
  pret,   // v0.6.5 : carte « Ta mélangeuse est prête » du socle
  /* v0.6.3 : une ligne lisible dans « Saisies en attente » / « À corriger » */
  decrireSaisie: (a, d) => (A.commande && A.commande.decrire(a, d)) || (A.prepaBox && A.prepaBox.decrire(a, d)) || (a === 'melangeuse.corriger' ? (d.annule ? `Pesée annulée : ${d.aliment}` : `Pesée corrigée : ${d.aliment} · ${kg(d.net)} kg`) : a === 'melangeuse.pesee' ? `Pesée : ${d.aliment} · ${kg(d.net)} kg${d.exemple ? ' (' + String(d.exemple).replace(/^poids /, '') + ')' : ''}` : a === 'melangeuse.fin' ? 'Fin du chargement ' + d.tournee : ''),
  /* pour les tests */
  reglages: {
    'melangeuse.consignes_chargement': {defaut: '', titre: 'Mélangeuse : consignes de mélange et écarts acceptés par aliment (vide : ceux de l\'appli)'},
    'melangeuse.heure_limite': {defaut: '08:30', titre: 'Mélangeuse : validation de la ration au plus tard (R8)'},
    'melangeuse.temps_melange_min': {defaut: 3, titre: 'Mélangeuse : temps de mélange minimum, min (R11 ; 3 min depuis la v0.5.9)'},
    'melangeuse.tolerance_pct': {defaut: 2, titre: 'Mélangeuse : tolérance de pesée, % (proposé)'},
    'melangeuse.tolerance_petits_pct': {defaut: 5, titre: 'Mélangeuse : tolérance des petits ingrédients, % (R9)'},
    'melangeuse.lecture': {defaut: 'net', titre: 'Mélangeuse : la pesée affiche net (tare à chaque ingrédient) ou total (R12)'},
    'melangeuse.ajuster_refus': {defaut: 'oui', titre: 'Mélangeuse : ajuster la ration aux refus VL : oui / proposer / non (R13)'},
    'melangeuse.vl_calcul': {defaut: 'appli', titre: 'Mélangeuse : ration VL calculée par l\'appli (appli) ou lue dans la feuille (feuille)'},
    'melangeuse.garde_auto': {defaut: 'oui', titre: 'Mélangeuse : un poids bien lu se garde tout seul : oui / non (non : toucher « C\'est bon »)'},
    'melangeuse.lecteur2': {defaut: 'oui', titre: 'Mélangeuse : 2e lecture de la photo par le serveur, en cas de doute et à la fin du chargement : oui / non'},
    'melangeuse.pas_balance_kg': {defaut: 5, titre: 'Mélangeuse : pas d\'affichage de la balance, kg (5 : le chiffre des unités est 0 ou 5 ; aide la lecture des photos)'},
    /* v0.6.1 (Kevin, 20/12/2026) */
    'melangeuse.vl_max_kg': {defaut: 10000, titre: 'Mélangeuse VL : kg au plus par mélangeuse dans tous les calculs (10 000 ; avant 10 500)'},
    'melangeuse.vl_max_ajuste_kg': {defaut: 11000, titre: 'Mélangeuse VL : kg au plus seulement après une erreur de chargement (un aliment trop chargé : aliments suivants augmentés)'},
    'melangeuse.vl_heure_min': {defaut: '07:30', titre: 'Mélangeuse VL : 1re distribution au plus tôt (avertissement sur la page « Avant la mélangeuse »)'}
  },
  /* pour les tests */
  regleRation, bandeauRefus, facteurRefus, consommations, toleranceDe, toleranceKg, ecartsDe, estPetit, reglagesDe: reglages, compenser, ouvreEcranTrop, choisirLecture,
  avantCalcul, lireHeure, tourneeVL, quandTxt, reglagesServeur, retourAvant10
};

/* =====================================================================
   v0.5 – écran « Ration » (ordinateur = piloter) : ration du jour calculée (effectif Horizon, MS, refus),
   saisie d'une nouvelle MS → recalcul, propositions des nutritionnistes comparées à la ration actuelle.
   SEUL Kevin valide. Quantités seulement : jamais de prix ni de MCA (ils sont dans la Partie Kevin).
   Rôles : Kevin ; un nutritionniste seulement si Kevin coche « ration » pour lui (Administration › Droits).
   ===================================================================== */
const RA = {E: null, onglet: null, CTX: null, EL: null};
const ECART_MS_2E = 2;   // v0.5.6b : points d'écart avec l'analyse officielle au-delà desquels une 2e analyse est obligatoire
const raApi = (a, d) => RA.CTX.api('ration.' + a, d || {});
const raPrenom = () => ((RA.CTX && RA.CTX.utilisateur) || {}).prenom || '';
const LOTS_RA = {VL_BREHAND: 'Vaches laitières', PREPA: 'Prépa vêlage', TAR_MAGUELO: 'Maguelo taries', GEN_HANGAR: 'Génisses hangar', GEN_PLEMY: 'Génisses Plémy'};
const n2 = n => n === null || n === undefined || isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const n1 = n => n === null || n === undefined || isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', {maximumFractionDigits: 1});
const STATUT = {'à étudier': ['jaune', 'À étudier'], 'acceptée': ['vert', 'Acceptée'], 'refusée': ['rouge', 'Refusée'], 'à revoir': ['orange', 'À revoir']};
function raMsg(t, n) { const z = RA.EL && RA.EL.querySelector('#ra-msg'); if (z) z.innerHTML = t ? `<div class="mg-note ${n || 'b'}">${esc0(t)}</div>` : ''; }
async function raCharger() { RA.E = await raApi('etat'); return RA.E; }
function raRendre(el, ctx) {
  RA.CTX = ctx; RA.EL = el; RA.E = null; el.classList.add('mg', 'ra');   // pas d'écran avec les données d'une autre personne
  const kev = kevin(ctx);
  if (!RA.onglet) RA.onglet = (ctx.params && ctx.params.onglet) || (kev ? 'jour' : 'propositions');
  el.innerHTML = `<div class="mg-onglets" role="tablist">${kev ? '<button role="tab" data-o="jour">Ration du jour</button>' : ''}<button role="tab" data-o="propositions">Propositions</button><button role="tab" data-o="nouvelle">Proposer</button></div>
    <div class="ra-corps"><p class="mg-mut">Lecture de la ration…</p></div><div id="ra-msg"></div>`;
  el.querySelector('.mg-onglets').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) { RA.onglet = b.dataset.o; raMsg(''); raDessiner(); } });
  raCharger().then(raDessiner).catch(e => { el.querySelector('.ra-corps').innerHTML = `<div class="mg-note b">${esc0(e.message)}</div>`; });
}
function raDessiner() {
  if (!RA.EL || !RA.E) return;
  if (RA.onglet === 'jour' && !RA.E.kevin) RA.onglet = 'propositions';
  RA.EL.querySelectorAll('.mg-onglets button').forEach(b => b.setAttribute('aria-selected', b.dataset.o === RA.onglet));
  const c = RA.EL.querySelector('.ra-corps');
  if (RA.onglet === 'jour') return raJour(c);
  if (RA.onglet === 'nouvelle') return raNouvelle(c);
  raPropositions(c);
}
/* --- Ration du jour (Kevin) --- */
function raJour(c) {
  const E = RA.E, rj = E.rationJour || {}, ef = rj.effectif || {}, v = E.validation;
  const msParCode = {}; (rj.ms || []).forEach(x => { msParCode[x.code] = x; });
  const fourrages = (rj.ms || []);
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Réservé à Kevin · validation au plus tard ${hFr(E.limite || '08:30')}</div><h2>Ration du jour</h2></div>
    ${msAlerteHtml(E.ms_alerte, true)}
    <div class="ra-bord ${v ? (v.decision === 'Validée' ? 'vert' : 'orange') : 'jaune'}">${v ? `<b>${esc0(v.decision)}</b> par ${esc0(v.par)} à ${hFr(v.a)}${v.calculee ? ' (ration calculée)' : ''}.` : '<b>Pas encore validée aujourd\'hui.</b>'}</div>
    <div class="ra-grille">
      <div class="mg-carte"><div class="mg-q">Effectif</div><div class="mg-kv"><span>Feuille mélangeuse</span><b>${esc0(ef.feuille ?? '—')} VL</b>
        <span>Horizon</span><b>${ef.horizon !== null && ef.horizon !== undefined ? esc0(ef.horizon) + ' VL' : '—'}</b><span>Source</span><b><small>${esc0(ef.source || ef.erreur || '—')}${ef.ancien ? ' (plus de 3 jours : pas pris)' : ''}</small></b></div></div>
      <div class="mg-carte"><div class="mg-q">Changements calculés</div>${rj.change ? (rj.changements || []).map(x => `<div class="ra-bord bleu">${esc0(x.texte)}</div>`).join('') : '<div class="ra-bord vert">Rien à changer : la feuille est à jour.</div>'}
        ${(rj.totaux || []).map(t => `<div class="mg-kv"><span>${esc0(t.titre)}</span><b>${kg(t.feuille)}${t.calculee !== t.feuille ? ' → ' + kg(t.calculee) : ''} kg</b></div>`).join('')}</div>
    </div>
    <div class="mg-carte"><div class="mg-q">Matière sèche des fourrages</div>
      ${fourrages.map((x, i) => `<div class="ra-msl">
        <div class="ra-msn"><b>${esc0(x.nom)}</b> <small>${esc0(x.code)}</small></div>
        <div class="ra-msv">Analyse : <b>${x.vigueur ? n1(x.vigueur) + ' %' : '—'}</b>${x.vigueurDate ? ' (' + esc0(x.vigueurDate.slice(8, 10) + '/' + x.vigueurDate.slice(5, 7)) + ')' : ''}
          · dernière : <b>${x.nouvelle ? n1(x.nouvelle) + ' %' : '—'}</b>${x.nouvelle ? ' (' + esc0((x.par || '') + ' ' + (x.date || '').slice(8, 10) + '/' + (x.date || '').slice(5, 7)) + ')' : ''}
          ${x.nouvelle ? (x.applicable ? (x.aVerifier ? ' · <b class="mg-ko">prise, à vérifier</b>' : ' · prise') : ' · pas prise') : ''}</div>
        <div class="ra-ms"><input class="mg-champ" inputmode="decimal" data-msi="${i}" placeholder="Nouvelle MS %" aria-label="Nouvelle MS ${esc0(x.nom)}">
          <input class="mg-champ hide" inputmode="decimal" data-msi2="${i}" placeholder="2e analyse %" aria-label="Deuxième analyse ${esc0(x.nom)}">
          <button class="mg-btn" data-msok="${i}">Recalculer</button></div></div>`).join('') || '<div class="mg-mut">Pas de fourrage lu dans la feuille.</div>'}
      <div class="mg-mut">Une matière sèche pesée par un salarié (menu Matière sèche) ou saisie ici recalcule la ration : même kg de MS, kg brut corrigés. Plus de ${n1(ECART_MS_2E)} points d'écart avec l'analyse : une 2e analyse est obligatoire.</div></div>
    <div class="mg-carte"><div class="mg-q">Ration de base par VL (100 %)</div>
      <table class="mg-tab ra-tab"><thead><tr><th>Aliment</th><th class="d">% MS</th><th class="d">kg MS</th><th class="d">kg brut feuille</th><th class="d">kg brut calculé</th></tr></thead><tbody>
      ${(rj.ration100 || []).filter(a => a.kgMS || a.kgBrut).map(a => { const f0 = (E.ration100 || []).find(x => x.aliment === a.aliment) || {}; return `<tr class="${a.change ? 'ra-change' : ''}"><td>${esc0(a.aliment)}</td><td class="d">${n1(a.ms)}</td><td class="d">${n2(a.kgMS)}</td><td class="d">${n2(f0.kgBrut)}</td><td class="d">${n2(a.kgBrut)}</td></tr>`; }).join('')}
      </tbody></table></div>
    ${v && v.decision === 'Validée' ? '' : `<div class="mg-2">${rj.change ? '<button class="mg-grand" data-rv="calculee">Valider la ration calculée</button>' : ''}<button class="mg-grand ${rj.change ? 'gris' : ''}" data-rv="feuille">Valider la feuille</button></div>`}`;
  c.querySelectorAll('[data-msok]').forEach(b => b.addEventListener('click', async () => {
    const k = b.dataset.msok, x = fourrages[+k], val = nombre(c.querySelector(`[data-msi="${k}"]`).value), in2 = c.querySelector(`[data-msi2="${k}"]`), val2 = nombre(in2.value);
    if (val === null || val < 5 || val > 95) { raMsg('MS : un pourcentage entre 5 et 95.'); return; }
    /* v0.5.6b (Kevin, 07/12) : plus de 2 points d'écart avec l'analyse officielle → 2e analyse obligatoire, on garde la moyenne */
    if (x.vigueur && Math.abs(val - x.vigueur) > ECART_MS_2E && (val2 === null || val2 < 5 || val2 > 95)) {
      in2.classList.remove('hide'); in2.focus();
      raMsg(`${x.nom} : ${n1(val)} %, soit ${n1(Math.abs(val - x.vigueur))} points d'écart avec l'analyse (${n1(x.vigueur)} %). Fais une 2e analyse et tape-la pour valider.`, 'w'); return;
    }
    b.disabled = true;
    try { RA.E = await raApi('ms', {_ecriture: true, code: x.code, fourrage: x.nom, ms: val, ms2: val2 === null ? '' : val2, msVigueur: x.vigueur || '', source: 'saisie de Kevin'}) || RA.E; raDessiner(); raMsg(`MS ${x.nom} : ${n1(val2 === null ? val : (val + val2) / 2)} %${val2 === null ? '' : ' (moyenne des 2 analyses)'}. Ration recalculée.`, 'ok'); }
    catch (e) { b.disabled = false; raMsg(e.message); }
  }));
  c.querySelectorAll('[data-rv]').forEach(b => b.addEventListener('click', async () => {
    try { await RA.CTX.api('melangeuse.valider', {_ecriture: true, decision: 'Validée', choix: b.dataset.rv, proposition: 'écran Ration (ordinateur)'}); await raCharger(); raDessiner(); raMsg(b.dataset.rv === 'calculee' ? 'Ration calculée validée : la mélangeuse charge celle-là.' : 'Ration de la feuille validée.', 'ok'); }
    catch (e) { raMsg(e.message); }
  }));
}
/* --- Propositions : comparées à la ration actuelle (kg MS par animal et par jour) --- */
function raComparer(p) {
  const act = (RA.E.actuelles || {})[p.lot] || [], cle = a => a.code || String(a.aliment || '').toLowerCase(), vus = {}, lignes = [];
  act.forEach(a => { vus[cle(a)] = true; const q = p.aliments.find(x => cle(x) === cle(a) || String(x.aliment).toLowerCase() === String(a.aliment).toLowerCase()); lignes.push({aliment: a.aliment, actuel: a.kgMS, propose: q ? q.kgMS : 0}); if (q) vus[cle(q)] = true; });
  p.aliments.forEach(q => { if (!vus[cle(q)] && !act.some(a => String(a.aliment).toLowerCase() === String(q.aliment).toLowerCase())) lignes.push({aliment: q.aliment, actuel: null, propose: q.kgMS}); });
  const tA = lignes.reduce((s, l) => s + (l.actuel || 0), 0), tP = lignes.reduce((s, l) => s + (l.propose || 0), 0);
  return {lignes, tA, tP};
}
function raPropositions(c) {
  const E = RA.E, kev = E.kevin, L = E.propositions || [];
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">${kev ? 'Toutes les propositions · seul Kevin décide' : 'Tes propositions · Kevin décide'}</div><h2>Propositions de ration</h2></div>
    ${L.length ? L.map(p => { const st = STATUT[p.statut] || STATUT['à étudier'], cmp = raComparer(p);
      return `<div class="mg-carte ra-bord ${st[0]}" data-id="${esc0(p.id)}"><div class="ra-entete"><b>${esc0(p.prenom)} · ${esc0(LOTS_RA[p.lot] || p.lot)}</b><span class="ra-badge ${st[0]}">${st[1]}</span></div>
        <div class="mg-mut">${esc0(p.id)} · ${esc0(p.date)}${p.decidePar ? ' · décidé par ' + esc0(p.decidePar) + ' le ' + esc0(p.decideLe) : ''}</div>
        <table class="mg-tab ra-tab"><thead><tr><th>Aliment</th><th class="d">Actuel kg MS</th><th class="d">Proposé kg MS</th><th class="d">Écart</th></tr></thead><tbody>
        ${cmp.lignes.map(l => { const e = l.actuel === null ? l.propose : l.propose - l.actuel; return `<tr class="${Math.abs(e) >= 0.05 ? 'ra-change' : ''}"><td>${esc0(l.aliment)}</td><td class="d">${n2(l.actuel)}</td><td class="d">${n2(l.propose)}</td><td class="d">${Math.abs(e) < 0.005 ? '=' : (e > 0 ? '+' : '') + n2(e)}</td></tr>`; }).join('')}
        <tr class="ra-total"><td>Total MS / animal / j</td><td class="d">${n2(cmp.tA)}</td><td class="d">${n2(cmp.tP)}</td><td class="d">${(cmp.tP - cmp.tA > 0 ? '+' : '') + n2(cmp.tP - cmp.tA)}</td></tr></tbody></table>
        ${p.commentaire ? `<div class="mg-mut">« ${esc0(p.commentaire)} »</div>` : ''}${p.decisionCommentaire ? `<div class="mg-mut">Kevin : « ${esc0(p.decisionCommentaire)} »</div>` : ''}
        ${p.statut === 'acceptée' ? '<div class="mg-mut">Acceptée : à reporter dans la feuille mélangeuse par Kevin (l\'appli ne l\'écrit pas).</div>' : ''}
        ${kev ? `<div class="mg-mut">Coût de cette proposition : Partie Kevin (même n° ${esc0(p.id)}).</div>
          ${p.statut === 'à étudier' || p.statut === 'à revoir' ? `<input class="mg-champ ra-com" placeholder="Commentaire pour ${esc0(p.prenom)} (facultatif)"><div class="mg-3"><button class="mg-grand" data-dec="acceptée">Accepter</button><button class="mg-grand gris" data-dec="à revoir">À revoir</button><button class="mg-grand rouge" data-dec="refusée">Refuser</button></div>` : ''}` : ''}</div>`; }).join('')
    : '<div class="mg-note">Aucune proposition pour l\'instant.</div>'}`;
  c.querySelectorAll('[data-dec]').forEach(b => b.addEventListener('click', async () => {
    const carte = b.closest('[data-id]');
    try { RA.E = await raApi('decider', {_ecriture: true, id: carte.dataset.id, decision: b.dataset.dec, commentaire: (carte.querySelector('.ra-com') || {}).value || ''}) || RA.E; raDessiner(); raMsg('Proposition ' + carte.dataset.id + ' : ' + b.dataset.dec + '.', 'ok'); }
    catch (e) { raMsg(e.message); }
  }));
}
/* --- Nouvelle proposition (nutritionniste ou Kevin) : kg MS par animal et par jour --- */
function raNouvelle(c) {
  const E = RA.E, lot = RA.lotP || 'VL_BREHAND', act = (E.actuelles || {})[lot] || [];
  RA.extra = RA.extra || [];
  c.innerHTML = `<div class="mg-tete"><div class="mg-mut">Quantités seulement (kg de MS par animal et par jour) · Kevin valide</div><h2>Proposer une ration</h2></div>
    <label class="mg-lab" for="ra-lot">Lot</label><select id="ra-lot" class="mg-champ">${Object.keys(LOTS_RA).map(k => `<option value="${k}"${k === lot ? ' selected' : ''}>${esc0(LOTS_RA[k])}</option>`).join('')}</select>
    <table class="mg-tab ra-tab"><thead><tr><th>Aliment</th><th class="d">Actuel kg MS</th><th>Proposé kg MS</th></tr></thead><tbody>
    ${act.map((a, i) => `<tr><td>${esc0(a.aliment)} <small>${esc0(a.code || '')}</small></td><td class="d">${n2(a.kgMS)}</td><td><input class="mg-champ" inputmode="decimal" data-pi="${i}" value="${a.kgMS !== null && a.kgMS !== undefined ? String(a.kgMS).replace('.', ',') : ''}"></td></tr>`).join('')}
    ${RA.extra.map((a, i) => `<tr><td><input class="mg-champ" data-xn="${i}" value="${esc0(a.aliment)}" placeholder="Nouvel aliment"></td><td class="d">—</td><td><input class="mg-champ" inputmode="decimal" data-xi="${i}" value="${esc0(a.kgMS)}"></td></tr>`).join('')}
    </tbody></table>
    <button class="mg-btn" id="ra-ajout">+ Ajouter un aliment</button>
    <label class="mg-lab" for="ra-com">Pourquoi ? (sans prix)</label><textarea id="ra-com" class="mg-champ" rows="3"></textarea>
    <button class="mg-grand" id="ra-envoi">Envoyer à Kevin</button>`;
  const garder = () => { RA.extra = RA.extra.map((a, i) => ({aliment: (c.querySelector(`[data-xn="${i}"]`) || {}).value || '', kgMS: (c.querySelector(`[data-xi="${i}"]`) || {}).value || ''})); };
  c.querySelector('#ra-lot').addEventListener('change', e => { RA.lotP = e.target.value; RA.extra = []; raNouvelle(c); });
  c.querySelector('#ra-ajout').addEventListener('click', () => { garder(); RA.extra.push({aliment: '', kgMS: ''}); raNouvelle(c); });
  c.querySelector('#ra-envoi').addEventListener('click', async () => {
    garder();
    const al = act.map((a, i) => ({code: a.code || '', aliment: a.aliment, kgMS: nombre(c.querySelector(`[data-pi="${i}"]`).value)}))
      .concat(RA.extra.map(a => ({code: '', aliment: a.aliment.trim(), kgMS: nombre(a.kgMS)}))).filter(a => a.aliment && a.kgMS !== null);
    if (!al.length) { raMsg('Mets au moins un aliment avec ses kg de MS.'); return; }
    if (al.some(a => a.kgMS < 0 || a.kgMS > 40)) { raMsg('kg de MS : entre 0 et 40 par animal et par jour.'); return; }
    const com = c.querySelector('#ra-com').value;
    if (/\u20ac|\beur(os)?\b|\bprix\b|\bco[uû]t\b|\bmca\b/i.test(com)) { raMsg('Pas de prix ni de coût ici : Kevin les voit dans sa partie.'); return; }
    try { RA.E = await raApi('proposer', {_ecriture: true, lot, aliments: al, commentaire: com}) || RA.E; RA.extra = []; RA.onglet = 'propositions'; raDessiner(); raMsg('Proposition envoyée à Kevin' + (RA.E.nouvelle ? ' : ' + RA.E.nouvelle : '') + '.', 'ok'); }
    catch (e) { raMsg(e.message); }
  });
}
/* démo du module ration : valeurs FICTIVES, aucun prix */
const RD = {props: [], ms: {}};
function raDemoEtat() {
  const kev = kevin(RA.CTX), m = (demoPlan(), D.mel), rj = demoRationJour(m);
  const par = {VL_BREHAND: m.ration.map(a => ({code: '', aliment: a.aliment, kgBrut: a.kgBrut, kgMS: a.kgMS})),
    PREPA: [{code: 'D007', aliment: 'Foin', kgBrut: 8, kgMS: 7}, {code: 'D001', aliment: 'Paille', kgBrut: 3, kgMS: 2.6}], TAR_MAGUELO: [{code: 'D007', aliment: 'Foin', kgBrut: 10, kgMS: 8.8}],
    GEN_HANGAR: [{code: 'D002', aliment: 'Ensilage de maïs', kgBrut: 15, kgMS: 5.3}, {code: 'D007', aliment: 'Foin', kgBrut: 3, kgMS: 2.6}], GEN_PLEMY: [{code: 'D007', aliment: 'Foin', kgBrut: 7, kgMS: 6.2}]};
  const msL = [{code: 'D002', nom: 'Ensilage de maïs', vigueur: 35, vigueurDate: '2026-12-01'}, {code: 'D003', nom: 'Ensilage d\'herbe', vigueur: 30, vigueurDate: '2026-12-01'}].map(x => Object.assign(x, RD.ms[x.code] ? {nouvelle: RD.ms[x.code], date: aujourdhui(), par: 'Kevin', applicable: true, aVerifier: Math.abs(RD.ms[x.code] - x.vigueur) > 5} : {}));
  const rjE = Object.assign({}, rj, {ms: msL});
  const v = m.validations.filter(x => x.date === aujourdhui()).pop();
  return JSON.parse(JSON.stringify({date: aujourdhui(), kevin: kev, lots: LOTS_RA, vaches: m.vaches, ration100: m.ration, actuelles: par, rationJour: rjE, limite: '08:30',
    validation: kev && v ? {decision: v.decision, par: v.par, a: v.a, calculee: v.choix === 'calculee'} : null,
    propositions: RD.props.filter(p => kev || p.prenom === raPrenom()).slice().reverse(), source: 'démo (valeurs fictives)'}));
}

A.modules.ration = {
  titre: 'Ration',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16"/><path d="M6 16l3-8 4 5 3-6 2 9"/></svg>',
  groupe: 'alim',
  roles: ['kevin'],   // nutritionnistes : seulement si Kevin les coche (Administration › Droits)
  // styles : modules/melangeuse.css (chargé avec la mélangeuse)
  tuile(ctx) { return kevin(ctx) ? {titre: 'Ration', sous: 'ration du jour, MS, propositions', etat: 'ok'} : {titre: 'Ration', sous: 'proposer une ration à Kevin', etat: 'ok'}; },
  rendre: raRendre,
  demo: {
    etat: () => raDemoEtat(),
    ms: d => { RD.ms[d.code] = Number(d.ms); D.mel.ms.faites[d.code] = {ms: Number(d.ms), prenom: 'Kevin', heure: hm(new Date())}; return raDemoEtat(); },
    proposer: d => { const ini = (raPrenom() || 'XX').slice(0, 2).toUpperCase(), id = `P-${aujourdhui().replace(/-/g, '')}-${ini}-${String(RD.props.length + 1).padStart(2, '0')}`;
      RD.props.push({id, date: aujourdhui(), prenom: raPrenom() || 'démo', lot: d.lot, statut: 'à étudier', aliments: d.aliments, commentaire: d.commentaire || ''}); const e = raDemoEtat(); e.nouvelle = id; return e; },
    decider: d => { if (!kevin(RA.CTX)) throw new Error('Seul Kevin valide une proposition.'); const p = RD.props.find(x => x.id === d.id); if (p) { p.statut = d.decision; p.decidePar = 'Kevin'; p.decideLe = aujourdhui(); p.decisionCommentaire = d.commentaire || ''; } return raDemoEtat(); }
  },
  _test: {raComparer: (E, p) => { const o = RA.E; RA.E = E; try { return raComparer(p); } finally { RA.E = o; } }}
};
})();
