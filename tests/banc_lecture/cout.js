/* Coût estimé de « Dis ou écris » : la VRAIE demande fabriquée par Lecture.gs, 30 lignes, 4 inventaires par mois. Aucun appel à Claude.
   Estimation : 2,5 signes par jeton (doc d'Anthropic, tokenizer actuel). La réflexion de Claude n'est pas connue : trois hypothèses.
   Usage : node tests/banc_lecture/cout.js */
'use strict';
const F = require('../faux_google'), {SILOS} = require('./phrases');
const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Assistant.gs', 'apps-script/Stocks.gs', 'apps-script/Lecture.gs']);
g.executer('ecrireReglageApi_({prenom: "Kevin"}, "stocks.reglages", ' + JSON.stringify(JSON.stringify({silos: SILOS})) + ', "", "", 45000)');
const max = g.executer('LECTURE_MAX_TOKENS'), haiku = g.executer('assistantTarif_()'), sonnet = g.executer('LECTURE_TARIFS["claude-sonnet-5-6"]');
const texte = Array(30).fill('cartalim deux tonnes et demie,').join(' ');
g.G.TEXTE = texte;
const corps = JSON.stringify(g.executer('lectureCorps_(lectureAliments_(), TEXTE)'));
const reponse = JSON.stringify({lignes: Array(30).fill({mots: 'cartalim deux tonnes et demie', id: 'silo_genisses', nombre: '2.5', unite: 't', entame: '', hauteur: ''})});
const j = s => Math.ceil(s.length / 2.5), entree = j(corps), utile = j(reponse);
console.log(`Une dictée de 30 lignes : ${texte.length} signes dits ; environ ${entree} jetons envoyés, ${utile} jetons de réponse utile (limite ${max}, réflexion comprise)`);
const cas = [['4 par mois, sans réflexion', 4, utile], ['4 par mois, réponse la plus longue permise', 4, max], ['4 inventaires refaits 5 fois, réponse la plus longue', 20, max]];
for (const [nom, n, s] of cas) { const c = t => (n * (entree * t.entree + s * t.sortie) / 1e6).toFixed(4); console.log(`${nom} : Haiku 5.5 ${c(haiku)} $ · Sonnet 5.6 ${c(sonnet)} $`); }
