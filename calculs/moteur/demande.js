/* Arvorik – moteur de calcul, morceau « demande » : comprendre une phrase dictée ou écrite, par règles.
   Fonction pure : sans réseau, sans horloge (« maintenant » est donné), aucun aliment ni kilo écrit en dur.
   Règle d'or : un chiffre pas sûr vaut null, avec le nom du champ dans « incertains ». Jamais deviné.
   Chaque nombre de la phrase doit trouver sa place ; un nombre resté sans place rend le champ voisin incertain.
   Aucun nom de personne n'est cherché. */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
var MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
var JOUR_RE = '(?:apres demain|demain|aujourd\'hui|ce soir|ce matin|cet apres midi|' + JOURS.join('|') + ')';
var ALIMENTS_COURANTS = ['foin', 'paille', 'herbe', 'soja', 'orge', 'farine', 'mineral', 'mineraux', 'mais', 'cartalim', 'zeobooster', 'zeo'];

/* minuscules, sans accents, mots mal dictés (journal A3) */
function normer(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, '\'').replace(/[\u00a0\u202f\t\r\n]/g, ' ').replace(/½/g, ' et demi ')
    .replace(/[{}<>_#]/g, ' ')
    .replace(/([a-z])-(?=[a-z])/g, '$1 ')
    .replace(/\bsilo (cat|quatre|catre)\b/g, 'silo 4').replace(/\bsilo deux\b/g, 'silo 2')
    .replace(/\b(plemi|plein midi|plemis|plemie)\b/g, 'plemy')
    .replace(/\bprepa village\b/g, 'prepa velage')
    .replace(/\b(magello|magalo|magelo|maguello)\b/g, 'maguelo')
    .replace(/\b(gargenis|jaunisses?)\b/g, 'genisses')
    .replace(/\bachete (un|1) godet\b/g, 'jete un godet')
    .replace(/\s+/g, ' ').trim();
}

/* 0 → a, 1 → b … : les repères {a} et <a> ne contiennent aucun chiffre */
var cle = i => String(i).split('').map(c => 'abcdefghij'[+c]).join('');
var rang = k => +k.split('').map(c => 'abcdefghij'.indexOf(c)).join('');
var echappe = t => t.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

/* remplace les noms d'aliments par <x> ; « silo 4 » n'est ainsi jamais un nombre */
function reperer(s, aliments, A) {
  var noms = Object.create(null);
  (Array.isArray(aliments) ? aliments : []).forEach(a => {
    if (!a || !a.code) return;
    [a.nom].concat(Array.isArray(a.alias) ? a.alias : String(a.alias || '').split(';')).forEach(n => {
      var x = n ? normer(n) : '';
      if (x.length < 3) return;
      (noms[x] = noms[x] || []).indexOf(a.code) < 0 && noms[x].push(a.code);
    });
  });
  var poser = (texte, codes) => { A.push({texte: texte, codes: codes}); return '<' + cle(A.length - 1) + '>'; };
  Object.keys(noms).sort((x, y) => y.length - x.length).forEach(n => {
    s = s.replace(new RegExp('(^|[^a-z0-9<])(' + echappe(n) + 's?)(?![a-z0-9>])', 'g'), (m, av, t) => av + poser(t, noms[n]));
  });
  ALIMENTS_COURANTS.forEach(mot => {
    var codes = [];
    Object.keys(noms).forEach(n => { if ((' ' + n + ' ').indexOf(' ' + mot + ' ') >= 0) noms[n].forEach(c => codes.indexOf(c) < 0 && codes.push(c)); });
    /* « mais » veut aussi dire « cependant » : il faut « de », « du » ou « le » devant */
    var avant = mot === 'mais' ? '((?:\\bde |\\bdu |\\ble |\\ben ))' : '(^|[^a-z0-9<])';
    s = s.replace(new RegExp(avant + '(' + mot + 's?)(?![a-z0-9>])', 'g'), (m, av, t) => av + poser(t, codes));
  });
  return s;
}

/* nombres écrits en lettres → chiffres. « un » et « une » seuls restent des mots, sauf devant une unité. */
var UNITES = {zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16};
var DIZAINES = {vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60};
var MOT_NOMBRE = w => w in UNITES || w in DIZAINES || w === 'cent' || w === 'cents' || w === 'mille' || w === 'vingts';
function petit(m, i) {   // 1 à 99 → [valeur, fin] ou null
  var w = m[i];
  if (w === 'quatre' && /^vingts?$/.test(m[i + 1] || '')) {
    var r = petit(m, i + 2);
    return r && r[0] < 20 ? [80 + r[0], r[1]] : [80, i + 2];
  }
  if (w in DIZAINES) {
    var v = DIZAINES[w], j = m[i + 1] === 'et' && /^(un|une|onze)$/.test(m[i + 2] || '') ? i + 2 : i + 1;
    var u = m[j] in UNITES ? petit(m, j) : null;
    if (u && u[0] > 0 && (u[0] < 10 || (v === 60 && u[0] < 20))) return [v + u[0], u[1]];
    return [v, i + 1];
  }
  if (w === 'dix' && /^(sept|huit|neuf)$/.test(m[i + 1] || '')) return [10 + UNITES[m[i + 1]], i + 2];
  return w in UNITES ? [UNITES[w], i + 1] : null;
}
function centaines(m, i) {   // 1 à 999
  var p = petit(m, i), v = 0, j = i;
  if (m[i] === 'cent' || m[i] === 'cents') { v = 100; j = i + 1; }
  else if (p && p[0] < 10 && /^cents?$/.test(m[p[1]] || '')) { v = p[0] * 100; j = p[1] + 1; }
  else return p;
  var r = petit(m, j);
  return r ? [v + r[0], r[1]] : [v, j];
}
function lettresEnChiffres(s) {
  var m = s.split(/(?=[,.;:!?])|\s+/).filter(x => x !== ''), out = [], i = 0;
  while (i < m.length) {
    if (!MOT_NOMBRE(m[i]) || (/^une?$/.test(m[i]) && !/^(tonnes?|t|heures?|h|jours?|godets?|demie?|quart|mille|cents?|metres?|semaines?)$/.test(m[i + 1] || ''))) {
      out.push(m[i++]);
      continue;
    }
    var c = centaines(m, i), v = null, j = i;
    if (c) { v = c[0]; j = c[1]; }
    if (m[j] === 'mille') {
      v = (v === null ? 1 : v) * 1000;
      var r = centaines(m, j + 1);
      j++;
      if (r) { v += r[0]; j = r[1]; }
    }
    if (v === null) { out.push(m[i++]); continue; }
    out.push(String(v));
    i = j;
  }
  return out.join(' ').replace(/ ([,.;:!?])/g, '$1');
}

/* toutes les quantités deviennent {x} : {type: kg|h|j|n|date|autre, v, sur, lu, unite} */
function quantites(s, Q) {
  var poser = q => { q.lu = false; Q.push(q); return ' {' + cle(Q.length - 1) + '} '; };
  var num = t => Number(String(t).replace(',', '.'));
  var suite = t => !t ? 0 : /demi/.test(t) ? 0.5 : /moins/.test(t) ? -0.25 : /quart/.test(t) ? 0.25 : null;

  /* repères qui ne sont pas des quantités */
  s = s.replace(/\bbox(?:es)?\s*\d\b(?:\s*(?:et|,|\+)\s*(?:le\s+)?\d\b(?!\s*(?:h\b|heure|jour|j\b|t\b|tonne|kg|kilo|[.,]\d)))*/g, ' box ')
    .replace(/\b(silo|lot|couloir|robot)\s*\d+\b/g, ' $1 ')
    .replace(/\b1700 ?n\b/g, ' mineral ')
    .replace(/\bvitacarte((?: [a-z]+){0,2}) \d{3}\b/g, ' vitacarte$1 ')
    .replace(/\b\d+\s*(?:e|eme|ieme|nde?)\b/g, ' ');

  /* fractions d'heure et dates */
  s = s.replace(/\b(?:3\/4|trois quarts?) d'heure\b|\b3 quarts? d'heure\b/g, () => poser({type: 'h', v: 0.75, sur: true, duree: true}))
    .replace(/\b(?:1 |un )?quart d'heure\b/g, () => poser({type: 'h', v: 0.25, sur: true, duree: true}))
    .replace(/(?:\b(?:1|une) )?\bdemie? heure\b/g, () => poser({type: 'h', v: 0.5, sur: true, duree: true}))
    .replace(new RegExp('\\b(1er|\\d{1,2}) (' + MOIS.join('|') + ')(?: (\\d{4}))?\\b', 'g'),
      (m, j, mo, a) => poser({type: 'date', j: parseInt(j, 10), m: MOIS.indexOf(mo) + 1, a: a ? +a : null}))
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, (m, j, mo, a) => poser({type: 'date', j: +j, m: +mo, a: a ? +a : null}))
    .replace(/\ble (1er|[12]?\d|3[01])\b(?!\s*(?:h\b|heure|jour|j\b|t\b|tonne|kg|kilo|[.,]\d| \d{3}))/g, (m, j) => 'le ' + poser({type: 'date', j: parseInt(j, 10), m: null, a: null}));

  /* milliers */
  s = s.replace(/\b(\d{1,2}) mille(?: (\d{3}))?\b/g, (m, a, b) => String(a * 1000 + (+b || 0)))
    .replace(/\b(\d{1,2}) ?k\b/g, (m, a) => String(a * 1000))
    .replace(/\b(\d{1,3}(?: \d{3})+)\b(?![.,]\d)/g, m => m.replace(/ /g, ''))
    .replace(/\b([1-9]\d?)[.,](\d{3})\b(?!\s*(?:t\b|tonne))/g, '$1$2');

  var N = '(\\d+(?:[.,]\\d+)?)', PAS_UNITE = '(?!\\d|[.,]\\d| ?(?:h\\b|heure|jour|j\\b|t\\b|tonne|vache|genisse|melangeuse))';
  /* kg de matière sèche, effectifs, pourcentages… : lus à part, ne sont jamais des kilos à charger */
  s = s.replace(new RegExp(N + ' ?(?:kg|kilos?)(?: de)? (?:ms\\b|matiere seche)', 'g'), (m, a) => poser({type: 'autre', unite: 'kgMS', v: num(a)}))
    .replace(new RegExp(N + ' ?(%|pour ?cents?|vaches?|genisses?|taries?|betes?|tetes?|animaux|melangeuses?|godets?|m3\\b|metres?|couloirs?|semaines?|fois\\b|g\\b|grammes?|min\\b|minutes?)', 'g'),
      (m, a, u) => poser({type: 'autre', unite: u, v: num(a)}) + ' ' + u)
    /* tonnes : « 9 tonnes 5 », « 9 tonnes 500 », « dix tonnes et demie » */
    .replace(new RegExp(N + ' ?(?:tonnes?\\b|t\\b)(?:( et demie?\\b| et quart\\b)| (\\d{1,4})' + PAS_UNITE + '( ?(?:kg|kilos?)\\b)?)?', 'g'), (m, a, mot, reste) => {
      var t = num(a), sur = true, kg = t * 1000;
      if (mot) kg += suite(mot) * 1000;
      else if (reste) {
        if (t % 1) sur = false;
        else if (reste.length === 1) kg += reste * 100;
        else if (reste.length === 3) kg += +reste;
        else sur = false;
      }
      return poser({type: 'kg', v: Math.round(kg), sur: sur});
    })
    .replace(new RegExp(N + ' ?(?:kg|kgs|kilos?|kilogrammes?)\\b', 'g'), (m, a) => poser({type: 'kg', v: num(a), sur: true}))
    .replace(new RegExp(N + ' ?(?:h\\b|heures?\\b|h(?=\\d))(?:( et demie?\\b| et quart\\b| moins (?:le |1 |un )?quart\\b)| ?([0-5]\\d)(?!\\d|[.,]\\d| ?(?:kg|kilo|t\\b|tonne|jour|j\\b|h\\b|heure|vache))(?: ?(?:min|mn)\\b)?)?', 'g'),
      (m, a, mot, mn) => poser({type: 'h', v: num(a) + (mn ? mn / 60 : suite(mot)), sur: true}))
    .replace(/(^|[^a-z])(apres )?midi\b(?: (et demie?\b|et quart\b|moins (?:le |1 |un )?quart\b))?/g,
      (m, av, apres, mot) => apres ? m : av + poser({type: 'h', v: 12 + suite(mot), sur: true, horloge: true}))
    .replace(/\bminuit\b/g, () => poser({type: 'h', v: 0, sur: false, horloge: true}))
    .replace(new RegExp(N + ' ?(?:jours?|jrs?|j)\\b( et demie?\\b| et quart\\b)?', 'g'), (m, a, mot) => poser({type: 'j', v: num(a) + suite(mot), sur: true}))
    .replace(new RegExp(N, 'g'), (m, a) => poser({type: 'n', v: num(a), sur: true}));
  return s.replace(/\s+/g, ' ').trim();
}

/* ---------- dates (heure de la ferme, sans fuseau) ---------- */
var lireDate = t => {
  var m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(t || ''));
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[4] > 23 || +m[5] > 59) return null;
  var x = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(x).getUTCDate() === +m[3] ? {jour: x / 864e5, h: +m[4] + m[5] / 60, an: +m[1], mois: +m[2]} : null;
};
var iso = jour => new Date(jour * 864e5).toISOString().slice(0, 10);
var semaine = jour => new Date(jour * 864e5).getUTCDay();
var heure = h => {
  var mn = Math.round(h * 60);
  return String(Math.floor(mn / 60)).padStart(2, '0') + ':' + String(mn % 60).padStart(2, '0');
};

/* ---------- le résultat ---------- */
function vide(type) {
  return {ok: true, type: type, lot: null, mode: null, totalKg: null, cible: null, nordH: null, sudH: null,
    resteNordKg: null, resteSudKg: null, jours: null, stocks: [], du: null, au: null, incertains: []};
}
var douter = (r, champ) => {
  if (r.incertains.indexOf(champ) < 0) r.incertains.push(champ);
  if (champ !== 'stocks' && champ in r) r[champ] = null;
};
/* deux valeurs différentes pour le même champ : aucune */
var mettre = (r, champ, v, sur) => {
  if (sur === false || r.incertains.indexOf(champ) >= 0 || (r[champ] !== null && r[champ] !== v)) douter(r, champ);
  else r[champ] = v;
};

/* morceaux de phrase autour du repère {x} */
var autour = (s, i) => {
  var k = '{' + cle(i) + '}', p = s.indexOf(k);
  return {avant: s.slice(0, p).trim(), apres: s.slice(p + k.length).trim()};
};

var typeLie = (s, Q, i) => {
  var m = /^(?:ou|a) \{([a-j]+)\}/.exec(autour(s, i).apres);
  return m ? Q[rang(m[1])].type : null;
};

/* « 9 ou 10 », « pas 9 », « 9 de plus » : le chiffre n'est pas sûr */
function hesitations(s, Q) {
  Q.forEach((q, i) => {
    if (q.type === 'date') return;
    var c = autour(s, i);
    if (/(^| )(pas|non|moins de|plus de|au moins|au maximum|maximum|max|au plus|sauf|moitie de|double de|au lieu de|entre|ou)( de| d'| les| a| pour| jusqu'a| a)?$/.test(c.avant) ||
      /^(de plus|en plus|de moins|en moins|maximum|max\b|au maximum|au plus|au moins|ou\b|a \{|, ?non\b|non\b)/.test(c.apres) || /\{[a-j]+\} (ou|a)$/.test(c.avant)) q.sur = false;
  });
}

/* ---------- stocks : « il ne me reste que 1 125 kg de maïs », « soja limité à 600 kg » ---------- */
function lireStocks(r, s, Q, A) {
  var vus = Object.create(null);
  var noter = (q, a, sur) => {
    var x = A[a];
    q.lu = true;
    x.stock = true;
    if (x.codes.length !== 1 || !sur) return douter(r, 'stocks');
    var c = x.codes[0];
    if (c in vus && vus[c] !== q.v) { r.stocks = r.stocks.filter(y => y.code !== c); return douter(r, 'stocks'); }
    if (!(c in vus)) r.stocks.push({code: c, kg: q.v});
    vus[c] = q.v;
  };
  Q.forEach((q, i) => {
    if (q.type !== 'kg' && q.type !== 'n') return;
    var c = autour(s, i), m;
    var limite = /(reste(ra)?( plus)?( que)?|il (ne )?(me |nous )?(reste|restera)( plus)?( que)?( seulement)?|plus que|que|seulement|pas plus de|stock de|limite a|j'ai que)( environ)?$/;
    var sur = !/(^| )(environ|presque|a peu pres)$/.test(c.avant) && !/(^| )(ou|entre)$/.test(c.avant) && !/^(ou\b|de plus|en plus)/.test(c.apres);
    if ((m = /^(?:de |d'|du )?(?:la |le |l')?<([a-j]+)>/.exec(c.apres))) {
      var apres = c.apres.slice(m[0].length).trim();
      if (limite.test(c.avant) || /^(en stock|restants?|max|maximum|au maximum|au plus|disponibles?|qui restent?|seulement)\b/.test(apres)) noter(q, rang(m[1]), sur);
    }
    /* « silo 4 : il en reste 800 kg » ; mais « silo 4 il reste 700 kg au sud » parle de l'auge, pas du stock */
    else if ((m = /<([a-j]+)>(?: ?[:,])?( limite(e)? (a|de)| max| maximum| pas plus de| en stock| il (?:n'|ne |m'|me |nous )?(?:en )?(?:reste|restera)( plus)?( que)?( environ)?| plus que)$/.exec(c.avant) || /<([a-j]+)> :$/.exec(c.avant)) &&
      !/^(de ration\b|de reste\b|d'avance\b|(au |cote |a )?(nord|sud)\b|a l'auge\b)/.test(c.apres)) noter(q, rang(m[1]), sur);
  });
  /* « plus de soja », « soja limité » sans kilos : on ne devine pas */
  if (/(plus de|manque de|rupture de|pas de|pas assez de|peu de) <[a-j]+>/.test(s.replace(/\{[a-j]+\} de /g, ''))) douter(r, 'stocks');
}

/* ---------- heure à atteindre ---------- */
function lireCible(r, s, Q, now) {
  var vise = /(jusqu'(a|au)\b|jusque\b|tranquille|\btenir\b|\bassez\b)/.test(s), trouve = 0, douteux = false, inverse = false;
  if (/jusqu'a quand|jusque quand|combien de temps|ca (me )?(tient|fait) (jusqu|combien)|tient jusqu'ou|a quelle heure/.test(s)) inverse = true;
  Q.forEach((q, i) => {
    if (q.lu || q.type !== 'h' || q.duree) return;
    var c = autour(s, i), av = c.avant, ap = c.apres;
    if (/(reste|restait)( \{[a-j]+\})?( de ration)? a$/.test(av) || /(^| )(il est|je distribue a|distribution a|distribue a|je charge a|je pars a|depuis)( \{[a-j]+\})?$/.test(av)) { q.lu = true; return; }
    if (/(reste|restera|encore|il y a|y a|a peu pres)$/.test(av) || /^(de ration|de reste|d'avance|au nord|au sud|nord|sud|des deux|de chaque|partout)/.test(ap)) return;
    var cue = new RegExp('(jusqu\'(a|au)|jusque( a)?|(^| )a|vers|avant|pour|' + JOUR_RE + '|matin|soir|apres midi|tranquille)( a| vers| pour)?$');
    if (/\{[a-j]+\}$/.test(av) && Q[rang(/\{([a-j]+)\}$/.exec(av)[1])].type === 'date') cue = /./;
    if (!q.horloge && !cue.test(av)) return;
    var cueFort = /(jusqu'a|jusque a|jusque|vers|avant|(^| )a)$/.test(av) || new RegExp('(' + JOUR_RE + '|matin|soir|apres midi)( a| vers| pour)?$').test(av);
    if (q.v >= 24 || (/pour$/.test(av) && !cueFort && !q.horloge && q.v > 11)) return;   // « pour 48 h » : une durée
    q.lu = true;
    trouve++;
    var zone = av.slice(-45).split(/[,.;]|\{[a-j]+\}/).pop(), fin = ap.split(/[,.;]|\{[a-j]+\}/)[0].slice(0, 25);
    var h = q.v, jour = null, jm = zone.match(new RegExp(JOUR_RE, 'g'));
    if (/^ ?(du soir|de l'apres midi|ce soir)/.test(fin) || /(soir|apres midi)( a| vers)?$/.test(zone)) { if (h < 12) h += 12; }
    if (jm) {
      var mot = jm[jm.length - 1];
      if (jm.length > 1) q.sur = false;
      if (mot === 'demain') jour = now.jour + 1;
      else if (mot === 'apres demain') jour = now.jour + 2;
      else if (JOURS.indexOf(mot) >= 0) {
        var d = (JOURS.indexOf(mot) - semaine(now.jour) + 7) % 7;
        if (d === 0) q.sur = false;
        jour = now.jour + d;
      } else jour = now.jour;
    }
    var apresJour = /^ ?(demain)/.exec(fin);
    if (apresJour && jour === null) jour = now.jour + 1;
    Q.forEach((d, k) => {   // « samedi 2 janvier 8 h »
      if (d.type !== 'date' || d.lu) return;
      var x = dateDeQ(d, now, 1);
      d.lu = true;
      if (x === null || (jour !== null && JOURS.indexOf((jm || [])[0]) >= 0 && semaine(x) !== semaine(jour))) q.sur = false;
      else jour = x;
    });
    if (jour === null) jour = h > now.h ? now.jour : now.jour + 1;
    else if (jour === now.jour && h <= now.h) q.sur = false;
    if (!q.sur || h >= 24) douteux = true;
    else mettre(r, 'cible', iso(jour) + 'T' + heure(h));
  });
  if (trouve > 1 || douteux) douter(r, 'cible');
  if (!trouve && !inverse) {
    var sansHeure = new RegExp('(jusqu\'(a|au)|jusque|tranquille|tenir|assez)( jusqu\'(a|au))?( pour)? (' + JOUR_RE + '|ce soir|soir|matin|midi|\\{[a-j]+\\}(?! ?(?:kg|de )))|' +
      '(' + JOURS.join('|') + '|demain) (matin|soir|apres midi)|jusqu\'(a|au) ' + JOUR_RE).exec(s);
    var dedans = sansHeure && /\{([a-j]+)\}$/.exec(sansHeure[0]);
    if (dedans && Q[rang(dedans[1])].lu) sansHeure = null;
    if (sansHeure) {
      douter(r, 'cible');
      var n = /\{([a-j]+)\}$/.exec(sansHeure[0]);
      if (n && Q[rang(n[1])].type !== 'kg') Q[rang(n[1])].lu = true;
    } else if (vise && !r.incertains.length && /tranquille|jusqu/.test(s)) douter(r, 'cible');
  }
  return inverse;
}

/* « le 28 », « 2 janvier » ; sens +1 : à venir, -1 : passé */
function dateDeQ(q, now, sens) {
  var essai = (a, m) => {
    var x = Date.UTC(a, m - 1, q.j);
    return new Date(x).getUTCDate() === q.j && new Date(x).getUTCMonth() === m - 1 ? x / 864e5 : null;
  };
  if (q.a) return essai(q.a, q.m || now.mois);
  for (var k = 0; k < 13; k++) {
    var x = q.m ? essai(now.an + sens * k, q.m)
      : essai(new Date(Date.UTC(now.an, now.mois - 1 + sens * k, 1)).getUTCFullYear(), new Date(Date.UTC(now.an, now.mois - 1 + sens * k, 1)).getUTCMonth() + 1);
    if (x !== null && (x - now.jour) * sens >= 0) return x;
  }
  return null;
}

/* des kilos ne sont un reste que si la phrase le dit, sans un « mets », « fais » ou « dont » entre les deux */
function estUnReste(s, i) {
  var c = autour(s, i), dernier = (t, re) => { var p = -1, m; while ((m = re.exec(t))) p = m.index; return p; };
  var cue = dernier(c.avant, /\b(reste|restait|encore|il y a)\b/g), ordre = dernier(c.avant, /\b(mets?|mettre|mettra|fais|faire|distribue[rz]?|veux|voudrais|dont|envoie)\b/g);
  return cue > ordre || /^(de reste\b|[^,.]*\breste(nt)?\b)/.test(c.apres);
}

/* ---------- reste à l'auge ---------- */
function lireReste(r, s, Q) {
  var poser = (couloir, q) => {
    var champ = couloir === 'nord' ? (q.type === 'h' ? 'nordH' : 'resteNordKg') : (q.type === 'h' ? 'sudH' : 'resteSudKg');
    var sur = q.sur !== false;
    q.lu = true;
    if (!sur) { douter(r, champ); return; }
    mettre(r, champ, q.v, true);
  };
  var utile = q => q && !q.lu && (q.type === 'h' || q.type === 'kg' || q.type === 'n');
  var qDe = k => Q[rang(k)];
  var dit = {nord: false, sud: false}, nul = [];
  var deux = '(?:au nord et (?:au |le )?sud|nord et sud|des deux cotes|de chaque cote|partout|sur les deux couloirs|dans les deux couloirs|de chaque couloir)';

  /* auge vide */
  if (/auges? (est |sont )?vides?|(il )?(ne )?reste (plus )?rien\b(?! (au|cote|a) )|plus rien (a|dans) l'auge|couloirs? (sont )?vides?/.test(s)) nul = ['nord', 'sud'];
  ['nord', 'sud'].forEach(c => {
    if (new RegExp('(rien|vide) (au|cote|a) ' + c + '\\b|\\b' + c + ' (est |c\'est )?(presque )?(vide|rien)\\b(?! (demain|a \\{|\\{|' + JOURS.join('|') + '))').test(s)) {
      if (new RegExp('presque (vide|rien) (au )?' + c + '|' + c + ' (est )?presque').test(s)) { douter(r, c === 'nord' ? 'resteNordKg' : 'resteSudKg'); dit[c] = true; }
      else nul.push(c);
    }
  });

  var m, re = new RegExp('\\{([a-j]+)\\}(?: de ration| de reste| d\'avance)? ' + deux, 'g');
  while ((m = re.exec(s))) if (utile(qDe(m[1])) && qDe(m[1]).type !== 'n') { poser('nord', qDe(m[1])); poser('sud', qDe(m[1])); dit.nord = dit.sud = true; }
  re = new RegExp(deux + '(?: :| il (?:me )?reste| il y a)? \\{([a-j]+)\\}', 'g');
  while ((m = re.exec(s))) if (utile(qDe(m[1])) && qDe(m[1]).type !== 'n') { poser('nord', qDe(m[1])); poser('sud', qDe(m[1])); dit.nord = dit.sud = true; }

  /* le sens de la phrase (« 2 h au nord » ou « nord 2 h ») est donné par le premier couloir */
  var apres = '\\{([a-j]+)\\}(?: de ration| de reste| d\'avance)?(?: au| cote| a| sur le| dans le)?(?: couloir)? (nord|sud)\\b';
  var avant = '\\b(nord|sud)(?: il (?:me )?reste| il y a| c\'est| :|,| a| on a)?(?: encore| environ)? \\{([a-j]+)\\}';
  var sv = s.replace(/(rien|vide) (au|cote|a) (nord|sud)\b|\b(le )?(nord|sud) (est |c'est )?(presque )?(vide|rien)\b/g, x => x.replace(/./g, ' '));
  var p1 = new RegExp(apres).exec(sv), premier = /\b(nord|sud)\b/.exec(sv);
  var suffixe = !!(p1 && premier && p1.index + p1[0].length - p1[2].length === premier.index);
  re = new RegExp(suffixe ? apres : avant, 'g');
  while ((m = re.exec(sv))) {
    var q = qDe(suffixe ? m[1] : m[2]), c = suffixe ? m[2] : m[1];
    if (!utile(q)) continue;
    var enKilos = q.type === 'n' && q.v >= 50 && Q.some(x => x.type === 'kg' && x.lu && !x.stock) && /\{[a-j]+\} (au |cote |a )?(nord|sud)/.test(s);
    if (q.type === 'n' && !enKilos) { q.lu = true; douter(r, c === 'nord' ? 'resteNordKg' : 'resteSudKg'); }
    else if (q.type === 'kg' && !estUnReste(s, rang(suffixe ? m[1] : m[2]))) { q.lu = true; douter(r, c === 'nord' ? 'resteNordKg' : 'resteSudKg'); }   // « mets 2 500 au nord » n'est pas un reste
    else poser(c, q);
    dit[c] = true;
  }
  nul.forEach(c => {
    var autre = c === 'nord' ? 'sudH' : 'nordH', enH = r[autre] !== null && r[autre] > 0;
    mettre(r, c === 'nord' ? (enH ? 'nordH' : 'resteNordKg') : (enH ? 'sudH' : 'resteSudKg'), 0, true);
    dit[c] = true;
  });

  /* sans couloir : « il reste 2 h » = 2 h de chaque côté */
  Q.forEach((q, i) => {
    if (q.lu || (q.type !== 'h' && q.type !== 'kg' && q.type !== 'n')) return;
    var c = autour(s, i);
    var cue = /(reste|restera|encore|il y a|on a)( encore| environ| a peu pres| de)*$/.test(c.avant) || /^(de ration|de reste|d'avance)\b/.test(c.apres);
    if (!cue) return;
    q.lu = true;
    var sur = q.sur !== false && !dit.nord && !dit.sud && !/\b(nord|sud)\b/.test(sv);
    if (q.type === 'h' || (q.type === 'n' && (q.v < 50 || typeLie(s, Q, i) === 'h'))) { if (sur && q.type === 'h') { mettre(r, 'nordH', q.v); mettre(r, 'sudH', q.v); } else { douter(r, 'nordH'); douter(r, 'sudH'); } }
    else { douter(r, 'resteNordKg'); douter(r, 'resteSudKg'); }   // des kilos sans couloir : on ne partage pas au hasard
  });
  if (/(reste|restera)[^,.]*\b(godets?|m3|metres?)\b/.test(s)) { douter(r, 'nordH'); douter(r, 'sudH'); }

  /* un seul couloir dit : l'autre n'est pas connu */
  var aNord = r.nordH !== null || r.resteNordKg !== null, aSud = r.sudH !== null || r.resteSudKg !== null;
  var champs = x => r.incertains.some(c => c === x + 'H' || c === 'reste' + x.charAt(0).toUpperCase() + x.slice(1) + 'Kg');
  if (aNord && !aSud && !champs('sud')) douter(r, r.nordH !== null ? 'sudH' : 'resteSudKg');
  if (aSud && !aNord && !champs('nord')) douter(r, r.sudH !== null ? 'nordH' : 'resteNordKg');
}

/* ---------- lot ---------- */
function lireLot(r, s, A) {
  var plemy = /\bplemy\b/.test(s) || A.some((a, i) => !a.stock && /^plemys?$/.test(a.texte) && !new RegExp('(\\{[a-j]+\\} (de |d\')?|mais (de )?)<' + cle(i) + '>').test(s));
  var premix = /\bpre ?mix\b|maguelo|\btaries\b|\bhangar\b/.test(s) || (!plemy && /\bgenisses\b/.test(s));
  var vl = /\bvl\b|\bvaches\b|\blaitieres\b/.test(s);
  /* les box et Maguelo nommés dans une mélangeuse des vaches ne changent pas de lot */
  if (premix && !/\bpre ?mix\b|\bgenisses\b|\bhangar\b/.test(s) && vl) premix = false;
  if (plemy && premix) return douter(r, 'lot');
  if ((plemy || premix) && vl) return douter(r, 'lot');
  r.lot = plemy ? 'GEN_PLEMY' : premix ? 'PREMIX' : 'VL_BREHAND';
}

/* ---------- questions sur le passé ---------- */
function historique(s, Q, A, now) {
  var r = vide('historique'), jours = [];
  lireLot(r, s, A);
  var re = new RegExp('\\b(avant hier|hier|aujourd\'hui|ce matin|' + JOURS.join('|') + ')\\b( dernier)?', 'g'), m;
  while ((m = re.exec(s))) {
    var d = m[1] === 'hier' ? now.jour - 1 : m[1] === 'avant hier' ? now.jour - 2 : JOURS.indexOf(m[1]) < 0 ? now.jour
      : now.jour - (semaine(now.jour) - JOURS.indexOf(m[1]) + 7) % 7;
    jours.push(m[2] && d === now.jour ? null : d);   // « lundi dernier » dit un lundi : lequel ?
  }
  Q.forEach(q => { if (q.type === 'date') jours.push(dateDeQ(q, now, -1)); });
  var lundi = now.jour - (semaine(now.jour) + 6) % 7, du = null, au = null;
  if (/semaine (derniere|passee)/.test(s)) { du = lundi - 7; au = lundi - 1; }
  else if (/cette semaine/.test(s)) { du = lundi; au = now.jour; }
  else if (jours.length && jours.every(x => x !== null)) {
    var uns = jours.filter((x, i) => jours.indexOf(x) === i);
    if (/\bdepuis\b/.test(s) && uns.length === 1) { du = uns[0]; au = now.jour; }
    else if (uns.length === 1) du = au = uns[0];
    else if (uns.length === 2 && /(^| )(du|de|entre) /.test(s)) { du = Math.min(uns[0], uns[1]); au = Math.max(uns[0], uns[1]); }
  }
  if (du === null) { douter(r, 'du'); douter(r, 'au'); }
  else { r.du = iso(du); r.au = iso(au); }
  return r;
}

var POIDS = 'Un poids de la mélangeuse se prend en photo.';

function comprendre(texte, contexte) {
  var c = contexte || {}, now = lireDate(c.maintenant);
  if (typeof texte !== 'string' || !texte.trim()) return {ok: false, code: 'TEXTE', message: 'Je n\'ai rien reçu à comprendre.'};
  if (!now) return {ok: false, code: 'DATE', message: 'Date et heure du jour illisibles.'};
  var A = [], Q = [];
  var s = quantites(lettresEnChiffres(reperer(normer(texte.slice(0, 600)), c.aliments, A)), Q);
  if (!s) return vide('inconnu');

  /* 1. question sur le passé ; 2. poids déjà chargé ; 3. distribution racontée */
  var pese = Q.some(q => q.type === 'kg' || q.type === 'n');
  var question = /qu'est ce que? ?(j'ai|on a|t'as|tu as|il a|a ete)|qu'est ce qu'(on a|il a)|\b(j'ai|on a|ai je|a t on) (distribue|donne|fait|mis|charge)[^.]*\?|\bcombien\b[^.]*\b(j'ai|on a|ai je|a t on)\b|\bhistorique\b/.test(s) ||
    (/\bcombien\b|qu'est ce que/.test(s) && new RegExp('\\b(hier|' + JOURS.join('|') + ')\\b').test(s) && !/jusqu|pour (demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|tenir|tranquille|il faut|je dois|je fais|on fait|faut il/.test(s));
  var charge = /\b(j'ai|j'en ai|on a|on en a|il a|elle a|je viens de|c'est)( \w+)? (mis|mettre|charge|chargee?s?|charger|rajoute|rajouter|ajoute|ajouter|verse)\b|\bj'en (suis|etais) a\b|\bbalance (affiche|marque|dit|indique)|\b(mis|chargee?s?|rajoutee?s?|ajoutee?s?) \{|\{[a-j]+\} (de |d')?<[a-j]+> (de )?(mis|charge|chargee?s?|rajoute|ajoute)\b|<[a-j]+> (charge|mis|chargee) \{|\{[a-j]+\} (de |d')?(charge|chargee?s?|mis)\b/.test(s);
  if (charge && !(question && !pese) && (pese || /<[a-j]+>/.test(s))) {
    var p = vide('poids_refuse');
    p.message = POIDS;
    return p;
  }
  if (question || /\b(j'ai|on a|il a) (bien |deja )?(distribue|donne)\b|qu'est ce (que|qu')(?!.*(il faut|je dois|je fais|on fait|on met|je mets))/.test(s)) return historique(s, Q, A, now);

  /* 4. demande de préparation */
  var r = vide('preparer');
  hesitations(s, Q);
  lireStocks(r, s, Q, A);
  Q.forEach((q, i) => {
    if (!q.lu && q.type === 'h' && q.v >= 24 && /(pour|pendant|tenir)$/.test(autour(s, i).avant)) {
      q.lu = true;
      if (q.v % 12) douter(r, 'jours'); else mettre(r, 'jours', q.v / 24, q.sur);
    }
  });
  var inverse = lireCible(r, s, Q, now);
  lireReste(r, s, Q);
  lireLot(r, s, A);
  if (/\bprepa\b/.test(s) && !/melangeuse|\bvl\b|tonne|pre ?mix|plemy/.test(s)) douter(r, 'lot');   // la prépa seule n'est pas un de ces lots

  /* durée en jours */
  Q.forEach((q, i) => {
    if (q.lu) return;
    if (q.type === 'j') { q.lu = true; mettre(r, 'jours', q.v, q.sur); }
    else if (q.type === 'h' && /(pour|pendant)$/.test(autour(s, i).avant) && q.v >= 12 && q.v % 12 === 0) { q.lu = true; mettre(r, 'jours', q.v / 24, q.sur); }
  });
  if (/\b(1|une|des|quelques|plusieurs) semaines?\b|\bweek end\b|\bplusieurs jours\b/.test(s) || Q.some(q => q.type === 'autre' && /semaine/.test(q.unite))) douter(r, 'jours');

  /* taille de la mélangeuse */
  var verbe = /melangeuse|\bfais\b|\bfait\b|\bfaire\b|prepare|\bavec\b|\bration\b|pre ?mix/.test(s);
  Q.forEach((q, i) => {
    if (q.lu || (q.type !== 'kg' && q.type !== 'n')) return;
    var x = autour(s, i);
    /* à côté d'un aliment : jamais la taille */
    if (/^(de |d'|du )?(la |le |l')?<[a-j]+>/.test(x.apres) || /<[a-j]+>( a| de| :)?$/.test(x.avant)) { q.lu = true; douter(r, 'stocks'); return; }
    if (q.type === 'n' && q.v < 1000) {
      if (/(melangeuse( de)?|\bfais|\bfaire|prepare|\bavec)$/.test(x.avant)) { q.lu = true; douter(r, 'totalKg'); }
      return;
    }
    q.lu = true;
    mettre(r, 'totalKg', q.v, q.sur !== false && q.v >= 500 && q.v <= 30000);
  });

  /* ce qui reste sans place */
  Q.forEach((q, i) => {
    if (q.lu || q.type === 'date') return;
    if (q.type === 'autre') {
      if (/melangeuse|fois/.test(q.unite)) { if (q.v !== 1) douter(r, 'totalKg'); }
      else if (/vache|genisse|tarie|bete|tete|animaux/.test(q.unite)) douter(r, 'effectifs');
      else if (/%|cent/.test(q.unite)) douter(r, 'partNord');
      else if (q.unite === 'kgMS') douter(r, 'kgMS');
      else if (/^(g|grammes?)$/.test(q.unite)) douter(r, 'mineral');
      else if (/min/.test(q.unite)) douter(r, r.cible !== null ? 'cible' : 'nordH');
      return;
    }
    if (q.type === 'n' && typeLie(s, Q, i) === 'j') { douter(r, 'jours'); return; }
    if (q.type === 'h') {
      var reste = r.nordH !== null || r.sudH !== null;
      if (r.cible === null && reste) { douter(r, 'nordH'); douter(r, 'sudH'); }
      else douter(r, 'cible');
    } else if (q.type === 'j') douter(r, 'jours');
    else if (r.mode === null && r.totalKg === null && r.jours !== null) douter(r, 'jours');
    else douter(r, 'totalKg');
  });

  /* mode */
  var doute = x => r.incertains.indexOf(x) >= 0;
  var aTotal = r.totalKg !== null || doute('totalKg'), aCible = r.cible !== null || doute('cible');
  var aJours = r.jours !== null || doute('jours');
  var aReste = ['nordH', 'sudH', 'resteNordKg', 'resteSudKg'].some(x => r[x] !== null || doute(x));
  var parle = /melangeuse|\bpre ?mix\b|\bration\b|\bprepare[rz]?\b|tranquille|\bfais\b/.test(s);
  if (inverse) { r.mode = 'inverse'; if (!aTotal) douter(r, 'totalKg'); }
  else if (aTotal && (!aJours || verbe)) r.mode = 'taille';
  else if (aCible) r.mode = 'jusqua';
  else if (aJours) r.mode = 'jours';
  else if (parle || aReste || r.stocks.length || doute('stocks')) {
    if (r.lot === 'PREMIX' || r.lot === 'GEN_PLEMY') { r.mode = 'jours'; douter(r, 'jours'); }
    else if (aReste) { r.mode = 'jusqua'; douter(r, 'cible'); }
    else { r.mode = 'taille'; douter(r, 'totalKg'); }
  } else return vide('inconnu');
  return r;
}

M.comprendre = comprendre;
})(typeof globalThis !== 'undefined' ? globalThis : this);
