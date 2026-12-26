/* 3e passe santé 1 (2e contrôle qualité : B1, B2, B3, A1). Un salarié ne reçoit ni dose, ni rythme, ni délai, ni condition d'une carte dont le
   STATUT dit « à compléter », même si aucune ligne n'est marquée ; la veine est reconnue sous toutes ses écritures ; une voie inconnue
   n'est jamais ouverte. Nombres et phrases inventés, aucun produit.   node tests/sante1_v6_b1b2_test.js */
'use strict';
const {suite, paquet, ligne, serveur, copie} = require('./sante1_v6_outils');
const T = suite('sante1_v6_b1b2_test'), ok = T.ok, SECRET = /TEMOIN|7777/, dit = o => SECRET.test(JSON.stringify(o));
const S6 = serveur(paquet()).S6, C = S6.C;

/* ---------- B1 : statut seul ---------- */
const piege = (x, statut) => {
  const c = x.cartes['X-01']; c.statut = statut; c.manque = 'TEMOIN'; c.consignes = ['TEMOIN au lever']; c.controles = [{j: 2, texte: 'TEMOIN'}];
  c.texte = {dose_et_consigne: 'TEMOIN', rythme_duree: 'TEMOIN', delai_lait: 'TEMOIN', delai_viande: 'TEMOIN', interdits: 'TEMOIN interdit'};
  c.lignes.forEach(l => { l.mode = 'fixe'; l.dose_fixe = 7777; l.ml_par_kg = null; l.exemple = null; l.texte_source = l.dose_texte = l.rythme_texte = l.detail = 'TEMOIN'; l.condition = {texte: 'TEMOIN', si: []};
    l.delai = {lait: {h: 7777, type: 'notice', notice_h: 7777, texte: 'TEMOIN', cite: 'TEMOIN'}, viande: {h: 0, type: 'sans_objet', texte: 'TEMOIN'}}; });
};
['a_completer', 'non_verifiee', 'pas vérifiée'].forEach(statut => {
  const p = paquet(x => piege(x, statut)), s = serveur(p), c = s.lire('M', 'sante.v6_paquet').paquet.cartes['X-01'], n = `statut « ${statut} » seul`;
  ok(p.cartes['X-01'].lignes.every(l => !l.a_completer && l.verifie_pdf === true), `${n} : aucune ligne n'est marquée dans ce paquet`);
  ok(!dit(c) && !/sans_objet/.test(JSON.stringify(c)), `${n} : ni dose, ni rythme, ni délai, ni condition, ni « sans objet » dans le paquet du salarié`);
  ok(/^Carte incomplète : pas de dose\. Appelle Xavier/.test(c.texte.dose_et_consigne) && !c.consignes.length && !c.texte.interdits && c.phrases_retirees === true, `${n} : « Carte incomplète », aucune phrase libre, et la carte le dit`);
  /* vieux paquet sans filtre dans le téléphone */
  const f = s.fiche('M', '9901', 'X-01', {paquet: copie(p)});
  ok(!dit(f.prescription) && f.prescription.lignes.every(l => l.etat === 'a_completer' || l.etat === 'hors_condition'), `${n} (sans filtre) : le calcul ne donne rien`);
  const r = s.ecrire('M', 'sante.v6_valider', f);
  ok(!r.ok && !dit(r), `${n} : « Je valide » du salarié refusé, la réponse ne dit rien`);
  const v = s.fiche('M', '9903', 'X-01', {hors_reseau: true, modifier: x => x.lignes.forEach(l => { l.etat = 'ok'; })}), rv = s.ecrire('M', 'sante.v6_valider', v);
  ok(!dit(rv) && (rv.bloquants || []).length > 0, `${n} : vieux téléphone hors réseau : gardé avec un blocage, la réponse ne dit rien`);
  const w = s.ecrire('M', 'sante.v6_valider', s.fiche('M', '9904', 'X-01', {modifier: x => x.lignes.forEach(l => { l.etat = 'ok'; })}));
  ok(!w.ok && !dit(w), `${n} : vieux téléphone en ligne : refusé (${w.erreur || 'ACCEPTÉ'})`);
  const k = s.fiche('K', '9902', 'X-01'), rk = s.ecrire('K', 'sante.v6_valider', k);
  ok(rk.ok && dit(k.prescription), `${n} : Kevin voit tout et valide${rk.ok ? '' : ' : ' + rk.erreur}`);
  const m = s.lire('M', 'sante.v6_en_cours');
  ok(m.a_faire.some(x => x.soin === k.id) && !dit(m) && !dit(s.lire('M', 'sante.v6_animal', {numero: '9902'}).soins), `${n} : « À continuer » et les soins de la vache ne disent rien au salarié`);
  ok(m.a_faire.filter(x => x.soin === k.id).every(x => /^Carte incomplète/.test(x.dose_texte) && !x.rythme_texte && !x.voie && !x.voies.length), `${n} : la consigne d'appel à la place de la dose`);
  ok(dit(s.lire('K', 'sante.v6_en_cours').a_faire), `${n} : Kevin les voit`);
});
const pv = paquet(x => { x.cartes['X-01'].statut = 'a_completer'; x.cartes['X-01'].lignes = []; x.cartes['X-01'].consignes = ['TEMOIN']; });
ok(!dit(S6.paquet.filtrer(pv, 'salarie', {}).cartes['X-01']) && !dit(serveur(pv).fiche('M', '9901', 'X-01', {paquet: copie(pv)}).prescription), 'carte à compléter sans aucune ligne : ses consignes ne sortent pas');
/* règle en attente (QK) : ses effets portent la dose, ils ne partent pas pour une ligne incomplète */
const pq = paquet(x => { piege(x, 'a_completer'); x.reglages = [{id: 'QK-99', cle: 'essai.b1', en_vigueur: 'a', options: [{code: 'a', effets: [{cible: 'ligne', id: 'X-01#1', champs: {dose_fixe: 7777}}, {cible: 'carte', id: 'X-01', champs: {consignes: ['TEMOIN']}}]}]}]; });
const fq = S6.paquet.filtrer(pq, 'salarie', {});
ok(!dit(fq) && !dit(S6.paquet.preparer(fq, {}).cartes['X-01']), 'règle en attente : ni ses effets ni la carte préparée au téléphone ne redonnent la dose');

/* ---------- B3 : carte avec une ligne complète et une incomplète ---------- */
const LIBRES = ['biquotidien', 'BID', 'rien à jeter', 'à la jugulaire', 'au lever', 'troisflacon'];
const pm = paquet(x => { const c = x.cartes['X-01']; ligne(x, 'X-01#1').a_completer = true; c.consignes = LIBRES.slice(); c.texte.interdits = LIBRES.concat(['Interdit chez la bête pleine (troisflacon)', 'Ne pas laisser au soleil : BID']).join(' ; '); });
const cm = S6.paquet.filtrer(pm, 'salarie', {}).cartes['X-01'];
ok(!cm.consignes.length && cm.texte.interdits === 'Interdit chez la bête pleine ; Ne pas laisser au soleil' && cm.phrases_retirees, 'carte mixte : aucune consigne libre ; seules les interdictions restent, sans leur suite (' + cm.texte.interdits + ')');
ok(ligne({cartes: {'X-01': cm}}, 'X-01#2').ml_par_kg === (ligne(pm, 'X-01#2').ml_par_kg || undefined) && !ligne({cartes: {'X-01': cm}}, 'X-01#2').masquee, 'carte mixte : la ligne complète garde sa dose');

/* ---------- B2 : écritures de la veine, voies inconnues ---------- */
const BASE = ['IV', 'I.V.', 'i.v. lente', 'IVL', 'IV lente', 'intraveineuse', 'intra-veineuse', 'jugulaire', 'perfusion', 'I. V.', 'intra veineuse', 'en veine',
  'I–V', 'I·V', 'IVR', 'IV x2', 'intra-V', 'intravasculaire', 'jugul.', 'jug.', 'goutte à goutte', 'cathéter', 'veine caudale'];
const FORMES = [...new Set([].concat(...BASE.map(v => [v, v.toUpperCase(), v.toLowerCase(), ' ' + v + ' ', v.replace(/ /g, '  '), v.replace(/ /g, '\u00a0'), v + '.', v.replace(/e/, 'é'), v.replace(/-/g, '.')])))];
ok(FORMES.every(C.estVeine), `${FORMES.length} écritures de la veine reconnues ${FORMES.filter(x => !C.estVeine(x)).join(' | ')}`);
const CONNUES = ['IM', 'SC', 'intramammaire', 'orale', 'bolus', 'drench', 'locale', 'intra_uterine', 'pansement', 'im', 'I.M.', 'Sous la peau', 'dans le muscle', 'par la bouche', 'intra-utérine'];
ok(CONNUES.every(C.voiePermise) && Object.keys(C.VOIES).every(v => v === 'IV' || C.voiePermise(v)), 'les voies connues restent ouvertes');
const INCONNUES = ['zzz', 'IM/SC', 'comme d\'habitude'];
const poser = (l, champ, v) => { l.condition = {texte: '', si: []}; ['voies', 'voies_salarie', 'voie_texte'].forEach(k => delete l[k]); l.voie = v;
  if (champ === 'voie_texte') { l.voie = 'autre'; l.voie_texte = v; } if (champ === 'voies' || champ === 'voies_salarie') { l.voies = [v, 'IM']; if (champ === 'voies_salarie') l.voies_salarie = [v]; } };
const LIBRE_OK = ['juger', 'vis', 'ivre', 'intra-utérine', 'intramammaire', 'perforation', 'dans le muscle du cou', 'une goutte'];
ok(!LIBRE_OK.some(C.estVeine), `mots ordinaires : pas pris pour la veine ${LIBRE_OK.filter(C.estVeine).join(' | ')}`);
const mauvais = [], accepte = [], notes = [], L = 'X-01#2';
let joues = 0;
FORMES.concat(INCONNUES).forEach((v, i) => ['voie', 'voie_texte', 'voies', 'voies_salarie'].forEach(champ => {
  const p = paquet(x => poser(ligne(x, L), champ, v)), f = S6.paquet.filtrer(p, 'salarie', {}), l = ligne(f, L), reste = champ === 'voies'; joues++;
  if (reste ? l.voie !== 'IM' || (l.voies || []).join() !== 'IM' : l.masquee !== 'reserve' || l.dose_fixe || l.ml_par_kg) mauvais.push('filtre ' + champ + ' ' + v);
  if (i % 7 && !BASE.includes(v) && !INCONNUES.includes(v)) return;           // le serveur entier : toutes les écritures de base, et 1 variante sur 7
  const s = serveur(p), fi = s.fiche('M', '9901', 'X-01', {paquet: copie(p), options: {lignes: [L]}}), lp = fi.prescription.lignes.find(x => x.ligne === L);
  if (reste ? lp.etat !== 'ok' || lp.voie !== 'IM' || lp.voies_permises.join() !== 'IM' : lp.etat !== 'reserve' || lp.dose_ml !== null) mauvais.push('calcul ' + champ + ' ' + v);
  lp.etat = 'ok'; lp.reserve = false; lp.voie_choisie = v;                     // ce qu'un vieux téléphone enverrait
  if (s.ecrire('M', 'sante.v6_valider', fi).ok) accepte.push(champ + ' ' + v);
  const k = s.fiche('K', '9902', 'X-01', {options: {lignes: [L]}}); s.ecrire('K', 'sante.v6_valider', k);
  if (s.noter('M', k.id, L, 1, {voie: v}).ok) notes.push(champ + ' ' + v);
  const a = s.lire('M', 'sante.v6_en_cours').a_faire.find(x => x.soin === k.id);
  if (!a || [].concat(a.voies || []).some(x => x !== 'IM') || !['', 'IV', 'IM'].includes(a.voie) || (!reste && !a.reserve)) mauvais.push('à continuer ' + champ + ' ' + v);
}));
ok(!mauvais.length, `${joues} lignes en veine ou en voie inconnue : 0 proposée au salarié ${mauvais.slice(0, 6).join(' | ')}`);
ok(!accepte.length, `« Je valide » : 0 acceptée par le serveur ${accepte.slice(0, 6).join(' | ')}`);
ok(!notes.length, `« Fait » : 0 notée par le serveur ${notes.slice(0, 6).join(' | ')}`);
const pc = paquet(x => { const l = ligne(x, L); poser(l, 'voie', 'IM'); l.voie_texte = 'dans la jugulaire'; });
ok(ligne(S6.paquet.filtrer(pc, 'salarie', {}), L).masquee === 'reserve', 'le code dit IM, le texte dit la veine : fermée');
const ferme = v => { const p = paquet(x => { const l = ligne(x, L); poser(l, 'voie', 'IM'); l.voie_texte = v; }); return ligne(S6.paquet.filtrer(p, 'salarie', {}), L).masquee === 'reserve'; };
ok(BASE.every(ferme), `code IM et chaque écriture de la veine dans le texte : fermée ${BASE.filter(v => !ferme(v)).join(' | ')}`);

/* ---------- A1 : ligne marquée d'une carte par ailleurs complète ; sa condition dit quand donner le produit ---------- */
const pa = paquet(x => { const l = ligne(x, 'X-01#1'); l.a_completer = true; l.condition = {texte: 'TEMOIN au lever', si: []}; }), sa = serveur(pa);
ok(!dit(sa.lire('M', 'sante.v6_paquet').paquet.cartes['X-01']), 'A1 : la condition d\'une ligne incomplète n\'est pas dans le paquet du salarié');
ok(!dit(sa.fiche('M', '9901', 'X-01', {paquet: copie(pa)}).prescription), 'A1 : ni dans le calcul, même avec un vieux paquet sans filtre');
ok(dit(sa.lire('K', 'sante.v6_paquet').paquet.cartes['X-01']), 'A1 : Kevin la lit toujours');
T.fin();
