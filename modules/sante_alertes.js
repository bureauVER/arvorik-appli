/* Arvorik – santé 2, lot T : affichage des alertes (A4 à A8), règle de groupe (A6), retour à J+3 (C6), « Relancer la mise à jour » (D).
   Le serveur calcule (apps-script/SanteSignes.gs, SanteRegles.gs, SanteRetours.gs, SanteMaj.gs) ; ici on range et on montre.
   Accroches dans integres.js (« Bovins à consulter ») :
     ranger(BV)                       avant l'affichage : « à pousser », « en traitement », « à surveiller » sortent de la liste principale ;
     apresRendu(el, B, ctx, outils)   après l'affichage : titres, autres groupes, liste grisée, règle de groupe, retours, relance ;
     proposer(zone, regle, ctx)       la règle proposée en réponse à une note.
   Ancien serveur (champs absents) : rien ne change ; seule la liste de plus de 26 h est grisée.
   Les boutons d'ici portent « data-sa » (jamais « data-act », réservé à integres.js). Ni dose, ni prix, ni jeton. */
(() => {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

/* ---------- petits outils (purs) ---------- */
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const nrm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const p2 = n => String(n).padStart(2, '0');
const lireDate = s => { if (!s) return null; const d = new Date(String(s).replace(' ', 'T')); return isNaN(d.getTime()) ? null : d; };
const jjmm = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] : ''; };
const quand = s => { const d = lireDate(s); if (!d) return ''; const h = p2(d.getHours()) + ':' + p2(d.getMinutes()); return d.toDateString() === new Date().toDateString() ? h : p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' ' + h; };
const liste = x => Array.isArray(x) ? x : [];

/* Kevin, ou un prénom du réglage sante.v6.direction (défaut : Xavier). Le serveur refait le contrôle. */
function direction(ctx) {
  const u = (ctx && ctx.utilisateur) || {};
  if (u.role === 'kevin') return true;
  const v = ctx && ctx.reglage ? ctx.reglage('sante.v6.direction', 'Xavier') : 'Xavier';
  return String(Array.isArray(v) ? v.join(';') : v).split(/[;,]/).map(nrm).filter(Boolean).includes(nrm(u.prenom));
}

/* le serveur connaît-il la santé 2 ? gardé sur le téléphone : sans lui, ni tuile ni bouton neuf */
const DRAPEAU = 'arvorik_s6_sante2';
const serveurNeuf = () => { try { return localStorage.getItem(DRAPEAU) === '1'; } catch (e) { return false; } };
const estNeuf = S => !!S && (S.perime !== undefined || S.prelevements !== undefined || S.retours !== undefined || liste(S.vaches).some(v => v && v.attention && v.attention.bloc));

/* ---------- A4 / A5 : le tri ---------- */
const BLOCS_A_PART = {a_pousser: 'pousser', en_traitement: 'traitement', a_surveiller: 'surveiller'};
/* ce qui reste TOUJOURS dans la liste principale, quel que soit le bloc : signalée, contrôle dû, contrôle court, signe grave */
function resteDevant(it) {
  const a = it.att || {};
  return !!(it.signale || it.controle || it.revoir || it.signeGrave || a.temperatures_obligatoires || a.diagnostic_obligatoire || a.gravite === 'grave');
}
const heures = it => { const a = it.att || {}, v = it.ligne6 || {}; const h = a.a_pousser && a.a_pousser.heures !== undefined ? a.a_pousser.heures : a.retard_h !== null && a.retard_h !== undefined ? a.retard_h : (v.v6 || {}).heures_sans_robot; return Number(h) || 0; };
const retoursDus = S => { const r = S && S.retours; return liste(Array.isArray(r) ? r : r && r.dus).filter(x => x && x.id && !faits().includes(String(x.id))); };

function trier(B) {
  const S = B.S || {}, pousser = [], surveiller = [], traitement = [], devant = [];
  const dus = retoursDus(S);
  B.consulter.forEach(it => {
    /* C6 : la question « guérie ? » remplace le contrôle J3 du même soin */
    if (it.controle && dus.some(r => String(r.id_source) === String(it.controle.soin) && String(r.animal) === String(it.numero))) {
      delete it.controle;
      if (it.type === 'controle') return;
      it.tags = it.tags.filter(t => !/^contrôle J\d|^Horizon : /.test(t));
    }
    const brute = liste(S.vaches).find(v => String(v.numero) === String(it.numero));
    if (brute && !it.ligne6) it.ligne6 = brute;
    const bloc = (it.att || {}).bloc, ou = BLOCS_A_PART[bloc];
    if (!ou || it.cat === 'veau' || resteDevant(it)) devant.push(it);
    else ({pousser, surveiller, traitement})[ou].push(it);
  });
  pousser.sort((a, b) => heures(b) - heures(a)); surveiller.sort((a, b) => heures(b) - heures(a));
  return {consulter: devant, pousser, surveiller, traitement};
}
function ranger(B) {
  try {
    if (!B || !B.S || B.S.erreur || !Array.isArray(B.S.vaches)) return B;
    B.neuf = estNeuf(B.S);
    try { if (B.neuf) localStorage.setItem(DRAPEAU, '1'); else localStorage.removeItem(DRAPEAU); } catch (e) { /* rien */ }
    Object.assign(B, trier(B));
  } catch (e) { console.error('santé 2 : tri impossible', e); }
  return B;
}

/* ---------- A7 : liste périmée ---------- */
const PERIMEE_H = 26;
const NOMS_EXPORTS = {attentions_sante: 'alertes santé', qualite_traite: 'qualité de traite', activite: 'activité', dernieres_traites: 'dernières traites', cellules: 'cellules', lots: 'lots'};
/* {oui, texte, manquants, dans_ms} ; l'âge est recompté ici : une réponse gardée sur le téléphone vieillit */
function perimee(S, maintenant, seuilReglage) {
  if (!S || S.erreur || !Array.isArray(S.vaches)) return {oui: false, texte: '', manquants: []};
  const p = S.perime || {}, seuil = Number(p.seuil_h) || Number(seuilReglage) || PERIMEE_H, d = lireDate(S.genere || S.genere_le);
  const age = d ? ((maintenant || Date.now()) - d.getTime()) / 36e5 : null;
  const vieille = age === null || age > seuil, oui = !!p.oui || vieille;
  const manquants = liste(p.exports_manquants || S.exports_manquants).map(n => NOMS_EXPORTS[n] || String(n));
  let texte = '';
  if (oui) texte = (p.oui && p.texte) ? String(p.texte)
    : manquants.length && !vieille ? 'Il manque : ' + manquants.join(', ') + '.' : age === null ? 'On ne sait pas de quand est la liste.' : 'La liste a plus de ' + seuil + ' h.';
  else if (manquants.length) texte = 'Il manque : ' + manquants.join(', ') + '.';
  return {oui, texte, manquants, dans_ms: !oui && age !== null ? Math.max(0, (seuil - age) * 36e5) : null};
}
/* les heures sans traite ne sont plus vraies sur une vieille liste */
const sansHeures = t => String(t).replace(/ depuis \d+(?:[.,]\d+)? ?h\b/g, '').replace(/ ?\(\d+(?:[.,]\d+)? ?h\)/g, '');

/* ---------- D : l'état du bouton, d'après ce que dit le serveur ---------- */
const SANS_REPONSE_MIN = 15;
/* rend {statut, texte, occupe} ; occupe = pas de nouveau bouton. Rien d'autre que ces champs n'est affiché (jamais de jeton). */
function etatMaj(e, maintenant, sansReponseMin, genere) {
  const t = maintenant || Date.now(), r = (e && (e.etat || e)) || {};
  if (!r.statut) return {statut: '', texte: '', occupe: false};
  const dem = lireDate(r.demande_le), q = lireDate(r.quand), a = d => d ? quand(d.toISOString()) : '';
  let statut = String(r.statut);
  const min = Number(sansReponseMin) || SANS_REPONSE_MIN;
  if (statut === 'deposee' && dem && t - dem.getTime() > min * 60000) statut = 'sans_reponse';
  if (statut === 'deposee') return {statut, occupe: true, texte: 'Demande déposée à ' + a(dem) + '. On attend le PC.' + (r.declencheur === 'accepte' ? ' Le déclencheur a répondu. Cela ne prouve pas que le PC travaille.' : '')};
  if (statut === 'prise_en_charge') return {statut, occupe: true, texte: 'Demande prise en charge. Le PC s\'en occupe depuis ' + a(q) + '.'};
  if (statut === 'terminee') {
    if (q && t - q.getTime() > 12 * 36e5) return {statut: '', texte: '', occupe: false};     // vieille demande : plus rien à en dire
    const g = lireDate(genere);
    if (g && dem && g.getTime() <= dem.getTime()) return {statut: 'a_relire', occupe: false, texte: 'Le PC a fini. La liste affichée est encore l\'ancienne.'};
    return {statut, occupe: false, texte: 'Liste à jour, ' + a(q) + '.'};
  }
  if (statut === 'accord_expire') return {statut, occupe: false, texte: 'Accord à redonner sur le PC (AnyDesk) : le PC attend l\'accord pour utiliser l\'ordinateur.'};
  if (statut === 'echec') return {statut, occupe: false, texte: 'Le passage s\'est arrêté : ' + (String(r.message || '').slice(0, 200) || 'raison inconnue') + '.'};
  if (statut === 'sans_reponse') return {statut, occupe: false, texte: 'Le PC n\'a pas répondu. À vérifier : PC allumé ; application Claude ouverte ; accord d\'ordinateur. Sinon, lance le passage à la main. En attendant : diagnostic à la main.'};
  return {statut: '', texte: '', occupe: false};
}
const nouvelId = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/* le bloc unique : bouton, confirmation, état ; relu toutes les 60 s tant qu'il est à l'écran */
function blocMaj(z, ctx, S, relire, toujours) {
  if (!z || !direction(ctx)) return;
  let rep = null, envoi = false, confirme = false, erreur = '', idDemande = '', minuterie = null;
  const reglageMin = ctx.reglage('sante.maj.sans_reponse_min', SANS_REPONSE_MIN);
  const dessiner = () => {
    const E = etatMaj(rep, Date.now(), reglageMin, S && (S.genere || S.genere_le));
    if (!toujours && !(S && S.montrerMaj) && !E.statut) { z.innerHTML = ''; return; }
    const bouton = confirme
      ? `<div class="sa-conf"><b>Relancer maintenant ?</b><p>Le PC des robots doit être allumé, avec l'application Claude ouverte.</p><div class="btns deux"><button type="button" class="btn pri" data-sa="maj-oui">Oui</button><button type="button" class="btn" data-sa="maj-non">Non</button></div></div>`
      : `<div class="btns"><button type="button" class="btn" data-sa="maj"${envoi || E.occupe ? ' disabled' : ''}>${envoi ? 'Envoi…' : 'Relancer la mise à jour'}</button></div>`;
    z.innerHTML = `<div class="sa-maj" data-statut="${escH(E.statut)}">${E.texte ? `<p class="sa-etat" role="status">${escH(E.texte)}</p>` : ''}${erreur ? `<div class="alert w">${escH(erreur)}</div>` : ''}${E.statut === 'a_relire' ? '<div class="btns"><button type="button" class="btn" data-sa="maj-relire">Relire la liste</button></div>' : ''}${bouton}</div>`;
  };
  const lire = async () => {
    try { rep = await ctx.api('sante.maj_etat', {}); erreur = ''; }
    catch (e) { if (ctx.actionAbsente && ctx.actionAbsente(e)) { z.innerHTML = ''; return; } erreur = 'Pas de réseau : on ne sait pas où en est la demande.'; }
    dessiner();
  };
  const suivre = () => { clearTimeout(minuterie); minuterie = setTimeout(async () => {
    if (!z.isConnected) return;
    if (z.offsetParent && !document.hidden && etatMaj(rep, Date.now(), reglageMin).occupe) await lire();
    suivre(); }, 60000); };
  z.onclick = async ev => {
    const b = ev.target.closest('[data-sa]'); if (!b || b.disabled) return;
    const q = b.dataset.sa;
    if (q === 'maj') { confirme = true; erreur = ''; return dessiner(); }
    if (q === 'maj-non') { confirme = false; return dessiner(); }
    if (q === 'maj-relire') return relire && relire();
    if (q !== 'maj-oui' || envoi) return;
    confirme = false;
    if (!ctx.enLigne()) { erreur = 'Pas de réseau : demande impossible. Réessaie avec du réseau.'; return dessiner(); }
    envoi = true; erreur = ''; dessiner();
    idDemande = idDemande || nouvelId('maj');              // le même id tant qu'on n'a pas de réponse : rejouable
    try { rep = await ctx.api('sante.maj_demander', {_ecriture: true, _direct: true, _id: idDemande}); idDemande = ''; }
    catch (e) {
      erreur = ctx.actionAbsente && ctx.actionAbsente(e) ? 'La base n\'est pas encore à jour.'
        : /r[ée]seau|illisible/i.test(e.message || '') ? 'Pas de réponse : on ne sait pas si la demande est partie. Réessaie.' : String(e.message || e);
      if (!/r[ée]seau|illisible/i.test(e.message || '')) idDemande = '';
    }
    /* toujours relire l'état : une demande rejouée après une réponse perdue revient « doublon », sans état */
    const refus = erreur; envoi = false;
    await lire();
    if (refus && !etatMaj(rep, Date.now(), reglageMin).occupe) { erreur = refus; dessiner(); }
  };
  dessiner(); lire(); suivre();
}

/* ---------- A6 : règle de groupe ---------- */
const MOTIFS = {retard_robot: 'elle ne vient pas au robot', lait: 'la baisse de lait', rumination: 'la rumination', ingestion: 'l\'ingestion', perf_fraiche: 'la performance de fraîche', inactivite_fraiche: 'l\'inactivité'};
const DEC = 'arvorik_s6_sa_decisions', FAITS = 'arvorik_s6_sa_retours';
const lireListe = k => { try { const l = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const ecrireListe = (k, l) => { try { localStorage.setItem(k, JSON.stringify(l.slice(-60))); } catch (e) { /* rien */ } };
/* décision ou réponse encore dans la file : la carte ne revient pas tant que le serveur ne la connaît pas (36 h au plus) */
const recents = k => lireListe(k).filter(x => x && Date.now() - x.t < 36 * 3600e3);
const decisions = () => recents(DEC).map(x => x.cle);
const faits = () => recents(FAITS).map(x => x.cle);
const noter = (k, cle, id) => ecrireListe(k, recents(k).concat({cle: String(cle), t: Date.now(), id: id || ''}));
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('arvorik:refuse', e => {
  const d = e.detail || {}; [DEC, FAITS].forEach(k => ecrireListe(k, lireListe(k).filter(x => x.id !== d._id)));
});
const finTxt = r => 'Jusqu\'au ' + (jjmm(r.fin) || '?') + (r.condition_fin === 'fin_apprentissage' ? ', ou avant pour celle qui vient seule' : '');
function reglesDe(S) {
  const toutes = liste(S && S.regles).concat(liste(S && S.regles_proposees)), vu = {}, dec = decisions();
  const l = toutes.filter(r => r && r.id && !vu[r.id] && (vu[r.id] = 1));
  return {proposees: l.filter(r => (r.statut === 'proposee' || (!r.statut && liste(S.regles_proposees).includes(r))) && !dec.includes(r.id + ':valider') && !dec.includes(r.id + ':refuser')),
    actives: l.filter(r => (r.statut === 'active' || (!r.statut && liste(S.regles).includes(r))) && !dec.includes(r.id + ':annuler'))};
}
function carteRegle(r) {
  const n = liste(r.animaux).length;
  return `<div class="card sa-regle" data-r="${escH(r.id)}"><h3>Appliquer à ces <span class="sa-n">${n}</span> vaches ?</h3>
    <p>« ${escH(r.texte)} »</p>
    <p>Ne sera plus compté : ${escH(liste(r.motifs).map(m => MOTIFS[m] || m).join(', '))}. Un signe grave compte toujours.</p>
    <p class="sa-fin"><b>${escH(finTxt(r))}</b></p>
    <div class="sa-puces">${liste(r.animaux).map(x => `<label><input type="checkbox" checked value="${escH(x)}"> ${escH(x)}</label>`).join('')}</div>
    <div class="sa-msg"></div>
    <div class="btns deux"><button type="button" class="btn pri" data-sa="regle-valider">Appliquer aux <span class="sa-n">${n}</span></button><button type="button" class="btn" data-sa="regle-refuser">Non</button></div></div>`;
}
const ligneRegle = r => `<div class="card sa-active" data-r="${escH(r.id)}"><p><b>Règle en cours</b> : « ${escH(r.texte)} » · ${liste(r.animaux).length} vaches</p><p class="sa-fin"><b>${escH(finTxt(r))}</b></p><div class="sa-msg"></div><div class="btns"><button type="button" class="btn petit" data-sa="regle-annuler">Annuler la règle</button></div></div>`;
function brancherRegles(z, ctx, apres) {
  z.addEventListener('change', e => {
    const c = e.target.closest('.sa-regle'); if (!c) return;
    const n = c.querySelectorAll('input:checked').length;
    c.querySelectorAll('.sa-n').forEach(s => { s.textContent = n; }); c.querySelector('[data-sa=regle-valider]').disabled = !n;
  });
  z.addEventListener('click', async e => {
    const b = e.target.closest('[data-sa^="regle-"]'); if (!b || b.disabled) return;
    const c = b.closest('[data-r]'), id = c.dataset.r, decision = b.dataset.sa.slice(6);
    const animaux = [...c.querySelectorAll('input:checked')].map(x => x.value);
    c.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try {
      const r = await ctx.api('sante.regle_decider', Object.assign({_ecriture: true, id, decision}, decision === 'valider' ? {animaux} : {}));
      noter(DEC, id + ':' + decision, r && r._id);
      c.innerHTML = `<div class="alert ${r && r.enAttente ? 'w' : 'o'}">${r && r.enAttente ? 'Pas de réseau : gardé, envoyé au retour du réseau.' : decision === 'valider' ? 'Règle appliquée.' : decision === 'annuler' ? 'Règle annulée.' : 'Règle refusée.'}</div>`;
      if (!(r && r.enAttente) && apres) setTimeout(apres, 500);
    } catch (x) {
      c.querySelectorAll('button').forEach(y => { y.disabled = false; });
      c.querySelector('.sa-msg').innerHTML = `<div class="alert w">${escH(x.message || x)}</div>`;
    }
  });
}
function proposer(z, regle, ctx) {
  if (!z || !regle || !regle.id || !direction(ctx)) return;
  const d = document.createElement('div'); d.className = 'sa-prop'; d.innerHTML = carteRegle(regle); z.appendChild(d); brancherRegles(d, ctx);
}

/* ---------- C6 : retour à J+3 ---------- */
function blocRetours(z, B, ctx, outils, apres) {
  const dus = retoursDus(B.S);
  if (!dus.length) return;
  z.innerHTML = dus.map(r => `<div class="card sa-retour bv" data-r="${escH(r.id)}" data-num="${escH(r.animal)}"><p class="sa-q"><b>${escH(r.animal)}</b> · ${escH(String(r.titre || 'soignée').replace(r.animal + ' · ', ''))}${r.depuis && !/\d{2}\/\d{2}/.test(r.titre || '') ? ' (depuis le ' + escH(jjmm(r.depuis)) + ')' : ''}</p>
    <div class="btns sa-trois"><button type="button" class="btn" data-sa="guerie">Guérie</button><button type="button" class="btn" data-sa="pas_guerie">Pas guérie</button><button type="button" class="btn" data-sa="autre">Autre chose</button></div><div class="sa-zone"></div></div>`).join('');
  z.addEventListener('click', async e => {
    const b = e.target.closest('[data-sa]'); if (!b || b.disabled) return;
    const c = b.closest('.sa-retour'), q = b.dataset.sa, zone = c.querySelector('.sa-zone');
    const r = dus.find(x => String(x.id) === c.dataset.r), boutons = c.querySelectorAll('.sa-trois button');
    const it = {numero: String(r.animal), cat: 'vache', type: 'horizon', att: {}, ligne: liste(B.S.vaches).find(v => String(v.numero) === String(r.animal)) || null, tags: []};
    if (q === 'diag') return ctx.aller('sante', B.v6 ? outils.diag6(it, B.S.genere) : {diag: outils.dossierDiag(it)});
    if (q === 'autre') {
      /* la note ordinaire (lue par Claude, signe grave vu tout de suite) ; envoyée, elle est aussi notée comme réponse du retour */
      const ctx2 = Object.assign({}, ctx, {api: async (action, d) => {
        const rep = await ctx.api(action, d);
        if (action === 'assistant.note') {
          const x = await ctx.api('sante.retour_noter', {_ecriture: true, id: r.id, reponse: 'autre', texte: d.texte}).catch(() => null);
          if (x) { noter(FAITS, r.id, x._id); boutons.forEach(y => { y.disabled = true; }); }
        }
        return rep;
      }});
      return outils.formNote(zone, c, it, ctx2, 'note', B);
    }
    if (q !== 'guerie' && q !== 'pas_guerie') return;
    boutons.forEach(y => { y.disabled = true; });
    try {
      const rep = await ctx.api('sante.retour_noter', {_ecriture: true, id: r.id, reponse: q});
      noter(FAITS, r.id, rep && rep._id);
      zone.innerHTML = `<div class="alert ${rep && rep.enAttente ? 'w' : 'o'}">Noté : ${q === 'guerie' ? 'guérie' : 'pas guérie'}.${rep && rep.enAttente ? ' Pas de réseau : envoyé au retour du réseau.' : ''}</div>` + (q === 'pas_guerie' ? '<div class="btns"><button type="button" class="btn pri" data-sa="diag">Faire le diagnostic</button></div>' : '');
    } catch (x) {
      boutons.forEach(y => { y.disabled = false; });
      zone.innerHTML = `<div class="alert w">${escH(x.message || x)}</div>`;
    }
  });
}

/* ---------- les cartes des autres groupes ---------- */
function expliques(a) {
  const t = [...new Set(liste(a.explique).map(x => x && x.texte).filter(Boolean))];
  return t.map(x => `<div class="sa-expl">Expliqué : ${escH(x)}</div>`).join('');
}
function lignePousser(it, vieux) {
  const a = it.att || {}, p = a.a_pousser || {}, v6 = (it.ligne6 || {}).v6 || {};
  const refus = liste(v6.traites_3j).reduce((n, j) => n + (Number(j.refus_hors_pousse) || 0), 0);
  const autres = liste(a.signes).filter(s => s && !s.neutralise && s.code !== 'retard_robot').map(s => s.txt);
  return `<div class="sa-ligne">${escH(p.texte || 'À pousser au robot')}${!vieux && p.heures !== null && p.heures !== undefined ? ' · pas traite depuis ' + escH(Math.round(p.heures)) + ' h' : ''}</div>
    ${p.jours_ok !== undefined && p.jours_ok !== null ? `<div class="mut">Jours de suite où elle vient seule : ${escH(p.jours_ok)} sur 3</div>` : ''}
    ${!vieux && refus ? `<div class="mut">Refus (3 jours) : ${refus}</div>` : ''}
    ${autres.length ? `<div class="sa-aussi">Aussi : ${escH(autres.join(', '))}</div>` : ''}`;
}
function carte(it, groupe, i, ctx, outils, vieux) {
  const a = it.att || {};
  const info = [it.cat, it.nom, it.lactation ? it.lactation + 'e lactation' : '', it.dim !== undefined && it.dim !== null ? 'vêlée il y a ' + it.dim + ' j' : ''].filter(Boolean).join(' · ');
  const ligne = groupe === 'pousser' ? lignePousser(it, vieux) : `<div class="sa-ligne">${escH(a.ligne || liste(it.pourquoi)[0] || '')}</div>`;
  /* santé fermée pour cette personne (un chauffeur) : pas de bouton qui répondrait « pas accès », comme dans integres.js ; la note marche */
  const peutSante = !ctx.voit || ctx.voit('sante');
  const note = `<button type="button" class="btn" data-sa="note" data-g="${groupe}" data-i="${i}">Note ou vocal</button>`;
  const boutons = peutSante ? `<div class="btns deux">${note}<button type="button" class="btn" data-sa="diag" data-g="${groupe}" data-i="${i}">Diagnostic à la main</button></div>`
    : `<p class="bv-appel">Elle va moins bien ? Appelle Xavier ou Kevin.</p><div class="btns">${note}</div>`;
  const corps = `${outils.dejaTraitee(it.traitement)}${groupe === 'surveiller' ? '' : ligne}
    <div class="mut sa-info">${escH(info)}</div>${expliques(a)}${outils.etatAttention(a, ctx.esc)}
    ${boutons}
    <div class="bv-zone" id="sa-z-${groupe}-${i}"></div>${outils.traceNotes(a.notes, ctx.esc, a.etat && a.derniere_note ? a.derniere_note : '')}`;
  return groupe === 'surveiller'
    ? `<details class="vache bv sa-c" data-n="${escH(it.numero)}"><summary><b>${escH(it.numero)}</b> · <span class="sa-ligne">${escH(a.ligne || '')}</span></summary>${corps}</details>`
    : `<div class="vache bv sa-c" data-n="${escH(it.numero)}"><div class="h"><span class="n">${escH(it.numero)}</span></div>${corps}</div>`;
}
const GROUPES = [['pousser', 'À pousser', false], ['traitement', 'En traitement', false], ['surveiller', 'À surveiller', true]];
const titre = (t, n, cle) => `<h3 class="bloc sa-titre" data-bloc="${cle}">${t} (${n})</h3>`;

/* ---------- après l'affichage de la liste ---------- */
let MINUTERIE = null;
function apresRendu(el, B, ctx, outils) {
  try { habiller(el, B, ctx, outils); } catch (e) { console.error('santé 2 : affichage', e); el.insertAdjacentHTML('afterbegin', '<div class="alert w">Une partie de l\'écran a un problème. Préviens Kevin.</div>'); }
}
function habiller(el, B, ctx, outils) {
  const S = B.S || {}, dir = direction(ctx), relire = () => { if (ctx.lecturesFraiches) ctx.lecturesFraiches(); return A.integres.vaches_voir.rendre(el, ctx, true); };
  const P = perimee(S, Date.now(), ctx.reglage('sante.liste.perimee_h', PERIMEE_H));
  el.classList.remove('bv-grise');                       // l'écran se redessine dans la même section
  B.consulter.forEach(it => { if (P.oui && it.type === 'horizon') it.manuel = true; else delete it.manuel; });
  const cartes = [...el.querySelectorAll(':scope > .vache.bv')];
  const groupes = {pousser: liste(B.pousser), traitement: liste(B.traitement), surveiller: liste(B.surveiller)};
  const nAutres = GROUPES.reduce((n, g) => n + groupes[g[0]].length, 0);
  const ancre = el.querySelector(':scope > .bv-vues, :scope > details.bv-plie, :scope > .card:not(.vache)') || el.lastElementChild;
  const bloc = html => { const d = document.createElement('div'); d.innerHTML = html; const x = d.firstElementChild; el.insertBefore(x, ancre); return x; };

  /* 1. cartes de la liste principale : étiquettes, prélèvement ; puis titres « À examiner » et « À prélever » */
  const prelev = A.prelevements, aPrelever = [], aExaminer = [];
  cartes.forEach((c, i) => {
    const it = B.consulter[i]; if (!it) return;
    const a = it.att || {}, info = c.querySelector(':scope > .mut');
    const ajoute = h => { if (info) info.insertAdjacentHTML('afterend', h); else c.insertAdjacentHTML('beforeend', h); };
    if (a.bloc === 'a_prelever' && !a.temperatures_obligatoires) aPrelever.push(c); else aExaminer.push(c);
    if (!B.neuf) return;
    const attente = prelev ? prelev.etiquette(S, it.numero) : {texte: '', attente: false};
    const peut = prelev && ctx.voit && ctx.voit('prelevements') && ctx.voit('sante');
    const veut = a.bloc === 'a_prelever' || a.tache === 'prelever';
    let h = '';
    if (a.a_pousser && a.bloc !== 'a_pousser') h += '<div class="sa-etiq">À pousser au robot aussi</div>';
    h += expliques(a);
    if (veut) h += '<div class="sa-tache">Prélever et attendre le résultat</div>';
    if (attente.texte) h += `<div class="sa-labo">🧪 ${escH(attente.texte)}</div>`;
    if (peut && !attente.attente && it.cat === 'vache' && (veut || a.maladie === 'mammite')) {
      const bt = `<div class="btns"><button type="button" class="btn ${veut ? 'pri' : ''}" data-sa="prelever" data-num="${escH(it.numero)}" data-q="${escH(a.quartier || '')}" data-m="${veut ? 'cellules_1m' : 'clinique'}">Prélever</button></div>`;
      /* « à prélever » : le geste principal, en haut ; sur une mammite : après les boutons habituels */
      const trois = c.querySelector(':scope > .bv3');
      if (veut || !trois) h += bt; else trois.insertAdjacentHTML('afterend', bt);
    }
    if (h) ajoute(h);
    /* « à prélever » : pas de questionnaire */
    if (a.bloc === 'a_prelever' && !a.temperatures_obligatoires) c.querySelectorAll('[data-act=diag]').forEach(x => x.remove());
  });
  const parle = B.neuf && (nAutres || aPrelever.length || aExaminer.length);
  if (parle && cartes.length) {
    const premier = cartes[0];
    if (aExaminer.length) premier.insertAdjacentHTML('beforebegin', titre('À examiner', aExaminer.length, 'a_examiner'));
    let apres = aExaminer[aExaminer.length - 1] || cartes[0].previousElementSibling;
    aExaminer.forEach((c, k) => { if (k) aExaminer[k - 1].after(c); });
    if (aPrelever.length) {
      const d = document.createElement('div'); d.innerHTML = titre('À prélever', aPrelever.length, 'a_prelever'); const h = d.firstElementChild;
      apres.after(h); let x = h; aPrelever.forEach(c => { x.after(c); x = c; });
    }
  }
  /* 2. les autres groupes, jamais vides */
  GROUPES.forEach(([cle, nom, plie]) => {
    const l = groupes[cle]; if (!l.length) return;
    const h = l.map((it, i) => carte(it, cle, i, ctx, outils, P.oui)).join('');
    bloc(plie ? `<details class="sa-groupe" data-bloc="${cle}"><summary class="sa-titre"><b>${nom} (${l.length})</b></summary>${h}</details>` : `<section class="sa-groupe" data-bloc="${cle}">${titre(nom, l.length, cle)}${h}</section>`);
  });
  /* 3. la ligne du compte ne dit pas « rien à voir » quand il reste des vaches à pousser ou à surveiller */
  const rep = el.querySelector(':scope > #bv-rep'), compte = rep && rep.nextElementSibling;
  if (compte && compte.matches('p.mut') && (nAutres || aPrelever.length)) {
    compte.textContent = [aExaminer.length + ' à examiner', aPrelever.length ? aPrelever.length + ' à prélever' : '', groupes.pousser.length ? groupes.pousser.length + ' à pousser' : '',
      groupes.traitement.length ? groupes.traitement.length + ' en traitement' : '', groupes.surveiller.length ? groupes.surveiller.length + ' à surveiller' : ''].filter(Boolean).join(', ') + '.';
  }
  /* 4. en haut : liste grisée, relance, règle de groupe, retours J+3 */
  const zoneDate = el.querySelector(':scope > #bv-date');
  if (zoneDate) {
    const haut = document.createElement('div'); haut.id = 'sa-haut';
    haut.innerHTML = '<div id="sa-gris"></div><div id="sa-maj"></div><div id="sa-regles"></div><div id="sa-retours"></div>';
    zoneDate.after(haut);
    const gris = haut.querySelector('#sa-gris');
    const griser = texte => {
      el.classList.add('bv-grise');
      gris.innerHTML = `<div class="alert sa-bandeau"><b>${escH(texte)}</b><br>Liste grisée. Diagnostic à la main seulement.</div>`;
      el.querySelectorAll(':scope .vache.bv').forEach(c => {
        const it = B.consulter.find(x => String(x.numero) === c.dataset.n);
        if (it && (it.att || {}).etat === 'grave_note') { c.classList.add('sa-note-grave'); return; }
        if (it && it.signale) return;
        c.querySelectorAll('[data-act=diag]').forEach(x => { if (!/Reprendre/.test(x.textContent)) x.textContent = 'Diagnostic à la main'; });
        c.querySelectorAll('.bv-att, ul li, .bv-robot, .bv-tags span, .sa-ligne').forEach(x => { x.textContent = sansHeures(x.textContent); });
      });
    };
    if (P.oui) griser(P.texte);
    else if (P.texte) gris.innerHTML = `<div class="alert w">${escH(P.texte)}</div>`;
    /* écran resté ouvert : il se grise à l'heure dite */
    clearTimeout(MINUTERIE);
    if (!P.oui && P.dans_ms !== null && P.dans_ms < 864e5) MINUTERIE = setTimeout(() => { if (el.isConnected && !el.querySelector('.bv-sig')) relire(); }, P.dans_ms + 1000);
    if (B.neuf && dir) {
      const vieille = P.oui || P.manquants.length || (lireDate(S.genere) && lireDate(S.genere).toDateString() !== new Date().toDateString());
      blocMaj(haut.querySelector('#sa-maj'), ctx, Object.assign({}, S, {montrerMaj: !!vieille}), () => relire());
      const R = reglesDe(S), z = haut.querySelector('#sa-regles');
      if (R.proposees.length || R.actives.length) { z.innerHTML = R.proposees.map(carteRegle).join('') + R.actives.map(ligneRegle).join(''); brancherRegles(z, ctx, relire); }
    }
    blocRetours(haut.querySelector('#sa-retours'), B, ctx, outils, relire);
  }
  /* 5. les gestes des cartes ajoutées (data-sa) */
  el.querySelectorAll('[data-sa=prelever]').forEach(b => b.addEventListener('click', () => ctx.aller('prelevements', {animal: b.dataset.num, quartier: b.dataset.q, motif: b.dataset.m})));
  el.querySelectorAll('.sa-c [data-sa=note], .sa-c [data-sa=diag]').forEach(b => b.addEventListener('click', () => {
    const g = b.dataset.g, i = +b.dataset.i, it = groupes[g][i]; if (!it) return;
    if (b.dataset.sa === 'note') return outils.formNote(el.querySelector('#sa-z-' + g + '-' + i), b.closest('.bv'), it, ctx, 'note', B);
    if (P.oui) it.manuel = true; else delete it.manuel;
    return ctx.aller('sante', B.v6 ? outils.diag6(it, S.genere) : {diag: outils.dossierDiag(it)});
  }));
}

/* ---------- réglages (mêmes clés et défauts que SIGNES_REGLAGES au serveur) ---------- */
const P_ = ' (proposition à valider par Kevin)';
const R = (defaut, titre, prop) => ({defaut, titre: titre + (prop ? P_ : '')});
const REGLAGES = {
  'sante.signes.lait_pct': R(85, 'Signe : lait des 24 h à ce % de sa normale ou moins'),
  'sante.signes.rumination_pct': R(70, 'Signe : rumination à ce % de sa normale ou moins'),
  'sante.signes.ingestion_pct': R(80, 'Signe : ingestion à ce % de sa normale ou moins'),
  'sante.signes.temp_lait_c': R(1, 'Signe : T° du lait au moins ce nombre de °C au-dessus de sa normale'),
  'sante.signes.temp_lait_grave_c': R(40, 'Signe grave : T° du lait à ce chiffre ou plus (°C)'),
  'sante.signes.horizon_grave': R(80, 'Signe grave : attention Horizon à ce niveau ou plus'),
  'sante.signes.cellules_milliers': R(1000, 'Signe grave : cellules au-dessus de ce nombre (en milliers)'),
  'sante.signes.revoir_baisse_pct': R(20, 'Vache en soin : à revoir si 2 signes baissent de ce %'),
  'sante.signes.traitee_j': R(21, 'Vache « en traitement » pendant ce nombre de jours'),
  'sante.signes.apprentissage_jours': R(3, 'Apprentissage du robot fini après ce nombre de jours de suite'),
  'sante.signes.apprentissage_traites': R(2, 'Apprentissage : au moins ce nombre de traites hors pousse par jour'),
  'sante.signes.heures_pousse': R('05:30-08:00 ; 15:00-17:30', 'Heures de pousse au robot'),
  'sante.signes.fraiche_ingestion_pct': R(80, 'Fraîche : ingestion à ce % des fraîches saines ou moins', 1),
  'sante.signes.fraiche_temp_lait_c': R(39.5, 'Fraîche : T° du lait à ce chiffre ou plus (°C)', 1),
  'sante.signes.fraiche_inactivite': R(true, 'Fraîche : « inactivité aiguë » compte comme un signe', 1),
  'sante.signes.retard_plus_h': R(12, 'Après une note : le retard revient s\'il dure ce nombre d\'heures de plus', 1),
  'sante.signes.aggrave_ingestion_pct': R(50, 'Signe grave et retour : ingestion sous ce % de sa normale ou des fraîches saines', 1),
  'sante.signes.aggrave_fraiche_pct': R(50, 'Signe grave et retour (fraîche) : rumination ou ingestion sous ce % de sa moyenne', 1),
  'sante.signes.apres_soin_j': R(3, 'Vache « en traitement » : jours après la fin du soin', 1),
  'sante.signes.sans_traite_h': R(24, 'Heures sans traite au-delà desquelles la vache n\'est jamais repliée', 1),
  'sante.signes.soin_sans_fin_j': R(7, 'Soin sans date de fin (appli ou PC) : compté fini après ce nombre de jours', 1),
  'sante.signes.note_robot_j': R(21, 'Note « elle apprend le robot » sans règle : valable ce nombre de jours', 1),
  'sante.signes.mieux_pct': R(5, 'Mammite en soin qui va mieux : hausse d\'au moins ce % sur 4 jours', 1),
  'sante.signes.groupes_pousses': R('Traites matin/soir ; Traite bloqué', 'Groupes du robot où le retard est normal', 1),
  'sante.signes.apprentissage_signaler_j': R(30, 'Apprend le robot depuis plus de ce nombre de jours : le dire', 1),
  'sante.regles.duree_j': R(21, 'Règle de groupe : durée en jours', 1),
  'sante.liste.perimee_h': R(26, 'Liste grisée après ce nombre d\'heures', 1),
  'sante.liste.exports_obligatoires': R('attentions_sante ; qualite_traite ; activite', 'Exports sans lesquels la liste est grisée', 1),
  'sante.maj.par_heure': R(2, 'Relance de la mise à jour : demandes par heure au plus', 1),
  'sante.maj.sans_reponse_min': R(15, 'Relance : « le PC n\'a pas répondu » après ce nombre de minutes', 1)
};

A.santeAlertes = {ranger, apresRendu, proposer, direction, serveurNeuf, trier, perimee, etatMaj, sansHeures, blocMaj};

/* ---------- écran « Alertes : règles et mise à jour » (Kevin et la direction) ---------- */
A.modules.sante_alertes = {
  titre: 'Alertes : règles et mise à jour', groupe: 'sante', roles: ['salarie', 'kevin'],
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4"/></svg>',
  ouvertPour: c => serveurNeuf() && direction(c),
  reglages: REGLAGES,
  async rendre(el, ctx) {
    el.innerHTML = '<h2>Alertes : règles et mise à jour</h2><div class="sa-m"></div><div class="sa-r"><p class="mut">Chargement…</p></div>';
    blocMaj(el.querySelector('.sa-m'), ctx, {}, () => { if (ctx.lecturesFraiches) ctx.lecturesFraiches(); ctx.aller('vaches_voir'); }, true);
    const z = el.querySelector('.sa-r');
    try {
      const r = await ctx.api('sante.regles', {}), L = reglesDe({regles: r.regles, regles_proposees: r.proposees});
      z.innerHTML = L.proposees.map(carteRegle).join('') + L.actives.map(ligneRegle).join('') || '<p class="mut">Aucune règle de groupe en cours.</p>';
      brancherRegles(z, ctx, () => A.modules.sante_alertes.rendre(el, ctx));
    } catch (e) {
      if (ctx.actionAbsente && ctx.actionAbsente(e)) throw e;
      z.innerHTML = `<div class="alert w">Règles pas chargées : ${escH(e.message || e)}</div>`;
    }
  }
};
})();
