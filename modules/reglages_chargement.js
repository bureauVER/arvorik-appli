/* Administration › Réglages (Kevin) : « Chargement : consignes et écarts » – Ferme d'Arvorik.
   A.reglagesChargement.poser(zone, {lire() → texte gardé, ecrire(objet) → Promise}) ; rend false si le moteur n'a pas
   reglesChargement (la carte n'est alors pas posée). Les valeurs de départ viennent du moteur : aucune n'est écrite ici. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fr = n => String(n).replace('.', ',');

/* « 2,5 » → 2.5 ; vide, illisible ou hors bornes → null */
function lireNombre(texte, max) {
  const t = String(texte).replace(/\s/g, '');
  if (!/^\d+([.,]\d+)?$/.test(t)) return null;
  const n = Number(t.replace(',', '.'));
  return n <= max ? n : null;
}
/* le texte gardé, en objet ; vide ou illisible → {} */
function lireGarde(v) {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return {}; } }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

const champ = (cle, titre, max) => `<label class="rgch-champ">${esc(titre)}<input type="text" inputmode="decimal" autocomplete="off" data-n="${cle}" data-max="${max}"></label>`;
const ligne = a => `<fieldset class="rgch-ligne" data-id="${esc(a.id)}"><legend>${esc(a.nom)}</legend>
  <label class="rgch-champ">Consigne de mélange<input type="text" maxlength="80" autocomplete="off" data-consigne></label>
  <div class="rgch-2">${champ('moins', 'En moins (kg)', 2000)}${a.plusPct !== undefined ? champ('plusPct', 'En trop (%)', 20) : champ('plus', 'En trop (kg)', 2000)}</div></fieldset>`;

function poser(zone, acces) {
  const M = window.ARV_MOTEUR || {};
  if (!zone || typeof M.reglesChargement !== 'function') return false;
  let garde = lireGarde(acces.lire());
  const regles = M.reglesChargement(garde);
  zone.innerHTML = `<div class="card rgch"><h3>Chargement : consignes et écarts</h3>
    <p class="mut">La consigne s'affiche sous l'aliment. Vide : rien d'écrit. Dans l'écart, le chauffeur n'a aucun message.</p>
    ${regles.aliments.map(ligne).join('')}
    <div class="rgch-ligne">${champ('retourKg', 'Renvoyer le chauffeur à partir de … kg de manque', 1000)}
    <label class="rgch-case"><input type="checkbox" data-baisse>Baisser le reste même quand l'écart est accepté</label></div>
    <button type="button" class="btn p" data-f="garder">Enregistrer</button>
    <button type="button" class="btn" data-f="depart">Remettre les valeurs de départ</button>
    <p class="rgch-etat" role="status"></p></div>`;
  const C = zone.firstElementChild, q = s => C.querySelector(s), etat = q('.rgch-etat'), bouton = q('[data-f="garder"]');
  const ligneDe = id => q(`fieldset[data-id="${id}"]`);
  const dire = (texte, ok) => { etat.textContent = texte; etat.className = 'rgch-etat' + (texte ? (ok ? ' bon' : ' pas') : ''); };
  const remplir = r => {
    r.aliments.forEach(a => {
      const l = ligneDe(a.id); l.querySelector('[data-consigne]').value = a.consigne;
      l.querySelectorAll('[data-n]').forEach(i => { i.value = fr(a[i.dataset.n]); });
    });
    q('[data-n="retourKg"]').value = fr(r.retourKg);
    q('[data-baisse]').checked = r.baisseDansEcart !== false;
    C.querySelectorAll('.rgch-faux').forEach(i => { i.classList.remove('rgch-faux'); i.removeAttribute('aria-invalid'); });
  };
  /* ce qui est tapé → l'objet à garder, ou null (les cases fautives sont en rouge) */
  const relever = () => {
    let faux = null;
    const nombre = i => {
      const n = lireNombre(i.value, Number(i.dataset.max));
      i.classList.toggle('rgch-faux', n === null); i.setAttribute('aria-invalid', String(n === null));
      if (n === null && !faux) faux = i;
      return n;
    };
    const avant = Array.isArray(garde.aliments) ? garde.aliments : [];
    const aliments = regles.aliments.map(a => {
      const l = ligneDe(a.id), vieux = avant.find(x => x && x.id === a.id) || {}, o = {id: a.id, consigne: l.querySelector('[data-consigne]').value.trim()};
      l.querySelectorAll('[data-n]').forEach(i => { o[i.dataset.n] = nombre(i); });
      if (vieux.codes !== undefined) o.codes = vieux.codes;
      return o;
    });
    const o = {v: 1, retourKg: nombre(q('[data-n="retourKg"]')), baisseDansEcart: q('[data-baisse]').checked};
    if (garde.partMaxPct !== undefined) o.partMaxPct = garde.partMaxPct;
    o.aliments = aliments;
    if (faux) { faux.scrollIntoView({block: 'center'}); return null; }
    return o;
  };
  C.addEventListener('input', e => { e.target.classList.remove('rgch-faux'); e.target.removeAttribute('aria-invalid'); dire(''); });
  q('[data-f="depart"]').addEventListener('click', () => { remplir(M.reglesChargement('')); dire('Valeurs de départ affichées. Touche « Enregistrer » pour les garder.', true); });
  bouton.addEventListener('click', async () => {
    const o = relever();
    if (!o) { dire('Pas enregistré. Corrige les cases en rouge.'); return; }
    bouton.disabled = true; dire('Enregistrement…', true);
    try { await acces.ecrire(o); garde = o; dire('Enregistré. Compte pour la prochaine mélangeuse.', true); }
    catch (e) { dire('Pas enregistré. ' + (e && e.message ? e.message : '')); }
    finally { bouton.disabled = false; }
  });
  remplir(regles);
  return true;
}

A.reglagesChargement = {poser};
})();
