/* SD-10 : les mots graves lus par le téléphone (integres.js) sont EXACTEMENT ceux du serveur (apps-script/Assistant.gs).
   Casse si l'une des deux listes, ou la fonction qui les lit, change sans l'autre.
   node tests/sante1_liste_mots_graves_test.js */
'use strict';
const fs = require('fs'), path = require('path'), lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let ok = 0, ko = 0;
const note = (c, m) => { c ? ok++ : ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const NOMS = ['ASSISTANT_GRAVE_TOUJOURS_RE', 'ASSISTANT_GRAVE_RE', 'ASSISTANT_NEG_AVANT_RE', 'ASSISTANT_NEG_APRES_RE'];
const morceaux = src => {
  const o = {};
  NOMS.forEach(n => { const l = src.match(new RegExp('^var ' + n + ' = .*;$', 'gm')) || []; o[n] = l.length === 1 ? l[0] : 'trouvé ' + l.length + ' fois'; });
  const f = src.match(/^function assistantMotsGraves_\(texte\) \{\n[\s\S]*?^\}$/gm) || [];
  o.assistantMotsGraves_ = f.length === 1 ? f[0] : 'trouvée ' + f.length + ' fois';
  return o;
};
const S = morceaux(lire('apps-script/Assistant.gs')), T = morceaux(lire('integres.js'));
Object.keys(S).forEach(n => { note(!/^trouvée? \d/.test(S[n]), 'serveur : ' + n + ' trouvé une fois'); note(S[n] === T[n], 'téléphone = serveur : ' + n); });
/* et les deux copies répondent pareil */
const faire = o => { try { return new Function(Object.values(o).join('\n') + '\nreturn assistantMotsGraves_;')(); } catch (e) { return () => 'illisible'; } };
const fs1 = faire(S), ft = faire(T);
[['Couchée, ne mange plus', 1], ['elle est COUCHÉE', 1], ['ne se lève plus', 1], ['elle a de la fièvre', 1], ['elle respire mal', 1], ['mamelle chaude', 1],
  ['pas couchée', 0], ['pas de fièvre', 0], ['elle ne saigne pas', 0], ['quelques grumeaux, je la surveille', 0], ['mange pas mal', 0], ['', 0]].forEach(([t, g]) =>
  note(!!fs1(t) === !!g && fs1(t) === ft(t), `« ${t} » : ${g ? 'grave' : 'pas grave'} des deux côtés`));
console.log(`sante1_liste_mots_graves : ${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
