/* Bouton « Partager » le plan au chauffeur (WhatsApp) – Ferme d'Arvorik.
   A.partager.bouton(el, ctx, donnees) : donnees = l'entrée de message() du moteur, sans « lien ».
   Rien ne part sans un toucher. Aucun envoi au serveur. Le lien est l'adresse de l'appli seule, sans aucun paramètre. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};

const lien = () => String(location.href).split(/[?#]/)[0] + '#m/melangeuse';

/* le texte est refait à chaque toucher : un chiffre corrigé entre-temps est bien celui qui part */
function composer(donnees) {
  const M = (A.calculs || {}).moteur;
  if (!M || typeof M.message !== 'function') return null;
  const r = M.message(Object.assign({}, donnees, {lien: lien()}));
  return r && r.ok ? r.texte : null;
}

function element(nom, texte, style, classe) {
  const e = document.createElement(nom);
  if (texte) e.textContent = texte;
  if (classe) e.className = classe;
  if (style) e.style.cssText = style;
  if (nom === 'button') e.type = 'button';
  return e;
}

function bouton(el, ctx, donnees) {
  if (!el) return false;
  const large = 'display:block;width:100%;box-sizing:border-box;margin:0 0 8px;';
  const partager = element('button', 'Partager', large + 'min-height:56px;font-size:19px', 'btn p pt-partager');
  const voir = element('button', 'Voir le message', large + 'min-height:44px', 'btn pt-voir');
  const apercu = element('pre', '', 'display:none;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:0 0 8px;padding:12px;border-radius:12px;background:var(--soft);user-select:text', 'pt-message');
  const copie = element('button', 'Copier le message', large + 'min-height:52px', 'btn pt-copier');
  const note = element('p', '', 'margin:0 0 8px', 'mut pt-note');
  copie.style.display = 'none';
  note.setAttribute('role', 'status');

  const montrer = t => { apercu.textContent = t; apercu.style.display = 'block'; voir.textContent = 'Cacher le message'; };
  const pret = () => {
    const t = composer(donnees);
    note.textContent = t === null ? 'Message pas prêt : il manque un chiffre.' : '';
    return t;
  };
  const proposerCopie = () => { copie.style.display = 'block'; };

  partager.addEventListener('click', () => {
    const texte = pret();
    if (texte === null) return;
    if (typeof navigator.share === 'function') {
      /* fermé ou refusé par la personne, ou déjà ouvert : rien. Vraie panne : on propose la copie. */
      const panne = e => { if (!e || !['AbortError', 'InvalidStateError'].includes(e.name)) proposerCopie(); };
      try { Promise.resolve(navigator.share({text: texte})).catch(panne); } catch (e) { panne(e); }
      return;
    }
    let onglet = null;
    try { onglet = window.open('https://wa.me/?text=' + encodeURIComponent(texte), '_blank'); if (onglet) onglet.opener = null; } catch (e) {}
    if (!onglet) proposerCopie();
  });

  voir.addEventListener('click', () => {
    if (apercu.style.display !== 'none') { apercu.style.display = 'none'; voir.textContent = 'Voir le message'; return; }
    const texte = pret();
    if (texte !== null) montrer(texte);
  });

  copie.addEventListener('click', async () => {
    const texte = pret();
    if (texte === null) return;
    try {
      await navigator.clipboard.writeText(texte);
      note.textContent = 'Message copié. Colle-le dans WhatsApp.';
    } catch (e) {
      montrer(texte);
      note.textContent = 'Appuie longtemps sur le message pour le copier.';
    }
  });

  el.replaceChildren(partager, voir, apercu, copie, note);
  return pret() !== null;
}

A.partager = {bouton: bouton};
})();
