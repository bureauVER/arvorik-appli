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
   (ctx.aller('sante', {diag6})). v6 fermée : l'écran v0.5 reste exactement le même. */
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
/* ---------- tableau du jour (Kevin) : indicateurs de la mélangeuse, aucun prix ---------- */
A.integres.tableau = {
  titre: 'Tableau', groupe: 'alim', roles: ['kevin'], integre: true,
  icone: IC('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  async rendre(el, ctx) {
    const {esc} = ctx, j = await jour(ctx), R = j.reglage || {};
    const t = (a, v, s) => `<div class="tile"><span>${esc(a)}</span><b>${esc(v)}</b><span>${esc(s)}</span></div>`;
    const P = j.refus && j.refus.porcherie, al = (j.alertes || []).slice();
    if (P !== undefined && P !== null && P !== '' && Number(P) < 72) al.unshift({niveau: 'b', texte: `Porcherie : la ration ne tient plus que ${P} h (sous 3 jours).`});
    el.innerHTML = `<h2>Tableau du jour</h2><p class="mut">${esc(R.date || '')} · VL à la traite : ${esc(R.vaches || '—')}</p><div class="tiles">
      ${t('Ration du jour', R.pctRetenu || '—', 'calculé ' + (R.pctCalcule || '—'))}${t('Rumination VL', (R.rumination || '—') + ' min', 'repère 560-580')}
      ${t('Lait 50-200 j', (R.lait50200 || '—') + ' kg', 'par VL')}${t('Concentré robot', (R.concentreRobot || '—') + ' kg', 'par VL')}
      ${t('Distribution', R.distribAujourdhui || '—', 'auge vide vers ' + (R.augeVide || '—'))}${t('Bouses', R.bouses || '—', 'question de 6 h')}</div>
      <div class="card" style="margin-top:12px"><h3>À regarder</h3>${al.map(a => `<div class="alert ${esc(a.niveau || 'w')}">${esc(a.texte)}</div>`).join('') || '<div class="alert o">Rien à signaler.</div>'}</div>
      <p class="mut">Source : base Arvorik (mélangeuse), ${esc(j.maj || '')}</p>`;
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
/* v0.6.0 : la santé v6 est-elle ouverte pour cette personne, avec l'encyclopédie reçue ? (sinon : écran v0.5, inchangé) */
const S6E = () => (A.sante6 && A.sante6.ecran) || null;
const v6Ouverte = ctx => { try { const e = S6E(); return !!(e && e.ouvert(ctx)); } catch (x) { return false; } };
async function bovins(ctx, force) {
  const V6 = v6Ouverte(ctx);
  if (!force && BV && Date.now() - BVt < 60000 && !!BV.v6 === V6) return BV;
  const P6 = V6 ? await S6E().paquet(ctx, 1500).catch(() => null) : null;
  const ARB = A.arbres, j = await jour(ctx, force), S = j.sante || {};
  const auj = ctx.aujourdhui || new Date().toISOString().slice(0, 10);
  const sur = p => Promise.resolve().then(p).catch(() => null);
  const [rev, vx, sig] = await Promise.all([
    sur(() => ctx.api('sante.a_revoir', {})),
    sur(() => (!ctx.voit || ctx.voit('veaux')) ? ctx.api('veaux.niches', {}) : null),
    sur(() => ctx.api('sante.signales', {}))
  ]);
  const parNum = {}, consulter = [], retablies = [], enCours = [];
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
    ajoute({type: 'horizon', numero: String(v.numero), cat: CAT_TXT(v.categorie), nom: v.nom || '', dim: v.jours, lactation: v.lactation, robot: v.robot,
      niveau: v.niveau || 0, changement: v.changement || '', pourquoi: v.pourquoi || [], prediag: p, revoir: rv, vueMatin: !!v.vueMatin,
      ...(P6 ? {ligne: v, piste: p6 && p6.piste ? p6.piste : null} : {}),
      tags: rv ? ['examinée ce matin · à revoir (passage de ' + pass + ') : ' + rv0.raisons.join(', ')]
        : rv0 ? ['pas encore examinée · va moins bien (passage de ' + pass + ') : ' + rv0.raisons.join(', ')] : v.vueMatin ? ['examinée ce matin'] : [],
      rang: rv0 ? 0 : (v.niveau || 0) >= 40 ? 1 : 3});
  });
  /* 2. bovins signalés par un salarié */
  ((sig && sig.signales) || []).forEach(x => {
    const cand = !P6 && ARB ? ARB.candidatsDe(x.motifs || [], x.categorie, null) : [];
    ajoute({type: 'signale', numero: String(x.animal), cat: CAT_TXT(x.categorie), nom: '', signale: x, pourquoi: [], tags: ['signalé par ' + x.prenom + (x.heure ? ' à ' + x.heure : '') + (x.motifs_txt ? ' : ' + x.motifs_txt : '') + (x.remarque ? ' (« ' + x.remarque + ' »)' : '')],
      prediag: P6 ? null : {candidats: cand, titre: cand.length ? 'À vérifier : ' + cand.map(c => c.nom).join(', ') : 'Diagnostic complet', stat: '', raisons: []}, rang: 2});
  });
  /* 3. soins dont le contrôle est dû : pas de contrôle physique si Horizon montre qu'elle s'est rétablie */
  ((rev && rev.dus) || []).forEach(x => {
    const s = x.soin || {}, n = String(s.animal || ''), cat = CAT_TXT(s.categorie), hz = cat === 'vache' ? mesuresDe(n) : null;
    const r = hz && ARB ? ARB.retablie({dansRapport: dansRapport.has(n), mesures: hz.mesures, normale: hz.normale, debut: s.date}) : {ok: false, pourquoi: cat === 'vache' ? 'pas de chiffres Horizon pour elle' : 'pas de données Horizon (' + cat + ')'};
    const it = {type: 'controle', numero: n, cat, nom: '', controle: {soin: s.id, j: x.j, retard: x.retard, maladie: s.probleme_nom || s.hypothese || '', date: s.date, horizon: r},
      tags: ['contrôle J' + x.j + (x.retard > 0 ? ' en retard de ' + x.retard + ' j' : ' aujourd\'hui') + (s.probleme_nom ? ' · ' + s.probleme_nom : '')], pourquoi: [], rang: x.retard > 0 ? 2 : 4};
    if (r.ok && !dansRapport.has(n)) retablies.push(it); else { it.tags.push('Horizon : ' + r.pourquoi); ajoute(it); }
  });
  /* 4. veaux notés malades */
  (((vx && vx.veaux) || []).filter(v => v.maladeDepuis && v.statut !== 'sorti')).forEach(v => {
    const pire = /^pire/i.test(v.dernierSuivi || ''), du = pire || (v.revoirLe && v.revoirLe <= auj);
    const it = {type: 'veau', numero: String(v.numero), cat: 'veau', nom: v.nom || '', pourquoi: [], rang: pire ? 0 : 4,
      tags: [(pire ? 'PIRE au dernier contrôle' : 'malade depuis le ' + jj(v.maladeDepuis)) + (v.signes ? ' · ' + v.signes : '') + (v.revoirLe ? ' · à revoir le ' + jj(v.revoirLe) : '')]};
    if (du) ajoute(it); else enCours.push(it);
  });
  consulter.sort((a, b) => a.rang - b.rang || (b.niveau || 0) - (a.niveau || 0));
  BV = {consulter, retablies, enCours, S, signalesOk: !!sig, revOk: !!rev}; BVt = Date.now();
  if (P6) BV.v6 = true;
  return BV;
}
/* v0.6.0 : ouvrir le diagnostic v6 de ce bovin (D.13) ; la ligne Horizon part avec (pré-remplissage, poids, gestation…) */
function diag6(b, genere) {
  return {diag6: {numero: b.numero, cat: b.cat === 'génisse' ? 'genisse' : b.cat, source: b.type, signaleId: b.signale ? b.signale.id : '', extra: b.ligne || null, genere: genere || null}};
}
function dossierDiag(b) {
  const p = b.prediag || {};
  return {numero: b.numero, nom: b.nom || '', cat: b.cat, dim: b.dim === undefined ? null : b.dim, source: b.type, signaleId: b.signale ? b.signale.id : '',
    candidats: p.candidats || [], titre: p.titre || '', stat: p.stat || '', raisons: p.raisons || [], pourquoi: (b.pourquoi || []).slice(0, 6),
    signes: {cellules: !!(p.signes && p.signes.cellules)}};
}
A.integres.vaches_voir = {
  titre: 'Bovins à consulter', groupe: 'sante', integre: true, premier: true,
  icone: IC('<path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/><path d="M12 9v6M9 12h6"/>'),
  async tuile(ctx) {
    let n = 0; try { n = (await bovins(ctx)).consulter.length; } catch (e) { const j = await jour(ctx); n = ((j.sante || {}).vaches || []).length; }
    return {titre: 'Bovins à consulter', sous: n ? n + ' bovin' + (n > 1 ? 's' : '') + ' à voir' : 'rien à voir', etat: n ? 'alerte' : '', badge: n || ''};
  },
  async rendre(el, ctx, force) {
    const {esc} = ctx, ARB = A.arbres;
    el.innerHTML = '<h2>Bovins à consulter</h2><p class="mut">Chargement…</p>';
    let B; try { B = await bovins(ctx, force); } catch (e) { el.innerHTML = `<h2>Bovins à consulter</h2><div class="alert w">${esc(e.message || e)}</div>`; return; }
    const S = B.S || {}, g = S.genere ? new Date(S.genere) : null, vieux = g && (Date.now() - g.getTime()) > 30 * 3600e3;
    const carte = (b, i, liste) => {
      const p = b.prediag, info = [b.cat, b.nom, b.lactation ? b.lactation + 'e lactation' : '', b.dim !== undefined && b.dim !== null && b.cat === 'vache' ? 'vêlée il y a ' + b.dim + ' j' : '', b.robot ? 'robot ' + b.robot : ''].filter(Boolean).join(' · ');
      const rp = B.v6 && b.type !== 'veau' && !b.revoir && b.type !== 'controle' && S6E() ? S6E().reprise(ctx, b.numero) : null;
      const act = b.type === 'veau' ? ['veau', 'Voir le veau'] : b.revoir ? ['court', 'Contrôle court'] : (b.type === 'controle' ? ['ctl', 'Faire le contrôle'] : ['diag', rp ? 'Reprendre le diagnostic' : 'Faire le diagnostic']);
      return `<div class="vache bv ${b.rang <= 1 ? 'bv-urgent' : ''}"><div class="h"><span class="n">${esc(b.numero)}</span>${b.niveau ? `<span class="badge ${b.niveau >= 40 ? 'b' : b.niveau >= 15 ? 'w' : ''}">attention ${esc(b.niveau)}${b.changement ? ' · ' + esc(String(b.changement).toLowerCase()) : ''}</span>` : ''}</div>
        <div class="mut" style="font-size:13px">${esc(info)}</div>
        ${p && p.titre ? `<div class="bv-susp"><b>Premier diagnostic de Claude</b> · ${esc(p.titre)}${p.candidats && p.candidats[0] && p.candidats[0].raisons.length ? ' — ' + esc(p.candidats[0].raisons.join(', ')) : ''}</div>` : ''}${B.v6 && b.type === 'horizon' ? robotPiste(b, esc) : ''}
        ${!(B.v6 && b.type === 'horizon') && ((b.pourquoi || []).length || (p && p.raisons && p.raisons.length)) ? `<ul>${(b.pourquoi || []).slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}${(p && p.raisons || []).map(x => `<li>${esc(x)} sur 24 h (Horizon)</li>`).join('')}</ul>` : ''}
        ${b.tags.length ? `<div class="bv-tags">${b.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        ${p && p.stat ? `<div class="bv-stat">${esc(p.stat)}</div>` : ''}
        <div class="btns${(b.type === 'horizon' && b.controle) || b.revoir ? ' deux' : ''}"><button type="button" class="btn ${b.rang <= 1 ? 'bad' : 'pri'}" data-act="${act[0]}" data-l="${liste}" data-i="${i}">${act[1]}</button>
        ${b.revoir ? `<button type="button" class="btn" data-act="diag" data-l="${liste}" data-i="${i}">Diagnostic complet</button>` : ''}
        ${b.controle && b.type !== 'controle' && !b.revoir ? `<button type="button" class="btn" data-act="ctl" data-l="${liste}" data-i="${i}">Contrôle J${esc(b.controle.j)}</button>` : ''}</div>
        ${b.revoir ? `<div class="bv-court" id="bv-court-${liste}-${i}"></div>` : ''}</div>`;
    };
    el.innerHTML = `<h2>Bovins à consulter</h2>
      <p class="mut" style="margin:0 2px 8px">${B.consulter.length ? B.consulter.length + ' à voir' : 'Rien à voir pour l\'instant'}. Liste Horizon${g ? ' du ' + g.toLocaleDateString('fr-FR') + ' à ' + ctx.heure(g) : ' pas encore reçue'}.</p>
      ${vieux ? `<div class="alert w">La liste Horizon date du ${esc(g.toLocaleDateString('fr-FR'))} : le passage santé du matin n'a pas tourné depuis. Les soins, veaux et bovins signalés sont à jour.</div>` : ''}
      ${S.erreur ? `<div class="alert w">${esc(S.erreur)}</div>` : ''}
      ${B.v6 ? '<div id="bv6-haut"></div>\n      ' : ''}<div class="btns"><button type="button" class="btn" data-act="signaler">+ Signaler un bovin</button></div>
      <div id="bv-sig"></div>
      ${B.consulter.map((b, i) => carte(b, i, 'c')).join('') || '<div class="alert o">Aucun bovin à consulter.</div>'}
      ${B.retablies.length ? `<details class="card bv-plie"><summary><b>Pas besoin de contrôle : Horizon montre qu'elle va mieux (${B.retablies.length})</b></summary>
        ${B.retablies.map((b, i) => `<div class="bv-l"><span><b>${esc(b.numero)}</b> · ${esc(b.controle.maladie || 'soin du ' + jj(b.controle.date))} · J${esc(b.controle.j)}<small>${esc(b.controle.horizon.pourquoi)}</small></span><button type="button" class="btn petit" data-act="ctl" data-l="r" data-i="${i}">Contrôler quand même</button></div>`).join('')}
        <p class="mut">Règle choisie par Kevin le 07/12/2026 : plus d'alerte du robot, lait à 90 % de sa normale, rumination revenue, T° du lait normale.</p></details>` : ''}
      ${B.enCours.length ? `<details class="card bv-plie"><summary><b>Veaux en traitement, pas à revoir aujourd'hui (${B.enCours.length})</b></summary>
        ${B.enCours.map((b, i) => `<div class="bv-l"><span><b>${esc(b.numero)}</b><small>${esc(b.tags.join(' · '))}</small></span><button type="button" class="btn petit" data-act="veau" data-l="e" data-i="${i}">Voir</button></div>`).join('')}</details>` : ''}
      ${(S.laitSepare || []).length ? `<div class="card"><h3>Lait séparé (vaches de la liste)</h3>${S.laitSepare.map(l => `<div class="kv"><span>${esc(l.numero)}</span><b>jusqu'au ${esc(new Date(l.jusquau).toLocaleDateString('fr-FR'))}</b></div>`).join('')}<p class="mut">Ce lait ne part ni au tank ni aux veaux.</p></div>` : ''}
      ${(S.rappels || []).length ? `<div class="card"><h3>Rappels des robots</h3>${S.rappels.map(r => `<div>${esc(r)}</div>`).join('')}</div>` : ''}
      ${B.v6 ? '<p class="mut">Le robot dit : ce que montre Horizon. Piste : l\'arbre de l\'encyclopédie santé à suivre. Le diagnostic se confirme sur la vache.</p>'
        : '<p class="mut">Premier diagnostic : ce que montre Horizon comparé à l\'historique 2023–2026 de la ferme. Ce n\'est pas une ordonnance : le diagnostic se confirme sur la vache.</p>'}`;
    if (B.v6) hautV6(el.querySelector('#bv6-haut'), ctx);
    const liste = l => l === 'r' ? B.retablies : l === 'e' ? B.enCours : B.consulter;
    el.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => {
      const a = btn.dataset.act;
      if (a === 'signaler') return formSignaler(el.querySelector('#bv-sig'), ctx, () => A.integres.vaches_voir.rendre(el, ctx, true));
      const b = liste(btn.dataset.l)[+btn.dataset.i]; if (!b) return;
      if (a === 'veau') return ctx.aller('veaux', {veau: b.numero});
      if (a === 'court') return controleCourt(el.querySelector('#bv-court-' + btn.dataset.l + '-' + btn.dataset.i), b, ctx, B.S.passage || '', () => ctx.aller('sante', B.v6 ? diag6(b, S.genere) : {diag: dossierDiag(b)}), () => { BV = null; A.integres.vaches_voir.rendre(el, ctx, true); });
      if (a === 'ctl') return ctx.aller('sante', {onglet: 'revoir', soin: b.controle.soin});
      if (B.v6) return ctx.aller('sante', diag6(b, S.genere));
      if (b.cat === 'veau') return ctx.aller('sante', {nouveau: 1, numero: b.numero});
      return ctx.aller('sante', {diag: dossierDiag(b)});
    }));
  }
};
/* v0.6.0 : « 🤖 Le robot dit : … » (ce que montre Horizon) et « Piste : … » (l'arbre de l'encyclopédie que les données désignent) */
function robotPiste(b, esc) {
  const pi = b.piste, dit = pi && (pi.dit || []).length ? pi.dit : (b.pourquoi || []).slice(0, 2);
  return `${dit.length ? `<div class="bv-robot">🤖 Le robot dit : ${esc(dit.join(' · '))}</div>` : ''}
    <div class="bv-piste">Piste : <b>${pi ? esc(pi.titre || pi.arbre) + ' (' + esc(pi.arbre) + ')' : 'diagnostic complet'}</b></div>`;
}
/* v0.6.0 : en haut de « Bovins à consulter » : Santé du troupeau (orange ou rouge), À continuer aujourd'hui, Lait jeté.
   Rien n'attend : la liste est déjà là, ces blocs arrivent derrière (lectures gardées sur le téléphone). */
function hautV6(z, ctx) {
  if (!z || !S6E()) return;
  const {esc} = ctx, E = S6E();
  const dessiner = (ec, tr) => {
    const auj = E.aujourdhui(ec.a_faire), al = ((tr && tr.alertes) || []).filter(a => a && /rouge|orange/.test(String(a.niveau || '')));
    const rouges = al.filter(a => /rouge/.test(a.niveau)).length, oranges = al.length - rouges;
    z.innerHTML = (al.length ? `<button type="button" class="bv6-troupeau${rouges ? '' : ' orange'}" data-v6="troupeau">⚠ Santé du troupeau : ${[rouges ? rouges + ' rouge' + (rouges > 1 ? 's' : '') : '', oranges ? oranges + ' orange' + (oranges > 1 ? 's' : '') : ''].filter(Boolean).join(', ')}<span style="margin-left:auto">›</span></button>` : '') +
      (auj.length ? `<div class="bv6-sec"><h3>À continuer aujourd'hui</h3>${auj.map(x => `<button type="button" class="bv6-l${new Date(x.prevu) < new Date() ? ' du' : ''}" data-v6="soin" data-c="${esc(x.soin)}"><span><b>${esc(x.animal)}</b> · ${esc(x.produit_nom || '')} · ${esc(x.n + (x.nb ? 'e sur ' + x.nb : 'e'))}<small>${esc(E.quand(x.prevu))}${x.dose_texte ? ' · ' + esc(x.dose_texte) : ''}</small></span><span aria-hidden="true" style="flex:none">›</span></button>`).join('')}</div>` : '') +
      ((ec.lait_jete || []).length ? `<div class="bv6-sec"><h3>Lait jeté</h3>${ec.lait_jete.map(x => `<div class="bv6-l"><span><b>${esc(x.animal)}</b> jusqu'à ${esc(x.fin_texte || E.quand(x.fin, false))}</span></div>`).join('')}</div>` : '');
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
    <div id="bv-msg"></div>
    <div class="btns deux"><button type="button" class="btn pri" data-f="diag">Diagnostic maintenant</button><button type="button" class="btn" data-f="plus_tard">Pour plus tard</button></div></div>`;
  z.querySelectorAll('.bv-choix button').forEach(b => b.addEventListener('click', () => {
    const g = b.parentNode.dataset.g;
    if (g === 'cat') { st.cat = b.dataset.v; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }
    else { const v = b.dataset.v; st.motifs = st.motifs.includes(v) ? st.motifs.filter(x => x !== v) : st.motifs.concat(v); b.setAttribute('aria-pressed', st.motifs.includes(v)); }
  }));
  z.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', async () => {
    const n = z.querySelector('#bv-num').value.trim(), rq = z.querySelector('#bv-rq').value.trim(), msg = z.querySelector('#bv-msg');
    if (!n) { msg.innerHTML = '<div class="alert b">Écris le numéro.</div>'; return; }
    const motifsTxt = st.motifs.map(id => (M.find(m => m.id === id) || {}).texte).filter(Boolean).join(', ');
    if (b.dataset.f === 'diag') {
      if (v6Ouverte(ctx)) return ctx.aller('sante', {diag6: {numero: n, cat: st.cat === 'génisse' ? 'genisse' : st.cat, source: 'signale', extra: null}});
      if (st.cat === 'veau') return ctx.aller('sante', {nouveau: 1, numero: n});
      const cand = ARB ? ARB.candidatsDe(st.motifs, st.cat, null) : [];
      return ctx.aller('sante', {diag: {numero: n, cat: st.cat, dim: null, source: 'signale', candidats: cand, titre: cand.length ? 'À vérifier : ' + cand.map(c => c.nom).join(', ') : '', stat: '', raisons: [], pourquoi: [motifsTxt, rq].filter(Boolean), signes: {}}});
    }
    b.disabled = true;
    try {
      const r = await ctx.api('sante.signaler', {_ecriture: true, animal: n, categorie: st.cat, motifs: st.motifs, motifs_txt: motifsTxt, remarque: rq, heure: ctx.heure()});
      msg.innerHTML = `<div class="alert o">${r && r.enAttente ? 'Pas de réseau : envoyé dès que possible.' : 'Signalé : il apparaît dans la liste pour tout le monde.'}</div>`;
      BV = null; setTimeout(apres, 700);
    } catch (e) { b.disabled = false; msg.innerHTML = `<div class="alert w">${esc(/inconnue/i.test(e.message || '') ? 'La base n\'est pas encore à jour pour garder un signalement : fais le diagnostic maintenant.' : (e.message || e))}</div>`; }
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
  reglage: {date: '03/12/2026', vaches: '204', pctCalcule: '54,2%', pctRetenu: '70,0%', pctVeille: '65,3%', augeVide: '12:00', distribAujourdhui: '12:00', bouses: '', rumination: '556', lait50200: '47,1', concentreRobot: '5,11'},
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
let DJ = null;
const dj = () => DJ || (DJ = JSON.parse(JSON.stringify(DEMO_JOUR)));
const copie = u => { const j = JSON.parse(JSON.stringify(dj())); j.utilisateur = {prenom: u.prenom, role: u.role, melangeuse: ['kevin', 'chauffeur'].includes(u.role) || ['Matteo', 'Alexis'].includes(u.prenom)}; return j; };
A.demoLegacy = {
  jour: (d, u) => copie(u),
  tache: (d, u) => { const t = dj().taches.find(x => x.id === d.id); if (t) t.fait = {par: u.prenom, a: heure()}; return copie(u); }
};
})();
