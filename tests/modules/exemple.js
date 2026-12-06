/* Module d'EXEMPLE (tests du socle) : montre tout le contrat v0.3.
   Ce n'est pas un vrai écran de la ferme. Groupe « veaux » pour remplir l'onglet Veaux en démo. */
window.ARVORIK = window.ARVORIK || {modules: {}};
ARVORIK.modules = ARVORIK.modules || {};
ARVORIK.modules.exemple = {
  titre: 'Exemple veau', groupe: 'veaux',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3h8l-1 5H9z"/><path d="M9 8v10a3 3 0 0 0 6 0V8"/></svg>',
  roles: ['salarie', 'chauffeur', 'kevin'],
  reglages: {seuil_temperature: {defaut: 39.5, titre: 'Exemple : température d\'alerte (°C)'}},
  /* v0.5 : saisie proposée par le bouton « + », alertes pour « Ma journée » */
  saisies: [{titre: 'Noter un veau (exemple)', sous: 'température, photo', params: {saisie: 1}}],
  alertes: () => [{niveau: 'b', texte: 'Exemple : veau 123 à 40 °C', lien: 'exemple'}, {niveau: 'a_faire', texte: 'Exemple : buvée du soir'}],
  async tuile(ctx) {
    const r = await ctx.api('etat');
    return {titre: 'Exemple : veau à voir', sous: r.fait ? 'noté par ' + r.fait : '1 veau · température', etat: r.fait ? 'ok' : 'a_faire'};
  },
  async rendre(el, ctx) {
    const seuil = ctx.reglage('seuil_temperature', 39.5);
    el.innerHTML = `<h2>Exemple : veau à voir</h2><p class="mut">Seuil d'alerte : ${ctx.fr(seuil, 1)} °C (réglage de Kevin).</p><div data-etape></div><div data-msg></div>`;
    const r = await ctx.photoEtape(el.querySelector('[data-etape]'), {
      cle: 'temperature', titre: 'Température du veau', aide: 'Photo de l\'écran du thermomètre', exemples: 'bouses', lireChiffre: true, libelleChiffre: 'Température', unite: '°C', ref: 'veau 123'
    });
    const t = r.chiffreLu && r.chiffreLu.nombre;
    const env = await ctx.api('noter', {temperature: t, photoId: r.photo ? r.photo.id : '', raison: r.raison || '', exemple: r.choixExemple ? r.choixExemple.titre : '', _ecriture: true});
    el.querySelector('[data-msg]').innerHTML = `<div class="alert ${t > seuil ? 'b' : 'o'}">${env.enAttente ? 'Gardé : envoyé au retour du réseau.' : 'Noté.'}${t > seuil ? ' Fièvre : Kevin est prévenu.' : ''}</div>`;
    if (t > seuil) await ctx.messages.envoyer({a: 'kevin', texte: 'Veau 123 : ' + ctx.fr(t, 1) + ' °C', lien: 'exemple'});
  },
  demo: {
    etat: () => ({fait: ARVORIK.modules.exemple._fait || ''}),
    noter: (d, ctx) => { ARVORIK.modules.exemple._fait = ctx.utilisateur.prenom; return {enregistre: true}; }
  }
};
