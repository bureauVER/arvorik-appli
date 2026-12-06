/* Module d'EXEMPLE du groupe « plus » (tests du socle), ouvert aussi aux nutritionnistes. */
window.ARVORIK = window.ARVORIK || {modules: {}};
ARVORIK.modules = ARVORIK.modules || {};
ARVORIK.modules.plus_exemple = {
  titre: 'Stocks (exemple)', groupe: 'plus', roles: ['salarie', 'kevin', 'nutritionniste'],
  tuile: ctx => ctx.utilisateur.role === 'nutritionniste' ? {titre: 'Stocks (exemple)', sous: 'lecture seule'} : null,
  async rendre(el, ctx) { const r = await ctx.api('liste'); el.innerHTML = '<h2>Stocks (exemple)</h2><div class="card">' + r.lignes.map(l => `<div class="kv"><span>${ctx.esc(l[0])}</span><b>${ctx.esc(l[1])}</b></div>`).join('') + '</div>'; },
  demo: {liste: () => ({lignes: [['Maïs silo 4', '12 m de front'], ['Minéral VTLC', '1,2 t']]})}
};
