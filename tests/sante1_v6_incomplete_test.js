/* SD-2 : une carte incomplète ne donne ni dose, ni rythme, ni délai au salarié : le paquet servi par le serveur n'en porte aucun.
   Cas du contrôle qualité : geste incomplet + réservé + en veine, texte brut avec dose, rythme et délais. L'écran : tests/sante1_v6_playwright.py incomplete.
   Les phrases chiffrées viennent d'autres lignes du paquet de démonstration.   node tests/sante1_v6_incomplete_test.js */
'use strict';
const {suite, paquet, ligne, serveur, copie} = require('./sante1_v6_outils');
const T = suite('sante1_v6_incomplete_test'), ok = T.ok;
const PHRASE = /^Carte incomplète : pas de dose( pour [^.]+)?\. Appelle Xavier ou le vétérinaire\.$/;
const temoins = p => {
  const s = ligne(p, 'X-01#2');
  Object.values(p.cartes).forEach(c => {
    c.texte = {dose_et_consigne: 'TEMOIN ' + s.exemple.dose, rythme_duree: 'TEMOIN ' + s.rythme_texte, delai_lait: 'TEMOIN ' + s.delai.lait.texte, delai_viande: 'TEMOIN ' + s.delai.viande.texte, interdits: 'GARDE : jamais ; TEMOIN ' + s.exemple.dose};
    c.consignes = ['GARDE', 'TEMOIN ' + s.exemple.dose];
  });
  return s;
};
const incomplet = (l, s) => { l.a_completer = true; l.texte_source = l.dose_texte = l.rythme_texte = 'TEMOIN ' + s.exemple.dose; l.delai.lait.texte = l.delai.viande.texte = 'TEMOIN ' + s.delai.lait.texte; };
const cas = {
  'carte entièrement incomplète': ['X-03', p => incomplet(ligne(p, 'X-03#1'), temoins(p))],
  'une ligne incomplète parmi des complètes': ['X-01', p => incomplet(ligne(p, 'X-01#1'), temoins(p))],
  'geste incomplet + réservé': ['X-02', p => incomplet(ligne(p, 'X-02#1'), temoins(p))],
  'geste incomplet + réservé + en veine': ['X-05', p => { const s = temoins(p), l = ligne(p, 'X-05#4'); incomplet(l, s); l.qui = ['veterinaire']; l.voie = 'IV'; l.voies = ['IV']; delete l.voies_salarie; }],
  'geste incomplet, et un AUTRE geste réservé': ['X-02', p => { incomplet(ligne(p, 'X-02#2'), temoins(p)); }],
  'ligne pas vérifiée': ['X-05', p => { const s = temoins(p), l = ligne(p, 'X-05#3'); l.texte_source = l.rythme_texte = 'TEMOIN ' + s.exemple.dose; }]
};
Object.keys(cas).forEach(nom => {
  const p = paquet(cas[nom][1]), code = cas[nom][0], avant = JSON.stringify(p), s = serveur(p), r = s.lire('M', 'sante.v6_paquet'), c = r.paquet.cartes[code];
  ok(!/TEMOIN/.test(JSON.stringify(c)), `${nom} : ni dose, ni rythme, ni délai dans le paquet du salarié`);
  ok(['dose_et_consigne', 'rythme_duree', 'delai_lait', 'delai_viande'].every(k => PHRASE.test(c.texte[k])), `${nom} : la phrase « Carte incomplète » à la place (${c.texte.dose_et_consigne})`);
  /* 26/12 (B3 du 2e contrôle) : plus aucune consigne libre ; l'interdiction reste seulement s'il y a encore une ligne complète à faire */
  const reste = p.cartes[code].lignes.some(l => !l.a_completer && l.verifie_pdf === true);
  ok(!c.consignes.length && (reste ? c.texte.interdits === 'GARDE : jamais' : c.texte.interdits === '') && c.phrases_retirees === true, `${nom} : aucune consigne libre, ${reste ? 'l\'interdiction reste' : 'aucun interdit'} (${c.texte.interdits})`);
  const complets = p.cartes[code].lignes.filter(l => !l.a_completer && l.verifie_pdf === true && (l.qui || []).includes('salarie_forme'));
  ok(complets.every(l => { const x = c.lignes.find(y => y.id === l.id); return (x.dose_fixe || 0) === (l.dose_fixe || 0) && (x.ml_par_kg || 0) === (l.ml_par_kg || 0); }), `${nom} : les ${complets.length} ligne(s) complète(s) du salarié gardent leur dose`);
  ok(JSON.stringify(p) === avant && /TEMOIN/.test(JSON.stringify(s.lire('K', 'sante.v6_paquet').paquet.cartes[code].texte)), `${nom} : rien n'est supprimé dans le paquet ; Kevin le reçoit entier`);
  /* vieux paquet sans filtre dans le téléphone : la prescription d'un salarié n'a pas de chiffre non plus */
  const fi = s.fiche('M', '9901', code, {paquet: copie(p)}), inc = fi.prescription.lignes.filter(l => { const x = ligne(p, l.ligne); return x.a_completer || x.verifie_pdf !== true; });
  ok(inc.length && inc.every(l => (l.etat === 'a_completer' || l.etat === 'hors_condition') && l.dose_ml === null && l.quantite === null && !/TEMOIN/.test(l.dose_texte)), `${nom} (sans filtre) : ligne « à compléter », sans dose`);
});
const p0 = paquet(temoins), c0 = serveur(p0).lire('M', 'sante.v6_paquet').paquet.cartes['X-01'];
ok(/TEMOIN/.test(c0.texte.dose_et_consigne) && /TEMOIN/.test(c0.texte.rythme_duree), 'carte complète : son texte reste entier');
T.fin();
