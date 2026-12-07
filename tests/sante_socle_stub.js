/* Socle minimal pour essayer le module santé seul (tests/sante.html), en mode démo.
   Ce n'est PAS le socle de l'appli : il imite seulement le contexte ctx du contrat v0.3.
   Paramètres de l'adresse : ?role=kevin|salarie  &prenom=Matteo  &local=1 (bloc photo du module au lieu de ctx.photoEtape)
   &chiffre=39,6 (chiffre « lu » sur les photos)  &tel=1 (numéros d'essai réglés : faux numéros)
   &reg={"cle":valeur,…} (réglages de Kevin, JSON)  &bm=1 (une image « Le bovin malade » de démo en tête de chaque galerie). */
(function () {
  const q = new URLSearchParams(location.search);
  const journal = [];
  const log = (t, d) => {
    journal.push({t, d}); window.SANTE_JOURNAL = journal;
    const z = document.getElementById('journal');
    if (z) z.insertAdjacentHTML('afterbegin', `<div><b>${new Date().toLocaleTimeString('fr-FR')}</b> ${t}${d ? ' : ' + JSON.stringify(d).slice(0, 220) : ''}</div>`);
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const role = q.get('role') || 'salarie';
  const reglages = Object.assign({}, q.get('tel') ? {'sante.tel.kevin': '0000000001', 'sante.tel.xavier': '0000000002'} : {}, q.get('reg') ? JSON.parse(q.get('reg')) : {});
  const couleur = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const svg = (id, titre) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="hsl(${couleur(id)},45%,70%)"/><text x="60" y="64" font-size="11" text-anchor="middle" font-family="sans-serif">${esc(titre).slice(0, 18)}</text></svg>`);
  const photoDemo = () => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 48;
    const g = c.getContext('2d'); g.fillStyle = '#7a8'; g.fillRect(0, 0, 64, 48); g.fillStyle = '#000'; g.fillText('démo', 18, 28);
    return {base64: c.toDataURL('image/jpeg', .6).split(',')[1], type: 'image/jpeg', largeur: 64, hauteur: 48};
  };
  const NOM = q.get('mod') || 'sante';   // v0.5 : ?mod=pharmacie pour essayer le module pharmacie
  const mod = () => self.ARVORIK.modules[NOM];

  const ctx = {
    demo: true,
    utilisateur: {prenom: q.get('prenom') || (role === 'kevin' ? 'Kevin' : 'Matteo'), role, droits: []},
    params: {},
    esc,
    fr: (n, d = 0) => Number(n).toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d}),
    num: s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; },
    async api(action, d) {
      await new Promise(r => setTimeout(r, 60));
      if (action === 'photos.enregistrer') { log('écriture photos.enregistrer', {module: d.module, cle: d.cle, ref: d.ref, chiffreLu: d.chiffreLu, chiffreRetenu: d.chiffreRetenu, photo: !!(d.photo && d.photo.base64)}); return {ok: true, id: 'P' + Date.now()}; }
      const f = mod().demo[action] || mod().demo[action.replace(/^(sante|pharmacie)\./, '')] || (self.ARVORIK.modules[action.split('.')[0]] || {demo: {}}).demo[action];
      if (!f) throw new Error('Action démo inconnue : ' + action);
      const copie = Object.assign({}, d || {}); if (copie.base64) copie.base64 = '(' + copie.base64.length + ' caractères)';
      if (d && d._ecriture) log('écriture ' + action, copie);
      return f(d || {}, ctx);
    },
    bandeau(m) { const b = document.getElementById('bandeau'); b.textContent = m || ''; b.hidden = !m; },
    aller(nom, p) { log('aller', {nom, p}); if (nom === NOM) { ctx.params = p || {}; demarrer(); } else document.getElementById('vue').innerHTML = `<div class="card">Écran « ${esc(nom)} » du socle (hors test). <button class="btn" onclick="location.reload()">Recommencer</button></div>`; },
    photo(input) {
      return new Promise((ok, ko) => {
        const f = input.files && input.files[0]; if (!f) return ko(new Error('Pas de photo.'));
        const r = new FileReader(); r.onload = () => ok({base64: String(r.result).split(',')[1], type: f.type || 'image/jpeg', largeur: 0, hauteur: 0}); r.onerror = ko; r.readAsDataURL(f);
      });
    },
    messages: {envoyer(m) { log('MESSAGE à ' + m.a, m.texte); return Promise.resolve({ok: true}); }},
    reglage(cle, def) { return cle in reglages ? reglages[cle] : def; },
    images(cat) { const c = mod()._moteur.IMAGES.categories.find(x => x.id === cat); if (!c) return Promise.resolve([]);
      const l = [{id: cat + '_1', titre: c.titre, url: svg(cat, c.titre), source: 'démo (image de remplacement)'}];
      if (q.get('bm')) l.unshift({id: cat + '_bm', titre: c.titre, url: svg('bm' + cat, 'BM ' + c.titre), source: 'Le bovin malade – démo'});
      return Promise.resolve(l); },
    /* v0.5.6e : texte « lu » sur une photo d'étiquette : window.TEXTES_LUS (le premier à chaque photo) ou &texte= */
    lireTexte() { const l = window.TEXTES_LUS || []; return new Promise(r => setTimeout(() => r({texte: l.length ? l.shift() : (q.get('texte') || ''), confiance: 70}), 120)); },
    lireChiffre() { const t = q.get('chiffre') || '39,6'; return Promise.resolve({texte: t, nombre: parseFloat(t.replace(',', '.')), confiance: 0.8}); }
  };
  /* imitation de ctx.photoEtape (contrat v0.3) : photo presque obligatoire + galerie + lecture du chiffre */
  if (!q.get('local')) ctx.photoEtape = function (el, o) {
    return new Promise(fin => {
      const etat = {photo: null, raison: null, choixExemple: null, chiffreLu: null};
      const envoyer = () => { if (o.surChange) o.surChange(Object.assign({}, etat)); fin(Object.assign({}, etat)); };
      el.innerHTML = `<div class="stub-photo"><b>${esc(o.titre)}</b> <small>(${esc(o.obligatoire)})</small>
        <div class="btns deux"><button type="button" class="btn p" data-s="photo">Photo de démo</button><button type="button" class="btn" data-s="sans">Pas de photo</button></div>
        <div data-s="raisons" hidden>${o.raisons.map(r => `<button type="button" class="chip" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        ${o.categories.length ? `<div><b>À quoi ça ressemble le plus ?</b></div><div class="stub-gal">${o.categories.map(x => x && x.id ? x.id : x).map(id => `<button type="button" class="stub-ex" data-c="${esc(id)}"><img alt="" src="${svg(id, id)}"><span>${esc(id)}</span></button>`).join('')}</div>` : ''}
        <div data-s="res" class="mut"></div></div>`;
      el.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.s === 'photo') {
          etat.photo = photoDemo(); etat.raison = null;
          if (o.lireChiffre) etat.chiffreLu = await ctx.lireChiffre(etat.photo);
          el.querySelector('[data-s=res]').textContent = 'Photo prise.'; envoyer();
        } else if (b.dataset.s === 'sans') el.querySelector('[data-s=raisons]').hidden = false;
        else if (b.dataset.r) { etat.raison = b.dataset.r; el.querySelector('[data-s=res]').textContent = 'Sans photo : ' + b.dataset.r; envoyer(); }
        else if (b.dataset.c) { etat.choixExemple = {id: b.dataset.c + '_1', categorie: b.dataset.c}; el.querySelectorAll('.stub-ex').forEach(x => x.classList.toggle('on', x === b)); if (o.surChange) o.surChange(Object.assign({}, etat)); }
      });
    });
  };
  function demarrer() {
    const v = document.getElementById('vue');
    try { mod().rendre(v, ctx); } catch (e) { v.innerHTML = '<div class="alert b">' + esc(e.message) + '</div>'; console.error(e); }
    const t = mod().tuile(ctx);
    document.getElementById('tuile').textContent = t ? `Tuile : ${t.titre} – ${t.sous} [${t.etat}${t.badge ? ', ' + t.badge : ''}]` : 'Tuile : (aucune)';
  }
  window.SANTE_CTX = ctx;
  addEventListener('DOMContentLoaded', demarrer);
})();
