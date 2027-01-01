/* F6 et F1 : sante.base ne donne plus à personne ni dose, ni rythme, ni délai, ni produit de l'ancienne base ; toute phrase libre chiffrée est retirée.
   VRAI Sante.gs, base de démo PIÉGÉE (« 999 », produits et phrases INVENTÉS). node tests/sante1_veaux_f6_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const t = require('./sante1_veaux_gs_banc').compteur();
global.self = global.window = global;
require('../modules/sante.js');
const M = ARVORIK.modules.sante, T = M._moteur, copie = o => JSON.parse(JSON.stringify(o));

/* ---------- la base piégée : 999 dans chaque champ libre, dont un champ inconnu ---------- */
const b = copie(M.demo['sante.base']().base), L = ['Piège : 999 mL', 'Piège : le lait à part 999 jours', 'prendre Essailine trois fois', 'GARDE sans chiffre'];
b.signes.forEach(s => { s.a_savoir = L; s.note = L[0]; s.inconnu = L[0]; s.chemins.forEach(c => { c.consigne = (c.consigne || []).concat(L); c.appel = L[0]; c.detail = L[1];
  c.soins = Object.keys(b.soins_simples); (c.variantes || []).forEach(v => { v.titre = L[0]; v.consigne = L; }); if (c.traitement) c.traitement.texte += ' 999 mL'; });
  s.questions.forEach(q => { q.aide = 'Donner 999 mL'; }); });
Object.values(b.questions_communes).forEach(q => { q.aide = 'Donner 999 mL'; });
Object.values(b.soins_simples).forEach(x => { x.texte = L[0]; if (x.produit) { x.produit = 'Essailine 999'; x.dose = '999 mL'; } });
Object.values(b.pharmacie).forEach((x, i) => { x.nom = i ? 'Essai' + 'bcdefghij'[i % 9] + 'ol 999' : 'Essailine 999'; x.delai_lait = x.delai_viande = '999 jours'; });
b.protocoles_valides.concat(b.protocoles_pr).forEach(p => { p.consignes = p.interdits = L; p.avertissement = L[0]; p.source = L[0]; p.sections = [{titre: L[0], lignes: L}];
  (p.etapes || []).forEach(e => { e.consignes = e.avant = L; e.options.forEach(o => { o.dose = '999 mL'; o.rythme = '999 fois'; o.note = L[1]; }); }); });
b.stock_ferme = [{nom: 'Essaistock', dose: '999 mL'}]; b.reglages.divers = {note: 'dose 999 mL'}; b.niveaux.orange.texte = L[0];

/* ---------- le vrai serveur ---------- */
const ctx = {console, JSON, Date, Math, Number, String, Object, Array, RegExp, isNaN, isFinite,
  PropertiesService: {getScriptProperties: () => ({getProperty: k => k === 'SANTE_BASE_FICHIER' ? 'BASE' : k === 'SANTE_PK_DOSSIER' ? 'D' : ''})},
  CacheService: {getScriptCache: () => ({get: () => JSON.stringify({lignes: [{produit_retenu: 'Essailine'}]}), put() {}})},
  DriveApp: {getFileById: () => ({getLastUpdated: () => new Date(1000), getBlob: () => ({getDataAsString: () => JSON.stringify(b)})})}, reglageApi_: (k, d) => d};
vm.createContext(ctx); vm.runInContext(lire('apps-script/Sante.gs'), ctx);
const appel = (a, u, p) => { try { return copie(ctx['mod_sante_' + a + '_'](u, p || {})); } catch (e) { return {erreur: e.message, base: {}}; } };
const CONSIGNE = 'Pour le traitement : passe par Diagnostic (cartes validées) ou appelle Xavier.';
const FUITE = /999|essai\w*ol|essailine|essaistock|trois fois|rythme de|dose de/i;
[{prenom: 'Elise', role: 'salarie'}, {prenom: 'Matteo', role: 'chauffeur'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Kevin', role: 'kevin'}].forEach(u => {
  const r = appel('base', u), m = FUITE.exec(JSON.stringify(r));
  t.verif(r.masque === true && r.base.masque === true, u.prenom + ' : drapeau « masque »');
  t.verif(!m && !!r.base.signes, u.prenom + ' : ni dose, ni rythme, ni délai, ni produit' + (m ? ' (vu : ' + m[0] + ')' : ''));
  t.verif(!FUITE.test(JSON.stringify(appel('choix', u))), u.prenom + ' : sante.choix ne donne plus de produit');
});
const r = appel('base', {prenom: 'Elise', role: 'salarie'}), B = r.base;
t.verif(Object.keys(B.pharmacie || {x: 1}).length === 0 && (B.protocoles_valides || [{}]).every(p => p.titre && !p.etapes && p.sections[0].lignes[0] === CONSIGNE), 'fiches : le nom et la consigne ; pharmacie vide');
t.verif(appel('base', {prenom: 'Elise', role: 'salarie'}, {version: '1000'}).inchange !== true, 'téléphone avec l\'ancienne version : il reçoit la base vidée');
t.verif(appel('base', {prenom: 'Elise', role: 'salarie'}, {version: r.version}).inchange === true, 'même version : « inchangé »');

/* ---------- le moteur marche pareil : questions, chemins, renvois, jours de contrôle ---------- */
const prop = x => copie({q: x.questions.map(q => [q.cle, q.texte, q.type, q.options, q.si]), c: x.chemins.map(c => [c.id, c.si, c.niveau, c.renvoi, c.quand])});
t.verif(!!B.signes && B.signes.every((s, i) => JSON.stringify(prop(s)) === JSON.stringify(prop(b.signes[i]))), 'questions, conditions, niveaux, renvois : inchangés');
const jours = (base, c) => T.joursSuivi(null, c, c.niveau, {duree: 3, texteNiveau: (base.niveaux[c.niveau] || {}).recontrole, defaut: [1, 3]}).jours.join();
const ecarts = []; if (B.signes) B.signes.forEach((s, i) => s.chemins.forEach((c, k) => { const a = jours(b, b.signes[i].chemins[k]), z = jours(B, c); if (a !== z) ecarts.push(c.id + ' ' + a + ' → ' + z); }));
t.verif(!!B.signes && !ecarts.length, 'contrôles « mieux, pareil, pire » : mêmes jours qu\'avant ' + ecarts.join(' ; '));
const c0 = B.signes ? B.signes[0].chemins[0] : {consigne: []};
t.verif(c0.consigne.includes('GARDE sans chiffre') && c0.consigne.filter(x => x === CONSIGNE).length === 1, 'consigne : phrase sans chiffre gardée, remplacement une fois');

/* ---------- F1 : phrases libres INVENTÉES, au téléphone et au serveur ---------- */
const PHRASES = ['Verser 7 dL', 'verser sept décilitres', 'Un bouchon au réveil', 'quinze grammes', 'la moitié du pot', 'un quart de sachet', 'deux par repas', 'recommencer le surlendemain, 48 h', 'recommencer tous les deux repas',
  'soir et matin', 'chaque traite', 'à répéter', 'renouvellement le lendemain, si besoin', 'J2 puis J4', 'jusqu\'à la 5e traite', 'lait écarté', 'lait non livré quatre traites', 'viande : attendre', 'pas d\'abattoir',
  'pendant la semaine', 'durant neuf journées', 'deux fois', '½ comprimé', '3²', '4 µg/kg', '6cc', '1×/j', 'x 3', 'une ampoule', 'plusieurs gouttes', 'une dizaine de pressions', 'en intraveineuse', 'par voie I.V.', 'piqûre sous la peau',
  'injecter lentement', 'perfusion tiède', 'dosage habituel', 'demi-seringue', '90 %', 'toutes les nuits', 'quotidiennement', 'délai légal', 'vingt millions', 'une cuillère rase'];
const cote = {telephone: x => T.donneDose({pharmacie: {}}, x), serveur: x => typeof ctx.masqueChiffree_ === 'function' && ctx.masqueChiffree_([], x)};
Object.keys(cote).forEach(k => { const p = PHRASES.filter(x => !cote[k](x)); t.verif(!p.length, `${k} : ${p.length} phrase(s) sur ${PHRASES.length} passent ${p.join(' | ')}`); });
['Isoler au box infirmerie', 'Séparer le lait.', 'Prévenir Kevin dans l\'heure (sinon Xavier)', 'Ne pas laisser l\'animal seul.'].forEach(x => t.verif(!cote.telephone(x), 'gardée : ' + x));

/* ---------- la règle est la même des deux côtés ---------- */
const bloc = f => (lire(f).match(/\/\* MASQUE:DEBUT[\s\S]*?MASQUE:FIN \*\//) || [f])[0];
t.verif(bloc('apps-script/Sante.gs') === bloc('modules/sante.js'), 'serveur = téléphone : même bloc');
t.fin('F6 et F1, ancienne base santé');
