/* Outils des tests du 25/12 (lot M) : noyau de la santé v6 et, s'il est là, le VRAI paquet retouché (hors dépôt).
   ARVORIK_V6_DIR=<dossier privé> (paquet/sante_v6_paquet.json, sante_v6_complements.json) ; ARVORIK_V6_ORIGINE=<paquet d'avant>. */
'use strict';
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
['contrat', 'moteur', 'horizon', 'doses', 'controles', 'paquet', 'hypotheses'].forEach(f => {
  const p = path.join(R, 'sante6', f + '.js');
  if (fs.existsSync(p)) require(p);
});
const S6 = globalThis.S6;
function suite(nom) {
  let bon = 0, mal = 0, saut = 0;
  const ok = (c, m, d) => { if (c) bon++; else mal++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && d !== undefined ? ' → ' + String(d).slice(0, 300) : '')); };
  return {ok, sauter: m => { saut++; console.log('SAUTÉE ' + m); },
    essai: (titre, f) => { try { f(); } catch (e) { ok(false, titre + ' : exception', e.message); } },
    fin: () => { console.log(`${nom} : ${bon} OK, ${mal} ECHEC, ${saut} SAUTÉE`); process.exitCode = mal ? 1 : 0; }};
}
const lireJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const DIR = process.env.ARVORIK_V6_DIR || '';
const brut = () => (DIR ? lireJson(path.join(DIR, 'paquet', 'sante_v6_paquet.json')) : null);
const origine = () => (process.env.ARVORIK_V6_ORIGINE ? lireJson(process.env.ARVORIK_V6_ORIGINE) : null);
const complements = () => (DIR ? lireJson(path.join(DIR, 'sante_v6_complements.json')) : null);
const entier = p => (p ? S6.paquet.completer(JSON.parse(JSON.stringify(p))) : null);
/* heure locale « AAAA-MM-JJTHH:MM:SS » */
const T = (j, h) => j + 'T' + h + ':00';
module.exports = {S6, suite, brut, origine, complements, entier, DIR, T, fs, path, R};
