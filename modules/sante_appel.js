/* « Appels santé » (APPLI-18, tâche 25) : APPELER (Kevin, Xavier, puis la clinique après 30 minutes sans réponse), quoi dire au
   téléphone, et l'avis du vétérinaire dit au micro ou écrit, relu avant d'être enregistré.
   - A.santeAppel.ouvrir(el, {An, Res}, o) : appelé par les écrans santé. o = {ctx, retour(), fini(), traiter: fn|null}
   - A.santeAppel.fiche(An, Res) : le texte à dire. A.santeAppel.lireAvis : fonction pure, sans IA (tests : require).
   - A.modules.sante_appel : l'écran où Kevin répond depuis sa notification.
   Règles : aucun numéro ni nom de vétérinaire ici (réglages sante.tel.*) ; l'appli n'invente ni dose ni délai : ce qui n'a pas été
   dit est en rouge « Redemande… » ; un avis vaut pour UNE vache ; rien n'est enregistré sans relecture ; tout marche sans réseau. */
(function () {
'use strict';

/* =====================================================================
   1. Lire l'avis (pur : aucun écran, aucun réseau)
   ===================================================================== */
const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const p2 = n => String(n).padStart(2, '0');
const jourIso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const jourPlus = (d, n) => jourIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12));

const NOMBRES = {zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60};
const DIZAINES = [20, 30, 40, 50, 60];
/* premiers mots de nom trop courants pour désigner un produit à eux seuls */
const MOTS_GENERIQUES = new Set('produit bolus huile cuivre colostrum pate prelevement rehydratant aimant talonnette vaccin pommade spray eau solution injectable poudre liquide'.split(' '));
/* mots d'une conversation avec le vétérinaire : jamais pris pour un nom de produit inconnu */
const VOCABULAIRE = new Set(('abord absolument ainsi alimentaire aliment alors animal anti antibiotique antibiotiques inflammatoire apres arriere attendre attention aucun aucune aussi autre autres avant avec avez avoir avis '
  + 'bien boire boit boiterie bonne bouche bouses caillots car cas cela celle celui ces cette chaleur chaque chez chose cinq clinique comme comment continuer continue continuez controle controler '
  + 'contre corps couchee coup couvrir crampe crampes cubes dans debut deja delai delais demain depuis dernier derniere deux devant diagnostic dire disons dites doit donc donne donner donnez dont dose doses '
  + 'droit drenche drencher elle elles encore enfle ensuite environ estomac etat etranger etre eventuellement examen faire fais faites faut femelle fievre fini foin fois fond fort forte '
  + 'gauche genisse gestante grave grosse gueule haut heure heures ici injecter injecte injectez injection injections intra intramammaire intramusculaire jamais jour jours jusque lait laisser lendemain '
  + 'mais malade mamelle mammite mange manger matin matrice maximum meilleur meme merci metrite mettre mets mettez mieux minimum moins mois moment muscle '
  + 'necessaire noter nous ordonnance oublie outre pareil parler partir pas passage passer pendant pense penser perfusion peau peut peux pied pieds piqure piqures pire plus plutot pneumonie poche poids point points pour pourquoi pouvez premier premiere prendre prenez prevenir produit produits prochaine prochain puis '
  + 'quand quantite quartier quartiers quatre que quel quelle quelque quelques qui quoi '
  + 'rappel rappeler rappelez rappelle reforme refaire refaites rentrer reprendre reprenez reprise respire respirer reste rester revenir revoir revoyez robot rumine rumination '
  + 'sans sauf seconde semaine seringue seringues seul seule seulement si soins soir sont sous suite suivant suivre sur surtout surveiller surveillez tank tant tarie temperature toujours tout toute toutes tous traire traite traiter traitez traitement traitements tres trop trois trayon trayons '
  + 'vache vaches veau veine venir verifier vers veterinaire veto viande voie voila voir votre vous vraiment '
  + 'millilitres millilitre grammes gramme litre litres comprime comprimes sachet sachets pipette pipettes bolus drench orale oral cutanee cutane intraveineuse veineuse mammaire '
  + 'lundi mardi mercredi jeudi vendredi samedi dimanche aujourd hui midi nuit zero septante nonante quarante cinquante soixante vingt trente quinze seize douze onze neuf huit sept dix six '
  + 'bonjour revoir madame monsieur allo oui non accord entendu parfait normal normale normalement possible impossible probablement surement infection douleur corne pansement parage boiter boite '
  + 'aimant prelevement echantillon analyse labo laboratoire temperatures degres degre ventre diarrhee toux tousse nez yeux oreilles bave abattue couchee debout avale marcher marche '
  + 'devrait pourrait faudra faudrait sera serait avons etait ete fait faite faits refait redonner redonne remettre remet ajouter ajoute ajoutez arreter arrete stopper stop changer change '
  + 'celles ceux leur leurs notre ensemble chacun chacune autant assez peu beaucoup vite rapidement tranquille tranquillement petit petite grand grande nouveau nouvelle vieux '
  + 'cote deplacement deplacer isoler isolez isole fraiche frais propre verifier verifiez gardez garder gardes paille velage delivrance separer separe separement '
  + 'derriere dessus dessous dedans dehors pres loin entre parce puisque lorsque pendant quoique donc ni ou et').split(/\s+/));
const DECLENCHEURS = new Set('faire fais faites fait mettre mets mettez donner donne donnez injecter injecte injectez continuer continue continuez reprendre reprenez refaire refaites redonner ajouter ajoute ajoutez remettre avec puis plus +'.split(' '));
const ARTICLES = new Set('du de d la le l un une'.split(' '));
const CONNECTEURS = new Set([',', 'et', '+', 'puis', 'avec', 'plus', 'de', 'du', 'la', 'le', 'd', 'a']);
const FIN_PHRASE = new Set(['.', ';', '!', '?']);

function decouper(texte) {
  const re = /[A-Za-zÀ-ÖØ-öø-ÿŒœ]+|\d+(?:[.,]\d+)?|[.;!?,+/\n]/g, out = [];
  let m;
  while ((m = re.exec(texte))) {
    const raw = m[0], n = raw === '\n' ? '.' : norm(raw).replace(/œ/g, 'oe');
    out.push({raw, n, debut: m.index, fin: m.index + raw.length});
  }
  /* nombres en lettres (« deux », « vingt huit ») → chiffres ; « un » reste aussi un article */
  for (let i = 0; i < out.length; i++) {
    const t = out[i];
    if (/^\d/.test(t.n)) { t.n = t.n.replace(',', '.'); t.num = true; continue; }
    if (NOMBRES[t.n] === undefined) continue;
    let v = NOMBRES[t.n];
    t.mot = t.n;
    let j = i + 1;
    if (DIZAINES.includes(v)) {
      if (out[j] && out[j].n === 'et' && out[j + 1] && NOMBRES[out[j + 1].n] === 1) j++;
      const u = out[j] && NOMBRES[out[j].n];
      if (u >= 1 && u <= 9) { v += u; t.fin = out[j].fin; out.splice(i + 1, j - i); }
    }
    t.n = String(v); t.num = true;
  }
  return out;
}

/* une lettre d'écart, pour les mots de plus de 6 lettres */
function proche(a, b) {
  if (a === b) return true;
  if (b.length <= 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, ecarts = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++ecarts > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return ecarts + (a.length - i) + (b.length - j) <= 1;
}

/* produits : [{nom, noms_horizon}] du paquet (ou objet id → produit) */
function noms(produits) {
  const liste = Array.isArray(produits) ? produits : Object.values(produits || {}), v = new Map();
  const ajouter = (texte, nom) => {
    const t = norm(texte).match(/[a-z]+|\d+/g);
    if (!t || !t.join('').length) return;
    const k = t.join(' ');
    if (!v.has(k)) v.set(k, {mots: t, noms: new Set()});
    v.get(k).noms.add(nom);
  };
  liste.forEach(p => {
    if (!p || !p.nom) return;
    ajouter(p.nom, p.nom);
    (p.noms_horizon || []).forEach(h => ajouter(h, p.nom));
    const sans = String(p.nom).replace(/\(.*?\)/g, ' ');
    ajouter(sans, p.nom);
    const premier = (norm(sans).match(/[a-z]+/) || [''])[0];
    if (premier.length >= 4 && !MOTS_GENERIQUES.has(premier)) ajouter(premier, p.nom);
  });
  return [...v.values()].sort((a, b) => b.mots.length - a.mots.length || b.mots.join('').length - a.mots.join('').length);
}
function trouverConnus(T, variantes) {
  const out = [];
  for (let i = 0; i < T.length; i++) {
    let pris = null;
    for (const v of variantes) {
      let j = i, k = 0;
      while (k < v.mots.length && T[j]) {
        if (k && T[j].n === '/') { j++; continue; }
        const mot = T[j].mot || T[j].n;
        if (!(mot === v.mots[k] || (v.mots[k].length > 6 && !T[j].num && proche(mot, v.mots[k])))) break;
        j++; k++;
      }
      if (k === v.mots.length) { pris = {v, fin: j - 1}; break; }
    }
    if (!pris) continue;
    const l = [...pris.v.noms];
    /* plusieurs produits pour ce mot : on garde le mot entendu, sans choisir */
    const dit = T.slice(i, pris.fin + 1).map(x => x.raw).join(' ');
    out.push({a: i, b: pris.fin, produit: l.length === 1 ? l[0] : dit.charAt(0).toUpperCase() + dit.slice(1), connu: true});
    i = pris.fin;
  }
  return out;
}
const motUnite = n => /^(ml|millilitres?|cc|l|litres?|g|grammes?|mg|seringues?|bolus|comprimes?|sachets?|pipettes?|doses?)$/.test(n);
function trouverInconnus(T, connus) {
  const pris = new Set();
  connus.forEach(p => { for (let i = p.a; i <= p.b; i++) pris.add(i); });
  const out = [], estProduit = i => pris.has(i);
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (pris.has(i) || t.num || t.n.length < 4 || !/^[a-z]+$/.test(t.n) || VOCABULAIRE.has(t.n) || motUnite(t.n)) continue;
    const av = T[i - 1], ap = T[i + 1], ap2 = T[i + 2];
    const debutPhrase = !av || FIN_PHRASE.has(av.n);
    let k = i - 1;
    while (T[k] && ARTICLES.has(T[k].n)) k--;
    const verbe = T[k];
    const oui = (verbe && DECLENCHEURS.has(verbe.n))
      || (verbe && k < i - 1 && verbe.n === ',' && (estProduit(k - 1) || out.some(p => p.b === k - 1)))
      || (ap && ap.num && ap2 && motUnite(ap2.n))
      || (ap && (ap.n === ',' || ap.n === 'et' || ap.n === '+') && (estProduit(i + 2) || (ap2 && !ap2.num && ap2.n.length >= 4 && !VOCABULAIRE.has(ap2.n))))
      || (av && (av.n === ',' || av.n === 'et' || av.n === '+') && (estProduit(i - 2) || out.some(p => p.b === i - 2)))
      || (!debutPhrase && t.raw.charAt(0) !== t.raw.charAt(0).toLowerCase());
    if (oui) out.push({a: i, b: i, produit: t.raw.charAt(0).toUpperCase() + t.raw.slice(1), connu: false});
  }
  return out;
}

/* texte normalisé « mot mot mot » + position de chaque mot, pour les expressions */
function chaine(T, exclus) {
  let s = '';
  const index = [];
  T.forEach((t, i) => { const m = exclus.has(i) ? '#' : t.n; for (let k = 0; k <= m.length; k++) index.push(i); s += m + ' '; });
  return {s: ' ' + s, index: [0].concat(index)};
}
/* cherche plusieurs expressions de gauche à droite ; ce qui est pris ne sert plus */
function balayer(T, exclus, regles, trouve) {
  for (;;) {
    const {s, index} = chaine(T, exclus);
    let mieux = null;
    regles.forEach((r, rang) => {
      const re = new RegExp('(?<= )(?:' + r.re.source + ')(?= )', 'g');
      let m;
      while ((m = re.exec(s))) {
        const a = index[m.index], b = index[m.index + m[0].length - 1];
        const v = r.v(m, a, b);
        if (v === null) continue;
        if (!mieux || a < mieux.a || (a === mieux.a && (b > mieux.b || (b === mieux.b && rang < mieux.rang)))) mieux = {a, b, v, rang};
        break;
      }
    });
    if (!mieux) return;
    for (let i = mieux.a; i <= mieux.b; i++) exclus.add(i);
    [].concat(mieux.v).forEach(v => trouve(Object.assign({a: mieux.a, b: mieux.b}, v)));
  }
}

const N = '(\\d+(?:\\.\\d+)?)', DUREE = '(jours?|j|heures?|h)';
const enJours = (n, u) => /^h/.test(u || '') ? Math.ceil(Number(n) / 24) : Number(n);
const champ = m => m === 'lait' ? 'delai_lait_j' : 'delai_viande_j';
const delai = (quoi, val) => quoi.map(q => ({type: champ(q), val}));
const RIEN = '(?:pas de|pas d|aucun|sans|0|0 jours? de)';
const LIEN = '(?: de| d| du| pour le| pour la| sur le| sur la| en| au)?';
const REGLES_DELAI = [
  {re: new RegExp(RIEN + ' (?:delai|attente)s?(?: d attente)?' + LIEN + ' (lait|viande) (?:ni|et)' + LIEN + '(?: la| le)? (lait|viande)'), v: m => delai([m[1], m[2]], 0)},
  {re: new RegExp(RIEN + ' (?:delai|attente)s?(?: d attente)?' + LIEN + ' (lait|viande)'), v: m => delai([m[1]], 0)},
  {re: new RegExp(RIEN + '(?: jours?)?' + LIEN + ' (lait|viande) (?:ni|et)' + LIEN + '(?: la| le)? (lait|viande)'), v: m => / (delai|jours?) |^(0|aucun|sans)/.test(m[0]) ? delai([m[1], m[2]], 0) : null},
  {re: new RegExp('(?:0|aucun) jours?' + LIEN + ' (lait|viande)'), v: m => delai([m[1]], 0)},
  {re: new RegExp('(?:delai|attente) (?:de |d )?(lait|viande) (?:est )?(?:nul|0)'), v: m => delai([m[1]], 0)},
  {re: new RegExp(N + ' ' + DUREE + '(?: d attente| de delai)?(?: de| d| pour le| pour la| sur le| sur la| en| au)(?: la| le)? (lait|viande)(?: (?:et|,)(?: de| pour la| pour le)?(?: la| le)? (lait|viande))?'),
    v: m => delai([m[3], m[4]].filter(Boolean), enJours(m[1], m[2]))},
  {re: new RegExp('(lait|viande)(?: (?:et|,)(?: la| le)? (lait|viande))?(?: :| d attente)?(?: est)?(?: de| a| pendant| c est)? ' + N + '(?: ' + DUREE + '| (traites?))?'),
    v: m => m[5] ? null : delai([m[1], m[2]].filter(Boolean), enJours(m[3], m[4]))}
];

function reglesDates(T, aujourdhui) {
  const controle = /^(rappel\w*|revoi\w*|revoy\w*|recontrol\w*|repass\w*|appel\w*|temperature|controle\w*|si)$/;
  /* « rappeler demain », « si pas mieux dans 48 heures » : ce n'est pas la prochaine piqûre */
  const quoi = a => {
    for (let i = a - 1; i >= 0 && i >= a - 6; i--) { const n = T[i].n; if (FIN_PHRASE.has(n) || n === ',') break; if (controle.test(n)) return 'revoir_le'; }
    return 'prochaine';
  };
  const dans = n => jourPlus(aujourdhui, n);
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  return [
    {re: /apres demain/, v: (m, a) => ({type: quoi(a), val: dans(2)})},
    {re: /demain(?: matin| soir)?/, v: (m, a) => ({type: quoi(a), val: dans(1)})},
    {re: /ce soir/, v: (m, a) => ({type: quoi(a), val: dans(0)})},
    {re: new RegExp('dans ' + N + ' ' + DUREE), v: (m, a) => ({type: quoi(a), val: dans(enJours(m[1], m[2]))})},
    {re: /(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/, v: (m, a) => ({type: quoi(a), val: dans((JOURS.indexOf(m[1]) - aujourdhui.getDay() + 6) % 7 + 1)})}
  ];
}
const REGLES_JOURS = [
  {re: /(?:1 jour sur 2|tous les 2 jours)/, v: () => ({type: 'tous_les_j', val: 2})},
  {re: /tous les 3 jours/, v: () => ({type: 'tous_les_j', val: 3})},
  {re: /(?:tous les jours|chaque jour|1 fois par jour|2 fois par jour)/, v: () => ({type: 'rythme', val: 1})},
  {re: /(?:depuis|il y a) \d+ (?:jours?|j)/, v: () => ({type: 'rien', val: 0})},
  {re: new RegExp('(?:pendant |durant |sur )?' + N + ' (?:jours?|j)(?: de suite| de traitement| d affilee)?'), v: m => ({type: 'jours', val: Number(m[1])})},
  {re: /(?:1 seule fois|en 1 (?:seule )?fois|1 fois|1 seule (?:injection|piqure)|en prise unique)/, v: () => ({type: 'jours', val: 1})}
];
const UNITES = u => /^(ml|millilitres?|cc|centimetres? cubes?)$/.test(u) ? 'mL' : /^(l|litres?)$/.test(u) ? 'L' : /^(g|grammes?)$/.test(u) ? 'g'
  : u === 'mg' ? 'mg' : /^seringue/.test(u) ? 'seringue' : u === 'bolus' ? 'bolus' : /^comprime/.test(u) ? 'comprimé' : /^sachet/.test(u) ? 'sachet' : /^pipette/.test(u) ? 'pipette' : 'dose';
const U = '(ml|millilitres?|cc|centimetres? cubes?|litres?|l|grammes?|g|mg|seringues?|bolus|comprimes?|sachets?|pipettes?|doses?)';
const REGLES_DOSE = [
  /* une dose au kilo n'est pas une dose pour cette bête : laissée vide */
  {re: new RegExp(N + ' ' + U + ' (?:/|par|pour) (?:\\d+(?:\\.\\d+)? )?(?:kg|kilos?)'), v: () => ({type: 'rien', val: 0})},
  {re: new RegExp(N + ' (?:piqures?|injections?) de ' + N + '(?: ' + U + ')?'), v: m => ({type: 'dose', val: Math.round(Number(m[1]) * Number(m[2]) * 100) / 100, unite: m[3] ? UNITES(m[3]) : '', points: Number(m[1])})},
  {re: new RegExp(N + ' ' + U), v: m => ({type: 'dose', val: Number(m[1]), unite: UNITES(m[2])})},
  {re: new RegExp('en ' + N + ' (?:piqures?|points?|fois)'), v: m => ({type: 'points', val: Number(m[1])})}
];
const REGLES_VOIE = [
  ['muscle', /(?:intra ?musculaire|im|(?:dans|en) (?:le )?muscle|muscle)/],
  ['peau', /(?:sous (?:la )?peau|sous cutanee?|sc)/],
  ['veine', /(?:intra ?veineuse|iv|(?:dans|en) (?:la )?veine|veine)/],
  ['bouche', /(?:par (?:la )?(?:bouche|gueule)|voie orale|orale?|per os|en drench)/],
  ['quartier', /(?:intra ?mammaire|dans (?:le|les|chaque) (?:quartiers?|trayons?|pis|mamelle)(?: (?:avant|arriere) (?:droit|gauche))?)/]
].map(([val, re]) => ({re, v: () => ({type: 'voie', val})}));

function lireAvis(texte, produits, maintenant) {
  const brut = String(texte == null ? '' : texte).trim(), auj = maintenant ? new Date(maintenant) : new Date();
  const T = decouper(brut), connus = trouverConnus(T, noms(produits));
  const prods = connus.concat(trouverInconnus(T, connus)).sort((a, b) => a.a - b.a);
  const exclus = new Set(), vals = [];
  prods.forEach(p => { for (let i = p.a; i <= p.b; i++) exclus.add(i); });
  const prendre = v => vals.push(v);
  balayer(T, exclus, REGLES_DELAI, prendre);
  balayer(T, exclus, reglesDates(T, auj), prendre);
  balayer(T, exclus, REGLES_DOSE.slice(0, 2), prendre);
  balayer(T, exclus, REGLES_JOURS, prendre);
  balayer(T, exclus, REGLES_DOSE.slice(2), prendre);
  balayer(T, exclus, REGLES_VOIE, prendre);
  vals.sort((a, b) => a.a - b.a);

  /* phrases, « continuer », listes sans rien entre les produits */
  let phrase = 0;
  const ph = T.map(t => { const n = phrase; if (FIN_PHRASE.has(t.n)) phrase++; return n; });
  prods.forEach(p => {
    p.phrase = ph[p.a];
    for (let i = p.a - 1; i >= 0 && ph[i] === p.phrase; i--) {
      if (/^continu/.test(T[i].n)) { p.continuer = true; break; }
      if (/^(ajout|fai|mett|mets|donn|inject)/.test(T[i].n)) break;
    }
  });
  let groupe = [];
  prods.forEach((p, k) => {
    const q = prods[k - 1];
    const colle = q && q.phrase === p.phrase && !vals.some(v => v.a > q.b && v.b < p.a) && T.slice(q.b + 1, p.a).every(t => CONNECTEURS.has(t.n));
    if (!colle) groupe = [];
    groupe.push(p); p.groupe = groupe;
  });
  const global = (v) => {
    for (let i = 0; i < T.length; i++) {
      if (ph[i] !== ph[v.a]) continue;
      if (/^chacune?$/.test(T[i].n) || ((T[i].n === 'les' || T[i].n === 'pour') && T[i + 1] && (T[i + 1].mot === 'deux' || T[i + 1].mot === 'trois') && !(T[i + 2] && /^jours?$/.test(T[i + 2].n)))
        || (T[i].n === 'pour' && T[i + 1] && /^(tout|tous)$/.test(T[i + 1].n))) return true;
    }
    return false;
  };
  const lignes = prods.map(p => ({produit: p.produit, produit_connu: p.connu, dose: null, unite: '', points: null, voie: '', jours: null, tous_les_j: null,
    prochaine: '', delai_lait_j: null, delai_viande_j: null, sans_lait: false, continuer: !!p.continuer}));
  const doute = lignes.map(() => new Set());
  let revoir = '';
  const poser = (k, champNom, val) => {
    const l = lignes[k];
    if (doute[k].has(champNom)) return;
    if (l[champNom] === null || l[champNom] === '') l[champNom] = val;
    else if (l[champNom] !== val) { l[champNom] = champNom === 'voie' || champNom === 'prochaine' || champNom === 'unite' ? '' : null; doute[k].add(champNom); }
  };
  vals.forEach(v => {
    if (v.type === 'rien' || v.type === 'rythme') return;
    if (v.type === 'revoir_le') { revoir = v.val; return; }
    if (!prods.length) return;
    let cibles = [];
    let avant = -1;
    prods.forEach((p, k) => { if (p.b < v.a) avant = k; });
    /* « 20 mL de X » : la dose va à X */
    let j = v.b + 1;
    while (T[j] && (T[j].n === 'de' || T[j].n === 'd')) j++;
    const suivant = prods.findIndex(p => p.a === j), deX = v.type === 'dose' && suivant >= 0 && j > v.b + 1;
    if (prods.length === 1) cibles = [0];
    else if (deX) cibles = [suivant];
    else if (global(v)) cibles = prods.map((p, k) => k);
    else if (v.type === 'dose' || v.type === 'voie' || v.type === 'points') {
      /* sinon au produit cité juste avant */
      if (avant >= 0 && prods[avant].phrase === ph[v.a]) cibles = [avant];
      else if (suivant >= 0) cibles = [suivant];
    } else if (avant >= 0 && prods[avant].phrase === ph[v.a] && prods[avant].groupe.length === 1) cibles = [avant];
    cibles.forEach(k => {
      if (v.type === 'dose') { poser(k, 'dose', v.val); if (v.unite) poser(k, 'unite', v.unite); if (v.points) poser(k, 'points', v.points); }
      else poser(k, v.type, v.val);
    });
  });
  /* consigne : les phrases qui disent quoi surveiller ou quand rappeler, telles quelles */
  const consignes = brut.split(/(?<=[.;!?])\s+|\n+/).filter(s => /rappel|revoi|revoy|surveill|temperature|recontrol|attendre|echantillon|pas mieux|aimant|\bsi\b/.test(norm(s)));
  return {par: 'veterinaire', brut, lignes, consigne: consignes.join(' ').slice(0, 600), revoir_le: revoir};
}

/* ce qui manque : même règle que le serveur (SanteAppel.gs › santeAppelManque_) */
const vide = x => x === null || x === undefined || x === '';
function manqueLigne(x) {
  const m = [], n = x.produit ? ' (' + x.produit + ')' : '';
  if (!x.produit) m.push('Redemande le nom du produit');
  if (vide(x.dose)) m.push('Redemande la dose' + n); else if (!x.unite) m.push('Redemande l\'unité de la dose' + n);
  if (!x.voie) m.push('Redemande la voie' + n);
  if (vide(x.jours)) m.push('Redemande le nombre de jours' + n);
  if (!vide(x.jours) && x.jours > 1 && !x.prochaine) m.push('Redemande quand faire la prochaine' + n);
  if (!x.sans_lait && vide(x.delai_lait_j)) m.push('Redemande le délai de lait' + n);
  if (vide(x.delai_viande_j)) m.push('Redemande le délai de viande' + n);
  return m;
}
const manque = avis => !(avis.lignes || []).length ? (avis.sans_produit ? [] : ['Redemande les produits']) : [].concat(...avis.lignes.map(manqueLigne));

if (typeof window === 'undefined') { if (typeof module !== 'undefined') module.exports = {lireAvis, manque}; return; }

/* =====================================================================
   2. Les écrans
   ===================================================================== */
const A = window.ARVORIK = window.ARVORIK || {};
A.modules = A.modules || {};

const PREFIXE = 'arvorik_s6_appel_';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const clePers = s => norm(s).replace(/h/g, '').replace(/(.)\1/g, '$1').trim();
const memoire = {};                                   // secours si le téléphone ne peut plus rien garder
const lire = id => { try { return JSON.parse(localStorage.getItem(PREFIXE + id) || 'null') || memoire[id] || null; } catch (e) { return memoire[id] || null; } };
const garder = r => { memoire[r.id] = r; try { localStorage.setItem(PREFIXE + r.id, JSON.stringify(r)); } catch (e) { /* gardé en mémoire */ } };
function tous() {
  const l = [];
  try {
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIXE)) { const r = lire(k.slice(PREFIXE.length)); if (r) l.push(r); } }
  } catch (e) { return Object.values(memoire); }
  l.filter(r => Date.now() - r.ouvert > 7 * 864e5).forEach(r => { try { localStorage.removeItem(PREFIXE + r.id); } catch (e) { /* rien */ } });
  return l.filter(r => Date.now() - r.ouvert <= 7 * 864e5);
}
const nouvelId = () => 'ap' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function reg(ctx, cle, def) {
  try { const v = ctx.reglage(cle, def); return v === undefined || v === null || v === '' ? def : v; } catch (e) { return def; }
}
const attenteMin = ctx => { const n = Number(String(reg(ctx, 'sante.appel.attente_min', 30)).replace(',', '.')); return n > 0 ? n : 30; };
const liste = v => (Array.isArray(v) ? v : String(v || '').split(/\s*[;,]\s*/)).map(x => String(x).trim()).filter(Boolean);
const direction = ctx => ['Kevin'].concat(liste(reg(ctx, 'sante.v6.direction', 'Xavier')).filter(p => clePers(p) !== 'kevin'));
const moi = ctx => (ctx.utilisateur || {}).prenom || '';
const estMoi = (ctx, p) => clePers(p) === clePers(moi(ctx)) || (clePers(p) === 'kevin' && (ctx.utilisateur || {}).role === 'kevin');
const enDirection = ctx => direction(ctx).some(p => estMoi(ctx, p));
const tel = (ctx, qui) => String(reg(ctx, 'sante.tel.' + norm(qui).split(' ')[0], '')).replace(/[^\d+]/g, '');
const absente = (ctx, e) => (ctx.actionAbsente ? ctx.actionAbsente(e) : /Action inconnue/i.test(String(e && e.message)));

const frN = n => String(n).replace('.', ',');
const jourFr = (s, an) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + (an ? '/' + m[1] : '') : ''; };
const heureFr = s => { const d = new Date(s); return isNaN(d) ? '' : d.getHours() + ' h ' + p2(d.getMinutes()); };
const VOIES = {muscle: 'dans le muscle', peau: 'sous la peau', veine: 'en veine', bouche: 'par la bouche', quartier: 'dans le quartier'};
const VEINE = 'En veine : pas par un salarié. C\'est le vétérinaire, Kevin ou Xavier.';
const LAIT_INCONNU = 'Garde le lait séparé jusqu\'à ce qu\'on sache.';
const catNom = c => ({veau: 'Veau', genisse: 'Génisse'}[c] || 'Vache');
const article = (c, n) => (c === 'veau' ? 'le veau ' : 'la ') + n;

/* ---------- quoi dire au téléphone ---------- */
function soinsTexte(donnes) {
  const g = new Map();
  (donnes || []).forEach(d => {
    if (!d || !d.produit) return;
    const k = d.produit + '|' + (d.dose || '') + '|' + (d.voie || '');
    if (!g.has(k)) g.set(k, {d, jours: []});
    const j = jourFr(d.date); if (j && !g.get(k).jours.includes(j)) g.get(k).jours.push(j);
  });
  return [...g.values()].map(({d, jours}) => {
    const j = jours.sort((a, b) => a.split('/').reverse().join('').localeCompare(b.split('/').reverse().join(''))).map(x => 'le ' + x);
    const dates = !j.length ? ' (date pas notée)' : ' ' + (j.length > 1 ? j.slice(0, -1).join(', ') + ' et ' + j[j.length - 1] : j[0]);
    return d.produit + (d.dose ? ' ' + d.dose : ' (dose pas notée)') + (d.voie ? ' ' + (VOIES[d.voie] || d.voie) : '') + dates;
  });
}
function fiche(An, Res) {
  An = An || {}; Res = Res || {};
  const a = An.animal || {}, cat = An.cat || a.categorie || 'vache', l = [];
  const t = [catNom(cat) + ' ' + (An.numero || a.numero || '?')];
  const age = a.age_j;
  if (cat !== 'vache') t.push(age === null || age === undefined ? 'âge : on ne sait pas' : age < 90 ? age + ' jours' : Math.floor(age / 30.4) + ' mois');
  else {
    t.push(vide(a.jours_lactation) ? 'jours de lait : on ne sait pas' : a.jours_lactation + ' jours de lait');
    t.push(vide(a.lactation) ? 'lactation : on ne sait pas' : a.lactation + (a.lactation === 1 ? 're' : 'e') + ' lactation');
    if (a.tarie === true) t.push('tarie');
  }
  l.push(t.join(', ') + '.');
  if (cat !== 'veau') {
    const j = vide(a.gestation_j) ? null : a.gestation_j;
    l.push('Gestation : ' + (a.gestante === true ? 'pleine' + (j !== null ? ' de ' + j + ' jours' : '')
      : a.inseminee === true ? 'inséminée' + (j !== null ? ' il y a ' + j + ' jours' : '') + ', pas confirmée pleine'
      : a.gestante === false ? 'pas pleine' : 'on ne sait pas') + '.');
  }
  if (Res.raison) l.push('On appelle pour : ' + String(Res.raison).replace(/\.$/, '') + '.');
  const pre = An.prediag && typeof An.prediag === 'object' ? An.prediag.texte : An.prediag;
  l.push('On pense à : ' + (pre ? String(pre).replace(/^pré-?diagnostic\s*:\s*/i, '').replace(/\.$/, '') : 'on ne sait pas') + '.');
  const vu = (An.vu || []).filter(x => x && (x.q || x.r)).map(x => x.q ? x.q + ' ' + (x.r || '?') : x.r);
  l.push('Vu : ' + (vu.length ? vu.join(' ; ') : 'rien de noté') + '.');
  const m = An.mesures || {}, temp = [];
  const rect = !vide(m.temperature_rectale) ? m.temperature_rectale : m.temp_rectale, vag = !vide(m.temperature_vaginale) ? m.temperature_vaginale : m.temp_vaginale;
  if (!vide(rect)) temp.push(frN(rect) + ' °C (rectale)');
  if (!vide(vag)) temp.push(frN(vag) + ' °C (vaginale)');
  l.push('Température : ' + (temp.length ? temp.join(', ') : 'pas prise') + '.');
  const soins = soinsTexte(An.donnes);
  l.push('Déjà donné : ' + (soins.length ? soins.join(' ; ') : 'rien de noté') + '.');
  if (cat !== 'veau') l.push('Aimant : ' + ((An.aimants || []).length ? 'donné le ' + An.aimants.map(x => jourFr(x, true)).join(' et le ') : 'aucun noté') + '.');
  const vaccins = soinsTexte((An.donnes || []).filter(d => d && /vaccin|coxevac|bovilis|bovigrip|btvpur|bultavo/i.test(d.produit || '')));
  l.push('Vaccin récent : ' + (vaccins.length ? vaccins.join(' ; ') : 'pas noté') + '.');
  return l.join('\n');
}

/* ---------- envois ---------- */
const serveurId = r => r.srv || r.id;
/* un événement : l'identifiant et l'heure sont fabriqués une fois ; retoucher le même bouton ne fait pas une 2e ligne */
async function evenement(ctx, r, evenementNom, plus, cle) {
  r.ev = r.ev || {};
  const k = cle || evenementNom;
  const e = r.ev[k] = r.ev[k] || {id: r.id + '-' + k.replace(/[^\w]/g, ''), quand: Date.now(), parti: false};
  garder(r);
  if (e.parti) return true;
  try {
    await ctx.api('sante.appel_evenement', Object.assign({appel: serveurId(r), evenement: evenementNom, quand: e.quand, _ecriture: true, _id: e.id}, plus || {}));
    e.parti = true; garder(r);
    return true;
  } catch (x) { r.probleme = absente(ctx, x) ? 'absent' : String((x && x.message) || x); garder(r); return false; }
}
const ENVOIS = new Set();
async function ouvrirAppel(ctx, r) {
  if (r.envoi || ENVOIS.has(r.id)) return;
  ENVOIS.add(r.id);
  try {
    const An = r.An, Res = r.Res;
    const rep = await ctx.api('sante.appel_ouvrir', {id: r.id, animal: r.animal, categorie: r.cat, raison: r.raison, urgent: !!Res.urgent, direct: !!Res.direct,
      carte: Res.carte || '', diagnostic: An.session || '', fiche: fiche(An, Res), _ecriture: true, _id: r.id});
    if (rep && rep.enAttente) r.envoi = 'attente';
    else { r.envoi = 'ok'; if (rep && rep.id && rep.id !== r.id) r.srv = rep.id; r.prevenus = (rep && rep.prevenus) || []; }
    r.probleme = '';
  } catch (x) { r.probleme = absente(ctx, x) ? 'absent' : String((x && x.message) || x); }
  finally { ENVOIS.delete(r.id); }
  garder(r);
}

/* ---------- l'appel en cours sur ce téléphone ---------- */
function trouverOuCreer(ctx, An, Res) {
  const animal = String(An.numero || (An.animal || {}).numero || ''), raison = String(Res.raison || '').slice(0, 200);
  let r = tous().filter(x => x.animal === animal && x.raison === raison && !x.clos && x.prenom === moi(ctx) && Date.now() - x.ouvert < 12 * 3600e3).sort((a, b) => b.ouvert - a.ouvert)[0];
  if (r) { r.An = An; r.Res = Res; }
  else r = {id: nouvelId(), animal, cat: An.cat || (An.animal || {}).categorie || 'vache', raison, ouvert: Date.now(), prenom: moi(ctx), envoi: '', An, Res};
  garder(r);
  return r;
}

/* ---------- écran « APPELER » ---------- */
const cible = (e, sel) => { const b = e.target.closest(sel || '[data-a]'); return b && b.closest('.sapp') ? b : null; };
/* on rend l'écran à l'appelant : nos écouteurs et le compte s'arrêtent */
function sortir(el) { clearTimeout(el.sappMinuterie); el.onclick = el.oninput = el.onchange = null; }
const affiche = el => el.isConnected && !!el.querySelector('[data-ecran="appel"]');
const bouton = (a, texte, classe, plus) => `<button type="button" class="sapp-b ${classe || ''}" data-a="${a}" ${plus || ''}>${texte}</button>`;
function ouvrir(el, entree, o) {
  const ctx = o.ctx, An = Object.assign({}, entree.An), Res = Object.assign({}, entree.Res);
  const r = o.appel || trouverOuCreer(ctx, An, Res);
  ecran(el, r, o);
  ouvrirAppel(ctx, r).then(() => { if (affiche(el)) ecran(el, r, o); });
  relireServeur(ctx, r).then(oui => { if (oui && affiche(el)) ecran(el, r, o); });
}
/* la réponse de Kevin et l'avis déjà noté (sans réseau : rien ne change) */
async function relireServeur(ctx, r) {
  try {
    const rep = await ctx.api('sante.appels', {id: serveurId(r)});
    const a = rep && (rep.appels || [])[0];
    if (!a) return false;
    r.serveur = {etat: a.etat, reponse: a.reponse, reponse_par: a.reponse_par, texte: a.texte, manque: a.manque || []};
    if (a.avis && !(ctx.enAttente && ctx.enAttente() > 0)) { r.avis = a.avis; r.manque = a.manque || []; }   // un avis pas encore parti fait foi
    if (a.donnes && a.donnes.length && !(r.An.donnes || []).length) r.An.donnes = a.donnes;
    if (a.etat === 'clos') r.clos = true;
    garder(r);
    return true;
  } catch (e) { return false; }
}
const REPONSE_TXT = {traiter: 'Traiter', attendre: 'Attendre', j_arrive: 'Il arrive'};
function minutesSansReponse(r) { return r.sansRep ? Math.floor((Date.now() - r.sansRep) / 60000) : null; }

function ecran(el, r, o) {
  const ctx = o.ctx, Res = r.Res || {}, att = attenteMin(ctx), min = minutesSansReponse(r), passe = min !== null && min >= att;
  const autres = direction(ctx).filter(p => !estMoi(ctx, p)), soiDirection = enDirection(ctx), enLigne = !ctx.enLigne || ctx.enLigne();
  const bTel = (qui, titre, classe) => {
    const n = tel(ctx, qui);
    return n ? `<a class="sapp-b sapp-tel ${classe || ''}" href="tel:${esc(n)}" data-a="tel" data-qui="${esc(qui)}">☎ ${esc(titre)}</a>`
      : `<span class="sapp-b sapp-off ${classe || ''}">☎ ${esc(titre)}<small>numéro pas encore réglé</small></span>`;
  };
  const clinique = Res.direct || Res.urgent || passe || soiDirection;
  const veto = clinique ? bTel('clinique', passe ? 'Appeler la clinique' : 'La clinique', passe || Res.direct ? 'sapp-rouge' : '') : '';
  const dir = autres.map(p => bTel(p, p, passe || Res.direct ? '' : 'sapp-rouge')).join('');
  const prevenus = r.envoi === 'attente' || (!r.envoi && !enLigne) ? 'Pas de réseau : appelle. Le message partira plus tard.'
    : r.envoi === 'ok' ? (autres.length ? autres.join(' et ') + (autres.length > 1 ? ' sont prévenus.' : ' est prévenu.') : '')
    : r.probleme ? 'Le message n\'est pas parti : appelle.' : 'Envoi du message…';
  const s = r.serveur || {};
  const reponse = s.reponse || s.texte ? `<div class="sapp-rep">${esc(s.reponse_par || 'Réponse')} : <b>${esc(REPONSE_TXT[s.reponse] || s.texte)}</b>${s.reponse && s.texte ? `<br>${esc(s.texte)}` : ''}</div>` : '';
  el.innerHTML = `<div class="sapp" data-ecran="appel">
    ${o.retour ? bouton('retour', '‹ Retour', 'sapp-retour') : ''}
    <h2>APPELER</h2>
    <p class="sapp-tete"><b>${esc(r.animal)}</b>${r.raison ? ' · ' + esc(r.raison) : ''}</p>
    <p class="sapp-etat" role="status">${esc(prevenus)}</p>
    ${reponse}${s.reponse === 'traiter' && o.traiter ? bouton('traiter', 'Traiter', 'sapp-vert') : ''}
    ${Res.direct ? '<p class="sapp-direct">Appelle le vétérinaire directement.</p>' : ''}
    <div class="sapp-tels">${Res.direct || passe ? veto + dir : dir + veto}</div>
    ${bouton('sans_reponse', 'Pas de réponse')}
    ${min !== null ? `<p class="sapp-compte${passe ? ' sapp-rouge-txt' : ''}" id="sappCompte">Pas de réponse depuis ${min} min.${passe ? '' : ` À ${att} min : la clinique.`}</p>` : ''}
    <h3>Quoi dire au téléphone</h3>
    <div class="sapp-fiche">${esc(fiche(r.An, Res))}</div>
    ${bouton('copier', 'Copier', 'sapp-petit')}
    ${r.avis ? blocAvis(r) : ''}
    ${bouton('avis', r.avis ? 'Compléter l\'avis' : '🎤 Noter l\'avis du vétérinaire', 'sapp-fort')}
    ${soiDirection ? '' : bouton('repondu', esc(autres.join(' ou ')) + ' m\'a répondu')}
  </div>`;
  el.onclick = e => toucher(e, el, r, o);
  el.oninput = el.onchange = null;
  clearTimeout(el.sappMinuterie);
  const compter = () => {
    if (!affiche(el)) return;
    if (minutesSansReponse(r) >= att) return ecran(el, r, o);
    el.querySelector('#sappCompte').textContent = `Pas de réponse depuis ${minutesSansReponse(r)} min. À ${att} min : la clinique.`;
    el.sappMinuterie = setTimeout(compter, 15000);
  };
  if (r.sansRep && !passe) el.sappMinuterie = setTimeout(compter, 15000);
}
function blocAvis(r) {
  const m = manque(r.avis), lait = phrasesLait(r.avis);
  return `<div class="sapp-note"><b>Avis noté</b>${(r.avis.lignes || []).map(x => `<p>${esc(resumeLigne(x))}</p>`).join('')}
    ${r.avis.consigne ? `<p>${esc(r.avis.consigne)}</p>` : ''}${m.map(x => `<p class="sapp-manque">${esc(x)}</p>`).join('')}${lait.map(x => `<p class="sapp-alerte">${esc(x)}</p>`).join('')}
    <p>Cet avis est pour ${esc(article(r.cat, r.animal))} seulement.</p></div>`;
}
function resumeLigne(x) {
  return [x.produit || 'Produit ?', !vide(x.dose) ? frN(x.dose) + ' ' + (x.unite || '(unité ?)') : '', x.points > 1 ? 'en ' + x.points + ' piqûres' : '', VOIES[x.voie] || '',
    !vide(x.jours) ? x.jours + ' jour' + (x.jours > 1 ? 's' : '') : '', x.tous_les_j > 1 ? 'un jour sur ' + x.tous_les_j : '', x.prochaine ? 'prochaine le ' + jourFr(x.prochaine) : '',
    !x.sans_lait && !vide(x.delai_lait_j) ? 'lait ' + x.delai_lait_j + ' j' : '', !vide(x.delai_viande_j) ? 'viande ' + x.delai_viande_j + ' j' : '', x.produit_connu === false ? 'produit à vérifier' : ''].filter(Boolean).join(' · ');
}
function phrasesLait(avis) {
  const l = (avis.lignes || []).filter(x => !x.sans_lait);
  const out = [];
  if (l.some(x => vide(x.delai_lait_j))) out.push(LAIT_INCONNU);
  else { const max = Math.max(0, ...l.map(x => Number(x.delai_lait_j))); if (max > 0) out.push('Garde le lait séparé : ' + frN(max) + ' jour' + (max > 1 ? 's' : '') + ' après la dernière (dit par le vétérinaire).'); }
  if ((avis.lignes || []).some(x => x.voie === 'veine') || /\bveine\b|intraveineu/.test(norm(avis.brut))) out.push(VEINE);
  return out;
}

async function toucher(e, el, r, o) {
  const b = cible(e); if (!b) return;
  const ctx = o.ctx, a = b.dataset.a;
  if (a === 'tel') {                                      // le lien ouvre le téléphone ; on note seulement qui a été appelé
    const qui = b.dataset.qui;
    if (qui !== 'clinique') r.qui = qui;
    evenement(ctx, r, qui === 'clinique' ? 'clinique' : 'appele', {texte: qui}, qui === 'clinique' ? 'clinique' : 'appele_' + norm(qui));
    return;
  }
  if (a === 'retour') { sortir(el); return o.retour(); }
  if (a === 'sans_reponse') {
    if (!r.sansRep) { r.sansRep = Date.now(); garder(r); evenement(ctx, r, 'pas_de_reponse'); }
    return ecran(el, r, o);
  }
  if (a === 'copier') {
    try { await navigator.clipboard.writeText(fiche(r.An, r.Res)); b.textContent = 'Copié'; } catch (x) { b.textContent = 'Copie impossible : lis le texte'; }
    return;
  }
  if (a === 'avis') return ecranAvis(el, r, o);
  if (a === 'repondu') return ecranRepondu(el, r, o);
  if (a === 'traiter') return traiter(el, r, o);
}
async function traiter(el, r, o) {
  const m = r.avis ? manque(r.avis) : [];
  if (!m.length) { r.clos = true; garder(r); await evenement(o.ctx, r, 'clos', {texte: 'traiter'}); }
  sortir(el);
  o.traiter();
}

/* ---------- « Kevin ou Xavier m'a répondu » ---------- */
function ecranRepondu(el, r, o) {
  const ctx = o.ctx, autres = direction(ctx).filter(p => !estMoi(ctx, p));
  clearTimeout(el.sappMinuterie);
  el.innerHTML = `<div class="sapp">${bouton('appel', '‹ Retour', 'sapp-retour')}
    <h2>${esc(r.animal)} : la réponse</h2>
    <p>C'est qui ?</p><div class="sapp-choix">${autres.map(p => bouton('qui', esc(p), '', `data-qui="${esc(p)}" aria-pressed="${r.qui === p}"`)).join('')}</div>
    <p>Quoi ?</p>
    ${o.traiter ? bouton('rep', 'Traiter', 'sapp-rep-b sapp-vert', 'data-rep="traiter"') : ''}
    ${bouton('rep', 'Attendre', 'sapp-rep-b', 'data-rep="attendre"')}
    ${bouton('rep', 'Il arrive', 'sapp-rep-b', 'data-rep="j_arrive"')}
    ${bouton('autre', 'Autre : 🎤', 'sapp-rep-b')}
    <div id="sappAutre" class="sapp-cache"><textarea id="sappTexte" rows="3" aria-label="Ce qu'il a dit"></textarea>${bouton('envoyer', 'Noter', 'sapp-fort')}</div>
    <p class="sapp-etat" role="status"></p></div>`;
  el.oninput = el.onchange = null;
  el.onclick = async e => {
    const b = cible(e); if (!b) return;
    const a = b.dataset.a;
    if (a === 'appel') return ecran(el, r, o);
    if (a === 'qui') { r.qui = b.dataset.qui; garder(r); el.querySelectorAll('[data-a="qui"]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
    if (a === 'autre') { el.querySelector('#sappAutre').classList.remove('sapp-cache'); return dicterDans(ctx, el.querySelector('#sappTexte'), el.querySelector('.sapp-etat')); }
    const rep = a === 'rep' ? b.dataset.rep : '', texte = a === 'envoyer' ? el.querySelector('#sappTexte').value.trim() : '';
    if (!rep && !texte) return;
    r.nRep = (r.nRep || 0) + (r.dernierRep === rep + texte ? 0 : 1); r.dernierRep = rep + texte;
    r.serveur = {reponse: rep, texte, reponse_par: r.qui || 'Réponse'};
    const ok = await evenement(ctx, r, 'reponse', {reponse: rep, texte, dit_par: r.qui || ''}, 'reponse' + r.nRep);
    if (!ok && ctx.bandeau) ctx.bandeau('La réponse n\'est pas notée : ' + (r.probleme === 'absent' ? 'le serveur n\'est pas à jour.' : r.probleme), 'w');
    if (rep === 'traiter') return traiter(el, r, o);
    ecran(el, r, o);
  };
}
async function dicterDans(ctx, champTexte, etat) {
  if (!ctx.dicter || (ctx.dicteePossible && !ctx.dicteePossible())) { etat.textContent = 'Pas de micro ici : écris.'; champTexte.focus(); return false; }
  etat.textContent = 'Parle…';
  const avant = champTexte.value.trim();
  try {
    const t = await ctx.dicter({surPartiel: x => { champTexte.value = (avant ? avant + '. ' : '') + x; }});
    champTexte.value = (avant && t ? avant + '. ' : avant) + t;
    etat.textContent = '';
    champTexte.dispatchEvent(new Event('input', {bubbles: true}));
    return !!t;
  } catch (x) { etat.textContent = x.message || 'Micro impossible : écris.'; return false; }
}

/* ---------- l'avis du vétérinaire ---------- */
async function produitsDuPaquet(ctx) {
  try { const P = A.sante6 && A.sante6.ecran ? await A.sante6.ecran.paquet(ctx, 1500) : null; return Object.values((P && P.produits) || {}); } catch (e) { return []; }
}
/* le nouveau texte complète l'avis déjà là : le produit redit est remplacé case par case, les autres restent */
function completer(ancien, neuf) {
  if (!ancien) return neuf;
  const lignes = (ancien.lignes || []).map(x => Object.assign({}, x));
  neuf.lignes.forEach(n => {
    const x = lignes.find(y => norm(y.produit) === norm(n.produit));
    if (!x) { lignes.push(n); return; }
    Object.keys(n).forEach(k => { if (!vide(n[k]) && n[k] !== false) x[k] = n[k]; });
  });
  /* « le délai de lait c'est 6 jours » redit seul : il complète la seule ligne de l'avis */
  return Object.assign({}, ancien, {brut: [ancien.brut, neuf.brut].filter(Boolean).join('\n'), lignes, consigne: neuf.consigne || ancien.consigne, revoir_le: neuf.revoir_le || ancien.revoir_le});
}
function ecranAvis(el, r, o) {
  const ctx = o.ctx;
  clearTimeout(el.sappMinuterie);
  if (r.brouillon) return ecranRelire(el, r, o);
  el.innerHTML = `<div class="sapp">${bouton('appel', '‹ Retour', 'sapp-retour')}
    <h2>Avis pour ${esc(article(r.cat, r.animal))}</h2>
    ${bouton('micro', '🎤 Parler', 'sapp-micro')}
    <p class="sapp-aide">Dis le produit, la dose, la voie, combien de jours, quand la prochaine, le délai de lait et de viande.</p>
    <textarea id="sappTexte" rows="5" aria-label="Avis écrit" placeholder="Ou écris ici">${esc(r.texte || '')}</textarea>
    ${bouton('lire', r.avis ? 'Ajouter à l\'avis' : 'Lire ce qui est écrit', 'sapp-fort')}
    ${r.avis ? bouton('corriger', 'Corriger les cases') : ''}
    <p class="sapp-etat" role="status"></p></div>`;
  const champTexte = el.querySelector('#sappTexte');
  el.oninput = () => { r.texte = champTexte.value; garder(r); };
  el.onchange = null;
  const comprendre = async () => {
    const produits = await produitsDuPaquet(ctx);
    r.brouillon = completer(r.avis, lireAvis(champTexte.value, produits));
    r.brouillon.id = '';
    r.texte = ''; garder(r);
    ecranRelire(el, r, o);
  };
  el.onclick = async e => {
    const b = cible(e); if (!b) return;
    const a = b.dataset.a;
    if (a === 'appel') return o.revenir ? o.revenir() : ecran(el, r, o);
    if (a === 'micro') { if (await dicterDans(ctx, champTexte, el.querySelector('.sapp-etat'))) return comprendre(); return; }
    if (a === 'lire') return comprendre();
    if (a === 'corriger') { r.brouillon = Object.assign({}, r.avis, {id: ''}); garder(r); return ecranRelire(el, r, o); }
  };
}
const UNITES_LISTE = ['mL', 'L', 'g', 'mg', 'seringue', 'bolus', 'comprimé', 'sachet', 'pipette', 'dose'];
/* dernière dose de CE produit chez CET animal (jamais recopiée toute seule) */
function derniereDose(r, produit) {
  const mot = x => (norm(x).match(/[a-z]+/) || [''])[0];
  return (r.An.donnes || []).filter(d => d && d.dose && mot(d.produit) === mot(produit)).sort((a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || ''))).pop() || null;
}
function ecranRelire(el, r, o) {
  const ctx = o.ctx, av = r.brouillon, sansLait = r.cat === 'veau' || r.cat === 'genisse';
  (av.lignes || []).forEach(x => { if (sansLait) x.sans_lait = true; });
  const option = (v, t, choisi) => `<option value="${esc(v)}"${v === choisi ? ' selected' : ''}>${esc(t)}</option>`;
  const champNum = (i, k, titre, v) => `<label>${titre}<input type="text" inputmode="decimal" data-l="${i}" data-k="${k}" value="${vide(v) ? '' : esc(frN(v))}"></label>`;
  const bloc = (x, i) => {
    const d = !vide(x.dose) ? null : derniereDose(r, x.produit);
    return `<div class="sapp-ligne">
      <label>Produit<input type="text" data-l="${i}" data-k="produit" value="${esc(x.produit)}"></label>
      ${x.produit && x.produit_connu === false ? '<p class="sapp-alerte">Produit à vérifier</p>' : ''}
      ${d && !x.memeNon ? `<div class="sapp-meme"><p>Dernière dose : ${esc(d.dose)} le ${esc(jourFr(d.date))}. C'est la même ?</p><div class="sapp-choix">${bouton('oui', 'Oui', '', `data-l="${i}"`)}${bouton('non', 'Non', '', `data-l="${i}"`)}</div></div>` : ''}
      <div class="sapp-deux">${champNum(i, 'dose', 'Dose', x.dose)}<label>Unité<select data-l="${i}" data-k="unite">${option('', '?', x.unite)}${UNITES_LISTE.map(u => option(u, u, x.unite)).join('')}</select></label></div>
      ${x.points > 1 ? `<p>En ${esc(x.points)} piqûres.</p>` : ''}
      <label>Voie<select data-l="${i}" data-k="voie">${option('', '?', x.voie)}${Object.keys(VOIES).map(v => option(v, VOIES[v], x.voie)).join('')}</select></label>
      <div class="sapp-deux">${champNum(i, 'jours', 'Combien de jours', x.jours)}<label>Prochaine fois<input type="date" data-l="${i}" data-k="prochaine" value="${esc(x.prochaine || '')}"></label></div>
      ${x.tous_les_j > 1 ? `<p>Un jour sur ${esc(x.tous_les_j)}.</p>` : ''}
      ${sansLait ? '' : `<div class="sapp-deux">${champNum(i, 'delai_lait_j', 'Lait (jours)', x.delai_lait_j)}${bouton('zero', 'Pas de délai de lait', 'sapp-petit', `data-l="${i}" data-k="delai_lait_j"`)}</div>`}
      <div class="sapp-deux">${champNum(i, 'delai_viande_j', 'Viande (jours)', x.delai_viande_j)}${bouton('zero', 'Pas de délai de viande', 'sapp-petit', `data-l="${i}" data-k="delai_viande_j"`)}</div>
      <div class="sapp-manques" data-m="${i}"></div>
      ${bouton('retirer', 'Retirer ce produit', 'sapp-petit', `data-l="${i}"`)}
    </div>`;
  };
  el.innerHTML = `<div class="sapp">${bouton('retour_avis', '‹ Retour', 'sapp-retour')}
    <h2>Relis avant d'enregistrer</h2>
    <p class="sapp-tete"><b>${esc(r.animal)}</b></p>
    ${av.brut ? `<p class="sapp-brut">« ${esc(av.brut)} »</p>` : ''}
    <label>Qui l'a dit ?<select data-k="par">${option('veterinaire', 'Le vétérinaire', av.par)}${option('Kevin', 'Kevin', av.par)}${option('Xavier', 'Xavier', av.par)}</select></label>
    ${(av.lignes || []).map(bloc).join('')}
    ${bouton('ajouter', '+ Ajouter un produit')}
    ${(av.lignes || []).length ? '' : `<label class="sapp-coche"><input type="checkbox" data-k="sans_produit"${av.sans_produit ? ' checked' : ''}> Pas de produit à donner</label><div class="sapp-manques" data-m="tout"></div>`}
    <label>Consigne<textarea data-k="consigne" rows="2">${esc(av.consigne || '')}</textarea></label>
    <label>À revoir le<input type="date" data-k="revoir_le" value="${esc(av.revoir_le || '')}"></label>
    <div id="sappAlertes"></div>
    <p class="sapp-seul">Cet avis est pour ${esc(article(r.cat, r.animal))} seulement.</p>
    ${bouton('enregistrer', 'C\'est juste, j\'enregistre', 'sapp-vert sapp-micro')}
    <p class="sapp-etat" role="status"></p></div>`;
  const majRouge = () => {
    (av.lignes || []).forEach((x, i) => { const z = el.querySelector(`[data-m="${i}"]`); if (z) z.innerHTML = manqueLigne(x).map(t => `<p class="sapp-manque">${esc(t)}</p>`).join(''); });
    const z = el.querySelector('[data-m="tout"]'); if (z) z.innerHTML = manque(av).map(t => `<p class="sapp-manque">${esc(t)}</p>`).join('');
    el.querySelector('#sappAlertes').innerHTML = phrasesLait(av).map(t => `<p class="sapp-alerte">${esc(t)}</p>`).join('');
  };
  majRouge();
  const saisir = e => {
    const c = e.target, k = c.dataset.k; if (!k || !c.closest('.sapp')) return;
    if (c.dataset.l === undefined) av[k] = c.type === 'checkbox' ? c.checked : c.value;
    else {
      const x = av.lignes[+c.dataset.l];
      if (['dose', 'jours', 'delai_lait_j', 'delai_viande_j'].includes(k)) {
        const t = c.value.trim().replace(',', '.'), n = Number(t);
        x[k] = t === '' || !isFinite(n) || n < 0 || (n === 0 && (k === 'dose' || k === 'jours')) ? null : n;
      } else x[k] = c.value;
      if (k === 'produit') x.produit_connu = false;
    }
    garder(r); majRouge();
  };
  el.oninput = el.onchange = saisir;
  el.onclick = async e => {
    const b = cible(e, 'button[data-a]'); if (!b) return;
    const a = b.dataset.a, x = b.dataset.l === undefined ? null : av.lignes[+b.dataset.l];
    if (a === 'retour_avis') { delete r.brouillon; r.texte = av.brut && !r.avis ? av.brut : ''; garder(r); return ecranAvis(el, r, o); }
    if (a === 'ajouter') { av.lignes.push({produit: '', produit_connu: false, dose: null, unite: '', points: null, voie: '', jours: null, tous_les_j: null, prochaine: '', delai_lait_j: null, delai_viande_j: null, sans_lait: sansLait, continuer: false}); av.sans_produit = false; }
    else if (a === 'retirer') av.lignes.splice(+b.dataset.l, 1);
    else if (a === 'oui') {
      const d = derniereDose(r, x.produit), m = /^\s*(\d+(?:[.,]\d+)?)\s*([A-Za-zé]+)/.exec(d.dose);
      if (m) { x.dose = Number(m[1].replace(',', '.')); x.unite = UNITES_LISTE.find(u => norm(u) === norm(m[2]).replace(/s$/, '')) || (norm(m[2]) === 'cc' ? 'mL' : ''); } else x.memeNon = true;
    } else if (a === 'non') x.memeNon = true;
    else if (a === 'zero') x[b.dataset.k] = 0;
    else if (a === 'enregistrer') return enregistrer(el, r, o, b);
    else return;
    garder(r); ecranRelire(el, r, o);
  };
}
async function enregistrer(el, r, o, b) {
  const ctx = o.ctx, av = r.brouillon;
  av.id = av.id || r.id + '-avis' + Date.now().toString(36);     // le même bouton retouché : le même envoi
  garder(r); b.disabled = true;
  const avis = {par: av.par || 'veterinaire', brut: av.brut || '', lignes: (av.lignes || []).map(x => { const y = Object.assign({}, x); delete y.memeNon; return y; }),
    consigne: av.consigne || '', revoir_le: av.revoir_le || '', sans_produit: !!av.sans_produit && !(av.lignes || []).length};
  let rep;
  try { rep = await ctx.api('sante.appel_avis', {appel: serveurId(r), animal: r.animal, categorie: r.cat, avis, _ecriture: true, _id: av.id}); }
  catch (x) {
    b.disabled = false;
    el.querySelector('.sapp-etat').textContent = absente(ctx, x) ? 'Le serveur n\'est pas encore à jour. L\'avis reste sur ce téléphone : préviens Kevin.' : 'Pas enregistré : ' + (x.message || x) + ' L\'avis reste sur ce téléphone.';
    return;
  }
  r.avis = avis; r.manque = manque(avis); delete r.brouillon; r.texte = '';
  if (!r.manque.length) r.clos = true;
  garder(r);
  ecranFini(el, r, o, !!(rep && rep.enAttente));
}
function ecranFini(el, r, o, attente) {
  el.oninput = el.onchange = null;
  el.innerHTML = `<div class="sapp"><h2>${attente ? 'Gardé sur le téléphone' : 'Enregistré'}</h2>
    ${attente ? '<p>Pas de réseau : l\'avis partira tout seul.</p>' : ''}
    ${r.manque.length ? `<p><b>L'appel reste ouvert.</b> ${esc(article(r.cat, r.animal).replace(/^l/, 'L'))} reste dans « À voir ».</p>` : ''}
    ${blocAvis(r)}
    <div class="sapp-horizon"><p>Saisis-le aussi dans Horizon.</p><label class="sapp-coche"><input type="checkbox" id="sappHorizon"> C'est saisi dans Horizon</label></div>
    ${r.manque.length ? bouton('completer', 'Compléter l\'avis', 'sapp-fort') : ''}
    ${bouton('fini', 'Fini', 'sapp-vert')}</div>`;
  el.onchange = e => { if (e.target.id === 'sappHorizon' && e.target.checked) { e.target.disabled = true; evenement(o.ctx, r, 'horizon_saisi', null, 'horizon' + (r.avis.lignes || []).map(x => x.produit).join('')); } };
  el.onclick = e => {
    const b = cible(e, 'button[data-a]'); if (!b) return;
    if (b.dataset.a === 'completer') return ecranAvis(el, r, o);
    if (b.dataset.a === 'fini') { if (o.fini) { sortir(el); o.fini(); } else ecran(el, r, o); }
  };
}

A.santeAppel = {ouvrir, fiche, lireAvis, manque};

/* =====================================================================
   3. L'écran « Appels santé » (notification, liste, réponse de Kevin)
   ===================================================================== */
/* notification touchée appli fermée : « #m/sante_appel?id=… ». Le socle ne lit pas le « ? » : on le retient avant lui. */
let ENTREE = '';
(() => {
  const m = /^#m\/sante_appel\?id=([\w.\-]+)$/.exec(location.hash);
  if (m) { ENTREE = m[1]; history.replaceState(null, '', location.pathname + location.search + '#m/sante_appel'); }
})();

const ETAT_TXT = {ouvert: 'appel pas encore noté', sans_reponse: 'pas de réponse', joint: 'joint', repondu: 'répondu', clinique: 'clinique appelée', avis: 'il manque des choses', clos: 'terminé'};
const anDe = a => ({numero: a.animal, cat: a.categorie || 'vache', session: a.diagnostic || '', donnes: a.donnes || [], animal: {numero: a.animal, categorie: a.categorie || 'vache'}});
/* l'appel du serveur, gardé aussi sur ce téléphone (brouillon d'avis, compte de 30 min) */
function localDe(ctx, a) {
  let r = tous().find(x => serveurId(x) === a.id) || null;
  if (!r) r = {id: a.id, animal: a.animal, cat: a.categorie || 'vache', raison: a.raison, ouvert: new Date(a.ouvert_le).getTime() || Date.now(), prenom: moi(ctx), envoi: 'ok',
    An: anDe(a), Res: {reponse: 'APPELER', raison: a.raison, urgent: !!a.urgent, direct: !!a.direct, carte: a.carte || null}};
  if (a.avis) { r.avis = a.avis; r.manque = a.manque || []; }
  if (a.depuis_sans_reponse && !r.sansRep) r.sansRep = new Date(a.depuis_sans_reponse).getTime() || null;
  r.serveur = {etat: a.etat, reponse: a.reponse, reponse_par: a.reponse_par, texte: a.texte, manque: a.manque || []};
  r.envoi = r.envoi || 'ok';
  garder(r);
  return r;
}
async function rendreListe(sec, ctx) {
  let appels = null, absent = false;
  try { appels = (await ctx.api('sante.appels', {})).appels || []; }
  catch (e) { if (absente(ctx, e)) { absent = true; } }
  if (absent) { sec.innerHTML = '<div class="sapp"><h2>Appels santé</h2>' + (ctx.carteMajServeur ? ctx.carteMajServeur('appelle directement.') : '<p>Le serveur n\'est pas encore à jour.</p>') + '</div>'; return; }
  const locaux = tous().filter(r => !r.clos);
  const horsReseau = appels === null;
  if (horsReseau) appels = locaux.map(r => ({id: r.id, animal: r.animal, raison: r.raison, ouvert_le: r.ouvert, par: r.prenom, etat: r.sansRep ? 'sans_reponse' : 'ouvert', manque: r.manque || []}));
  appels.sort((a, b) => new Date(a.ouvert_le) - new Date(b.ouvert_le));
  sec.innerHTML = `<div class="sapp"><h2>Appels santé</h2>${horsReseau ? '<p>Pas de réseau : voici les appels de ce téléphone.</p>' : ''}
    ${appels.length ? appels.map(a => bouton('voir', `<b>${esc(a.animal)}</b> · ${esc(a.raison || 'appel')}<small>${esc(a.par || '')} à ${esc(heureFr(a.ouvert_le))} · ${esc(ETAT_TXT[a.etat] || a.etat)}</small>`, 'sapp-ligne-appel', `data-id="${esc(a.id)}"`)).join('') : '<p>Aucun appel ouvert.</p>'}</div>`;
  sec.onclick = e => { const b = e.target.closest('[data-a="voir"]'); if (b) ctx.aller('sante_appel', {id: b.dataset.id}); };
}
async function rendreAppel(sec, ctx, id) {
  let a = null;
  try { a = ((await ctx.api('sante.appels', {id})).appels || [])[0] || null; } catch (e) { /* sans réseau : ce que le téléphone a */ }
  const liste = () => ctx.aller('sante_appel', {});
  const r = a ? localDe(ctx, a) : tous().find(x => serveurId(x) === id || x.id === id);
  if (!r) {
    sec.innerHTML = `<div class="sapp">${bouton('liste', '‹ Tous les appels', 'sapp-retour')}<p>Appel pas trouvé. Pas de réseau ?</p></div>`;
    sec.onclick = e => { if (e.target.closest('[data-a="liste"]')) liste(); };
    return;
  }
  /* le salarié : l'écran d'appel (téléphones, quoi dire, avis) */
  if (!enDirection(ctx)) return ouvrir(sec, {An: r.An, Res: r.Res}, {ctx, retour: liste, fini: liste, traiter: null, appel: r});
  ecranDirection(sec, ctx, r, a || {id: r.id, animal: r.animal, raison: r.raison, par: r.prenom, fiche: fiche(r.An, r.Res), etat: 'ouvert'}, liste);
}
function ecranDirection(sec, ctx, r, a, liste) {
  const qui = a.par || 'la personne';
  sec.innerHTML = `<div class="sapp">${bouton('liste', '‹ Tous les appels', 'sapp-retour')}
    <h2>${esc(a.animal)} : ${esc(qui)} a besoin de toi</h2>
    <p class="sapp-tete">${esc(a.raison || '')}</p>
    <p class="sapp-etat-appel">${esc(ETAT_TXT[a.etat] || '')}${a.ouvert_le ? ' · ' + esc(heureFr(a.ouvert_le)) : ''}</p>
    <div class="sapp-fiche">${esc(a.fiche || fiche(r.An, r.Res))}</div>
    <div id="sappReponses">
      ${bouton('rep', 'Traiter', 'sapp-rep-b sapp-vert', 'data-rep="traiter"')}
      ${bouton('rep', 'Attendre', 'sapp-rep-b', 'data-rep="attendre"')}
      ${bouton('rep', 'J\'arrive', 'sapp-rep-b', 'data-rep="j_arrive"')}
      ${bouton('autre', '🎤 Dire autre chose', 'sapp-rep-b')}
      <div id="sappAutre" class="sapp-cache"><textarea id="sappTexte" rows="3" aria-label="Ton message"></textarea>${bouton('envoyer', 'Envoyer', 'sapp-fort')}</div>
    </div>
    <div id="sappEnvoye" class="sapp-cache"><p class="sapp-rep"></p>${bouton('changer', 'Changer')}</div>
    <p class="sapp-etat" role="status"></p>
    ${r.avis ? blocAvis(r) : ''}
    ${bouton('avis', r.avis ? 'Compléter l\'avis' : '🎤 Noter l\'avis du vétérinaire')}
    ${a.etat === 'clos' ? '' : bouton('clore', 'Appel terminé', 'sapp-petit')}</div>`;
  const montrer = (id, oui) => sec.querySelector(id).classList.toggle('sapp-cache', !oui);
  sec.oninput = sec.onchange = null;
  sec.onclick = async e => {
    const b = cible(e); if (!b) return;
    const act = b.dataset.a;
    if (act === 'liste') return liste();
    if (act === 'autre') { montrer('#sappAutre', true); return dicterDans(ctx, sec.querySelector('#sappTexte'), sec.querySelector('.sapp-etat')); }
    if (act === 'changer') { montrer('#sappReponses', true); montrer('#sappEnvoye', false); return; }
    if (act === 'avis') return ecranAvis(sec, r, {ctx, retour: liste, fini: liste, traiter: null, appel: r, revenir: () => rendreAppel(sec, ctx, a.id)});
    if (act === 'clore') {
      if (!b.dataset.sur) { b.dataset.sur = '1'; b.textContent = 'Toucher encore pour fermer l\'appel'; return; }
      r.clos = true; garder(r); await evenement(ctx, r, 'clos'); return liste();
    }
    const rep = act === 'rep' ? b.dataset.rep : '', texte = act === 'envoyer' ? sec.querySelector('#sappTexte').value.trim() : '';
    if (!rep && !texte) return;
    r.nRep = (r.nRep || 0) + 1;
    const ok = await evenement(ctx, r, 'reponse', {reponse: rep, texte}, 'reponse' + Date.now().toString(36));
    if (!ok) { sec.querySelector('.sapp-etat').textContent = 'Pas envoyé : ' + (r.probleme === 'absent' ? 'le serveur n\'est pas à jour.' : r.probleme) + ' Appelle ' + qui + '.'; return; }
    const parti = !ctx.enLigne || ctx.enLigne();
    sec.querySelector('#sappEnvoye .sapp-rep').textContent = parti ? 'Envoyé à ' + qui + '.' : 'Pas de réseau : ce sera envoyé à ' + qui + ' plus tard.';
    sec.querySelector('.sapp-etat').textContent = '';
    montrer('#sappReponses', false); montrer('#sappEnvoye', true); montrer('[data-a="changer"]', true);
    clearTimeout(sec.sappChanger);
    sec.sappChanger = setTimeout(() => { const c = sec.querySelector('[data-a="changer"]'); if (c) c.classList.add('sapp-cache'); }, 60000);
  };
}

A.modules.sante_appel = {
  titre: 'Appels santé',
  groupe: 'sante',
  roles: ['salarie', 'kevin'],
  css: true,
  async rendre(sec, ctx) {
    const id = (ctx.params && ctx.params.id) || ENTREE;
    ENTREE = '';
    if (id) return rendreAppel(sec, ctx, String(id));
    return rendreListe(sec, ctx);
  },
  async alertes(ctx) {
    let l;
    try { l = (await ctx.api('sante.appels', {})).appels || []; } catch (e) { return []; }
    return l.map(a => ({id: 's6_appel_' + a.id, niveau: a.urgent || a.direct ? 'rouge' : 'orange', titre: a.animal + ' : appel santé',
      texte: (a.manque && a.manque.length ? 'Il manque des choses dans l\'avis' : a.raison || 'appel ouvert'), lien: 'sante_appel?id=' + a.id, messageEnvoye: true}));
  },
  tuile() { return null; },
  saisies: []
};
})();
