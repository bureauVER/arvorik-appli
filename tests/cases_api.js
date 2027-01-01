/* Pas un test : le VRAI morceau d'Api.gs qui écrit un texte dans une case (celluleApi_, caseApi_, casesApi_), pour les tests qui chargent
   un seul fichier .gs avec de faux services. Usage : vm.runInContext(require('./cases_api'), ctx) avant de charger le fichier. */
'use strict';
const s = require('fs').readFileSync(require('path').join(__dirname, '../apps-script/Api.gs'), 'utf8').split('\n')
  .filter(l => /^(var TEXTE_|function (celluleApi_|caseApi_|casesApi_)\()/.test(l));
if (s.length < 6) throw new Error('cases_api : morceau introuvable dans Api.gs');
module.exports = s.join('\n');
