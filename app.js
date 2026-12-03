/* Appli Arvorik v0.1 – pesée, question de 6 h, validation de la ration.
   Données : API Apps Script de la base (config.js). Sans adresse d'API : mode démo. */
{
const CFG = window.ARVORIK_CONFIG || {};
const DEMO = !CFG.apiUrl;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fr = (n, d = 0) => Number(n).toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d});
const num = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace('%', '').replace(',', '.')); return isNaN(v) ? null : v; };
const store = {get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};

/* ---------- clé personnelle ---------- */
const url = new URL(location.href);
if (url.searchParams.get('cle')) { store.set('arvorik_cle', url.searchParams.get('cle')); url.searchParams.delete('cle'); history.replaceState(null, '', url.pathname + url.hash); }
const CLE = store.get('arvorik_cle') || (DEMO ? 'demo' : '');

/* ---------- données de démonstration (mélangeuse et Horizon, 03/12/2026 vers 7 h) ---------- */
const DEMO_JOUR = {
  utilisateur: {prenom: 'Kevin', role: 'admin'}, maj: '03/12/2026 07:00',
  reglage: {date: '03/12/2026', vaches: '204', pctCalcule: '54,2%', pctRetenu: '70,0%', pctVeille: '65,3%', augeVide: '12:00', distribAujourdhui: '12:00', bouses: 'normales', rumination: '556', lait50200: '47,1', concentreRobot: '5,11'},
  pesee: {total: 7663, melangeuses: [{titre: 'MELANGEUSE 1 SUR 1', total: 7663, temps: {}, lignes: [
    ['Paille de blé',211],['Maïs silo 4',2283],['Maïs Plémy',1994],['Herbe silo 2',2261],['Tourteau de soja 48',519],['Cartalim 1/3 maïs, 2/3 orge',133],['Minéral vache silo 8 VIS 1',233],['Kaolin',29]
  ].map((a, i) => ({ligne: 6 + i, aliment: a[0], cibleNet: a[1], prevu: a[1], peseNet: null, heure: ''}))}]},
  ration: [['Paille de blé',1.30,1.48],['Maïs silo 4',6.33,15.98],['Maïs Plémy',5.00,13.97],['Herbe silo 2',3.80,15.83],['Tourteau de soja 48',3.20,3.64],['Farine de maïs',0.80,0.93],['Minéral vache silo 8 VIS 1',1.55,1.63],['Kaolin',0.20,0.20],['Concentré robot',4.57,5.20]].map(a => ({aliment: a[0], kgMS: a[1], kgBrut: a[2]})),
  alertes: [{niveau: 'b', texte: 'Minéral : aucune valeur archivée le 02/12 (0,34 kg/VL le 01/12). Pesée à vérifier.'}, {niveau: 'w', texte: 'Analyses de MS à refaire : maïs silo 4 (20/11), Maïs Plémy (28/10), herbe silo 2 (01/11).'}]
};

let J = null, vue = 'accueil';
const etat = {bouses: '', restes: '', refus: ''};

/* ---------- échanges avec l'API ---------- */
async function api(action, donnees = {}) {
  if (DEMO) { await new Promise(r => setTimeout(r, 150)); return demo(action, donnees); }
  let r;
  if (action === 'jour') r = await fetch(CFG.apiUrl + '?action=jour&cle=' + encodeURIComponent(CLE));
  else r = await fetch(CFG.apiUrl, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({cle: CLE, action, ...donnees})});
  const j = await r.json();
  if (!j.ok) throw new Error(j.erreur || 'Erreur inconnue');
  return j;
}
function demo(action, d) {
  const J2 = J || structuredClone(DEMO_JOUR);
  const m = J2.pesee.melangeuses[0];
  if (action === 'pesee') { const l = m.lignes.find(x => x.ligne === d.ligne); l.peseNet = Number(d.net); l.heure = heure(); }
  if (action === 'temps') {
    const manq = m.lignes.filter(l => l.peseNet === null && l.cibleNet > 0).map(l => l.aliment);
    if (d.quoi === 'distribution' && manq.length && !d.forcer) return {...J2, manquantes: manq, bloque: true};
    m.temps[d.quoi] = heure();
  }
  if (action === 'question6h') J2.reglage.bouses = d.bouses;
  if (action === 'refus') J2.refus = {par: 'démo', a: heure(), lots: d.lots, porcherie: d.porcherie};
  if (action === 'tache') { const t = (J2.taches || []).find(x => x.id === d.id); if (t) t.fait = {par: 'démo', a: heure()}; }
  return J2;
}
const heure = () => new Date().toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});

/* pesées faites sans réseau : gardées sur le téléphone et renvoyées dès que possible */
const file = {lire(){try{return JSON.parse(store.get('arvorik_file')||'[]')}catch(e){return []}}, ecrire(f){store.set('arvorik_file', JSON.stringify(f))}};
async function viderFile() {
  let f = file.lire(), refus = ''; if (!f.length || !navigator.onLine) return;
  while (f.length) {
    try { J = await api(f[0].action, f[0].d); f.shift(); file.ecrire(f); }
    catch (e) {
      if (e instanceof TypeError || /opération est en cours/.test(e.message)) break;   // réseau ou base occupée : on réessaie plus tard
      f.shift(); file.ecrire(f);                                                         // saisie refusée par la base : on ne bloque pas la file
      refus = 'Saisie hors ligne refusée : ' + e.message;
    }
  }
  bandeau(refus); rendre();
}
addEventListener('online', viderFile); setInterval(viderFile, 30000);

/* ---------- affichage ---------- */
function bandeau(msg) {
  const f = file.lire().length;
  $('#bandeau').innerHTML = (DEMO ? '<div class="demo">Mode démo : chiffres du 03/12 à 7 h. Rien n\'est enregistré.</div>' : '')
    + (!navigator.onLine || f ? `<div class="off">${!navigator.onLine ? 'Pas de réseau. ' : ''}${f ? f + ' saisie(s) en attente d\'envoi.' : ''}</div>` : '')
    + (msg ? `<div class="err">${esc(msg)}</div>` : '');
}
const VUES = ['accueil', 'pesee', 'refus', 'question', 'valid', 'sante', 'veaux', 'plus'];
const ALIM = [['pesee', 'Pesée'], ['refus', 'Refus'], ['question', '6 h'], ['valid', 'Valider']];
const groupe = v => ALIM.some(a => a[0] === v) ? 'alim' : v;
let derniereAlim = 'pesee';
function show(v) {
  if (v === 'alim') v = derniereAlim;
  if (v === 'valid' && J && (J.utilisateur || {}).role !== 'admin') v = 'pesee';
  vue = v; if (groupe(v) === 'alim') derniereAlim = v;
  $$('.view').forEach(s => s.classList.toggle('hide', s.id !== 'v-' + v));
  $$('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === groupe(v)));
  const admin = J && (J.utilisateur || {}).role === 'admin';
  $('#sousNav').classList.toggle('hide', groupe(v) !== 'alim');
  $('#sousNav').innerHTML = ALIM.filter(a => a[0] !== 'valid' || admin).map(a => `<button data-v="${a[0]}" aria-current="${a[0] === v}">${a[1]}</button>`).join('');
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
  rendre(); scrollTo(0, 0);
}
$$('nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.v)));
$('#sousNav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });

function rendre() {
  if (!J) return;
  const R = J.reglage || {}, u = J.utilisateur || {};
  $('#qui').textContent = u.prenom || '';
  $('#sousTitre').textContent = `${R.date || ''} · VL à la traite : ${R.vaches || '—'} · mis à jour ${(J.maj || '').slice(-5)}`;
  if (vue === 'accueil') rendreAccueil(R);
  if (vue === 'refus') rendreRefus();
  if (vue === 'sante') rendreSante();
  if (vue === 'plus') rendrePlus();
  if (vue === 'pesee') rendrePesee();
  if (vue === 'valid') rendreValidation(R);
}
function tuile(t, v, s) { return `<div class="tile"><span>${esc(t)}</span><b>${esc(v)}</b><span>${esc(s)}</span></div>`; }
function action(cls, vers, titre, sous) { return `<button class="action ${cls}" data-vers="${vers}"><b>${esc(titre)}</b><span>${esc(sous)}</span></button>`; }
function rendreTaches() {
  const T = J.taches || [];
  $('#taches').innerHTML = T.length ? T.map(t => `<label class="tache ${t.fait ? 'ok' : ''}"><input type="checkbox" data-t="${esc(t.id)}" ${t.fait ? 'checked disabled' : ''}>
    <span class="t"><b>${esc(t.libelle)}</b><small>${t.fait ? 'fait par ' + esc(t.fait.par) + ' à ' + esc(t.fait.a) : esc(t.detail)}</small></span>
    ${t.vue && !t.fait ? `<button class="btn" data-vers="${esc(t.vue)}" style="min-height:40px">Ouvrir</button>` : ''}</label>`).join('') : '<p class="mut">Aucune tâche aujourd\'hui.</p>';
}
function rendreAccueil(R) {
  const u = J.utilisateur || {}, S = J.sante || {}, admin = u.role === 'admin';
  const nVaches = (S.vaches || []).length, h = new Date().getHours();
  $('#bonjour').textContent = 'Bonjour ' + (u.prenom || '');
  $('#actions').innerHTML = (h < 9 && !R.bouses ? action('p', 'question', 'Question de 6 h', 'bouses, auge, restes') : action('', 'question', 'Question de 6 h', R.bouses ? 'faite · bouses ' + R.bouses : 'pas encore faite'))
    + action(nVaches ? 'b' : '', 'sante', 'Vaches à voir', nVaches ? nVaches + ' sur la liste de 5 h 30' : 'liste du matin')
    + action(J.refus ? '' : 'w', 'refus', 'Refus des lots', J.refus ? 'faits par ' + J.refus.par + ' à ' + J.refus.a : 'à faire avant la mélangeuse')
    + (u.melangeuse ? action('', 'pesee', 'Pesée mélangeuse', 'cibles du jour') : '')
    + (admin ? action('w', 'valid', 'Valider la ration', 'avant 8 h 00') : '');
  rendreTaches();
  $('#tuiles').classList.toggle('hide', !admin);
  if (!admin) { $('#alertes').closest('.card').classList.add('hide'); $('#sources').textContent = ''; return; }
  $('#alertes').closest('.card').classList.remove('hide');
  $('#tuiles').innerHTML = tuile('Ration du jour', R.pctRetenu || '—', 'calculé ' + (R.pctCalcule || '—'))
    + tuile('Rumination VL', (R.rumination || '—') + ' min', 'repère 560-580')
    + tuile('Lait 50-200 j', (R.lait50200 || '—') + ' kg', 'par VL')
    + tuile('Concentré robot', (R.concentreRobot || '—') + ' kg', 'par VL')
    + tuile('Distribution', R.distribAujourdhui || '—', 'auge vide vers ' + (R.augeVide || '—'))
    + tuile('Bouses', R.bouses || '—', 'question de 6 h');
  const P = J.refus && J.refus.porcherie, alertes = (J.alertes || []).slice();
  if (P !== undefined && P !== null && P !== '' && Number(P) < 72) alertes.unshift({niveau: 'b', texte: `Porcherie : la ration ne tient plus que ${P} h (sous 3 jours).`});
  const al = alertes.map(a => `<div class="alert ${esc(a.niveau || 'w')}">${esc(a.texte)}</div>`).join('');
  $('#alertes').innerHTML = al || '<div class="alert o">Rien à signaler.</div>';
  $('#sources').textContent = 'Source : base Arvorik (mélangeuse), ' + (J.maj || '');
}
const LOTS = [['VL', ''], ['Maguelo', 'taries'], ['Prépavélage', 'box 2 + box 3 + box vêlage'], ['Génisses Bréhand', 'hangar'], ['Génisses Plémy', '']];
function rendreRefus() {
  const fait = J.refus || {lots: {}};
  $('#refusLots').innerHTML = LOTS.map(([n, s2]) => `<label class="lot"><span><b>${esc(n)}</b><small>${esc(s2)}</small></span><input inputmode="decimal" placeholder="kg" data-lot="${esc(n)}" value="${esc(fait.lots[n] ?? '')}"></label>`).join('');
  if (fait.porcherie !== undefined && $('#porcherie').value === '') $('#porcherie').value = fait.porcherie;
  if (J.refus) $('#rmsg').innerHTML = `<div class="alert o">Refus du jour enregistrés par ${esc(J.refus.par)} à ${esc(J.refus.a)}. Tu peux corriger et renvoyer.</div>`;
}
$('#bRefus').addEventListener('click', async () => {
  const lots = {}; let err = '';
  $$('#refusLots input').forEach(i => { const v = i.value.trim(); if (v === '') return; const n = num(v); if (n === null || n < 0 || n > 5000) err = 'Refus ' + i.dataset.lot + ' : un nombre de kg entre 0 et 5000.'; else lots[i.dataset.lot] = n; });
  const ph = $('#porcherie').value.trim(), p = ph === '' ? '' : num(ph);
  if (ph !== '' && (p === null || p < 0 || p > 500)) err = 'Porcherie : un nombre d\'heures.';
  if (!err && !Object.keys(lots).length && p === '') err = 'Encode au moins un refus.';
  if (err) { $('#rmsg').innerHTML = `<div class="alert b">${esc(err)}</div>`; return; }
  const r = await envoyer('refus', {lots, porcherie: p}, '#rmsg');
  if (r) $('#rmsg').innerHTML = `<div class="alert o">Refus enregistrés à ${heure()}. Merci.</div>`;
});
function rendreSante() {
  const S = J.sante;
  if (!S || S.erreur) { $('#santeListe').innerHTML = `<div class="alert w">${esc((S && S.erreur) || 'Liste santé pas encore disponible.')}</div>`; return; }
  const g = S.genere ? new Date(S.genere) : null;
  $('#santeSource').textContent = 'Liste du passage santé' + (g ? ' du ' + g.toLocaleDateString('fr-FR') + ' à ' + g.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : '') + ' (Lely Horizon). Lecture seule.';
  $('#santeLait').innerHTML = (S.laitSepare || []).length ? `<div class="card"><h3>Lait séparé (vaches de la liste)</h3>${S.laitSepare.map(l => `<div class="kv"><span>${esc(l.numero)}</span><b>jusqu'au ${esc(new Date(l.jusquau).toLocaleDateString('fr-FR'))}</b></div>`).join('')}<p class="mut">Ce lait ne part ni au tank ni aux veaux.</p></div>` : '';
  $('#santeListe').innerHTML = (S.vaches || []).map(v => `<div class="vache"><div class="h"><span class="n">${esc(v.numero)}</span><span class="badge ${v.niveau >= 40 ? 'b' : v.niveau >= 15 ? 'w' : ''}">attention ${esc(v.niveau)}${v.changement ? ' · ' + esc(v.changement.toLowerCase()) : ''}</span></div>
    <div class="mut" style="font-size:13px">${esc([v.nom, v.lactation ? v.lactation + 'e lactation' : '', v.jours !== undefined ? v.jours + ' j' : '', v.robot ? 'robot ' + v.robot : ''].filter(Boolean).join(' · '))}</div>
    <ul>${(v.pourquoi || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('') || '<div class="alert o">Aucune vache sur la liste.</div>';
  $('#santeRappels').innerHTML = (S.rappels || []).length ? `<h3>Rappels des robots</h3>${S.rappels.map(r => `<div>${esc(r)}</div>`).join('')}` : '';
  $('#santeRappels').classList.toggle('hide', !(S.rappels || []).length);
}
function rendrePlus() {
  const u = J.utilisateur || {};
  $('#infoAppli').innerHTML = `<span>Connecté</span><b>${esc(u.prenom || '')}</b><span>Version</span><b>${esc(CFG.version || '')} · API ${esc(J.version || '')}</b><span>Données</span><b>${DEMO ? 'démo' : 'base de construction (copie)'}</b>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-vers]'); if (b) { e.preventDefault(); show(b.dataset.vers); } });
document.addEventListener('change', async e => {
  const c = e.target.closest('input[data-t]'); if (!c || !c.checked) return;
  c.disabled = true; await envoyer('tache', {id: c.dataset.t}, '#taches');
});
function melangeuse() { return (J.pesee && J.pesee.melangeuses[0]) || {lignes: [], temps: {}}; }
function rendrePesee() {
  const m = melangeuse(); let cum = 0, next = -1, html = '';
  m.lignes.forEach((l, i) => {
    const fait = l.peseNet !== null && l.peseNet !== undefined;
    if (!fait && next < 0) next = i;
    cum += fait ? l.peseNet : l.cibleNet;
    const ec = fait && l.prevu ? (l.peseNet - l.prevu) / l.prevu * 100 : null;
    const manque = m.temps.distribution && !fait && l.cibleNet > 0;
    html += `<div class="row${i === next ? ' cur' : ''}${manque ? ' miss' : ''}"><div><div class="n">${esc(l.aliment)}</div>
      <div class="t">cible ${fr(l.cibleNet)} kg net · total ${fr(cum)} kg${l.heure ? ' · ' + esc(l.heure) : ''}</div>
      ${ec !== null ? `<div class="ec${Math.abs(ec) > 20 ? ' hi' : ''}">écart ${ec > 0 ? '+' : ''}${fr(ec, 1)} %${Math.abs(ec) > 20 ? ' : plus de 20 %' : ''}</div>` : ''}</div>
      <input inputmode="numeric" aria-label="Net pesé ${esc(l.aliment)}" data-l="${l.ligne}" placeholder="net" value="${fait ? l.peseNet : ''}"></div>`;
  });
  $('#rows').innerHTML = html || '<p class="mut">Pas de pesée préparée.</p>';
  const charge = m.lignes.reduce((s, l) => s + (l.peseNet || 0), 0);
  $('#tot').textContent = fr(charge) + ' kg'; $('#totPrevu').textContent = 'sur ' + fr(m.total || 0) + ' kg';
  if (next >= 0) { let c = 0; m.lignes.slice(0, next + 1).forEach(l => c += (l.peseNet ?? l.cibleNet)); $('#curName').textContent = 'Prochain : ' + m.lignes[next].aliment; $('#curTarget').textContent = fr(c) + ' kg'; }
  else { $('#curName').textContent = 'Tout est pesé'; $('#curTarget').textContent = fr(charge) + ' kg'; }
  $$('#rows input').forEach(inp => inp.addEventListener('change', e => peser(+e.target.dataset.l, e.target.value)));
  const t = m.temps || {};
  $('#chrono').innerHTML = `<span>Dernier ingrédient</span><b>${t.dernier === true ? 'noté' : esc(t.dernier || '—')}</b><span>Distribution</span><b>${t.distribution === true ? 'noté' : esc(t.distribution || '—')}</b><span>Distribution finie</span><b>${t.fin === true ? 'noté' : esc(t.fin || '—')}</b>${t.duree ? `<span>Durée</span><b>${esc(t.duree)}</b>` : ''}`;
}
async function envoyer(action, d, zone) {
  try { $('.app').classList.add('spin'); J = await api(action, d); bandeau(); return J; }
  catch (e) {
    if (!navigator.onLine || e instanceof TypeError) { const f = file.lire(); f.push({action, d}); file.ecrire(f); bandeau(); }
    else { (zone ? $(zone) : $('#bandeau')).innerHTML = `<div class="alert b">${esc(e.message)}</div>`; }
    return null;
  } finally { $('.app').classList.remove('spin'); rendre(); }
}
async function peser(ligne, v) {
  const net = num(v); if (net === null || net < 0) { $('#pmsg').innerHTML = '<div class="alert b">Encode un poids en kg (ou 0).</div>'; return; }
  $('#pmsg').innerHTML = ''; await envoyer('pesee', {ligne, net}, '#pmsg');
}
async function temps(quoi, forcer) {
  const r = await envoyer('temps', {quoi, melangeuse: 0, forcer: !!forcer}, '#pmsg');
  if (r && r.bloque) {
    $('#pmsg').innerHTML = `<div class="alert b">Pas de pesée pour : ${esc(r.manquantes.join(', '))}. Encode le poids, ou 0 s'il n'a pas été chargé, sinon le % de demain sera faux.
      <div class="btns"><button class="btn bad" id="bForce">Distribuer quand même</button></div></div>`;
    $('#bForce').addEventListener('click', () => temps('distribution', true));
    $$('#rows .row').forEach(rw => { const inp = rw.querySelector('input'); if (inp && inp.value === '') rw.classList.add('miss'); });
  } else if (r) $('#pmsg').innerHTML = '';
}
$('#bLast').addEventListener('click', () => temps('dernier'));
$('#bDist').addEventListener('click', () => temps('distribution'));
$('#bEnd').addEventListener('click', () => temps('fin'));

$$('.chips').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; etat[g.dataset.g] = b.dataset.v; g.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b)); }));
$('#bSend').addEventListener('click', async () => {
  if (!etat.bouses) { $('#qmsg').innerHTML = '<div class="alert b">Choisis d\'abord l\'état des bouses.</div>'; return; }
  const r = await envoyer('question6h', {bouses: etat.bouses, auge: $('#auge').value, restes: etat.restes, refus: etat.refus, remarque: $('#rq').value}, '#qmsg');
  if (r) $('#qmsg').innerHTML = `<div class="alert o">Envoyé à ${heure()}. Merci.</div>`;
});

/* ---------- proposition : règles validées par Kevin ---------- */
function regle(R) {
  const b = R.bouses, rum = num(R.rumination);
  if (!b) return {t: 'i', h: 'En attente de la question de 6 h', p: 'Pas encore de réponse sur les bouses.'};
  if (rum === null) return {t: 'i', h: 'Rumination manquante', p: 'Pas de rumination lue : pas de proposition.'};
  if (b === 'liquides' && rum < 560) return {t: 'w', h: 'Ajouter de la fibre', p: `Bouses liquides et rumination ${rum} min (sous 560) : ajouter de la paille ou du foin, de 100 g à 2 kg/VL.`};
  if (b === 'liquides') return {t: 'w', h: 'Cas non tranché : je ne décide pas', p: `Bouses liquides avec une rumination correcte (${rum} min). Pas de règle validée.`};
  if (b === 'dures' && rum >= 560 && rum <= 580) return {t: 'w', h: 'Cas non tranché : je ne décide pas', p: `Bouses dures et rumination entre 560 et 580 (${rum} min). Pas de règle validée.`};
  if (rum > 580) return {t: 'i', h: 'Retirer de la fibre ?', p: `Rumination ${rum} min : retirer au moins 200 g de fibre si l'ingéré est sous 26,5 kg MS/VL.`};
  return {t: 'o', h: 'Pas de changement proposé', p: `Bouses ${b}, rumination ${rum} min : aucune règle ne demande de changer la ration.`};
}
function rendreValidation(R) {
  const r = regle(R);
  $('#vinfo').innerHTML = `<span>Heure limite</span><b>8 h 00</b><span>Sans validation</span><b>ration de la veille</b><span>% du jour</span><b>${esc(R.pctRetenu || '—')} (calc. ${esc(R.pctCalcule || '—')})</b>`;
  $('#prop').innerHTML = `<h3>Proposition du jour</h3><div class="alert ${r.t}"><b>${esc(r.h)}</b><br>${esc(r.p)}</div><div class="kv"><span>Rumination</span><b>${esc(R.rumination || '—')} min</b><span>Bouses</span><b>${esc(R.bouses || '—')}</b><span>Urée du tank</span><b>pas encore lue</b></div>`;
  $('#ration').innerHTML = (J.ration || []).map(a => `<tr><td>${esc(a.aliment)}</td><td class="num">${fr(a.kgMS, 2)}</td><td class="num">${fr(a.kgBrut, 2)}</td></tr>`).join('');
}
$$('#vbtns .btn').forEach(b => b.addEventListener('click', async () => {
  const R = (J && J.reglage) || {}, r = regle(R);
  const ok = await envoyer('validation', {decision: b.dataset.a, proposition: r.h + ' – ' + r.p, commentaire: $('#vcom').value}, '#vmsg');
  if (ok) $('#vmsg').innerHTML = `<div class="alert ${b.dataset.a === 'Validée' ? 'o' : b.dataset.a === 'Refusée' ? 'b' : 'i'}">Ration ${esc(b.dataset.a.toLowerCase())} à ${heure()}.</div>`;
}));

/* ---------- démarrage ---------- */
function ecranCle(msg) {
  $$('.view').forEach(s => s.classList.toggle('hide', s.id !== 'v-cle')); $('#sousTitre').textContent = ''; document.querySelector('nav').classList.add('hide');
  if (msg) $('#cleMsg').innerHTML = `<div class="alert b">${esc(msg)}</div>`;
}
/* lien collé à la main (iPhone : l'appli installée ne garde pas toujours le lien ouvert dans Safari) */
$('#cleOk').addEventListener('click', () => {
  const v = $('#cleIn').value.trim(), m = v.match(/[?&]cle=([A-Za-z0-9]+)/) || v.match(/^([A-Za-z0-9]{12,40})$/);
  if (!m) { $('#cleMsg').innerHTML = '<div class="alert b">Ce n\'est pas un lien personnel Arvorik. Copie tout le lien reçu de Kevin.</div>'; return; }
  store.set('arvorik_cle', m[1]); location.replace(location.pathname);
});
async function demarrer() {
  bandeau();
  if (!CLE) { ecranCle(); return; }
  try { J = await api('jour'); }
  catch (e) {
    if (/Lien personnel/.test(e.message)) { try { localStorage.removeItem('arvorik_cle'); } catch (x) {} ecranCle(e.message); return; }
    bandeau(e.message); if (!J) return;
  }
  if (!(J.utilisateur || {}).melangeuse) derniereAlim = 'refus';
  const h = location.hash.slice(1);
  show(VUES.includes(h) ? h : 'accueil');
  viderFile();
}
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VUES.includes(h) && h !== vue) show(h); });
document.addEventListener('visibilitychange', async () => { if (!document.hidden && CLE) { try { J = await api('jour'); rendre(); } catch (e) {} } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
demarrer();
}
