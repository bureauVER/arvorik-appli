/* Module d'EXEMPLE du groupe « kevin » (tests du socle) : visible par Kevin seul. Aucun chiffre. */
window.ARVORIK = window.ARVORIK || {modules: {}};
ARVORIK.modules = ARVORIK.modules || {};
ARVORIK.modules.kevin_exemple = {
  titre: 'Partie Kevin (exemple)', groupe: 'kevin', roles: ['kevin', 'nutritionniste'],
  rendre(el, ctx) { el.innerHTML = '<h2>Partie Kevin (exemple)</h2><div class="card"><p>Écran réservé à Kevin. Les chiffres seront lus à la volée, jamais gardés.</p></div>'; },
  demo: {}
};
