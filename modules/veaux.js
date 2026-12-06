/* Module « Veaux » de l'appli Arvorik (v0.3), version simple.
   Naissance : mère, sexe, boucle posée, pesée à la bascule, Brix du colostrum, colostrum bu. Buvée du jour (matin / soir).
   Photos presque obligatoires (boucle, bascule, réfractomètre) avec lecture du chiffre : ctx.photoEtape du socle.
   Lait des veaux (v0.4) : volumes par jour lus dans le rapport Horizon « Liste des dernières traites » importé chaque jour
   (tank 2 + M4Use = lait aux veaux ; égout = lait jeté). Volumes seulement, jamais de prix.
   Actions API : veaux.liste, veaux.naissance, veaux.buvee, veaux.lait (apps-script/Veaux.gs). Aucun prix. */
(function () {
'use strict';
const G = typeof globalThis !== 'undefined' ? globalThis : window;
G.ARVORIK = G.ARVORIK || {};
G.ARVORIK.modules = G.ARVORIK.modules || {};

const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const numF = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const deux = n => String(n).padStart(2, '0');
const maintenant = () => { const d = new Date(); return {date: `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`, heure: `${deux(d.getHours())}:${deux(d.getMinutes())}`}; };
const jjmm = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) : '';

const RAISONS = ['Appareil en panne', 'Animal dangereux', 'Urgence', 'Autre'];

/* Photo presque obligatoire : bloc du socle (ctx.photoEtape) ; repli simple si le socle ne l'a pas encore. */
function etapePhoto(ctx, el, opts) {
  if (ctx && typeof ctx.photoEtape === 'function') return ctx.photoEtape(el, Object.assign({envoyer: false}, opts));   // le module garde la photo
  return new Promise(resolve => {
    el.innerHTML = `<div class="veaux-photo"><label class="veaux-photo-btn" style="display:flex;align-items:center;justify-content:center">Prendre la photo<input type="file" accept="image/*" capture="environment" hidden></label>
      <div class="mut" style="margin-top:6px">Pas de photo ? Choisis la raison :</div>
      <div class="veaux-chips">${RAISONS.map(r => `<button type="button" class="veaux-chip" data-r="${escH(r)}">${escH(r)}</button>`).join('')}</div><div class="veaux-photo-etat mut"></div></div>`;
    const etat = el.querySelector('.veaux-photo-etat');
    el.querySelector('input[type=file]').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      let photo;
      if (ctx && typeof ctx.photo === 'function') photo = await ctx.photo(e.target);
      else photo = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok({base64: String(r.result).split(',')[1], type: f.type}); r.readAsDataURL(f); });
      etat.textContent = 'Photo prise.';
      resolve({photo, raison: null, choixExemple: null, chiffreLu: null});
    });
    el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
      let r = b.dataset.r;
      if (r === 'Autre') { const t = (typeof prompt === 'function' ? prompt('Pourquoi pas de photo ?') : '') || ''; if (!t.trim()) return; r = 'Autre : ' + t.trim(); }
      el.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b));
      etat.textContent = 'Sans photo : ' + r;
      resolve({photo: null, raison: r, choixExemple: null, chiffreLu: null});
    }));
  });
}

async function reglage(ctx, cle, defaut) {
  try { if (ctx && typeof ctx.reglage === 'function') { const v = await ctx.reglage(cle, defaut); return v === '' || v === null || v === undefined ? defaut : v; } } catch (e) {}
  return defaut;
}

function rendre(el, ctx) {
  const etat = {vue: 'accueil', liste: null, lait: null};
  el.innerHTML = '<div class="veaux"><h2>Veaux</h2><div class="veaux-zone"></div></div>';
  const zone = el.querySelector('.veaux-zone');

  async function charger() {
    try { etat.liste = await ctx.api('veaux.liste', {}); }
    catch (e) { etat.liste = {erreur: e.message}; }
    try { etat.lait = await ctx.api('veaux.lait', {jours: 7}); }
    catch (e) { etat.lait = {erreur: e.message}; }
    if (etat.vue === 'accueil') accueil();
  }

  function accueil() {
    etat.vue = 'accueil';
    const L = etat.liste || {};
    const nais = L.naissances || [], att = L.attendus || [], buv = L.buvees || [];
    const fait = m => buv.find(b => b.moment === m);
    zone.innerHTML = `<div class="veaux-actions">
        <button class="veaux-gros" data-v="naissance"><b>Nouvelle naissance</b><span>mère, boucle, pesée, colostrum</span></button>
        <button class="veaux-gros ${fait('matin') ? '' : 'veaux-orange'}" data-v="buvee" data-m="matin"><b>Buvée du matin</b><span>${fait('matin') ? 'faite par ' + escH(fait('matin').par) + ' à ' + escH(fait('matin').heure) : 'à faire'}</span></button>
        <button class="veaux-gros ${fait('soir') ? '' : 'veaux-orange'}" data-v="buvee" data-m="soir"><b>Buvée du soir</b><span>${fait('soir') ? 'faite par ' + escH(fait('soir').par) + ' à ' + escH(fait('soir').heure) : 'à faire'}</span></button>
      </div>
      ${L.erreur ? `<div class="alert w">${escH(L.erreur)}</div>` : ''}
      ${att.length ? `<div class="card veaux-liste"><h3>Vêlages attendus</h3>${att.slice(0, 12).map(a => `<div class="veaux-ligne"><b>${escH(jjmm(a.vp))}</b><span>${escH(a.n)} · ${a.cat === 'G' ? 'génisse' : 'vache'}</span><small class="mut">${escH(a.lieu || '')}</small></div>`).join('')}</div>` : ''}
      <div class="card veaux-liste"><h3>Naissances des 14 derniers jours</h3>${nais.length ? nais.map(n => `<div class="veaux-ligne"><b>${escH(jjmm(n.date))}</b><span>${escH(n.veau || 'sans boucle')} · ${escH(n.sexe || '')} · mère ${escH(n.mere)}<br><small class="mut">${n.poids ? escH(n.poids) + ' kg' : 'pas pesé'} · Brix ${n.brix ? escH(n.brix) + ' %' : '—'} · colostrum ${n.colostrumL ? escH(n.colostrumL) + ' L' : '—'}</small></span><small class="${n.boucle === 'oui' ? 'veaux-ok' : 'veaux-orange-t'}">${n.boucle === 'oui' ? 'bouclé' : 'à boucler'}</small></div>`).join('') : '<p class="mut">Aucune naissance notée.</p>'}</div>
      ${carteLait()}`;
  }

  /* lait des veaux : 7 derniers jours (rapport Horizon importé chaque jour) */
  function carteLait() {
    const L = etat.lait;
    if (!L) return '<div class="card veaux-liste"><h3>Lait des veaux</h3><p class="mut">Chargement…</p></div>';
    if (L.erreur) return `<div class="card veaux-liste"><h3>Lait des veaux</h3><div class="alert w">${escH(L.erreur)}</div></div>`;
    const j = L.jours || [];
    if (!j.length) return '<div class="card veaux-liste"><h3>Lait des veaux</h3><p class="mut">Pas encore de rapport Horizon importé.</p></div>';
    const u = j.find(x => x.unite) ? j.find(x => x.unite).unite : '';
    const f = v => (Math.round((Number(v) || 0) * 10) / 10).toLocaleString('fr-FR');
    const kevin = ['kevin', 'admin'].includes(String(((ctx && ctx.utilisateur) || {}).role || '').toLowerCase());
    const inconnues = [...new Set(j.map(x => x.inconnues).filter(Boolean).join(' ; ').split(' ; ').filter(Boolean))];
    return `<div class="card veaux-liste veaux-lait"><h3>Lait des veaux${u ? ' (' + escH(u) + ')' : ''}</h3>
      <table class="veaux-table"><thead><tr><th>Jour</th><th>Veaux</th><th>Jeté</th><th>Tank 1</th></tr></thead><tbody>
      ${j.map(x => `<tr${x.complet ? '' : ' class="veaux-partiel"'}><td>${escH(jjmm(x.date))}${x.complet ? '' : ' *'}</td><td><b>${f(x.veaux)}</b></td><td>${f(x.egout)}</td><td>${f(x.tank1)}</td></tr>`).join('')}
      </tbody></table>
      <p class="mut">Veaux = tank 2 + M4Use. Jeté = égout. * jour pas complet dans l'export.</p>
      ${kevin && inconnues.length ? `<div class="alert w">Destination pas reconnue dans Horizon : ${escH(inconnues.join(', '))}. Kevin : réglage veaux.lait_destinations.</div>` : ''}</div>`;
  }

  zone.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    if (b.dataset.v === 'naissance') formNaissance();
    if (b.dataset.v === 'buvee') formBuvee(b.dataset.m);
    if (b.dataset.v === 'retour') { accueil(); charger(); }
  });

  function chips(nom, options) {
    return `<div class="veaux-chips" data-g="${nom}">${options.map(o => `<button type="button" class="veaux-chip" data-c="${escH(o[0])}" aria-pressed="false">${escH(o[1])}</button>`).join('')}</div>`;
  }
  function brancherChips(racine, valeurs) {
    racine.querySelectorAll('.veaux-chips[data-g]').forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      valeurs[g.dataset.g] = b.dataset.c;
      g.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === b));
      g.dispatchEvent(new CustomEvent('choix', {detail: b.dataset.c}));
    }));
  }

  async function formNaissance() {
    etat.vue = 'naissance';
    const t = maintenant(), seuil = numF(await reglage(ctx, 'veaux.brix_seuil', 22)) ?? 22;
    const litres = await reglage(ctx, 'veaux.colostrum_litres', 4), heures = await reglage(ctx, 'veaux.colostrum_heures', 2);
    const att = ((etat.liste || {}).attendus || []).map(a => a.n);
    const v = {sexe: '', etatVeau: 'vivant', boucle: '', facon: ''};
    zone.innerHTML = `<button class="btn" data-v="retour">← Retour</button>
      <div class="card">
        <div class="veaux-etape"><h3><span class="veaux-num">1</span>La naissance</h3>
          <label for="vxMere">N° de la mère</label><input id="vxMere" inputmode="numeric" list="vxAtt" autocomplete="off" placeholder="ex. 3668">
          <datalist id="vxAtt">${att.map(n => `<option value="${escH(n)}">`).join('')}</datalist>
          <div class="veaux-deux"><div><label for="vxDate">Date</label><input id="vxDate" type="date" value="${t.date}"></div><div><label for="vxHeure">Heure</label><input id="vxHeure" type="time" value="${t.heure}"></div></div>
          <label>Sexe</label>${chips('sexe', [['Femelle', 'Femelle'], ['Mâle', 'Mâle']])}
          <label>Le veau</label>${chips('etatVeau', [['vivant', 'Vivant'], ['mort-né', 'Mort-né']])}
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">2</span>Boucle</h3>
          ${chips('boucle', [['oui', 'Boucle posée'], ['non', 'Pas encore']])}
          <label for="vxBoucle">N° de boucle</label><input id="vxBoucle" inputmode="numeric" autocomplete="off" placeholder="lu sur la photo ou tapé">
          <div class="veaux-ph" data-ph="boucle"></div>
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">3</span>Pesée à la bascule</h3>
          <label for="vxPoids">Poids (kg)</label><input id="vxPoids" inputmode="decimal" placeholder="kg">
          <div class="veaux-ph" data-ph="pesee"></div>
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">4</span>Brix du colostrum</h3>
          <label for="vxBrix">Brix (%) au réfractomètre</label><input id="vxBrix" inputmode="decimal" placeholder="%">
          <div id="vxBrixAvis" class="veaux-repere"></div>
          <div class="veaux-ph" data-ph="brix"></div>
        </div>
        <div class="veaux-etape" data-bloc="vivant"><h3><span class="veaux-num">5</span>Colostrum bu</h3>
          <div class="veaux-deux"><div><label for="vxLitres">Litres bus</label><input id="vxLitres" inputmode="decimal" placeholder="L"></div><div><label for="vxHeureBu">Heure</label><input id="vxHeureBu" type="time"></div></div>
          <label>Comment</label>${chips('facon', [['seau-tétine', 'Seau à tétine'], ['biberon', 'Biberon'], ['sonde', 'Sonde'], ['sous la mère', 'Sous la mère']])}
          <p class="veaux-repere">Repère (conseil – à valider par Kevin) : ${escH(litres)} L dans les ${escH(heures)} h après la naissance.</p>
        </div>
        <label for="vxRq">Remarque</label><textarea id="vxRq" rows="2" placeholder="ce que tu as vu"></textarea>
        <div class="btns"><button class="btn p" id="vxOk">Enregistrer la naissance</button></div>
        <div id="vxMsg"></div>
      </div>`;
    brancherChips(zone, v);
    const photos = {};
    const lance = (cle, titre, aide, exemples, champ) => {
      const bloc = zone.querySelector(`[data-ph="${cle}"]`);
      photos[cle] = {fait: false};
      etapePhoto(ctx, bloc, {cle: 'veaux_' + cle, titre, aide, exemples, obligatoire: 'presque', lireChiffre: true}).then(r => {
        photos[cle] = {fait: true, ...r};
        const c = zone.querySelector(champ);
        if (r && r.chiffreLu && c && !c.value) { const n = r.chiffreLu.nombre ?? r.chiffreLu.texte; if (n !== undefined && n !== null) { c.value = String(n).replace('.', ','); c.dispatchEvent(new Event('input')); } }
      }).catch(() => {});
    };
    lance('boucle', 'Photo de la boucle', 'Le numéro doit se lire.', 'veaux_boucle', '#vxBoucle');
    lance('pesee', "Photo de l'écran de la bascule", 'Le chiffre du poids doit se lire.', 'veaux_bascule', '#vxPoids');
    lance('brix', 'Photo du réfractomètre', 'La ligne ou le chiffre doit se lire.', 'veaux_brix', '#vxBrix');
    zone.querySelector('[data-g="etatVeau"]').addEventListener('choix', e => zone.querySelectorAll('[data-bloc="vivant"]').forEach(b => b.classList.toggle('hide', e.detail === 'mort-né')));
    zone.querySelector('[data-g="etatVeau"] [data-c="vivant"]').setAttribute('aria-pressed', 'true');
    zone.querySelector('#vxBrix').addEventListener('input', e => {
      const b = numF(e.target.value), z = zone.querySelector('#vxBrixAvis');
      if (b === null) { z.textContent = ''; return; }
      z.innerHTML = b >= seuil ? `<span class="veaux-ok">Bon colostrum (${escH(b)} % ≥ ${escH(seuil)} %).</span>` : `<span class="veaux-alerte">Colostrum faible (${escH(b)} % sous ${escH(seuil)} %) : prévenir Kevin.</span>`;
    });
    zone.querySelector('#vxOk').addEventListener('click', async () => {
      const msg = zone.querySelector('#vxMsg'), val = s => zone.querySelector(s).value.trim();
      const vivant = v.etatVeau !== 'mort-né';
      const err = [];
      if (!val('#vxMere')) err.push('le n° de la mère');
      if (!v.sexe) err.push('le sexe');
      if (vivant) {
        if (!v.boucle) err.push('boucle posée ou pas');
        const p = numF(val('#vxPoids')); if (val('#vxPoids') && (p === null || p < 10 || p > 90)) err.push('un poids entre 10 et 90 kg');
        const b = numF(val('#vxBrix')); if (val('#vxBrix') && (b === null || b < 5 || b > 40)) err.push('un Brix entre 5 et 40 %');
        const l = numF(val('#vxLitres')); if (val('#vxLitres') && (l === null || l < 0 || l > 8)) err.push('des litres entre 0 et 8');
        ['boucle', 'pesee', 'brix'].forEach(k => { if (!photos[k].fait && (k !== 'boucle' || v.boucle === 'oui') && (k !== 'pesee' || val('#vxPoids')) && (k !== 'brix' || val('#vxBrix'))) err.push('la photo ' + ({boucle: 'de la boucle', pesee: 'de la bascule', brix: 'du réfractomètre'})[k] + ' (ou une raison)'); });
      }
      if (err.length) { msg.innerHTML = `<div class="alert b">Il manque : ${escH(err.join(', '))}.</div>`; return; }
      const ph = k => vivant && photos[k].fait ? {photo: photos[k].photo || null, raison: photos[k].raison || null, choixExemple: photos[k].choixExemple || null, chiffreLu: photos[k].chiffreLu || null} : null;
      const d = {_ecriture: true, mere: val('#vxMere'), date: val('#vxDate'), heure: val('#vxHeure'), sexe: v.sexe, etatVeau: v.etatVeau,
        boucle: vivant ? v.boucle : '', numeroVeau: vivant ? val('#vxBoucle') : '', poids: vivant ? numF(val('#vxPoids')) : null, brix: vivant ? numF(val('#vxBrix')) : null,
        colostrumL: vivant ? numF(val('#vxLitres')) : null, colostrumHeure: vivant ? val('#vxHeureBu') : '', colostrumFacon: vivant ? v.facon : '', remarque: val('#vxRq'),
        photos: {boucle: ph('boucle'), pesee: ph('pesee'), brix: ph('brix')}};
      const bouton = zone.querySelector('#vxOk'); bouton.disabled = true;
      try {
        await ctx.api('veaux.naissance', d);
        msg.innerHTML = `<div class="alert o">Naissance enregistrée${navigator.onLine === false ? ' (envoi dès que le réseau revient)' : ''}. Merci.</div>`;
        if (d.brix !== null && d.brix < seuil && ctx.messages && typeof ctx.messages.envoyer === 'function') {
          try { await ctx.messages.envoyer({a: 'kevin', texte: `Colostrum faible : Brix ${d.brix} % (mère ${d.mere}, veau ${d.numeroVeau || 'sans boucle'}).`, lien: 'veaux'}); } catch (e) {}
        }
        setTimeout(() => { accueil(); charger(); }, 1200);
      } catch (e) { msg.innerHTML = `<div class="alert b">${escH(e.message)}</div>`; bouton.disabled = false; }
    });
  }

  function formBuvee(moment) {
    etat.vue = 'buvee';
    const v = {moment: moment || 'matin', tous: ''};
    zone.innerHTML = `<button class="btn" data-v="retour">← Retour</button>
      <div class="card"><h3>Buvée des veaux</h3>
        ${chips('moment', [['matin', 'Matin'], ['soir', 'Soir']])}
        <label>Tous les veaux ont bu ?</label>${chips('tous', [['oui', 'Oui, tous'], ['non', 'Non']])}
        <div id="vxPasBu" class="hide"><label for="vxNums">N° des veaux qui n'ont pas bu (ou pas tout)</label><input id="vxNums" inputmode="numeric" placeholder="ex. 5210, 5214">
          <div class="veaux-ph" data-ph="refus"></div></div>
        <label for="vxRqB">Remarque</label><textarea id="vxRqB" rows="2" placeholder="diarrhée, veau mou…"></textarea>
        <div class="btns"><button class="btn p" id="vxOkB">Enregistrer la buvée</button></div><div id="vxMsgB"></div>
      </div>`;
    brancherChips(zone, v);
    zone.querySelector(`[data-g="moment"] [data-c="${v.moment}"]`).setAttribute('aria-pressed', 'true');
    let photoRefus = null;
    zone.querySelector('[data-g="tous"]').addEventListener('choix', e => {
      zone.querySelector('#vxPasBu').classList.toggle('hide', e.detail !== 'non');
      if (e.detail === 'non' && !photoRefus) {
        photoRefus = {fait: false};
        etapePhoto(ctx, zone.querySelector('[data-ph="refus"]'), {cle: 'veaux_refus_buvee', titre: 'Photo du veau qui ne boit pas', aide: 'Facultatif.', exemples: 'veaux_refus', obligatoire: 'non', lireChiffre: false})
          .then(r => { photoRefus = {fait: true, ...r}; }).catch(() => {});
      }
    });
    zone.querySelector('#vxOkB').addEventListener('click', async () => {
      const msg = zone.querySelector('#vxMsgB');
      if (!v.tous) { msg.innerHTML = '<div class="alert b">Dis si tous les veaux ont bu.</div>'; return; }
      const nums = zone.querySelector('#vxNums').value.trim();
      if (v.tous === 'non' && !nums) { msg.innerHTML = '<div class="alert b">Note les n° des veaux qui n\'ont pas bu.</div>'; return; }
      const d = {_ecriture: true, moment: v.moment, tous: v.tous, pasBu: v.tous === 'non' ? nums : '', remarque: zone.querySelector('#vxRqB').value.trim(),
        photo: photoRefus && photoRefus.fait ? {photo: photoRefus.photo || null, raison: photoRefus.raison || null} : null};
      try {
        await ctx.api('veaux.buvee', d);
        msg.innerHTML = '<div class="alert o">Buvée enregistrée. Merci.</div>';
        setTimeout(() => { accueil(); charger(); }, 1000);
      } catch (e) { msg.innerHTML = `<div class="alert b">${escH(e.message)}</div>`; }
    });
  }

  accueil();
  charger();
}

/* ---------- mode démo ---------- */
const DEMO = {naissances: [
  {date: '2026-12-05', heure: '06:40', mere: '3074', veau: '3598', sexe: 'Femelle', boucle: 'oui', poids: 41, brix: 24, colostrumL: 4, par: 'Elise'},
  {date: '2026-12-04', heure: '22:15', mere: '3049', veau: '', sexe: 'Mâle', boucle: 'non', poids: 44, brix: 19, colostrumL: 3, par: 'Matteo'},
  {date: '2026-12-04', heure: '05:50', mere: '3972', veau: '3059', sexe: 'Femelle', boucle: 'oui', poids: 38, brix: 26, colostrumL: 4, par: 'Kerian'}
], buvees: [{moment: 'matin', par: 'Elise', heure: '07:05', tous: 'oui'}],
attendus: [{n: '3842', vp: '2026-12-07', cat: 'V', lieu: 'Bréhand – box 3'}, {n: '3405', vp: '2026-12-10', cat: 'V', lieu: 'Bréhand – box 3'}, {n: '3331', vp: '2026-12-12', cat: 'G', lieu: 'Bréhand – box 2'}, {n: '3154', vp: '2026-12-14', cat: 'V', lieu: 'Bréhand – box 3'}]};
const demoListe = () => JSON.parse(JSON.stringify(DEMO));
const demoNaissance = d => { DEMO.naissances.unshift({date: d.date, heure: d.heure, mere: d.mere, veau: d.numeroVeau, sexe: d.sexe, boucle: d.boucle, poids: d.poids, brix: d.brix, colostrumL: d.colostrumL, par: 'démo'}); return {ok: true}; };
const DEMO_LAIT = [   // volumes inventés (démo)
  {date: '2026-12-06', veaux: 31.5, tank2: 24, m4use: 7.5, egout: 12, tank1: 6890, complet: false, unite: 'L'},
  {date: '2026-12-05', veaux: 58, tank2: 44.5, m4use: 13.5, egout: 21, tank1: 7012, complet: true, unite: 'L'},
  {date: '2026-12-04', veaux: 61.5, tank2: 47, m4use: 14.5, egout: 18.5, tank1: 6985, complet: true, unite: 'L'},
  {date: '2026-12-03', veaux: 55, tank2: 41, m4use: 14, egout: 25, tank1: 7040, complet: true, unite: 'L', inconnues: 'Seau veau'},
  {date: '2026-12-02', veaux: 60, tank2: 46, m4use: 14, egout: 16, tank1: 6950, complet: true, unite: 'L'},
  {date: '2026-12-01', veaux: 57.5, tank2: 43, m4use: 14.5, egout: 19.5, tank1: 7008, complet: true, unite: 'L'},
  {date: '2026-11-30', veaux: 22, tank2: 16, m4use: 6, egout: 5, tank1: 2950, complet: false, unite: 'L'}
];
const demoLait = d => ({jours: DEMO_LAIT.slice(0, Math.max(1, Math.min(Number((d || {}).jours) || 7, DEMO_LAIT.length))).map(x => Object.assign({}, x))});
const demoBuvee = d => { DEMO.buvees = DEMO.buvees.filter(b => b.moment !== d.moment).concat([{moment: d.moment, par: 'démo', heure: maintenant().heure, tous: d.tous}]); return {ok: true}; };

G.ARVORIK.modules.veaux = {
  titre: 'Veaux',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3h8M9 3v4l-2 3v10h10V10l-2-3V3"/></svg>',
  groupe: 'veaux',
  roles: ['salarie', 'kevin'],
  tuile() { return {titre: 'Veaux', sous: 'naissances, colostrum, buvée', etat: 'ok'}; },
  rendre,
  demo: {'liste': demoListe, 'veaux.liste': demoListe, 'naissance': demoNaissance, 'veaux.naissance': demoNaissance, 'buvee': demoBuvee, 'veaux.buvee': demoBuvee, 'lait': demoLait, 'veaux.lait': demoLait}
};
if (typeof module !== 'undefined' && module.exports) module.exports = G.ARVORIK.modules.veaux;
})();
