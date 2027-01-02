/* Arvorik – santé : MICRO et PHOTOS des écrans santé du salarié (APPLI-18, tâche 27). ARVORIK.santeVocal, contrat K4 :
     comprendre(phrase)  → F = {compris, numero, numeros, signes: {boite: true, fievre: false}, mesures: {temperature_rectale: 39.4}, texte}
     repondre(F, case)   → null | 'Oui' | 'Non'
     bouton(el, {ctx, An, caseCourante, surFaits(F)})   micro (ou texte), puis relecture : rien ne part avant « C'est juste »
     photos(el, {ctx, An})                              lait au bol, pied, bouses : jamais obligatoires, aucun diagnostic
   Tout se comprend ICI, par des règles : sans IA, sans réseau, rien ne peut être inventé. Prudence avant tout :
   dans le doute, le signe est ABSENT (ni vrai ni faux). Aucun produit, aucune dose, aucun délai, aucun seuil. */
(() => {
'use strict';
const racine = typeof window !== 'undefined' ? window : null;
const A = racine ? (racine.ARVORIK = racine.ARVORIK || {}) : {};

/* ================= 1. texte ================= */
const plat = s => String(s ?? '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function nettoyer(s) {
  return plat(s).replace(/°/g, ' degres ').replace(/(^|[^\d.])(\d{1,2}),(\d)(?!\d)/g, '$1$2.$3').replace(/[’'\-_/]/g, ' ')
    .replace(/\.(?!\d)/g, ' | ').replace(/[,;:!()\n\r…]+/g, ' | ').replace(/\?/g, ' ? | ').replace(/[^a-z0-9.|?]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/* ---------- nombres en lettres ---------- */
const UNITES = {zero: 0, un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16};
const DIZAINES = {vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, nonante: 90};
const a = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/* moins de 100 à partir de i : [valeur, suite] ou null. « un » tout seul est un article : accepté seulement dans un nombre */
function sous100(t, i, dedans) {
  const m = t[i];
  if (m === 'quatre' && /^vingts?$/.test(t[i + 1] || '')) {
    const r = sous100(t, i + 2, true);
    return r && r[0] >= 1 && r[0] <= 19 ? [80 + r[0], r[1]] : [80, i + 2];
  }
  const d = m === 'vingts' ? 20 : (a(DIZAINES, m) ? DIZAINES[m] : null);
  if (d !== null) {
    let j = i + 1;
    if (t[j] === 'et' && (t[j + 1] === 'un' || t[j + 1] === 'une' || t[j + 1] === 'onze')) return [d + (t[j + 1] === 'onze' ? 11 : 1), j + 2];
    const r = sous100(t, j, false);
    if (r && r[0] >= 1 && r[0] <= (d === 60 ? 19 : 9)) return [d + r[0], r[1]];
    return [d, j];
  }
  if (m === 'dix' && /^(sept|huit|neuf)$/.test(t[i + 1] || '')) return [10 + UNITES[t[i + 1]], i + 2];
  if (a(UNITES, m) && (m !== 'un' || dedans)) return [UNITES[m], i + 1];
  return null;
}
function sous1000(t, i, dedans) {
  let c = null, j = i;
  if (/^cents?$/.test(t[j] || '')) { c = 100; j++; } else if (a(UNITES, t[j]) && UNITES[t[j]] >= 2 && UNITES[t[j]] <= 9 && /^cents?$/.test(t[j + 1] || '')) { c = UNITES[t[j]] * 100; j += 2; }
  if (c === null) return sous100(t, i, dedans);
  const r = sous100(t, j, true);
  return r ? [c + r[0], r[1]] : [c, j];
}
function nombre(t, i) {
  let m = null;
  if (t[i] === 'mille') m = [1, i];
  else { const r = sous1000(t, i, false); if (r && t[r[1]] === 'mille') m = [r[0], r[1]]; else return r; }
  const r = sous1000(t, m[1] + 1, true);
  return r ? [m[0] * 1000 + r[0], r[1]] : [m[0] * 1000, m[1] + 1];
}
function chiffres(texte) {
  const t = texte.split(' '), out = [];
  for (let i = 0; i < t.length;) {
    const r = nombre(t, i);
    if (r) { out.push(String(r[0])); i = r[1]; } else out.push(t[i++]);
  }
  return out.join(' ');
}

const UNITE_APRES = '(?:jours?|litres?|l|kg|kilos?|h|heures?|ml|cl|g|grammes?|de lait|cellules|ans?|mois|semaines?|pour cent|metres?|euros?|fois)\\b';
const AVANT_NUMERO = '(?:la|le|vache|genisse|veau|numero)';
function preparer(phrase) {
  let t = chiffres(nettoyer(phrase));
  /* numéro dicté en deux morceaux : « la 98 01 », « la 9 801 » */
  t = t.replace(new RegExp('\\b(' + AVANT_NUMERO + ') (\\d\\d) (\\d\\d)\\b(?! ' + UNITE_APRES + ')', 'g'), '$1 $2$3')
    .replace(new RegExp('\\b(' + AVANT_NUMERO + ') (\\d) (\\d{3})\\b', 'g'), '$1 $2$3');
  /* température : « 39 5 », « 39 degres 5 », « 39 virgule 5 », « 39 et demi » */
  t = t.replace(/\b(3[5-9]|4[0-3])(?: degres)? et demi\b/g, '$1.5')
    .replace(new RegExp('\\b(3[5-9]|4[0-3])(?: degres| virgule| point)? (\\d)\\b(?! ' + UNITE_APRES + ')', 'g'), '$1.$2');
  return t;
}

/* numéros d'animaux : 3 à 5 chiffres après « la, vache… », en tête, ou à la suite d'un autre numéro */
function numerosDe(t) {
  const m = t.split(' '), out = [], unite = new RegExp('^' + UNITE_APRES);
  let dernier = -9;
  m.forEach((x, i) => {
    if (!/^\d{3,5}$/.test(x) || unite.test(m.slice(i + 1, i + 3).join(' '))) return;
    let j = i - 1; while (j >= 0 && (m[j] === '|' || m[j] === 'et')) j--;
    const p = m[i - 1] || '';
    if (i === 0 || new RegExp('^' + AVANT_NUMERO + '$').test(p) || (j === dernier && j >= 0)) { dernier = i; if (!out.includes(x)) out.push(x); }
  });
  return out;
}

/* ================= 2. signes ================= */
const LIBELLES = {
  boite: ['Elle boite', 'Elle ne boite pas'], fievre: ['De la fièvre', 'Pas de fièvre'],
  respire_fort: ['Respire fort ou mal', 'Ne respire pas fort'], bouche_ouverte: ['Respire bouche ouverte', 'Pas la bouche ouverte'],
  grogne: ['Grogne', 'Ne grogne pas'], tousse: ['Tousse', 'Ne tousse pas'], jetage: ['Nez qui coule (jetage)', 'Pas de jetage'],
  mange: ['Elle mange', 'Elle ne mange pas'], mange_moins: ['Mange moins', 'Ne mange pas moins'], ne_mange_plus: ['Ne mange plus', 'Elle mange encore'],
  rumine: ['Elle rumine', 'Ne rumine pas'], ne_boit_pas: ['Ne boit pas', 'Elle boit'],
  couchee: ['Couchée', 'Pas couchée'], abattue: ['Abattue', 'Pas abattue'],
  premiers_jets_anormaux: ['Premiers jets anormaux', 'Premiers jets normaux'], grumeaux: ['Grumeaux', 'Pas de grumeaux'],
  lait_eau: ['Lait comme de l\'eau', 'Lait pas comme de l\'eau'], sang_lait: ['Sang dans le lait', 'Pas de sang dans le lait'],
  quartier_dur: ['Quartier dur', 'Quartier pas dur'], gonfle: ['Gonflé', 'Pas gonflé'], chaud: ['Quartier chaud', 'Quartier pas chaud'],
  froid: ['Quartier froid', 'Quartier pas froid'], souple: ['Quartier souple', 'Quartier pas souple'],
  bouses_liquides: ['Bouses liquides', 'Bouses pas liquides'], bouses_normales: ['Bouses normales', 'Bouses pas normales'],
  pas_de_bouses: ['Pas de bouses', 'Elle fait des bouses'], crampes: ['Crampes', 'Pas de crampes'], dos_vousse: ['Dos voussé (rond)', 'Dos pas voussé'],
  panse_gonflee: ['Panse gonflée', 'Panse pas gonflée'], saigne: ['Elle saigne', 'Elle ne saigne pas'],
  mal_delivre: ['Mal délivrée', 'Bien délivrée'], pertes_odeur: ['Pertes qui sentent', 'Pas de pertes qui sentent'],
  pied_gonfle: ['Pied gonflé', 'Pied pas gonflé'], oeil: ['Problème à l\'œil', 'Rien à l\'œil']
};

/* négations : les expressions d'assistantMotsGraves_ (integres.js), plus le doute */
const NEG_AVANT = /(^| )(pas|jamais|aucune?|sans|ni|ne? (\S+ ){0,2}plus)( (du tout|de|d|du|des|la|le|les|l|un|une|encore|eu|ete|signe|signes|trace))*$/;
const PAS_REGARDE = /\b(pas|jamais|rien) (encore )?(pris|regarde|verifie|vu|mesure|controle|fait|touche|teste|su)( (sa|la|le|les|son|de|du|d|si|encore))*$/;
/* « la fièvre est tombée », « a arrêté de manger », « pas envie » : le mot est là, la bête ne l'a peut-être pas */
const RETOURNE = /\b(arrete\w*|refuse\w*|envie|impossible|essaie\w*|essaye\w*|tombee?|baisse\w*|partie?|finie?|disparue?|gueri\w*|mieux|passee?|terminee?|commence\w*)\b/;
const A_PEINE = /\b(presque|quasiment|pratiquement|a peine)\b/;
const NOMS_SUIVANTS = '(?:fievre|toux|jetage|diarrhee|temperature|temp|temps|grumeaux?|bouses?|sang|crampes?|pertes?)';
/* true = signe affirmé, false = nié, null = on ne sait pas (le signe reste absent) */
function polarite(avant, apres) {
  const av = avant.trim(), ap = apres.trim(), ne = /(^| )ne?( \S+){0,2}$/.test(av);
  if (PAS_REGARDE.test(av) || RETOURNE.test(av) || RETOURNE.test(ap) || A_PEINE.test(av) || A_PEINE.test(ap)) return null;
  if (NEG_AVANT.test(av)) return false;
  if (/(^| )(pas|aucune?|sans|jamais|rien)( \S+){0,3}$/.test(av)) return null;   // une négation tout près, mais laquelle ?
  if (/^(pas|plus) (beaucoup|trop|tellement|vraiment|souvent|tres)\b/.test(ap)) return null;
  if (/(^| )(plus|moins)( (de|d))?$/.test(av)) return null;              // « plus de fièvre » sans « ne » : plus du tout, ou davantage ?
  if (/^(pas|non)( du tout| ce matin| aujourd hui| maintenant)?$/.test(ap)) return false;
  if (/^plus( du tout)?$/.test(ap)) return ne ? false : null;
  if (/^(jamais|guere|moins)\b/.test(ap)) return null;
  if (/^(pas|plus) /.test(ap)) {
    if (/^pas mal\b/.test(ap) || /^plus (que|qu|en plus)\b/.test(ap)) return true;
    if (new RegExp('^pas (de |d )?' + NOMS_SUIVANTS + '\\b').test(ap)) return true;   // « boite pas de fièvre »
    if (/(^| )ne?$/.test(av)) return false;
    return null;
  }
  if (ne && /\b(pas|plus|jamais)\b/.test(ap)) return null;
  return true;
}

/* signes simples : [signe, mots, options] ; options.nom = mot qu'une liste niée peut reprendre (« pas de toux, jetage ») */
const SIMPLES = [
  ['boite', 'boite(?! (de|d|a|aux)\\b)|boiterie|boiteuse|boitille|marche mal|(du )?mal a marcher', {nom: /boiterie|boiteuse/}],
  ['fievre', 'fievre|fievreuse', {nom: /./}],
  ['bouche_ouverte', '(bouche|gueule) ouverte', {nom: /./}],
  ['grogne', 'grogne|geint|gemit', {}],
  ['tousse', 'tousse|toux', {nom: /toux/}],
  ['jetage', 'jetage|nez qui coule', {nom: /./}],
  ['abattue', 'abattue?|amorphe|a plat', {nom: /./}],
  ['grumeaux', 'grumeaux?|caillots?(?! de sang)|caillee?', {nom: /./}],
  ['souple', 'souple', {nom: /./}],
  ['crampes', 'crampes?|coliques?|coups? de pied au ventre', {nom: /./}],
  ['dos_vousse', 'dos (est )?(voute|vousse|rond)|voussee?', {nom: /./}],
  ['saigne', 'saigne|saignement|hemorragie', {nom: /saignement|hemorragie/}],
  ['pertes_odeur', 'pertes? (qui )?(sent(ent)?( mauvais)?|puent|pue|puantes?|fetides?)|ecoulement (qui pue|qui sent mauvais|fetide)', {nom: /./}],
  ['oeil', '(mal|probleme|quelque chose) a l oeil|oeil (qui )?(pleure|coule|ferme|blanc|rouge|gonfle|abime)', {nom: /./}]
];
const ADJECTIFS_NIABLES = /^(de |d |la |le |une? |du |tres )?(fievre|toux|jetage|diarrhee|crampes?|grumeaux?|sang|pertes?|chaude?|froide?|gonflee?|enflee?|dure?|souple|abattue?|couchee?|boiterie)$/;

/* doute, passé, consigne, autre animal, autre chose que la bête : la partie de phrase ne compte pas */
const DOUTE = /\?|\b(si|peut etre|je crois|je pense|on dirait|impression|sais pas|sait pas|pas sure?|a verifier|verifier|surveille\w*|hier|avait|etait|a eu|auparavant|semaine derniere|la semaine|mois dernier|risque|au cas|est ce|faut|faudrait|doute|parait|voisine|d a cote|copine|une autre|l autre|les autres|son veau|ration|silo|melangeuse|tracteur|environ|a peu pres|demande)\b/;

const LIEUX = [['pied', /\b(pieds?|pattes?|onglons?)\b/], ['panse', /\b(panse|flanc)\b/],
  ['autre', /\b(jarret|genou|boulet|ventre|oeil|vulve|gorge|cou|nombril|machoire|tete)\b/],
  ['quartier', /\b(quartiers?|pis|mamelle|trayons?|(avant|arriere) (droit|gauche))\b/], ['bouses', /\bbouses?\b/], ['lait', /\b(lait|jets?)\b/]];

function tous(re, c, f) { const g = new RegExp('(?:^| )(' + re + ')(?= |$)', 'g'); let m; while ((m = g.exec(c))) { const i = m.index + m[0].length - m[1].length; f(c.slice(0, i), c.slice(i + m[1].length), m[1]); } }

function signesDeClause(c, lieu, noter, apresNegation) {
  const simple = (signe, re, o) => tous(re, c, (av, ap, mot) => {
    let v = polarite(av, ap);
    const nom = o && o.nom && o.nom.test(mot);
    /* « pas de toux, de jetage » ou « pas de toux de jetage » : on ne sait pas si le second est nié */
    if (v === true && nom && /(^| )(de|d)$/.test(av.trim())) v = null;
    noter(signe, v);
  });
  SIMPLES.forEach(s => simple(s[0], s[1], s[2]));

  tous('comme de l eau|aqueux|aqueuse', c, (av, ap) => {
    const b = lieu === 'bouses', v = polarite(av.replace(/\b(lait|est|bouses?|sont)\b ?$/g, ''), ap);
    noter(b ? 'bouses_liquides' : 'lait_eau', v);
  });
  /* sang : dans le lait seulement (le sang dans les bouses n'est pas un signe de cette liste) */
  tous('sang', c, (av, ap) => { if ((lieu === 'lait' || lieu === 'quartier') && !/\bbouses?\b/.test(c)) noter('sang_lait', polarite(av, ap)); });
  tous('lait (est )?(rose|rouge)', c, (av, ap) => noter('sang_lait', polarite(av, ap)));

  /* adjectifs du quartier, du pied, de la panse : le lieu vient de cette partie ou d'une partie d'avant */
  tous('ballonnee?|meteorisee?|meteorisation', c, (av, ap) => noter('panse_gonflee', polarite(av, ap)));
  tous('gonflee?|enflee?|gonflement', c, (av, ap) => {
    const s = lieu === 'pied' ? 'pied_gonfle' : lieu === 'panse' ? 'panse_gonflee' : lieu === 'autre' ? null : 'gonfle';
    if (s) noter(s, polarite(av, ap));
  });
  const court = mot => new RegExp('^((il|elle|c) est |est )?(pas |tres |un peu |bien )?' + mot + '$').test(c);
  tous('dure?', c, (av, ap, mot) => { if (lieu === 'quartier' || (!lieu && court(mot))) noter('quartier_dur', polarite(av, ap)); });
  tous('chaude?|froide?', c, (av, ap, mot) => {
    if (lieu && lieu !== 'quartier') return;
    if (/\b(a|fait|oreilles?|eau|temps)( pas| plus| tres| un peu)?$/.test(av.trim()) || /\b(oreilles?|eau)\b/.test(c)) return;
    noter(mot.startsWith('ch') ? 'chaud' : 'froid', polarite(av, ap));
  });

  /* premiers jets et lait */
  tous('(premiers? jets?|jets?|lait)( (est|sont))?( pas)? (anormaux|anormal|normaux|normal|beaux|beau|bons|bon|propres?|bizarres?|moches?)', c, (av, ap, mot) => {
    const pas = / pas /.test(mot), mauvais = /(anorma|bizarre|moche)/.test(mot);
    let v = pas ? !mauvais : mauvais;
    const p = polarite(av, ap);
    if (p !== true) v = (p === false && mauvais && !pas) ? false : null;
    noter('premiers_jets_anormaux', v);
  });

  /* bouses */
  tous('(pas|plus) de bouses?( du tout)?(?=$| depuis| ce matin)|ne bouse (pas|plus)|bouse plus du tout', c, () => noter('pas_de_bouses', true));
  tous('bouses? (sont |est )?(tres )?(liquides?|en eau)|diarrhee|foire|chiasse|la courante', c, (av, ap) => noter('bouses_liquides', polarite(av, ap)));
  tous('bouses? (sont |est )?(normales?|bonnes?|belles?)', c, (av, ap) => { if (polarite(av, ap) === true) noter('bouses_normales', true); });

  /* respiration */
  tous('(respire|souffle)( ne)?( pas| plus)?( tres| trop| un peu)? (fort|mal|vite|difficilement|bien|normalement)', c, (av, ap, mot) => {
    const nie = / (pas|plus) /.test(mot), quoi = mot.split(' ').pop(), bien = /^(bien|normalement)$/.test(quoi), p = polarite(av, ap);
    if (p === null || (nie && quoi === 'mal')) return;
    if (bien) { if (p) noter('respire_fort', nie); } else noter('respire_fort', nie ? false : p);
  });

  /* mange, boit, rumine : « ne mange plus » est un signe, « mange pas mal » n'est pas une négation */
  tous('mange|mangee|manger', c, (av, ap) => {
    const x = av.trim(), y = ap.trim();
    if (PAS_REGARDE.test(x)) return;
    if (/\b(veut|veux|arrive|vient) (plus|pas)( a| rien)?$/.test(x)) { noter('ne_mange_plus', true); noter('mange', false); return; }
    if (/\brien$/.test(x)) { noter('ne_mange_plus', true); noter('mange', false); return; }
    if (/^pas mal\b/.test(y)) { noter('mange', true); return; }
    if (/\b(pas|plus) moins\b/.test(y)) return;
    if (/^((de )?moins|peu|un peu|mal|tres peu|tres mal)\b/.test(y) || /^(pas|plus) (beaucoup|bien|trop|assez|grand chose|tellement)\b/.test(y)) { noter('mange_moins', true); return; }
    if (/^(plus (que|qu|en plus|de)|davantage)\b/.test(y)) return;
    if (/^(pas|plus) (le|la|les|son|sa|ses|de|d|du|des)\b/.test(y)) return;
    if (/^(presque )?(pas|plus|rien)\b/.test(y)) { noter('ne_mange_plus', true); noter('mange', false); return; }
    const v = polarite(x, y);
    if (v !== null) noter('mange', v);
  });
  tous('boit|boire|bu', c, (av, ap) => {
    const x = av.trim(), y = ap.trim();
    if (PAS_REGARDE.test(x)) return;
    if (/^pas mal\b/.test(y)) { noter('ne_boit_pas', false); return; }
    if (/^(peu|moins|un peu|beaucoup|(pas|plus) (beaucoup|bien|trop|assez)|plus (que|qu|en plus))\b/.test(y)) return;
    if (/^(presque )?(pas|plus|rien)\b/.test(y) || NEG_AVANT.test(x) || /\brien$/.test(x)) { noter('ne_boit_pas', true); return; }
    if (polarite(x, y) === true) noter('ne_boit_pas', false);
  });
  tous('rumine|ruminer|rumination', c, (av, ap) => {
    const y = ap.trim();
    if (/^pas mal\b/.test(y)) { noter('rumine', true); return; }
    if (/^(moins|peu|mal|un peu|(pas|plus) (beaucoup|bien|trop|assez))\b/.test(y)) return;
    if (/^(pas|plus)$|^(pas|plus) du tout\b/.test(y)) { noter('rumine', false); return; }
    const v = polarite(av, ap);
    if (v !== null && !/\brumination\b/.test(c)) noter('rumine', v);
  });

  /* couchée */
  tous('(se |s )?(re)?leve (plus|pas)|(plus|pas) se (re)?lever|(plus|pas) a se (re)?lever|(par|a) terre', c, (av, ap, mot) => {
    if (/terre/.test(mot) && polarite(av, ap) !== true) return;
    noter('couchee', true);
  });
  if (!/\b(rumine|dort|tranquille|normalement)\b/.test(c)) tous('couchee|(est|reste|toujours|encore) couche', c, (av, ap) => noter('couchee', polarite(av, ap)));
  tous('debout', c, (av, ap) => { if (polarite(av, ap) === true && !/\b(tient|reste) (pas|plus)\b/.test(c)) noter('couchee', false); });

  /* délivrance */
  tous('mal delivree?|non delivree?|non delivrance|(pas|toujours pas|pas encore) delivree?', c, () => noter('mal_delivre', true));
  tous('bien delivree?|a delivre', c, (av, ap) => { if (polarite(av, ap) === true) noter('mal_delivre', false); });
}

function temperatures(c, avantC, noter) {
  const m = c.split(' '), unite = new RegExp('^' + UNITE_APRES), contexte = /\b(temperature|temp|fievre|degres|rectale?|vaginale?|thermometre)\b/;
  m.forEach((x, i) => {
    if (!/^(3[5-9]|4[0-3])(\.\d)?$/.test(x)) return;
    if (unite.test(m.slice(i + 1, i + 3).join(' ')) || /^(depuis|la|vache|numero|tb|tp|lot|box|robot)$/.test(m[i - 1] || '')) return;
    if (/\b(lait|robot)\b/.test(c)) return;                        // température du lait au robot : pas la température de la vache
    if (!x.includes('.') && !contexte.test(c) && !contexte.test(avantC)) return;
    let sorte = 'temperature_rectale', loin = 99;
    m.forEach((y, j) => { const s = /^vaginale?$/.test(y) ? 'temperature_vaginale' : /^rectale?$/.test(y) ? 'temperature_rectale' : ''; if (s && Math.abs(j - i) < loin) { loin = Math.abs(j - i); sorte = s; } });
    noter(sorte, Number(x));
  });
}

function comprendre(phrase) {
  const texte = String(phrase ?? '').trim();
  const t = preparer(texte), numeros = numerosDe(t);
  const F = {compris: false, numero: numeros.length === 1 ? numeros[0] : '', numeros, signes: {}, mesures: {}, texte};
  if (numeros.length > 1) return F;                                 // deux animaux : on ne sait pas à qui sont les signes
  const vus = {}, mesures = {};
  const noter = (s, v) => { if (v === true || v === false) (vus[s] = vus[s] || new Set()).add(v); };
  const noterT = (k, v) => (mesures[k] = mesures[k] || new Set()).add(v);
  /* on découpe aux virgules, points, « et », « mais »… en gardant le mot de liaison */
  const bouts = t.split(/(\||\bet\b|\bmais\b|\bpar contre\b|\bpuis\b|\balors\b|\bsinon\b)/);
  let lieu = '', doute = false, nie = false, avantC = '', liaison = '';
  bouts.forEach((b, i) => {
    if (i % 2) { liaison = b; return; }
    let c = b.replace(/\bdepuis (hier|avant hier|la semaine derniere)( (matin|soir|midi))?\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!c) return;
    /* « je crois qu'elle boite et tousse » : le doute continue après « et » */
    const douteux = DOUTE.test(c) || (doute && liaison === 'et' && !/^(elle|il|la|le)\b/.test(c));
    doute = douteux;
    const l = LIEUX.find(x => x[1].test(c));
    if (l) lieu = l[0];
    const niait = /(^| )(pas|aucune?|sans|ni|jamais)( |$)/.test(c);
    if (!douteux && !/(^| )ou( |$)/.test(c) && !(nie && liaison !== 'mais' && ADJECTIFS_NIABLES.test(c) && !/^ni\b/.test(c))) {
      signesDeClause(c, lieu, noter, nie);
      temperatures(c, avantC, noterT);
    }
    nie = niait || (nie && liaison !== 'mais' && ADJECTIFS_NIABLES.test(c));
    avantC = c;
  });
  Object.keys(vus).forEach(s => { if (vus[s].size === 1) F.signes[s] = vus[s].has(true); });
  /* contradictions : on ne garde ni l'un ni l'autre */
  if (F.signes.ne_mange_plus === true && F.signes.mange === true) { delete F.signes.ne_mange_plus; delete F.signes.mange; }
  if (F.signes.bouses_liquides === true && F.signes.bouses_normales === true) { delete F.signes.bouses_liquides; delete F.signes.bouses_normales; }
  Object.keys(mesures).forEach(k => { if (mesures[k].size === 1) F.mesures[k] = [...mesures[k]][0]; });
  F.compris = Object.keys(F.signes).length > 0 || Object.keys(F.mesures).length > 0;
  return F;
}

/* ================= 3. proposer une réponse à une question de l'arbre ================= */
/* mots des questions → signe ; les plus longs d'abord */
const DANS_QUESTION = [
  ['premiers_jets_anormaux', 'premiers jets anormaux|lait anormal'],
  ['lait_eau', 'lait (aqueux|comme de l eau)'], ['sang_lait', 'sang dans le lait'],
  ['pied_gonfle', 'pied (gonfle|enfle)'], ['panse_gonflee', 'panse (tres )?gonflee'],
  ['bouses_liquides', 'bouses liquides|diarrhee'], ['bouses_normales', 'bouses normales'], ['pas_de_bouses', 'pas de bouses'],
  ['pertes_odeur', 'pertes qui sentent( mauvais)?'], ['bouche_ouverte', '(respire )?bouche ouverte'], ['respire_fort', 'respire (fort|mal)'],
  ['ne_mange_plus', 'ne mange plus'], ['mange_moins', 'mange moins'], ['ne_boit_pas', 'ne boit (plus|pas)'], ['mange', 'mange'], ['rumine', 'rumine'],
  ['mal_delivre', 'mal delivree?'], ['dos_vousse', 'dos vousse'], ['quartier_dur', 'dure?'], ['gonfle', 'gonflee?|enflee?'],
  ['chaud', 'chaude?'], ['froid', 'froide?'], ['souple', 'souple'], ['boite', 'boite|boiterie'], ['fievre', 'fievre'],
  ['tousse', 'tousse|toux'], ['jetage', 'jetage'], ['grogne', 'grogne'], ['couchee', 'couchee?|ne se releve pas|ne se leve pas'],
  ['abattue', 'abattue?'], ['grumeaux', 'grumeaux'], ['crampes', 'crampes|coliques'], ['saigne', 'saigne'], ['oeil', 'oeil qui pleure']
];
const MOTS_VIDES = new Set(['elle', 'il', 'est', 'a', 'la', 'le', 'les', 'l', 'un', 'une', 'de', 'du', 'des', 'd', 'au', 'aux', 'et', 'ou', 'vache', 'bete',
  'animal', 'quartier', 'quartiers', 'pis', 'mamelle', 'trayon', 'sur', 'ce', 'cette', 'en', 'son', 'sa', 'ses', 'tres']);
function repondre(F, c) {
  if (!F || !F.signes || !c || c.t !== 'question' || c.urgent || c.aussi_direct || c.appel) return null;
  const id = String(c.id || c.arbre || '');
  if (/^A-0(\/|$)/.test(id)) return null;                          // tri des urgences : toujours à la main
  const r = (c.sorties || []).map(s => s.r);
  if (r.length !== 2 || !r.includes('Oui') || !r.includes('Non')) return null;
  const brut = String(c.texte || '');
  if (brut.includes('⚠')) return null;
  let q = ' ' + plat(brut).replace(/[’'\-]/g, ' ').replace(/[^a-z0-9()]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const signes = [], dehors = [];
  const parentheses = (q.match(/\([^)]*\)/g) || []).join(' ');
  DANS_QUESTION.forEach(([s, re]) => {
    const g = () => new RegExp('([ (])(?:' + re + ')(?=[ )])', 'g');
    if (!g().test(q)) return;
    signes.push(s);
    if (g().test(' ' + q.replace(/\([^)]*\)/g, ' ') + ' ')) dehors.push(s);
    q = q.replace(g(), '$1 ');
  });
  if (!signes.length) return null;
  if (q.replace(/[()]/g, ' ').split(' ').some(m => m && !MOTS_VIDES.has(m))) return null;   // un mot qu'on ne connaît pas
  const hors = ' ' + plat(brut).replace(/\([^)]*\)/g, ' ') + ' ';
  /* « ou » : un seul vrai suffit ; « et », virgules : il les faut tous. Les exemples entre parenthèses comptent comme « ou » */
  const unSuffit = dehors.length < 2 ? true : /\sou\s/.test(hors) && !/\set\s/.test(hors);
  const principaux = parentheses && dehors.length ? dehors : signes;
  const oui = unSuffit ? signes.some(s => F.signes[s] === true) : principaux.every(s => F.signes[s] === true);
  if (oui) return 'Oui';
  return signes.every(s => F.signes[s] === false) ? 'Non' : null;
}

/* ================= 4. les écrans ================= */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fr = n => String(n).replace('.', ',');
const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const PAS_COMPRIS = 'Je n\'ai pas compris. Redis-le, ou touche les boutons.';

function lignes(F) {
  const l = Object.keys(F.signes).map(s => ({type: 'signes', cle: s, oui: F.signes[s], texte: (LIBELLES[s] || [s, 'Pas : ' + s])[F.signes[s] ? 0 : 1]}));
  Object.keys(F.mesures).forEach(k => l.push({type: 'mesures', cle: k, oui: true, texte: 'Température ' + (k === 'temperature_vaginale' ? 'vaginale' : 'rectale') + ' : ' + fr(F.mesures[k]) + ' °C'}));
  return l;
}

function bouton(el, o) {
  if (!el) return;
  const ctx = (o && o.ctx) || {}, An = (o && o.An) || {}, numero = String(An.numero || '').trim();
  const micro = () => !!(ctx.dicteePossible && ctx.dicteePossible() && ctx.dicter);
  let F = null, tour = 0;
  const dessiner = html => {
    el.innerHTML = '<div class="sv">' + html + '</div>';
  };
  const clic = (q, f) => { const b = el.querySelector(q); if (b) b.addEventListener('click', f); };

  function repos(msg) {
    tour++; F = null;
    if (!micro()) { ecrire('', msg); return; }
    dessiner((msg ? '<p class="sv-msg" role="status">' + esc(msg) + '</p>' : '') +
      '<button type="button" class="sv-b sv-micro">🎤 Dire ce que tu vois</button>' +
      (msg ? '<button type="button" class="sv-b sv-ecrire">Écrire</button>' : ''));
    clic('.sv-micro', ecouter);
    clic('.sv-ecrire', () => ecrire(''));
  }
  function ecrire(texte, msg) {
    tour++;
    dessiner((msg ? '<p class="sv-msg" role="status">' + esc(msg) + '</p>' : '') +
      '<label class="sv-champ"><span>Écris ce que tu vois</span><textarea rows="2" maxlength="300">' + esc(texte) + '</textarea></label>' +
      '<button type="button" class="sv-b sv-lire">Lire ce que j\'ai écrit</button>' +
      (micro() ? '<button type="button" class="sv-b sv-micro">🎤 Dire</button>' : ''));
    clic('.sv-lire', () => { const z = el.querySelector('textarea'), v = String((z && z.value) || '').trim(); if (v) lu(v); });
    clic('.sv-micro', ecouter);
  }
  async function ecouter() {
    const moi = ++tour;
    let stop = null;
    dessiner('<p class="sv-msg" role="status">Je t\'écoute…</p><p class="sv-partiel"></p><button type="button" class="sv-b sv-stop">J\'ai fini</button><button type="button" class="sv-b sv-ecrire">Écrire</button>');
    clic('.sv-stop', () => { if (stop) stop(); });
    clic('.sv-ecrire', () => { const s = stop; ecrire(''); if (s) s(); });
    try {
      const t = await ctx.dicter({arret: f => { stop = f; }, surPartiel: x => { const z = el.querySelector('.sv-partiel'); if (moi === tour && z) z.textContent = x; }});
      if (moi !== tour) return;
      if (!String(t || '').trim()) { repos('Rien entendu. Redis-le, ou touche les boutons.'); return; }
      lu(String(t).trim());
    } catch (e) {
      if (moi !== tour) return;
      repos(String((e && e.message) || 'Le micro ne marche pas.') + ' Les boutons marchent toujours.');
    }
  }
  function lu(texte) {
    tour++;
    F = comprendre(texte);
    if (F.numeros.length > 1) { autre('Il y a plusieurs numéros : ' + F.numeros.join(', ') + '. Parle d\'une seule bête.'); return; }
    if (F.numero && numero && F.numero !== numero) { quelAnimal(); return; }
    if (!F.compris) { noter(texte); autre(PAS_COMPRIS); return; }
    relire();
  }
  const grave = t => (A.signeGrave && A.signeGrave.est && A.signeGrave.est(t) ? A.signeGrave.html || '' : '');
  const dit = () => '<p class="sv-dit">Tu as dit : « ' + esc(F.texte) + ' »</p>';
  /* rien à relire : la phrase, le message, et les trois sorties */
  function autre(msg) {
    dessiner(dit() + grave(F.texte) + '<p class="sv-msg" role="status">' + esc(msg) + '</p>' + pied(false));
    sorties();
  }
  function quelAnimal() {
    dessiner(dit() + grave(F.texte) + '<p class="sv-msg" role="status">Tu parles de la ' + esc(numero) + ' ou de la ' + esc(F.numero) + ' ?</p>' +
      '<button type="button" class="sv-b sv-ici">De la ' + esc(numero) + '</button><button type="button" class="sv-b sv-autre">De la ' + esc(F.numero) + '</button>');
    clic('.sv-ici', () => { F.numero = numero; if (F.compris) relire(); else autre(PAS_COMPRIS); });
    clic('.sv-autre', () => { const n = F.numero; repos('Rien n\'est rempli. Ouvre la ' + n + ' pour lui noter ça.'); });
  }
  const pied = oui => '<div class="sv-pied">' + (oui ? '<button type="button" class="sv-b sv-juste">C\'est juste</button>' : '') +
    (micro() ? '<button type="button" class="sv-b sv-redire">Redire</button>' : '') + '<button type="button" class="sv-b sv-ecrire">Écrire</button>' +
    '<button type="button" class="sv-b sv-fermer">Annuler</button></div>';
  function sorties() {
    clic('.sv-redire', ecouter);
    clic('.sv-ecrire', () => ecrire(F ? F.texte : ''));
    clic('.sv-fermer', () => repos());
  }
  function relire() {
    const l = lignes(F);
    if (!l.length) { autre('Il ne reste rien. Redis-le, ou touche les boutons.'); return; }
    dessiner(dit() + grave(F.texte) + '<p class="sv-titre">J\'ai compris :</p><ul class="sv-liste">' +
      l.map((x, i) => '<li><button type="button" class="sv-ligne ' + (x.oui ? 'oui' : 'non') + '" data-i="' + i + '" aria-label="Retirer : ' + esc(x.texte) + '">' +
        '<span>' + (x.oui ? '✓' : '✗') + ' ' + esc(x.texte) + '</span><small>retirer</small></button></li>').join('') + '</ul>' + pied(true));
    el.querySelectorAll('.sv-ligne').forEach(b => b.addEventListener('click', () => {
      const x = l[+b.dataset.i];
      delete F[x.type][x.cle];
      F.compris = lignes(F).length > 0;
      relire();
    }));
    clic('.sv-juste', () => {
      const G = {compris: true, numero: F.numero, numeros: F.numeros.slice(), signes: Object.assign({}, F.signes), mesures: Object.assign({}, F.mesures), texte: F.texte};
      repos();
      if (o && typeof o.surFaits === 'function') o.surFaits(G);
    });
    sorties();
  }
  function noter(phrase) {
    if (ctx.demo || !ctx.api || (ctx.enLigne && !ctx.enLigne())) return;
    try { const x = ctx.api('assistant.noter', {phrase: phrase.slice(0, 300), intention: 'sante'}); if (x && x.catch) x.catch(() => {}); } catch (e) { /* rien */ }
  }
  repos();
}

const PHOTOS = [['LAIT', 'Lait au bol'], ['PIED', 'Pied'], ['BOUSES', 'Bouses']];
const GARDEES = {};          // « animal|session » → {LAIT: true} : le ✓ reste quand l'écran est redessiné
function photos(el, o) {
  if (!el) return;
  const ctx = (o && o.ctx) || {}, An = (o && o.An) || {}, animal = String(An.numero || '').trim();
  if (!animal || !ctx.photo || !ctx.api) { el.innerHTML = ''; return; }
  const faites = GARDEES[animal + '|' + (An.session || '')] = GARDEES[animal + '|' + (An.session || '')] || {};
  function repos(msg) {
    el.innerHTML = '<div class="sv sv-photos">' + PHOTOS.map(([k, t]) => '<button type="button" class="sv-b sv-ph" data-k="' + k + '">📷 ' + esc(t) + (faites[k] ? ' ✓' : '') + '</button>').join('') +
      (msg ? '<p class="sv-msg" role="status">' + esc(msg) + '</p>' : '') +
      '<p class="sv-note">La photo est gardée avec la vache. L\'appli ne fait pas de diagnostic sur une photo.</p></div>';
    el.querySelectorAll('.sv-ph').forEach(b => b.addEventListener('click', () => prendre(b.dataset.k)));
  }
  async function prendre(cle) {
    let ph = null;
    try { ph = await ctx.photo(); } catch (e) { repos(String((e && e.message) || 'Photo illisible.') + ' Reprends-la si tu veux.'); return; }
    if (!ph || !ph.base64) return;
    apercu(cle, ph, uid('ph'));
  }
  function apercu(cle, ph, id) {
    const titre = PHOTOS.find(x => x[0] === cle)[1];
    el.innerHTML = '<div class="sv sv-photos"><p class="sv-titre">' + esc(titre) + ' – ' + esc(animal) + '</p>' +
      '<img class="sv-apercu" alt="Photo : ' + esc(titre) + '" src="data:' + esc(ph.type || 'image/jpeg') + ';base64,' + ph.base64 + '">' +
      '<p class="sv-msg" role="status"></p><button type="button" class="sv-b sv-garder">Garder</button><button type="button" class="sv-b sv-refaire">Refaire</button>' +
      '<button type="button" class="sv-b sv-jeter">Sans photo</button></div>';
    el.querySelector('.sv-refaire').addEventListener('click', () => prendre(cle));
    el.querySelector('.sv-jeter').addEventListener('click', () => repos());
    const g = el.querySelector('.sv-garder');
    g.addEventListener('click', async () => {
      g.disabled = true;
      try {
        /* _id fabriqué à la prise de vue : un 2e toucher ou un renvoi ne fait qu'une photo. _file : part en arrière-plan. */
        const r = await ctx.api('sante.photo', {_ecriture: true, _file: true, _id: id, id: An.session || id, cle, animal, base64: ph.base64, type: ph.type || 'image/jpeg'});
        faites[cle] = true;
        repos(r && r.enAttente ? 'Photo gardée dans le téléphone. Elle part dès qu\'il y a du réseau.' : 'Photo gardée.');
      } catch (e) {
        g.disabled = false;
        const m = el.querySelector('.sv-msg'); if (m) m.textContent = 'Photo pas gardée : ' + String((e && e.message) || e) + ' Tu peux continuer sans photo.';
      }
    });
  }
  repos();
}

A.santeVocal = {bouton, comprendre, repondre, photos, LIBELLES};
if (typeof module !== 'undefined' && module.exports) module.exports = A.santeVocal;
})();
