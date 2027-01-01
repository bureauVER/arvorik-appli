/* Module « Refus jetés » (refonte rations, lot 1) – Ferme d'Arvorik.
   Noter à chaque fois qu'on jette des refus : couloir, quantité, pourquoi, « C'est jeté » (4 touchers). En petit : repoussé,
   ration mise par-dessus, ce qu'il reste à l'auge. Liste des 14 derniers jours avec « Annuler ». Kevin : autre date, poids du godet / du m³.
   - Serveur : auge.etat, auge.evenement, auge.annuler, auge.conversion (apps-script/Auge.gs).
   - Les kilos affichés viennent de « tauxHeure » et « conversions » rendus par le serveur (gardés sur le téléphone pour le hors réseau).
     Poids inconnu : on le dit, jamais 0 et jamais un chiffre inventé.
   - Chaque saisie est d'abord écrite sur le téléphone (file du socle) avec l'heure du geste, puis envoyée. */
(function () {
'use strict';
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const COULOIRS = {nord: 'Nord', sud: 'Sud', tout: 'Les deux'};
const UNITES = {godet: {titre: 'Godets', un: 'godet', des: 'godets', pas: 1}, m3: {titre: 'm³', un: 'm³', des: 'm³', pas: 0.5},
  heure: {titre: 'Heures', un: 'heure', des: 'heures', pas: 0.5}, kg: {titre: 'Kg', un: 'kg', des: 'kg', pas: 50}};
const MOTIFS = {chauffe: {titre: 'Ça chauffe', chauffe: 'oui'}, refuse: {titre: 'Elles n\'en veulent plus', chauffe: 'non'}};
const TYPES = {jete: 'Jeté', repousse: 'Repoussé', par_dessus: 'Ration mise par-dessus', reste: 'Reste à l\'auge', nettoyage: 'Nettoyage'};
const JOURS = 14;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const hFr = s => { const m = /(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) + '\u00a0h\u00a0' + m[2] : ''; };
const jjmm = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7);
const nomme = s => A.modules.refus && A.modules.refus.normPrenom ? A.modules.refus.normPrenom(s) : String(s || '').toLowerCase();
const nombre = s => { const t = String(s ?? '').replace(/\s/g, '').replace(',', '.'); return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN; };
const fr = n => String(Math.round(n * 100) / 100).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
const arrondi = kg => kg >= 100 ? Math.round(kg / 5) * 5 : Math.round(kg * 2) / 2;
const nouvelId = () => 'J' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const num = x => (x === '' || x === null || x === undefined || !isFinite(Number(x))) ? null : Number(x);

let CTX = null, EL = null, ETAT = null, ERREUR = '', SERVEUR_VIEUX = false, ATTENTE = {}, F = null, occupe = false;
const contexte = () => CTX || (A.socle && A.socle.ctx && A.socle.ctx('auge_jete'));
const moi = () => ((contexte() || {}).utilisateur || {}).prenom || '';
const estKevin = () => /^(kevin|admin)$/.test(((contexte() || {}).utilisateur || {}).role || '');
const vierge = () => ({couloir: '', unite: 'godet', q: '', motif: '', panneau: '', reste: {nord: '', sud: ''}, pk: null, date: '', heure: '', conv: {unite: 'godet', kg: '', du: '', methode: ''}, annuler: '', fait: null});

/* ---------- gardé sur le téléphone : mes saisies pas encore relues sur le serveur, et les derniers taux connus ---------- */
const cle = () => 'arvorik_auge_jete_' + ((contexte() || {}).demo ? 'demo_' : '') + nomme(moi());
function lireTel() {
  let x = null; try { x = JSON.parse(localStorage.getItem(cle()) || 'null'); } catch (e) {}
  return x && Array.isArray(x.l) ? x : {l: [], taux: null, conv: null};
}
function ecrireTel(x) { try { localStorage.setItem(cle(), JSON.stringify(x)); } catch (e) {} }
function noter(e) { const t = lireTel(); t.l = t.l.filter(y => y.id !== e.id).concat(e); ecrireTel(t); }
function retirer(id) { const t = lireTel(); t.l = t.l.filter(y => y.id !== id); ecrireTel(t); }

/* un état du serveur arrive : on garde les taux, et les saisies qu'il contient ne sont plus à garder ici */
function recevoir(r) {
  if (!r || !Array.isArray(r.evenements)) return;
  ETAT = r; ERREUR = ''; SERVEUR_VIEUX = false;
  const t = lireTel(), vus = new Set(r.evenements.map(e => e.id)), limite = iso(new Date(Date.now() - JOURS * 864e5));
  t.taux = r.tauxHeure || null; t.conv = Array.isArray(r.conversions) ? r.conversions : [];
  t.l = t.l.filter(e => !vus.has(e.id) && e.date >= limite);
  ecrireTel(t);
}
async function relireFile() {
  const c = contexte(), m = {};
  try { (await c.saisiesGardees()).forEach(x => { m[x._id] = x; }); } catch (e) { return; }
  ATTENTE = m;
  /* plus dans la file et jamais partie : la personne l'a effacée dans « Cette appli » */
  const t = lireTel(), n = t.l.length; t.l = t.l.filter(e => e.parti || m[e.id]); if (t.l.length !== n) ecrireTel(t);
}
async function charger(c) {
  brancher();
  try { recevoir(await c.api('auge.etat', {jours: JOURS})); }
  catch (e) { ERREUR = e.message; SERVEUR_VIEUX = !!(c.actionAbsente && c.actionAbsente(e)); }
  await relireFile();
}

/* ---------- kilos : seulement avec ce que le serveur a rendu ---------- */
const taux = () => ETAT ? ETAT.tauxHeure : lireTel().taux;
const conversions = () => ETAT ? (ETAT.conversions || []) : lireTel().conv;
/* la conversion valable à la date ; sinon la première connue après */
const conversion = (unite, date) => conversionDe(conversions(), unite, date);
function conversionDe(liste, unite, date) {
  const l = (liste || []).filter(c => c.unite === unite && num(c.kg_par_unite ?? c.kgParUnite) > 0)
    .map((c, i) => ({kg: num(c.kg_par_unite ?? c.kgParUnite), du: String(c.du || '').slice(0, 10), methode: c.methode || '', i}))
    .sort((a, b) => a.du < b.du ? -1 : a.du > b.du ? 1 : a.i - b.i);
  const avant = l.filter(c => c.du <= date);
  return avant.length ? avant[avant.length - 1] : l[0] || null;
}
const kilos = (q, unite, couloir, date) => kilosDe(q, unite, couloir, date, num((taux() || {}).kg), conversions());
/* kg d'une quantité ; taux = kg de ration par heure pour tout le troupeau ; null = poids inconnu */
function kilosDe(q, unite, couloir, date, taux, liste) {
  if (!(q >= 0)) return null;
  if (unite === 'kg') return q;
  if (unite === 'heure') return taux > 0 ? q * taux / (couloir === 'tout' ? 1 : 2) : null;
  const c = conversionDe(liste, unite, date);
  return c ? q * c.kg : null;
}
/* le poids du reste partagé entre les couloirs, au prorata des heures (moitié-moitié si 0 h partout) ; le sud prend le solde */
function parts(kg, nord, sud) {
  const h = nord + sud, cent = x => Math.round(x * 100) / 100, n = cent(h > 0 ? kg * nord / h : kg / 2);
  return {nord: n, sud: cent(kg - n)};
}
function phrasePoids(q, unite) {
  if (!(q > 0)) return '';
  const k = kilos(q, unite, F.couloir, F.date || iso(new Date()));
  if (k !== null) return unite === 'kg' ? fr(k) + ' kg' : 'Environ ' + fr(arrondi(k)) + ' kg';
  if (!ETAT && !conversions()) return 'Les kilos ne sont pas encore connus sur ce téléphone : c\'est noté, ils viendront.';
  const quoi = unite === 'godet' ? 'du godet' : unite === 'm3' ? 'du m³' : 'd\'une heure de ration';
  return 'Poids ' + quoi + ' pas encore connu : c\'est noté, les kilos viendront.';
}

/* ---------- envoi ---------- */
async function ecrire(action, donnees) {
  const r = await contexte().api(action, Object.assign({_ecriture: true, _file: true}, donnees));
  if (r && !r.enAttente) recevoir(r);
  return r;
}
/* un ou plusieurs évènements : l'identifiant et l'heure du geste sont fixés ici, au toucher */
async function enregistrer(lignes, message) {
  if (occupe) return false;
  occupe = true;
  const m = new Date(), autre = estKevin() && F.date, date = autre ? F.date : iso(m), heure = autre ? F.heure : hm(m);
  const faites = [];
  try {
    for (const l of lignes) {
      const id = nouvelId(), d = Object.assign({_id: id, _cree: m.getTime(), id, valeur: '', unite: '', motif: 'autre', chauffe: ''}, l);
      if (autre) { d.date = date; if (heure) d.heure = heure; }
      noter({id, date, heure, type: d.type, couloir: d.couloir, valeur: d.valeur, unite: d.unite, motif: d.motif, chauffe: d.chauffe, auteur: moi(), kg_confirme: d.kgConfirme});
      try { await ecrire('auge.evenement', d); }
      catch (e) { retirer(id); throw e; }
      faites.push(id);
    }
  } catch (e) {
    contexte().bandeau('Pas enregistré : ' + e.message);
    return false;
  } finally { occupe = false; await relireFile(); }
  F.fait = {ids: faites, message};
  F.date = ''; F.heure = '';
  signaler();
  return true;
}
async function jeter() {
  const q = nombre(F.q);
  if (occupe || !F.couloir || !F.motif || !(q > 0)) return;
  const garde = {couloir: F.couloir, q: F.q, motif: F.motif, unite: F.unite};
  const poids = phrasePoids(q, garde.unite);
  const l = [{type: 'jete', couloir: garde.couloir, valeur: q, unite: garde.unite, motif: garde.motif, chauffe: MOTIFS[garde.motif].chauffe}];
  F.couloir = ''; F.q = ''; F.motif = '';          // tout de suite : un second toucher ne trouve plus rien à envoyer
  const envoi = enregistrer(l, `Noté : jeté au ${garde.couloir}, ${quantite(q, garde.unite)}. ${poids}`);
  dessiner();
  if (!await envoi) Object.assign(F, garde);
  dessiner();
}
async function petit(type, couloir) {
  F.panneau = '';
  const envoi = enregistrer([{type, couloir}], `Noté : ${TYPES[type].toLowerCase()}, ${couloir === 'tout' ? 'les deux couloirs' : 'couloir ' + couloir}.`);
  dessiner(); await envoi; dessiner();
}
/* ---------- le reste à l'auge : des heures par couloir, puis le poids total que la personne confirme ou remplace ---------- */
const heures = c => { const v = nombre(F.reste[c]); return v >= 0 && v <= 48 ? v : null; };
/* chaque couloir = la moitié du troupeau ; null = un couloir manque, ou le taux n'est pas connu */
function estime() {
  const n = heures('nord'), s = heures('sud'), k = num((taux() || {}).kg);
  return n === null || s === null || !(k > 0) ? null : arrondi((n + s) / 2 * k);
}
/* le poids confirmé, ou null. « C'est juste » ne vaut plus si l'estimation a changé. */
function confirme() {
  const p = F.pk; if (!p) return null;
  if (p.mode === 'juste') return p.kg === estime() ? p.kg : null;
  const v = nombre(p.texte); return v <= 50000 ? v : null;
}
function manqueReste() {
  if (futur()) return PAS_PASSEE;
  for (const c of ['nord', 'sud']) if (F.reste[c] !== '' && heures(c) === null) return `Heures au ${c} : le nombre n'est pas bon.`;
  if (heures('nord') === null || heures('sud') === null) return 'Dis ce qui reste au nord et au sud (0 s\'il ne reste rien).';
  if (!ETAT && !ERREUR && !taux()) return 'Chargement…';
  if (F.pk && F.pk.mode === 'tape' && confirme() === null) return 'Le poids écrit n\'est pas bon.';
  if (estime() !== null && confirme() === null) return 'Touche « C\'est juste », ou écris le bon poids.';
  return '';
}
const poidsNote = () => { const kg = confirme(); return kg === null ? '' : 'Poids noté : ' + fr(kg) + ' kg.'; };
function htmlPoids() {
  if (heures('nord') === null || heures('sud') === null || (!ETAT && !ERREUR && !taux())) return '';
  const e = estime(), texte = F.pk && F.pk.mode === 'tape' ? F.pk.texte : '';
  const champ = titre => `<label>${titre}<input type="text" inputmode="decimal" autocomplete="off" data-champ="poids" value="${esc(texte)}"></label>`;
  const dit = `<p class="aj-poids aj-dit">${esc(poidsNote())}</p>`;
  if (e === null) return `<p><b>Kilos à préciser</b> : le poids d'une heure de ration n'est pas connu. Les heures seront notées.</p>${champ('Si tu connais le poids, écris-le (kg)')}${dit}`;
  return `<p class="aj-env">Il reste environ <b>${fr(e)} kg</b> en tout</p>
    <button type="button" class="aj-b aj-juste" data-a="juste" aria-pressed="${!!F.pk && F.pk.mode === 'juste' && confirme() !== null}">C'est juste</button>
    ${champ('Ou écris le bon poids (kg)')}${dit}`;
}
/* sans refaire le champ où la personne écrit */
function majReste() {
  const z = EL.querySelector('.aj-kg'); if (!z) return;
  if (!z.contains(document.activeElement)) z.innerHTML = htmlPoids();
  const d = z.querySelector('.aj-dit'), j = z.querySelector('.aj-juste'), m = manqueReste();
  if (d) d.textContent = poidsNote();
  if (j) j.setAttribute('aria-pressed', !!F.pk && F.pk.mode === 'juste' && confirme() !== null);
  EL.querySelector('[data-a="reste"]').disabled = !!m;
  EL.querySelector('.aj-manque').textContent = m;
}
async function noterReste() {
  if (occupe || manqueReste()) return;
  const nord = heures('nord'), sud = heures('sud'), kg = confirme();
  const l = [['nord', nord], ['sud', sud]].map(([couloir, valeur]) => ({type: 'reste', couloir, valeur, unite: 'heure'}));
  if (kg !== null) { const p = parts(kg, nord, sud); l[0].kgConfirme = p.nord; l[1].kgConfirme = p.sud; }
  const garde = {reste: F.reste, pk: F.pk};
  F.panneau = ''; F.reste = {nord: '', sud: ''}; F.pk = null;
  const envoi = enregistrer(l, `Noté : reste à l'auge, nord ${fr(nord)} h, sud ${fr(sud)} h${kg === null ? ', kilos à préciser' : ', ' + fr(kg) + ' kg'}.`);
  dessiner();
  if (!await envoi) { Object.assign(F, garde); F.panneau = 'reste'; }
  dessiner();
}
async function annuler(id) {
  F.annuler = ''; F.fait = null;
  try {
    const r = await ecrire('auge.annuler', {_id: 'an-' + id, id});
    if (lireTel().l.some(e => e.id === id && !e.parti) && r && r.enAttente) noter(Object.assign(lireTel().l.find(e => e.id === id), {annulee: true}));
    else retirer(id);
  } catch (e) { contexte().bandeau('Pas annulé : ' + e.message); }
  await relireFile(); signaler(); dessiner();
}
async function peser() {
  const c = F.conv, kg = nombre(c.kg), du = c.du || iso(new Date());
  if (!(kg > 0)) return contexte().bandeau('Mets le poids en kg.', 'w');
  if (occupe) return;
  occupe = true;
  try {
    const id = nouvelId(), r = await ecrire('auge.conversion', {_id: id, id, unite: c.unite, kgParUnite: kg, du, methode: c.methode.trim()});
    F.conv = vierge().conv; F.panneau = '';
    const coupe = r && r.enAttente && !contexte().enLigne();
    contexte().bandeau(coupe ? 'Poids gardé sur le téléphone, pas encore parti.' : 'Poids noté.', coupe ? 'w' : 'o');
  } catch (e) { contexte().bandeau('Pas enregistré : ' + e.message); }
  finally { occupe = false; }
  await relireFile(); dessiner();
}

/* ---------- la file du socle a envoyé ou essuyé un refus ---------- */
async function suivreFile(ev) {
  const x = ev.detail || {}; if (!/^auge\./.test(x.action || '') || !contexte()) return;
  if (ev.type === 'arvorik:envoye') {
    const t = lireTel(); t.l.forEach(e => { if (e.id === x._id) e.parti = true; }); ecrireTel(t);
    if (!(contexte().demo && x.action === 'auge.nettoyage')) recevoir(x.reponse);
  }
  await relireFile(); rafraichir(); signaler();
}
if (typeof document !== 'undefined' && document.addEventListener)
  ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, suivreFile));
const signaler = () => { try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'auge_jete'}})); } catch (e) {} };

/* ---------- la liste ---------- */
function evenements() {
  const srv = ETAT && Array.isArray(ETAT.evenements) ? ETAT.evenements : [], ids = new Set(srv.map(e => e.id));
  const limite = iso(new Date(Date.now() - JOURS * 864e5));
  return srv.filter(e => !e.annule_le).concat(lireTel().l.filter(e => !ids.has(e.id) && !e.annulee))
    .reverse()                                                   // à la même minute, la dernière notée en premier
    .filter(e => String(e.date).slice(0, 10) >= limite)
    .sort((a, b) => (String(b.date).slice(0, 10) + String(b.heure || '')).localeCompare(String(a.date).slice(0, 10) + String(a.heure || '')));
}
const quantite = (q, unite) => fr(q) + '\u00a0' + (UNITES[unite] ? UNITES[unite][q >= 2 ? 'des' : 'un'] : unite);
function ligne(e) {
  const date = String(e.date).slice(0, 10), q = num(e.valeur), att = ATTENTE[e.id], annul = ATTENTE['an-' + e.id];
  const duServeur = 'kg' in e || 'kg_convertis' in e;
  let kg = num(e.kg_confirme) ?? num(e.kg) ?? num(e.kg_convertis);
  if (!duServeur && num(e.kg_confirme) === null && q !== null && e.unite) { const k = kilos(q, e.unite, e.couloir, date); if (k !== null) kg = k; }
  if (kg !== null && q !== null && e.unite !== 'kg' && num(e.kg_confirme) === null) kg = arrondi(kg);
  const quoi = [TYPES[e.type] || e.type, q !== null && e.unite ? quantite(q, e.unite) : '', MOTIFS[e.motif] ? MOTIFS[e.motif].titre.toLowerCase() : ''].filter(Boolean).join(' · ');
  const poids = q === null ? (kg !== null ? fr(kg) + ' kg' : '') : e.unite === 'kg' ? '' : kg !== null ? 'environ ' + fr(kg) + ' kg' : 'kg à préciser';
  const etat = annul ? (annul.refus ? 'annulation refusée : ' + annul.refus : 'annulation pas encore partie')
    : att ? (att.refus ? 'à corriger : ' + att.refus : 'gardé sur le téléphone, pas encore parti') : '';
  const peut = !annul && (estKevin() || (nomme(e.auteur) === nomme(moi()) && String(e.saisi_le || e.date).slice(0, 10) === iso(new Date())));
  const bouton = !peut ? '' : F.annuler === e.id
    ? `<div class="aj-oui"><button type="button" class="aj-b" data-a="annuler-oui" data-id="${esc(e.id)}">${e.groupe ? 'Oui, tout le nettoyage' : 'Oui, annuler'}</button><button type="button" class="aj-b" data-a="annuler-non">Non</button></div>`
    : `<button type="button" class="aj-b aj-annuler" data-a="annuler" data-id="${esc(e.id)}">Annuler</button>`;
  return `<li class="aj-ligne" data-ev="${esc(e.id)}"><div><b>${esc(jjmm(date))}${e.heure ? ' à ' + esc(hFr(e.heure)) : ', heure non notée'} · ${esc(COULOIRS[e.couloir] || e.couloir || '')}</b>
    <span>${esc(quoi)}</span><small>${esc([poids, e.auteur, etat].filter(Boolean).join(' · '))}</small></div>${bouton}</li>`;
}
function htmlListe() {
  const l = evenements();
  const vide = ETAT ? 'Rien de noté depuis 14 jours.' : ERREUR ? 'La liste n\'est pas lue : ' + ERREUR : 'Chargement…';
  const alerte = SERVEUR_VIEUX ? '<p class="aj-note">Le serveur n\'est pas à jour : ce que tu notes reste sur le téléphone et partira après sa mise à jour.</p>'
    : ERREUR && ETAT ? `<p class="aj-note">${esc(ERREUR)}</p>` : '';
  return alerte + '<h3>Les 14 derniers jours</h3>' + (l.length ? `<ul>${l.map(ligne).join('')}</ul>` : `<p class="mut">${esc(vide)}</p>`)
    + (!ETAT && ERREUR && l.length ? `<p class="mut">${esc(vide)}</p>` : '');
}

/* ---------- écran ---------- */
const bouton = (champ, v, titre) => `<button type="button" class="aj-b aj-choix" data-${champ}="${v}" aria-pressed="${F[champ] === v}">${esc(titre)}</button>`;
function htmlQte(nom, valeur, label) {
  return `<div class="aj-qte"><button type="button" class="aj-b aj-pm" data-pm="${nom}" data-s="-1" aria-label="${esc(label)} : moins">−</button>
    <input type="text" inputmode="decimal" autocomplete="off" data-champ="${nom}" value="${esc(valeur)}" placeholder="0" aria-label="${esc(label)}">
    <button type="button" class="aj-b aj-pm" data-pm="${nom}" data-s="1" aria-label="${esc(label)} : plus">+</button></div>`;
}
const PAS_PASSEE = 'Cette heure n\'est pas encore passée.';
const futur = () => F.date === iso(new Date()) && F.heure > hm(new Date());
const pret = () => !!F.couloir && !!F.motif && nombre(F.q) > 0 && (!F.date || F.date <= iso(new Date())) && !futur();
const manque = () => futur() ? PAS_PASSEE : !F.couloir ? 'Touche le couloir.' : !(nombre(F.q) > 0) ? 'Mets la quantité.' : !F.motif ? 'Dis pourquoi.' : '';
function htmlPanneau() {
  if (F.panneau === 'repousse' || F.panneau === 'par_dessus') return `<div class="aj-carte"><h3>${F.panneau === 'repousse' ? 'Repoussé' : 'Ration par-dessus'} : quel couloir ?</h3>
    <div class="aj-3">${Object.keys(COULOIRS).map(c => `<button type="button" class="aj-b" data-petit="${F.panneau}" data-c="${c}">${COULOIRS[c]}</button>`).join('')}</div></div>`;
  if (F.panneau === 'reste') return `<div class="aj-carte"><h3>Il reste à l'auge (heures)</h3>${['nord', 'sud'].map(c => `<div class="aj-reste"><b>${COULOIRS[c]}</b>${htmlQte('reste-' + c, F.reste[c], 'Heures au ' + c)}</div>`).join('')}
    <div class="aj-kg">${htmlPoids()}</div>
    <button type="button" class="aj-b aj-fort" data-a="reste" ${manqueReste() ? 'disabled' : ''}>Noter le reste</button>
    <p class="aj-aide aj-manque">${esc(manqueReste())}</p></div>`;
  if (F.panneau === 'date') return `<div class="aj-carte"><h3>Une autre date</h3>
    <label>Date<input type="date" data-champ="date" value="${esc(F.date)}" max="${iso(new Date())}"></label>
    <label>Heure<input type="time" data-champ="heure" value="${esc(F.heure)}"></label>
    <p class="mut">Ensuite, note comme d'habitude en haut.</p>
    <div class="aj-2"><button type="button" class="aj-b" data-a="date-non">Aujourd'hui</button><button type="button" class="aj-b aj-fort" data-a="date-ok">Garder cette date</button></div></div>`;
  if (F.panneau === 'poids') {
    const c = F.conv, actuel = ['godet', 'm3'].map(u => { const x = conversion(u, iso(new Date())); return `<li>${u === 'godet' ? 'Godet' : 'm³'} : ${x ? `${fr(x.kg)} kg depuis le ${jjmm(x.du)}${x.methode ? ' (' + esc(x.methode) + ')' : ''}` : 'pas encore pesé'}</li>`; }).join('');
    return `<div class="aj-carte"><h3>Poids du godet / du m³</h3><ul class="aj-poids-l">${actuel}</ul>
      <div class="aj-2">${[['godet', 'Godet'], ['m3', 'm³']].map(x => `<button type="button" class="aj-b aj-choix" data-conv="${x[0]}" aria-pressed="${c.unite === x[0]}">${x[1]}</button>`).join('')}</div>
      <label>Poids (kg)<input type="text" inputmode="decimal" data-champ="conv-kg" value="${esc(c.kg)}"></label>
      <label>Depuis quand<input type="date" data-champ="conv-du" value="${esc(c.du || iso(new Date()))}"></label>
      <label>Comment tu l'as pesé<input type="text" data-champ="conv-methode" value="${esc(c.methode)}" maxlength="120"></label>
      <button type="button" class="aj-b aj-fort" data-a="peser">Enregistrer le poids</button></div>`;
  }
  return '';
}
function htmlSaisie() {
  const autre = F.date && F.panneau !== 'date' ? `<button type="button" class="aj-note aj-date" data-p="date">Noté au ${esc(jjmm(F.date))}${F.heure ? ' à ' + esc(hFr(F.heure)) : ''} (toucher pour changer)</button>` : '';
  const fait = F.fait ? `<p class="aj-fait" role="status">${esc(F.fait.message)}${F.fait.ids.some(id => ATTENTE[id]) ? ' Gardé sur le téléphone, pas encore parti.' : ''}</p>` : '';
  return `<div class="aj-tete"><h2>Refus jetés</h2></div>${autre}
    <div class="aj-2" role="group" aria-label="Couloir">${bouton('couloir', 'nord', 'Nord')}${bouton('couloir', 'sud', 'Sud')}</div>
    ${htmlQte('q', F.q, 'Quantité')}
    <div class="aj-4" role="group" aria-label="Unité">${Object.keys(UNITES).map(u => bouton('unite', u, UNITES[u].titre)).join('')}</div>
    <p class="aj-poids" aria-live="polite">${esc(phrasePoids(nombre(F.q), F.unite))}</p>
    <div class="aj-2" role="group" aria-label="Pourquoi">${Object.keys(MOTIFS).map(m => bouton('motif', m, MOTIFS[m].titre)).join('')}</div>
    <button type="button" class="aj-jeter" data-a="jeter" ${pret() ? '' : 'disabled'}>C'est jeté</button>
    <p class="aj-aide">${esc(pret() ? '' : manque())}</p>
    ${fait}
    <div class="aj-petits"><button type="button" data-p="repousse">J'ai seulement repoussé</button><button type="button" data-p="par_dessus">J'ai mis la ration par-dessus</button>
    <button type="button" data-p="reste">Il reste à l'auge</button>${estKevin() ? '<button type="button" data-p="date">Une autre date</button><button type="button" data-p="poids">Poids du godet / du m³</button>' : ''}</div>
    ${htmlPanneau()}`;
}
function dessiner() {
  if (!EL || !EL.isConnected) return;
  EL.innerHTML = `<div class="aj-saisie">${htmlSaisie()}</div><div class="aj-liste">${htmlListe()}</div>`;
}
/* des nouvelles du serveur pendant que la personne tape : on ne refait pas la saisie (le clavier se fermerait) */
function rafraichir() {
  if (!EL || !EL.isConnected) return;
  const champ = document.activeElement;
  if (!champ || champ.tagName !== 'INPUT' || !EL.contains(champ)) return dessiner();
  const l = EL.querySelector('.aj-liste'); if (l) l.innerHTML = htmlListe();
  ajuster();
}
/* pendant la frappe : seulement le poids et le bouton */
function ajuster() {
  const p = EL.querySelector('.aj-poids'), b = EL.querySelector('.aj-jeter'), a = EL.querySelector('.aj-aide');
  if (p) p.textContent = phrasePoids(nombre(F.q), F.unite);
  if (b) b.disabled = !pret();
  if (a) a.textContent = pret() ? '' : manque();
  majReste();
}
function saisir(ev) {
  const i = ev.target.closest('input[data-champ]'); if (!i) return;
  const c = i.dataset.champ, v = i.value;
  if (c === 'q') { F.q = v; F.fait = null; }
  else if (c === 'date') F.date = v > iso(new Date()) ? iso(new Date()) : v;
  else if (c === 'heure') F.heure = v;
  else if (c.startsWith('reste-')) { F.reste[c.slice(6)] = v; F.pk = null; F.fait = null; }   // heures changées : à reconfirmer
  else if (c === 'poids') F.pk = v.trim() ? {mode: 'tape', texte: v.trim()} : null;
  else F.conv[c.slice(5)] = v;
  ajuster();
}
function clic(ev) {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const x = b.dataset;
  if (x.couloir || x.motif) { const k = x.couloir ? 'couloir' : 'motif'; F[k] = x[k]; F.fait = null; }
  else if (x.unite) { if (F.unite !== x.unite) { F.unite = x.unite; F.q = ''; } F.fait = null; }     // 2 godets ne deviennent pas 2 kg
  else if (x.pm) {
    const reste = x.pm.startsWith('reste-') ? x.pm.slice(6) : '', pas = reste ? 0.5 : UNITES[F.unite].pas, avant = nombre(reste ? F.reste[reste] : F.q);
    const n = isNaN(avant) ? (Number(x.s) > 0 ? pas : 0) : Math.min(reste ? 48 : Infinity, Math.max(0, avant + Number(x.s) * pas)), t = String(Math.round(n * 100) / 100).replace('.', ',');
    if (reste) { F.reste[reste] = t; F.pk = null; F.fait = null; } else { F.q = n > 0 ? t : ''; F.fait = null; }
  }
  else if (x.a === 'jeter') return jeter();
  else if (x.p) { F.panneau = F.panneau === x.p ? '' : x.p; F.fait = null; }
  else if (x.petit) return petit(x.petit, x.c);
  else if (x.a === 'reste') return noterReste();
  else if (x.a === 'juste') F.pk = {mode: 'juste', kg: estime()};
  else if (x.a === 'date-ok') F.panneau = '';
  else if (x.a === 'date-non') { F.date = ''; F.heure = ''; F.panneau = ''; }
  else if (x.conv) F.conv.unite = x.conv;
  else if (x.a === 'peser') return peser();
  else if (x.a === 'annuler') F.annuler = x.id;
  else if (x.a === 'annuler-non') F.annuler = '';
  else if (x.a === 'annuler-oui') return annuler(x.id);
  dessiner();
  if (x.p && F.panneau) { const c = EL.querySelector('.aj-carte'); if (c && c.scrollIntoView) c.scrollIntoView({block: 'nearest'}); }
}

async function rendre(el, c) {
  CTX = c; EL = el; el.classList.add('aj');
  if (!F || !c.redessin) F = vierge();
  el.onclick = clic; el.oninput = saisir;
  brancher();
  dessiner();
  await charger(c);
  rafraichir();
}

async function tuile(c) {
  CTX = CTX || c;
  await charger(c);
  const l = evenements().filter(e => e.type === 'jete' && String(e.date).slice(0, 10) === iso(new Date())), e = l[0];
  return {titre: 'Refus jetés', sous: e ? `aujourd'hui : ${(COULOIRS[e.couloir] || '').toLowerCase()}${num(e.valeur) !== null ? ', ' + quantite(num(e.valeur), e.unite) : ''}${e.heure ? ' à ' + hFr(e.heure) : ''}` : 'à noter à chaque fois qu\'on jette', etat: ''};
}

/* ---------- actions « auge.* » : le socle cherche leur libellé (saisie à corriger) et leur démo dans le module « auge » ---------- */
const libelle = (action, d) => action === 'auge.evenement' && d ? [TYPES[d.type] || 'Auge', COULOIRS[d.couloir], d.unite ? quantite(Number(d.valeur), d.unite) : ''].filter(Boolean).join(' · ')
  : action === 'auge.annuler' ? 'Annulation à l\'auge' : action === 'auge.conversion' ? 'Poids du godet / du m³' : '';
let branche = false;
function brancher() {
  const c = contexte() || {};
  const M = A.modules.auge = A.modules.auge || {};   // l'écran « Auge 6 h » n'est pas là dans la 0.6.4
  if (!branche) { branche = true; const avant = M.decrireSaisie; M.decrireSaisie = (a, d) => libelle(a, d) || (avant ? avant(a, d) : ''); }
  if (!c.demo) return;
  /* démo : valeurs inventées, rien n'est enregistré */
  const D = M.demo = M.demo || {};
  const S = A.augeDemo = A.augeDemo || {evenements: [], conversions: [{id: 'demo-m3', unite: 'm3', kg_par_unite: 350, du: '2026-01-01', methode: 'démo'}]};
  const etat = () => JSON.parse(JSON.stringify({evenements: S.evenements, conversions: S.conversions, tauxHeure: {kg: 300, vaches: 150, source: 'démo'},
    lundi: {date: '', fait: true, demanderReste: false, borne: null}, droits: {passe: estKevin()}}));
  D.etat = etat;
  D.evenement = d => {
    if (!S.evenements.some(e => e.id === d.id)) { const m = new Date(Number(d._cree) || Date.now()); S.evenements.push({id: d.id, date: d.date || iso(m), heure: d.heure || (d.date && d.date < iso(m) ? '' : hm(m)), type: d.type, couloir: d.couloir, valeur: d.valeur, unite: d.unite, motif: d.motif, chauffe: d.chauffe, auteur: moi(), kg_confirme: d.kgConfirme}); }
    return etat();
  };
  D.annuler = d => { const e = S.evenements.find(x => x.id === d.id); if (e) e.annule_le = iso(new Date()); return etat(); };
  D.conversion = d => { if (!S.conversions.some(x => x.id === d.id)) S.conversions.push({id: d.id, unite: d.unite, kg_par_unite: d.kgParUnite, du: d.du, methode: d.methode}); return etat(); };
}

A.modules.auge_jete = {
  titre: 'Refus jetés',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>',
  groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  saisies: [{titre: 'Refus jetés', sous: 'ce que j\'ai jeté à l\'auge'}],
  tuile, rendre,
  /* pour la page Refus (modules/refus_envoi.js) */
  _calc: {arrondi, conversionDe, kilosDe, parts, brancher, recevoir, lireTel}
};
})();
