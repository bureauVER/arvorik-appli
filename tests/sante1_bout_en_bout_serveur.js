/* Serveur du test de bout en bout (sante1_bout_en_bout_playwright.py, partie « réponses brutes ») : les VRAIS .gs du dossier, sur les faux services
   Google, avec un paquet v6 de démonstration et une ancienne base PIÉGÉS (« PIEGE », « 7777 » : inventés). Pas un test à lancer seul.
   POST /exec : l'API ; GET /fiche : une fiche de soin prête pour « Je valide » ; GET /kevin : Kevin valide, lui, la carte entière.
   ARVORIK_ANCIEN=1 : dossier d'une version plus vieille (ses gestes ne sont pas contrôlés, on ne garde que ce qu'elle envoie). */
'use strict';
const http = require('http'), O = require('./sante1_v6_outils');
global.self = global.window = global; require('../modules/sante.js');
const L = ['PIEGE 7777 mL', 'PIEGE deux fois', 'PIEGE : le lait à part 7777 jours'];
const p = O.paquet(x => {
  const l = O.ligne(x, 'X-01#1'), c1 = x.cartes['X-01'], c3 = x.cartes['X-03'];
  l.verifie_pdf = false; l.mode = 'fixe'; l.dose_fixe = 7777; l.ml_par_kg = null; l.exemple = null; l.texte_source = l.dose_texte = l.rythme_texte = l.detail = L[0];
  ['lait', 'viande'].forEach(k => { l.delai[k] = {h: 7777, type: 'notice', notice_h: 7777, minimum_h: null, ordonnance_h: null, texte: L[2], cite: L[2]}; });
  O.ligne(x, 'X-01#2').condition = {texte: '', si: []};
  [c1, c3].forEach(c => { c.consignes = L.concat('Isoler'); c.texte = c.texte || {}; ['dose_et_consigne', 'rythme_duree', 'delai_lait', 'delai_viande', 'interdits'].forEach((k, i) => { c.texte[k] = L[i % 3]; }); });
});
const base = JSON.parse(JSON.stringify(ARVORIK.modules.sante.demo['sante.base']().base));
base.signes.forEach(s => { s.a_savoir = L; s.chemins.forEach(c => { c.consigne = L; c.appel = L[0]; c.recontrole = L[0]; }); (s.questions || []).forEach(q => { q.aide = 'Donner ' + L[0]; }); });
Object.values(base.soins_simples).forEach(x => { x.dose = x.texte = L[0]; }); Object.values(base.pharmacie).forEach((x, i) => { x.nom = 'PIEGE produit ' + i; x.delai_lait = x.delai_viande = '7777 jours'; });
base.protocoles_valides.concat(base.protocoles_pr || []).forEach(f => { f.consignes = f.interdits = L; f.sections = [{titre: 'x', lignes: L}]; (f.etapes || []).forEach(e => { e.consignes = L; (e.options || []).forEach(o => { o.dose = o.rythme = o.note = L[0]; }); }); });
const s = O.serveur(p), g = s.g, lire0 = g.G.DriveApp.getFileById;
g.G.DriveApp.getFileById = id => id === 'BASE' ? {getBlob: () => ({getDataAsString: () => JSON.stringify(base)}), getLastUpdated: () => new Date(1000)} : lire0(id);
g.props.SANTE_BASE_FICHIER = 'BASE'; g.props.API_CLES = JSON.stringify(Object.assign(JSON.parse(g.props.API_CLES), {MATTEOTESTANCIENLIEN: {prenom: 'Matteo', role: 'salarie', actif: true}}));
const E = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json; charset=utf-8'};
const srv = http.createServer((q, r) => {
  let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    let out;
    try {
      if (q.url === '/fiche') out = JSON.stringify(s.fiche('M', '9901', 'X-01', {options: {lignes: ['X-01#2']}}));
      else if (q.url === '/kevin') out = JSON.stringify(s.ecrire('K', 'sante.v6_valider', s.fiche('K', '9902', 'X-01')));
      else out = g.G.doPost({postData: {contents: corps}}).s;
    } catch (e) { out = JSON.stringify({ok: false, erreur: String(e)}); }
    r.writeHead(200, E); r.end(q.method === 'OPTIONS' ? '' : out);
  });
});
srv.listen(0, '127.0.0.1', () => console.log(srv.address().port));
