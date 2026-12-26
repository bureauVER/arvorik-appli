/* 2e passe après le contrôle qualité de « santé 1 » (F1, F3, F4, F5, F7, R2, « Appelle Xavier »). F2 et l'écran : tests/sante1_v6_playwright.py passe2.
   Phrases et marques inventées, sans produit.   node tests/sante1_v6_passe2_test.js */
'use strict';
const {suite, paquet, ligne, serveur, iso, copie} = require('./sante1_v6_outils');
const T = suite('sante1_v6_passe2_test'), ok = T.ok, H = 3600000, SECRET = /TEMOIN|7777/;
const s0 = serveur(paquet()), S6 = s0.S6;

/* ---------- F1 : phrases libres d'une carte incomplète ---------- */
const MAUVAISES = ['Verser neuf mesures', 'Une cuillerée au repas', 'La moitié du contenu', 'Doubler si besoin', 'Au premier et au troisième passage', 'Refaire le lendemain', 'Matin et soir', 'À renouveler si besoin',
  'Répéter au besoin', 'Pendant la semaine', 'Garder le lait à part', 'Pas d\'abattage avant l\'accord', 'Viande : attendre l\'accord', 'Vider la seringue entière', 'Tout le flacon', 'À J1 puis à J3', 'Encore ½ part',
  'VINGT-QUATRE au total', 'Toutes les traites', 'Une quinzaine', 'Un quart puis un tiers', 'Chaque nuit', 'Dix‑huit au plus', '② puis ③', '3cc', 'x4', 'En veine, lentement', 'En IV lente'];
const BONNES = ['Isoler la bête', 'Appeler Kevin ou Xavier', 'Vérifier la litière', 'Interdit chez la bête pleine', 'Ne pas laisser au soleil', 'Jamais en veine'];
const servies = ph => { const p = paquet(x => { const c = x.cartes['X-03']; c.consignes = [ph + '.']; c.texte.interdits = 'GARDE ; ' + ph; }), c = S6.paquet.filtrer(p, 'salarie', {}).cartes['X-03']; return (c.consignes || []).concat((c.texte || {}).interdits).filter(x => x.includes(ph)).length; };
const passent = MAUVAISES.filter(servies);
ok(!passent.length, `F1 : ${MAUVAISES.length} phrases avec un nombre, une unité, un rythme ou un délai, ${passent.length} servies${passent.length ? ' : ' + passent.join(' | ') : ''}`);
/* 26/12 (B3 du 2e contrôle) : carte entièrement incomplète, aucune phrase libre au salarié, même sans chiffre ; la règle de tri vaut encore pour Kevin et Xavier */
ok(BONNES.every(x => servies(x) === 0), 'F1 : carte entièrement incomplète : aucune phrase libre servie au salarié');
ok(BONNES.every(x => S6.paquet.sansChiffres(x) === x), 'F1 : le tri garde les phrases sans rien de cela (écran de Kevin et Xavier)');
const pi = paquet(x => { x.cartes['X-03'].texte.interdits = 'Interdit chez la bête pleine (TEMOIN après 7777 jours) ; TEMOIN deux'; x.cartes['X-03'].consignes = ['Isoler', 'TEMOIN deux']; }), ci = S6.paquet.filtrer(pi, 'salarie', {}).cartes['X-03'];
ok(ci.texte.interdits === '' && !ci.consignes.length && ci.phrases_retirees === true, 'F1 : carte entièrement incomplète : ni interdit ni consigne, et la carte dit que des phrases sont retirées');
const pi2 = paquet(x => { ligne(x, 'X-01#1').a_completer = true; x.cartes['X-01'].texte.interdits = 'Interdit chez la bête pleine (TEMOIN après 7777 jours) ; TEMOIN deux'; });
ok(S6.paquet.filtrer(pi2, 'salarie', {}).cartes['X-01'].texte.interdits === 'Interdit chez la bête pleine', 'F1 : avec une ligne complète à faire, l\'interdit reste sans sa partie chiffrée');
ok(/TEMOIN/.test(S6.paquet.filtrer(pi, 'direction', {}).cartes['X-03'].texte.interdits), 'F1 : le paquet de Kevin et Xavier reste entier');

/* ---------- F7 : citation et détail d'une ligne ; nom, condition, « qui », ordonnance gardés ---------- */
const pc = paquet(x => { const c = x.cartes['X-05'], l = ligne(x, 'X-05#4'); l.a_completer = true; c.nom = 'Nom 2'; c.manque = 'TEMOIN 7777'; c.ordonnance.texte = 'Ordonnance 2'; l.condition.texte = 'grade 2'; l.qui_texte = 'Kevin 2';
  c.lignes.forEach(y => { y.detail = 'TEMOIN deux'; y.delai.lait.cite = y.delai.viande.cite = 'TEMOIN 7777 jours'; }); l.delai.viande.type = 'sans_objet'; l.delai.viande.texte = 'TEMOIN dix'; });
const cc = S6.paquet.filtrer(pc, 'salarie', {}).cartes['X-05'], lc = cc.lignes.find(l => l.id === 'X-05#4');
ok(!SECRET.test(JSON.stringify(cc)), 'F7 : ni citation, ni détail, ni « ce qui manque » chiffrés dans le paquet du salarié');
ok(cc.nom === 'Nom 2' && cc.ordonnance.texte === 'Ordonnance 2' && lc.condition.texte === '' && Array.isArray(lc.condition.si) && lc.qui_texte === 'Kevin 2', 'F7 : nom, ordonnance et « qui » restent ; la condition écrite n\'est plus servie (A1 du 2e contrôle)');

/* ---------- « Appelle Xavier » pas montré à Xavier ---------- */
const c3 = paquet().cartes['X-03'];
ok(S6.paquet.incomplete(c3, true) === 'Carte incomplète : pas de dose. Appelle le vétérinaire.' && S6.paquet.incomplete(c3, false) === 'Carte incomplète : pas de dose. Appelle Xavier ou le vétérinaire.', 'Kevin et Xavier : « Appelle le vétérinaire. » ; salarié : « Appelle Xavier ou le vétérinaire. »');

/* ---------- F3 et F4 : réponse de « Je valide », « À continuer aujourd'hui » ---------- */
const marquer = (l, sorte) => { l[sorte === 'à compléter' ? 'a_completer' : 'verifie_pdf'] = sorte === 'à compléter'; if (sorte === 'réservée') { l.verifie_pdf = true; l.qui = ['direction']; l.qui_texte = 'Kevin ou Xavier'; }
  l.mode = 'fixe'; l.dose_fixe = 7777; l.ml_par_kg = null; l.exemple = null; l.texte_source = l.dose_texte = l.rythme_texte = 'TEMOIN 7777';
  ['lait', 'viande'].forEach(k => { l.delai[k] = {h: 7777, type: 'notice', notice_h: 7777, minimum_h: null, ordonnance_h: null, texte: 'TEMOIN 7777 jours', cite: 'TEMOIN 7777'}; }); };
['à compléter', 'pas vérifiée', 'réservée'].forEach(sorte => {
  const p = paquet(x => { marquer(ligne(x, 'X-01#1'), sorte); const c = x.cartes['X-01']; Object.keys(c.texte).forEach(k => { c.texte[k] = ''; }); c.consignes = []; ligne(x, 'X-01#2').condition = {texte: '', si: []}; });
  const s = serveur(p), f = s.fiche('M', '9901', 'X-01', {options: {lignes: ['X-01#2']}}), r = s.ecrire('M', 'sante.v6_valider', f);
  ok(r.ok && !SECRET.test(JSON.stringify(r)), `F3, ligne ${sorte} : la réponse de « Je valide » du salarié n'en dit rien${r.ok ? '' : ' : ' + r.erreur}`);
  ok(!SECRET.test(JSON.stringify(s.ecrire('M', 'sante.v6_valider', f))), `F3, ligne ${sorte} : ni la même validation renvoyée`);
  const p1 = r.prescription_serveur && r.prescription_serveur.lignes.find(l => l.ligne === 'X-01#2');
  ok(p1 && p1.dose_ml !== null && r.fin.lait && r.fin.lait.prevue, `F3, ligne ${sorte} : la ligne complète garde sa dose, la fin du lait garde sa date`);
  /* refus : les écarts partent avec l'erreur */
  const fr = s.fiche('M', '9903', 'X-01', {modifier: x => { x.lignes.forEach(l => { l.etat = 'ok'; l.voie_choisie = 'IV'; }); }}), rr = s.ecrire('M', 'sante.v6_valider', fr);
  ok(!rr.ok && !SECRET.test(JSON.stringify(rr)), `F3, ligne ${sorte} : ni un refus`);
  const k = s.fiche('K', '9902', 'X-01'), rk = s.ecrire('K', 'sante.v6_valider', k), it = cle => s.lire(cle, 'sante.v6_en_cours');
  ok(rk.ok, `F4, ligne ${sorte} : Kevin la valide${rk.ok ? '' : ' : ' + rk.erreur}`);
  if (sorte === 'pas vérifiée') {
    const m = it('M'), x = m.a_faire.find(y => y.soin === k.id && y.ligne === 'X-01#1');
    ok(x && !SECRET.test(JSON.stringify(m)), 'F4 : « À continuer » du salarié sans dose, sans rythme');
    ok(x && x.dose_texte === 'Carte incomplète : pas de dose. Appelle Xavier ou le vétérinaire.' && x.nb === null && x.quantite === null, 'F4 : la consigne d\'appel à la place');
    ok(/TEMOIN/.test(JSON.stringify(it('K').a_faire)), 'F4 : Kevin la voit comme avant');
    ok(m.lait_jete.some(y => y.soin === k.id && y.fin), 'F4 : le lait à jeter garde sa date (sécurité)');
    const a = s.noter('M', k.id, 'X-01#1', 1);
    ok(!SECRET.test(JSON.stringify(a)) && !SECRET.test(JSON.stringify(s.lire('M', 'sante.v6_animal', {numero: '9902'}).soins)), 'F4 : ni la réponse de « Fait », ni la liste des soins de la vache');
  }
});

/* ---------- F5 : version servie ---------- */
const s5 = serveur(pi), v1 = s5.lire('M', 'sante.v6_paquet').paquet_version, F0 = S6.paquet.FILTRE;
ok(F0 >= 2 && v1.includes('#f' + F0), 'F5 : le numéro du filtre est dans la version servie (' + v1 + ')');
s5.S6.paquet.FILTRE = (F0 || 0) + 1;   // une prochaine version du filtre, cache du serveur encore chaud
const avant5 = s5.S6.paquet.filtrer; s5.S6.paquet.filtrer = (p, r, g) => { const x = avant5(p, r, g); x.neuf = 1; return x; };
const r5 = s5.lire('M', 'sante.v6_paquet', {version: v1});
ok(!r5.inchange && r5.paquet && r5.paquet.neuf === 1, 'F5 : filtre changé : le téléphone reçoit le paquet refait, le cache du serveur ne ressert pas l\'ancien');
ok(s5.lire('M', 'sante.v6_paquet', {version: r5.paquet_version}).inchange === true, 'F5 : ensuite, « inchangé »');

/* ---------- R2 : prise oubliée puis rattrapée ---------- */
const p2 = paquet(x => { x.cartes['X-01'].lignes.forEach(l => { l.condition = {texte: '', si: []}; }); const l = ligne(x, 'X-01#1'); l.intervalle_h /= 2; }), pas = ligne(p2, 'X-01#1').intervalle_h * H, s2 = serveur(p2), t0 = Date.now() - 2 * pas;
const enLigne = {_cree: Date.now(), _envoi: Date.now()}, f2 = s2.fiche('M', '9901', 'X-01', {quand: new Date(t0)});
s2.ecrire('M', 'sante.v6_valider', f2); s2.noter('M', f2.id, 'X-01#1', 1, Object.assign({fait_le: iso(new Date(t0))}, enLigne));
s2.noter('M', f2.id, 'X-01#1', 2, Object.assign({fait_le: iso(new Date(Date.now() - 3 * 60000))}, enLigne));
const r2 = s2.noter('M', f2.id, 'X-01#1', 3);
ok(r2.ok, 'R2 : prise oubliée notée en retard, la suivante, due, est notée 3 minutes après' + (r2.ok ? '' : ' : ' + r2.erreur));
const f3 = s2.fiche('M', '9902', 'X-01', {quand: new Date(t0)});
s2.ecrire('M', 'sante.v6_valider', f3); s2.noter('M', f3.id, 'X-01#1', 1, Object.assign({fait_le: iso(new Date(t0))}, enLigne)); s2.noter('M', f3.id, 'X-01#1', 2);
const r3 = s2.noter('M', f3.id, 'X-01#1', 3);
ok(!r3.ok && /Trop tôt : la prise d'avant vient d'être notée/.test(r3.erreur), 'R2 : le double toucher reste refusé (' + (r3.erreur || 'NOTÉ') + ')');
T.fin();
