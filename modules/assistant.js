/* Arvorik – module Assistant (v0.5) : le bouton micro (à droite de la barre rouge du bas).
   - Écoute : Web Speech API du navigateur (fr-FR), gratuite, sans clé ; sinon (ou au choix) un champ texte.
   - AUCUNE IA externe : des règles. L'assistant lit les modules par l'API de la ferme :
       stocks (jours restants), planning du jour (qui fait quoi), protocoles santé (NOM de la fiche validée, jamais de dose),
       vaches à revoir.
   - Saisit à la voix, AVEC CONFIRMATION (rien n'est enregistré avant « Enregistrer » ou « oui ») :
       plein GNR (gnr.plein), refus du matin (refus.enregistrer, lot demandé s'il manque),
       consigne (consignes.creer du socle v0.5 ; sinon un message ctx.messages.envoyer).
   - Jamais de prix ni de MCA : l'assistant n'a AUCUN accès à la Partie Kevin.
   Contrat : ARVORIK.assistant.ouvrir(ctx) (appelé par le bouton micro du socle) ; module « assistant » (groupe Plus) pour l'ordinateur.
   Partie 1 = le PARSEUR, fonctions pures, testées seules : node tests/assistant_test.js. Doc : docs/assistant.md. */
(function (racine) {
'use strict';

/* ======================================================================================================
   1. PARSEUR (fonctions pures : aucune lecture du réseau, de l'heure ou de la page sauf valeur par défaut)
   ====================================================================================================== */
const P = (function () {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const sansAccents = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  const propre = s => String(s == null ? '' : s).normalize('NFC').replace(/[’ʼ‘`´]/g, "'")
    .replace(/[    \t\r\n]/g, ' ').replace(/ {2,}/g, ' ').trim();
  /* minuscules sans accents, avec la position de chaque lettre dans le texte d'origine (pour recopier le message tel quel) */
  function aplatir(orig) {
    let p = ''; const pos = [];
    for (let i = 0; i < orig.length; i++) {
      const x = sansAccents(orig[i].toLowerCase());
      for (let k = 0; k < x.length; k++) { p += x[k]; pos.push(i); }
    }
    pos.push(orig.length);
    return {p, pos};
  }
  const plat = s => aplatir(propre(s)).p;
  /* prénoms : même règle que le socle (clePersApi_) : sans accents, sans « h », lettres doublées simples → Mathéo = Matteo */
  const clePrenom = s => sansAccents(String(s == null ? '' : s)).toLowerCase().replace(/[^a-z]/g, '').replace(/h/g, '').replace(/(.)\1+/g, '$1');
  const nombre = s => {
    if (typeof s === 'number') return isFinite(s) ? s : null;
    const v = parseFloat(String(s == null ? '' : s).replace(/\s/g, '').replace(',', '.'));
    return isFinite(v) ? v : null;
  };
  const echapRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* mot entier (sans \b : les lettres accentuées sont déjà retirées, mais les apostrophes restent) */
  const motRe = m => new RegExp('(^|[^a-z0-9])' + m + '(?=$|[^a-z0-9])');
  const contient = (t, m) => motRe(echapRe(m)).test(t);

  /* ---------- nombres en lettres → chiffres ---------- */
  const UNITES = {zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
    onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40,
    cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90};
  const MULT = {cent: 100, cents: 100, mille: 1000, mil: 1000};
  const estMotNombre = w => has(UNITES, w) || has(MULT, w);
  function valeurMots(mots) {
    /* chiffres dictés un par un (« un zéro sept trois quatre sept », « virgule zéro cinq ») : on les colle */
    if (mots.length >= 2 && mots.every(w => has(UNITES, w) && UNITES[w] <= 9)) return mots.map(w => UNITES[w]).join('');
    let total = 0, cur = 0, prec = '';
    for (const w of mots) {
      if (has(UNITES, w)) {
        if ((w === 'vingt' || w === 'vingts') && prec === 'quatre') cur += 76;     // quatre-vingt(s) = 80
        else cur += UNITES[w];
      } else if (w === 'cent' || w === 'cents') cur = (cur || 1) * 100;
      else if (w === 'mille' || w === 'mil') { total += (cur || 1) * 1000; cur = 0; }
      prec = w;
    }
    return String(total + cur);
  }
  function motsEnChiffres(t) {
    const tk = String(t).match(/[a-z]+|\d+|[^a-z\d]/g) || [];
    const out = [];
    for (let i = 0; i < tk.length;) {
      if (!estMotNombre(tk[i])) { out.push(tk[i]); i++; continue; }
      const mots = [tk[i]]; let j = i + 1;
      while (j < tk.length) {
        if (estMotNombre(tk[j])) { mots.push(tk[j]); j++; continue; }
        if ((tk[j] === ' ' || tk[j] === '-') && j + 1 < tk.length) {
          if (estMotNombre(tk[j + 1])) { j++; continue; }
          /* « vingt et un », « soixante et onze » */
          if (tk[j + 1] === 'et' && tk[j + 2] === ' ' && /^(un|une|onze)$/.test(tk[j + 3] || '') &&
              /^(vingt|trente|quarante|cinquante|soixante)$/.test(mots[mots.length - 1])) { j += 3; continue; }
        }
        break;
      }
      out.push(valeurMots(mots)); i = j;
    }
    return out.join('');
  }
  /* « 38 virgule 5 » → « 38,5 » ; « 1762.7 » → « 1762,7 » */
  const decimales = t => t.replace(/(\d+) ?virgule ?(\d+)/g, '$1,$2').replace(/(\d)\.(\d)/g, '$1,$2');
  /* « 1 762,7 » → « 1762,7 » ; « 107 347 » → « 107347 » (pas après une lettre : « 6r1 186 » reste) */
  const milliers = t => t.replace(/(^|[^\da-z,])(\d{1,3})((?: \d{3})+)(?!\d)/g, (m, a, b, c) => a + b + c.replace(/ /g, ''));

  function preparer(phrase) {
    const orig = propre(phrase), a = aplatir(orig);
    const t = decimales(motsEnChiffres(a.p.replace(/'/g, "' ").replace(/ {2,}/g, ' ')));
    return {orig, p: a.p, pos: a.pos, t};
  }

  /* ---------- dates ---------- */
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  function ajouterJours(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function isoDuJour() { const d = new Date(), z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  /* jour cité dans la phrase (texte « plat ») ; null si aucun */
  function lireJour(p, auj) {
    if (/apres[- ]demain/.test(p)) return ajouterJours(auj, 2);
    if (/avant[- ]hier/.test(p)) return ajouterJours(auj, -2);
    if (contient(p, 'demain')) return ajouterJours(auj, 1);
    if (contient(p, 'hier')) return ajouterJours(auj, -1);
    if (/aujourd' ?hui|ce matin|ce soir|ce midi|cet apres[- ]midi/.test(p)) return auj;
    const j0 = new Date(auj + 'T12:00:00Z').getUTCDay();
    for (let i = 0; i < 7; i++) if (contient(p, JOURS[i])) return ajouterJours(auj, (i - j0 + 7) % 7);
    return null;
  }
  const jjmm = iso => iso ? String(iso).slice(8, 10) + '/' + String(iso).slice(5, 7) : '';
  function jourFr(iso, auj) {
    if (!iso || iso === auj) return "aujourd'hui";
    if (iso === ajouterJours(auj, 1)) return 'demain';
    if (iso === ajouterJours(auj, -1)) return 'hier';
    return JOURS[new Date(iso + 'T12:00:00Z').getUTCDay()] + ' ' + jjmm(iso);
  }

  /* ---------- machines (carnet GNR) ---------- */
  /* lettres telles que la reconnaissance vocale peut les écrire : « 6R1 » = « 6 R 1 » = « six air un » */
  const LETTRES = {r: '(?:r|erre|air|aire|ere|her)', t: '(?:t|te|the|tee)', c: '(?:c|ce|se)', v: '(?:v|ve)', x: '(?:x|ix|iks)',
    f: '(?:f|effe)', s: '(?:s|esse)', a: 'a', i: 'i'};
  const epeler = m => m.split('').map(l => LETTRES[l] || l).join(' ?');
  function motifCode(code) {
    const c = plat(code).replace(/[^a-z0-9]/g, '');
    if (!c) return null;
    /* code en chiffres seuls (155, 542…) : seulement après « le », « du », « sur le »… et pas suivi d'une unité */
    if (/^\d+$/.test(c)) return new RegExp('(^|[^a-z0-9])(?:le|du|au|la|l\' ?|sur le|dans le|tracteur|machine|engin|telescopique|telesco) ' + c +
      '(?![0-9,]| ?(?:l|litres?|h|heures?|kg|kilos?|min|minutes?)(?![a-z]))');
    const morceaux = c.match(/[a-z]+|\d+/g);
    const parts = morceaux.map(m => /\d/.test(m) ? m : (m.length >= 3 ? '(?:' + m + '|' + epeler(m) + ')' : epeler(m)));
    return new RegExp('(^|[^a-z0-9])' + parts.join(' ?-? ?') + '(?![a-z0-9])');
  }
  const STOP_ALIAS = new Set(['new', 'case', 'autre', 'machine', 'ecrire', 'laquelle', 'cyl', 'tracteur', 'xl', 'demo']);
  /* mots des désignations (« Tatoma », « Puma », « télescopique »…) → codes ; un mot de plusieurs machines = choix à faire */
  function aliasMachines(machines) {
    const parMot = {};
    (machines || []).forEach(m => {
      const mots = new Set((plat(m.nom || m.libelle || '').match(/[a-z0-9]+/g) || [])
        .concat(String(m.alias || '').split(/[,;]/).map(x => plat(x).trim()).filter(Boolean)));
      mots.forEach(mot => {
        if (!/[a-z]/.test(mot) || STOP_ALIAS.has(mot) || mot.length < 3 || (/^[a-z]+$/.test(mot) && mot.length < 4)) return;
        if (mot === plat(m.code).replace(/[^a-z0-9]/g, '')) return;
        (parMot[mot] = parMot[mot] || []).push(m.code);
      });
    });
    return parMot;
  }
  /* → {code, reste} | {ambigu:[codes], reste} | null ; « reste » = la phrase sans la machine */
  function trouverMachine(t, machines) {
    const L = (machines || []).filter(m => m && m.code && plat(m.code) !== 'aut');
    let best = null;
    const retirer = (x, prefixe) => { const deb = x.index + prefixe.length; return t.slice(0, deb) + ' § ' + t.slice(x.index + x[0].length); };
    for (const m of L) {
      const re = motifCode(m.code), x = re && re.exec(t);
      if (x && (!best || x.index < best.index)) best = {code: m.code, index: x.index, reste: retirer(x, x[1])};
    }
    if (best) return {code: best.code, reste: best.reste};
    const al = aliasMachines(L);
    let unique = null, ambigu = null;
    Object.keys(al).forEach(mot => {
      const re = /\d/.test(mot) ? motifCode(mot) : motRe(echapRe(mot)), x = re && re.exec(t);
      if (!x) return;
      const codes = Array.from(new Set(al[mot]));
      if (codes.length === 1) { if (!unique || x.index < unique.index) unique = {code: codes[0], index: x.index, reste: retirer(x, x[1])}; }
      else if (!ambigu || codes.length < ambigu.ambigu.length) ambigu = {ambigu: codes, reste: retirer(x, x[1])};
    });
    if (unique) return {code: unique.code, reste: unique.reste};
    return ambigu;
  }

  /* ---------- lots (refus) ---------- */
  const LOTS_MOTS = {
    VL_BREHAND: ['vl', 'vaches laitieres', 'laitieres', 'vaches en lactation', 'vaches en lait', 'lactation', 'vaches a la traite', 'les vaches'],
    PREPA: ['prepa velage', 'prepa', 'prepas', 'preparation velage', 'preparation', 'box velage'],
    TAR_MAGUELO: ['taries maguelo', 'maguelo', 'taries', 'tarie', 'vaches taries'],
    GEN_HANGAR: ['genisses hangar', 'genisses du hangar', 'hangar'],
    GEN_PLEMY: ['genisses plemy', 'genisses de plemy', 'plemy', 'plemi']
  };
  function trouverLot(t, lots) {
    const codes = lots && lots.length ? lots.map(l => l.code) : Object.keys(LOTS_MOTS);
    let best = null;
    codes.forEach(code => {
      const l = (lots || []).find(x => x.code === code);
      const mots = (LOTS_MOTS[code] || []).concat(l ? [plat(l.nom || ''), plat(l.court || '')] : []).filter(m => m && m.length >= 2);
      mots.forEach(m => { if (contient(t, m) && (!best || m.length > best.long)) best = {code, long: m.length}; });
    });
    if (best) return {code: best.code};
    if (/(^|[^a-z])genisses?([^a-z]|$)/.test(t)) {
      const g = codes.filter(c => /^GEN_/.test(c));
      if (g.length) return g.length === 1 ? {code: g[0]} : {ambigu: g};
    }
    if (/(^|[^a-z])vaches?([^a-z]|$)/.test(t) && codes.includes('VL_BREHAND')) return {code: 'VL_BREHAND'};
    return null;
  }

  /* ---------- personnes ---------- */
  function lev(a, b) {
    const d = Array.from({length: a.length + 1}, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function trouverPersonne(txt, personnes) {
    const k = clePrenom(txt);
    if (k.length < 2) return null;
    const L = (personnes || []).filter(p => p && p.prenom);
    const ex = L.filter(p => clePrenom(p.prenom) === k);
    if (ex.length) return ex[0].prenom;
    if (k.length >= 4) {
      const f = L.filter(p => { const c = clePrenom(p.prenom); return Math.abs(c.length - k.length) <= 1 && lev(c, k) <= 1; });
      if (f.length === 1) return f[0].prenom;
    }
    return null;
  }
  const DEST_SPECIAUX = [["tout le monde", 'tous'], ['toute l\' ?equipe', 'tous'], ['l\' ?equipe', 'tous'], ['tous', 'tous'],
    ['le chauffeur', 'chauffeur'], ['chauffeur', 'chauffeur'], ['les salaries', 'salarie'], ['salaries', 'salarie']];
  const MOTS_PAS_PRENOM = new Set(['que', 'qu', 'de', 'd', 'pour', 'demain', 'aujourd', 'ce', 'cet', 'la', 'le', 'les', 'il', 'elle', 'un', 'une']);

  /* ---------- durées et quantités (refus) ---------- */
  function dureeBrute(t) {
    const essais = [
      [/(\d+) ?(?:h|heures?) ?(?:et )?(\d{1,2})(?!\d|,\d)(?! ?(?:h|heures?|kg|kilos?|l|litres?|min|minutes?)(?![a-z]))/, x => Number(x[1]) * 60 + Number(x[2])],
      [/(\d+(?:,\d+)?) ?(?:h|heures?) (?:et )?(demie?|quart)(?![a-z])/, x => nombre(x[1]) * 60 + (/quart/.test(x[2]) ? 15 : 30)],
      [/(\d+(?:,\d+)?) ?(?:h|heures?) moins (?:le )?quart/, x => nombre(x[1]) * 60 - 15],
      [/(\d+) quarts? d' ?heure/, x => Number(x[1]) * 15],
      [/quart d' ?heure/, () => 15],
      [/(?:1 )?demi[- ]?heure|1\/2 ?heure/, () => 30],
      [/(\d+(?:,\d+)?) ?(?:h|heures?)(?![a-z])/, x => nombre(x[1]) * 60],
      [/(\d+) ?(?:min|minutes?|mn)(?![a-z])/, x => Number(x[1])]
    ];
    for (const [re, f] of essais) { const x = re.exec(t); if (x) return {minutes: Math.round(f(x)), index: x.index}; }
    return null;
  }
  /* ce qui reste dans l'auge : {kg} ou {minutes, type: exact | max (« moins de ») | min (« plus de »)} */
  function lireReste(t) {
    t = milliers(t);
    let x = /entre (\d+(?:,\d+)?) ?(?:h|heures?)? ?et (\d+(?:,\d+)?) ?(?:h|heures?)(?![a-z])/.exec(t);
    if (x) return {minutes: Math.round((nombre(x[1]) + nombre(x[2])) * 30), type: 'entre'};
    x = /(\d+(?:,\d+)?) ?(?:kg|kilos?|kilogrammes?)(?![a-z])/.exec(t);
    if (x) return {kg: Math.round(nombre(x[1]))};
    x = /(\d+(?:,\d+)?) ?tonnes?(?![a-z])/.exec(t);
    if (x) return {kg: Math.round(nombre(x[1]) * 1000)};
    const d = dureeBrute(t);
    if (d) {
      const avant = t.slice(Math.max(0, d.index - 25), d.index);
      let type = 'exact';
      if (/(^|[^a-z])(moins d' ?|moins de |pas |meme pas |a peine |pas plus d' ?|pas plus de |max |maximum )$/.test(avant)) type = 'max';
      else if (/(^|[^a-z])(plus d' ?|plus de |au moins |minimum |largement |bien )$/.test(avant)) type = 'min';
      return {minutes: d.minutes, type};
    }
    if (/(^|[^a-z])(vide|videe|plus rien|rien|nettoyee|propre|tout mange|tout bouffe)([^a-z]|$)/.test(t)) return {minutes: 0, type: 'exact', vide: true};
    return null;
  }
  /* minutes retenues pour compter : « moins d'1 h » → 30 min (la moitié) ; « plus de 2 h » → 2 h ; « entre 1 et 2 h » → 1 h 30 */
  const estimerMinutes = r => !r || r.minutes == null ? null : r.type === 'max' ? Math.round(r.minutes / 2) : r.minutes;
  function texteReste(r) {
    if (!r) return '';
    if (r.kg != null) return r.kg + ' kg brut';
    if (r.vide) return 'auge vide';
    const h = m => { const hh = Math.floor(m / 60), mm = m % 60; return hh ? hh + ' h' + (mm ? ' ' + String(mm).padStart(2, '0') : '') : mm + ' min'; };
    return (r.type === 'max' ? 'moins de ' : r.type === 'min' ? 'plus de ' : r.type === 'entre' ? 'environ ' : '') + h(r.minutes);
  }

  /* ---------- expressions ---------- */
  const RE_PRIX = /€|(^|[^a-z])(prix|mca|marges?|couts?|coute|coutent|tarifs?|euros?|factures?|facturation|paye|payes|chiffre d' ?affaires?|rentabilite|benefices?)([^a-z]|$)/;
  const RE_AIDE = /^(aide|help|au secours|que sais[- ]tu faire|qu' ?est[- ]ce que tu sais faire|tu sais faire quoi|tu sers a quoi|comment (ca|tu) marches?|qu' ?est[- ]ce que je peux (te )?dire)/;
  const RE_BONJOUR = /^(bonjour|salut|coucou|hello|bonsoir)([^a-z]|$)/;
  const RE_ANNULER = /^(non merci|annule|annuler|laisse tomber|stop|arrete|efface|oublie|pas la peine|c' ?est pas ca|abandonne)([^a-z]|$)/;
  const RE_OUI = /^(oui|ouais|ok|okay|d' ?accord|c' ?est bon|c' ?est ca|valide|valider|enregistre|enregistrer|confirme|confirmer|vas[- ]y|envoie|envoyer|parfait|exact|exactement|c' ?est juste)([^a-z]|$)/;
  const RE_NON = /^(non|nan)([^a-z]|$)/;
  const RE_QUESTION = /^(qui|quel|quelle|quels|quelles|combien|quand|ou|comment|pourquoi|est[- ]ce|qu' ?est[- ]ce|c' ?est qui|c' ?est quoi|y a[- ]t[- ]il|reste[- ]t[- ]il|dis[- ]moi|donne[- ]moi|montre[- ]moi|je fais quoi|on fait quoi|que faire|quoi faire|liste)([^a-z]|$)|(^|[^a-z])(combien|quel|quelle|quels|quelles|qui)([^a-z]|$)/;
  const RE_GNR = /(^|[^a-z])(gnr|gasoil|gazole|gas[- ]?oil|fioul|fuel|carburant|diesel)([^a-z]|$)/;
  const RE_REMPLI = /(^|[^a-z])(plein|pleins|rempli|remplir|remis|mis|fait le plein)([^a-z]|$)|\d ?(?:l|litres?)(?![a-z])/;
  const RE_CONSIGNE = [
    /^(?:(?:est[- ]ce que tu peux|tu peux|peux[- ]tu|pourrais[- ]tu|merci de|il faut) )?(?:dis|dites|di|redis|rappelle|rappelez|demande|demandez|previens|prevenez|signale|signalez|explique|transmets|transmet)(?: (?:bien|aussi|vite))? (?:a |au |aux )?/,
    /^(?:(?:envoie|envoyer|laisse|laisser|ecris|ecrire|mets|mettre|fais|faire|cree|creer|nouvelle|nouveau)(?: (?:un|une))? )?(?:message|mot|consigne|note) (?:pour|a|au|aux) /
  ];
  const MALADIES = {
    mammite: ['mammite', 'mammites', 'mamite', 'grumeaux', 'quartier dur', 'quartier', 'mamelle', 'cellules', 'lait anormal'],
    boiterie: ['boiterie', 'boite', 'boiter', 'boitent', 'panaris', 'pied', 'pieds', 'fourbure', 'dermatite', 'mortellaro', 'onglon', 'parage'],
    fievre_lait: ['fievre de lait', 'fievre vitulaire', 'hypocalcemie', 'calcium', 'couchee apres velage', 'vache a terre', 'a terre', 'couchee', 'se releve', 'releve'],
    cetose: ['cetose', 'acetonemie', 'bhb', 'propylene', 'mange mal', 'mange plus', 'ne mange', 'fraiche velee', 'appetit'],
    diarrhee: ['diarrhee', 'diarrhees', 'bouse liquide', 'bouses liquides', 'bouses', 'foire', 'chiasse'],
    respiratoire: ['respire', 'respiratoire', 'pneumonie', 'toux', 'tousse', 'grippe', 'broncho', 'bronchopneumonie'],
    metrite: ['metrite', 'ecoulement', 'vulve', 'non delivrance', 'delivrance', 'placenta', 'retention', 'endometrite'],
    temperature: ['fievre', 'temperature', 'thermometre'],
    veau: ['veau', 'veaux', 'nombril', 'omphalite'],
    robot: ['robot', 'vient plus', 'ne vient pas']
  };
  function maladies(t) { return Object.keys(MALADIES).filter(k => MALADIES[k].some(m => contient(t, m))); }
  const ALIMENTS = ['soja', 'soy', 'mineral', 'mineraux', 'correcteur', 'concentre', 'concentres', 'ensilage', 'paille', 'orge', 'ble',
    'colza', 'tourteau', 'kaolin', 'zeo', 'zeobooster', 'cartalim', 'vtlc', 'foin', 'enrubannage', 'luzerne', 'mais', 'herbe', 'cmv', 'bicarbonate', 'sel'];
  const SYN_ALIM = {soja: ['soy', 'dual'], soy: ['soja'], mineral: ['vtlc', 'frafat', 'cmv', 'mineraux'], mineraux: ['mineral'], concentre: ['robots', 'robot'],
    zeo: ['zeobooster'], genisses: ['genisse', 'cartalim'], mais: ['mais'], herbe: ['herbe']};
  const ROLES_MOTS = {
    melangeuse: ['melangeuse', 'melange', 'desilage', 'distribution', 'distribuer', 'chauffeur', 'ration'],
    refus: ['refus', 'auge', 'auges'],
    vaches: ['traite', 'traire', 'vaches', 'astreinte', 'robot', 'robots', 'troupeau'],
    veaux: ['veaux', 'veau', 'biberon', 'biberons', 'taxi', 'lait des veaux', 'niches', 'nurserie']
  };
  const NOMS_ROLES = {melangeuse: 'Mélangeuse', refus: 'Refus', vaches: 'Vaches (traite, astreinte)', veaux: 'Veaux', sante: 'Passage santé'};
  const nomRole = k => NOMS_ROLES[k] || (String(k).charAt(0).toUpperCase() + String(k).slice(1).replace(/_/g, ' '));
  const MOTS_VIDES = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'd', 'l', 'un', 'une', 'a', 'au', 'aux', 'en', 'et', 'est', 'il', 'y', 'on',
    'que', 'qu', 'quoi', 'quel', 'quelle', 'quels', 'quelles', 'qui', 'combien', 'quand', 'pour', 'sur', 'dans', 'reste', 'restent', 'rester',
    'jours', 'jour', 'faut', 'faire', 'fait', 'ce', 'cette', 'ca', 'c', 'je', 'tu', 'nous', 'vous', 'ils', 'me', 'te', 'se', 'ai', 'as', 'avons', 'encore',
    'stock', 'stocks', 'aliment', 'aliments', 'commander', 'commande', 'rupture', 'etat', 'niveau', 'donne', 'moi', 'dis', 'montre', 'liste',
    'protocole', 'protocoles', 'fiche', 'fiches', 'traitement', 'traiter', 'soigner', 'soin', 'soins', 'comment', 'pour', 'avec', 'une', 'vache', 'vaches',
    'mon', 'ma', 'mes', 'son', 'sa', 'ses', 'avoir', 'aura', 'va', 'vont', 'doit', 'dois', 'peut', 'besoin', 'pas', 'ne', 'plus', 'tout', 'tous',
    'est-ce', 'aujourd', 'hui', 'demain', 'actuellement', 'maintenant', 'environ', 'quoi', 'donner', 'si', 'ou', 'avant', 'apres']);

  /* ---------- extractions ---------- */
  function extraireGnr(P0, C, auj) {
    const ch = {};
    let t = P0.t;
    const m = trouverMachine(t, C.machines);
    if (m) { t = m.reste; if (m.code) ch.machine = m.code; else ch.machineChoix = m.ambigu; }
    else if (/autre (machine|tracteur|engin)/.test(t)) ch.machine = 'AUT';
    t = milliers(t);
    let x;
    if (/plein d' ?ad ?blue|ad ?blue (?:fait|plein|complet)|ad ?blue a ras/.test(t)) { ch.adblue_plein = true; t = t.replace(/plein d' ?ad ?blue|ad ?blue (?:fait|plein|complet)|ad ?blue a ras/, ' '); }
    x = /(\d+(?:,\d+)?) ?(?:l|litres?)? ?(?:d' ?|de )?ad ?blue/.exec(t) || /ad ?blue ?(?::|de |a )?(\d+(?:,\d+)?)(?! ?(?:h|heures?)(?![a-z]))/.exec(t);
    if (x) { ch.adblue_l = nombre(x[1]); t = t.replace(x[0], ' '); }
    x = /(?:index|totalisateur|compteur (?:de la )?cuve|cuve)(?: total| totale)?(?: de la cuve| cuve| pompe)?(?: apres)?(?: (?:a|de|est|:|=))* ?(\d+(?:,\d+)?)/.exec(t);
    if (x) { ch.index_cuve_apres = nombre(x[1]); t = t.replace(x[0], ' '); }
    x = /(\d+(?:,\d+)?) ?(?:h|heures?)(?![a-z])/.exec(t) ||
        /(?:compteur(?: d' ?heures?| horaire| heures?)?|heures? (?:au )?compteur)(?: (?:a|de|est|:|=|marque))* ?(\d+(?:,\d+)?)/.exec(t);
    if (x) { ch.heures = nombre(x[1]); t = t.replace(x[0], ' '); }
    x = /(\d+(?:,\d+)?) ?(?:l|litres?)(?![a-z])/.exec(t) ||
        /(?:plein|mis|rempli|remis|pris|gnr|gasoil|gazole)(?: +(?:de|du|d'|avec|a|sur|le|la|§))* +(\d+(?:,\d+)?)(?! ?(?:h|heures?|min)(?![a-z]))/.exec(t);
    if (x) { ch.litres_gnr = nombre(x[1]); t = t.replace(x[0], ' '); }
    if (/pas (?:fait )?(?:le |un )?plein|pas complet|incomplet|partiel|demi[- ]?plein|pas rempli|pas a ras/.test(t)) ch.plein_complet = false;
    else if (/plein complet|a ras|plein fait/.test(t)) ch.plein_complet = true;
    const j = /(avant[- ])?hier/.test(P0.p) ? lireJour(P0.p, auj) : null;
    if (j) ch.date = j;
    const tr = trouverTravail(t, C.travaux);
    if (tr) ch.travail_avant = tr;
    return ch;
  }
  function trouverTravail(t, travaux) {
    const L = (travaux || []).map(x => Array.isArray(x) ? {code: x[0], nom: x[1]} : x).filter(x => x && x.code);
    const compte = {};
    L.forEach(x => (plat(x.nom).match(/[a-z]{5,}/g) || []).forEach(w => { compte[w] = (compte[w] || 0) + 1; }));
    for (const x of L) {
      const segs = plat(x.nom).split('/').map(s => (s.match(/[a-z]{4,}/g) || []));
      if (segs.some(s => s.length && s.every(w => contient(t, w)))) return x.code;
    }
    for (const x of L) if ((plat(x.nom).match(/[a-z]{5,}/g) || []).some(w => compte[w] === 1 && contient(t, w))) return x.code;
    return null;
  }
  /* v0.6.3 : « c'est surtout de la paille », « que de la paille », « presque que de la paille »… = la question 5 de l'écran Refus.
     « pas surtout de la paille » = non ; « pas que de la paille » ne dit ni oui ni non : la phrase n'est pas prise. */
  const RE_PAILLE = /(^|[^a-z])((?:pas |plus |rien |presque |quasiment |quasi |pratiquement )*)(surtout|que|qu'|essentiellement|majoritairement|principalement) ?(?:de la |d' ?la |la |du )?(?:paille|foin)(?![a-z])/;
  function lirePaille(t) {
    const x = RE_PAILLE.exec(t);
    if (!x) return {rep: null, reste: t};
    const pas = /(^| )pas $/.test(x[2]), que = /^qu/.test(x[3]);
    return {rep: !pas ? 'oui' : que ? null : 'non', reste: t.replace(x[0], x[1] + ' ')};      // « rien que de la paille » n'est pas « rien » dans l'auge
  }
  function extraireRefus(P0, C) {
    const pa = lirePaille(milliers(P0.t)), ch = {}, t = pa.reste;
    if (pa.rep) ch.paille = pa.rep;
    const l = trouverLot(t, C.lots);
    if (l) { if (l.code) ch.lot = l.code; else ch.lotChoix = l.ambigu; }
    const r = lireReste(t);
    if (r) ch.reste = r;
    if (/(ne|n') ?chauffe pas|chauffe pas|pas chaud|ne chauffe|rien ne chauffe|pas de chauffe|sans chauffe|pas pailleux|pas de paille/.test(t)) ch.chauffe = 'non';
    else if (/chauffe|chaud|tiede|pailleux|pailleuse|fermente|moisi/.test(t)) ch.chauffe = 'oui';
    if (/pas grattee?(?![a-z])|non grattee?(?![a-z])/.test(t)) ch.gratte = 'non';
    else if (/(^|[^a-z])(grattee?|raclee?)([^a-z]|$)/.test(t)) ch.gratte = 'oui';
    return ch;
  }
  function nettoyerMessage(s) {
    s = String(s || '').replace(/^[\s,:;.-]+/, '').replace(/[\s,;]+$/, '').trim();
    s = s.replace(/[\s,]*(s'il te plait|s'il vous plait|stp|svp|merci)\.?$/i, '').trim();
    if (!s) return '';
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (!/[.!?]$/.test(s)) s += '.';
    return s;
  }
  /* destinataire au début de « reste » (texte plat) : → {a, fin} | {inconnu, fin} | null */
  function lireDestinataire(reste, personnes) {
    for (const [m, a] of DEST_SPECIAUX) { const x = new RegExp('^' + m + '(?=$|[^a-z])').exec(reste); if (x) return {a, fin: x[0].length}; }
    const mots = []; const re = /[a-z'-]+/g; let x;
    while ((x = re.exec(reste)) && mots.length < 3) mots.push({m: x[0], deb: x.index, fin: x.index + x[0].length});
    for (let k = Math.min(3, mots.length); k >= 1; k--) {
      const cand = reste.slice(mots[0].deb, mots[k - 1].fin);
      const a = trouverPersonne(cand, personnes);
      if (a && mots[0].deb <= 1) return {a, fin: mots[k - 1].fin};
    }
    if (mots.length && !MOTS_PAS_PRENOM.has(mots[0].m) && mots[0].deb <= 1) {
      if (!(personnes || []).length) return {a: mots[0].m.charAt(0).toUpperCase() + mots[0].m.slice(1), fin: mots[0].fin, nonVerifie: true};
      return {inconnu: mots[0].m, fin: mots[0].fin};
    }
    return null;
  }
  function extraireConsigne(P0, C, auj) {
    const p = P0.p;
    let deb = -1;
    for (const re of RE_CONSIGNE) { const x = re.exec(p); if (x) { deb = x[0].length; break; } }
    if (deb < 0) return null;
    const reste = p.slice(deb), ch = {};
    const d = lireDestinataire(reste, C.personnes);
    let debTexte = deb;
    if (d) {
      if (d.a) ch.a = d.a; else ch.aInconnu = d.inconnu;
      if (d.nonVerifie) ch.aNonVerifie = true;
      debTexte = deb + d.fin;
    } else if (/^(moi|nous)([^a-z]|$)/.test(reste)) return null;   // « dis-moi… » : une question, pas une consigne
    /* sinon (« dis que… ») : pas de destinataire, on demandera à qui */
    /* « demain matin de… », « que… », « qu'… », « de… », « : » */
    const apres = p.slice(debTexte);
    const sep = /^[\s,]*(?:(?:demain|aujourd' ?hui|ce matin|ce soir|ce midi|cet apres[- ]midi|apres[- ]demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: (?:matin|soir|midi|apres[- ]midi))?[\s,]*)?(?:que |qu' ?|de |d' ?|: ?|, ?)?/.exec(apres);
    const debT = debTexte + (sep ? sep[0].length : 0);
    const orig = P0.orig.slice(P0.pos[Math.min(debT, P0.pos.length - 1)]);
    ch.texte = nettoyerMessage(orig);
    ch.jour = lireJour(p, auj) || auj;
    return {intention: 'consigne', champs: ch};
  }
  function cibleDe(p, garder) {
    const mots = (p.replace(/'/g, ' ').match(/[a-z0-9]+/g) || []).filter(w => (garder && garder.has(w)) || !MOTS_VIDES.has(w));
    return mots.join(' ').trim();
  }
  function extraireQuestion(intention, P0, C, auj) {
    const p = P0.p, ch = {};
    if (intention === 'stock') {
      ch.commander = /command|rupture|livr/.test(p);
      const silo = /silo (?:n ?°? ?)?(\d+)/.exec(P0.t);
      ch.cible = silo ? 'silo ' + silo[1] : cibleDe(P0.t);
      if (/^(silos?|cellules?|couloirs?)$/.test(ch.cible)) ch.cible = '';
    } else if (intention === 'planning') {
      ch.jour = lireJour(p, auj) || auj;
      if (/(je fais|que je fais|que dois[- ]je|je dois faire|mon planning|ma journee|mes taches|mon travail|moi aujourd|suis[- ]je|je suis de|pour moi)/.test(p)) ch.moi = true;
      const roles = Object.assign({}, ROLES_MOTS);
      Object.keys(C.roles || {}).forEach(k => { if (!roles[k]) roles[k] = [plat(k).replace(/_/g, ' ')]; });
      let best = null;
      Object.keys(roles).forEach(k => roles[k].forEach(m => { if (contient(p, m) && (!best || m.length > best.l)) best = {k, l: m.length}; }));
      if (best) ch.role = best.k;
      if (!ch.moi) {
        for (const w of (p.match(/[a-z]+/g) || [])) {
          if (MOTS_VIDES.has(w) || w.length < 3) continue;
          const a = trouverPersonne(w, C.personnes);
          if (a) { ch.personne = a; break; }
        }
      }
      if (/qui fait quoi|planning|programme|tout le monde/.test(p) && !ch.personne && !ch.moi) delete ch.role;
    } else if (intention === 'protocole') {
      ch.animal = /(^|[^a-z])veaux?([^a-z]|$)/.test(p) ? 'veau' : null;
      ch.cible = cibleDe(p);
      ch.phrase = p;
    } else if (intention === 'revoir') {
      ch.animal = /(^|[^a-z])veaux?([^a-z]|$)/.test(p) ? 'veau' : /(^|[^a-z])vaches?([^a-z]|$)/.test(p) ? 'vache' : null;
    }
    return ch;
  }

  /* ---------- ce qui manque avant d'enregistrer ---------- */
  function manques(intention, ch) {
    ch = ch || {};
    const m = [];
    if (intention === 'gnr_plein') {
      if (!ch.machine) m.push('machine');
      if (ch.machine === 'AUT' && !ch.machine_autre) m.push('machine_autre');
      if (!(ch.litres_gnr > 0)) m.push('litres_gnr');
      if (ch.heures == null && ch.machine !== 'AUT') m.push('heures');
      if (ch.index_cuve_apres == null) m.push('index_cuve_apres');
    } else if (intention === 'refus') {
      if (!ch.lot) m.push('lot');
      if (!ch.reste || (ch.reste.minutes == null && ch.reste.kg == null)) m.push('reste');
      if (!ch.chauffe && ch.paille !== 'oui') m.push('chauffe');      // surtout de la paille : on jette tout, que ça chauffe ou non
    } else if (intention === 'consigne') {
      if (!ch.a) m.push('a');
      if (!ch.texte) m.push('texte');
    }
    return m;
  }
  const avecManques = r => Object.assign(r, {manque: manques(r.intention, r.champs)});
  const NUMERIQUES = ['litres_gnr', 'heures', 'index_cuve_apres', 'adblue_l'];

  function detecter(P0, C, auj) {
    const {p, t} = P0;
    const cons = extraireConsigne(P0, C, auj);
    if (cons) return avecManques(cons);
    if (RE_BONJOUR.test(p) && p.split(' ').length <= 3) return {intention: 'bonjour'};
    if (RE_AIDE.test(p)) return {intention: 'aide'};
    const question = RE_QUESTION.test(p) || /\?\s*$/.test(P0.orig);
    if (RE_PRIX.test(p)) return {intention: 'prix'};
    if (!question) {
      const m = trouverMachine(t, C.machines);
      if (RE_GNR.test(t) || (m && RE_REMPLI.test(t)) || (/(^|[^a-z])(plein|mis|rempli|remis)([^a-z]|$)/.test(t) && /\d ?(?:l|litres?)(?![a-z])/.test(t)))
        return avecManques({intention: 'gnr_plein', champs: extraireGnr(P0, C, auj)});
      if (/(^|[^a-z])(refus|auges?)([^a-z]|$)/.test(t) || (/(^|[^a-z])ration([^a-z]|$)/.test(t) && lireReste(t)))
        return avecManques({intention: 'refus', champs: extraireRefus(P0, C)});
    }
    const motsAlim = ALIMENTS.concat(C.aliments || []).filter(Boolean);
    const sc = {
      protocole: (/(protocole|fiche|traitement|traiter|soigner|(^|[^a-z])soins?([^a-z]|$)|que faire|quoi faire|on fait quoi|comment faire|comment on fait|qu' ?est[- ]ce qu' ?on (fait|donne)|on donne quoi)/.test(p) ? 2 : 0) + (maladies(p).length ? 1 : 0),
      revoir: /(a revoir|revoir|a voir|a surveiller|surveiller|recontrol|soignees?|liste sante|liste du matin|passage sante|malades?(?![a-z]))/.test(p) ? 2 : 0,
      stock: /(stocks?(?![a-z])|silos?(?![a-z])|cellules?(?![a-z])|command|rupture|aliments?(?![a-z])|livraison|jours restants|combien de jours)/.test(p) || motsAlim.some(a => contient(p, plat(a))) ? 2 : 0,
      planning: (/(planning|programme|qui fait quoi|je fais quoi|que fait|fait quoi|qu' ?est[- ]ce qu' ?(?:il|elle) fait|qu' ?est[- ]ce que je fais|ma journee|mes taches|mon travail|de service|d' ?astreinte|qui travaille|qui est de|qui est a(?![a-z])|qui est aux|qui fait|c' ?est qui|qui s' ?occupe|qui doit|qui conduit|qui trait)/.test(p) ? 2 : 0) + (/(^|[^a-z])qui([^a-z]|$)/.test(p) ? 1 : 0)
    };
    if (sc.protocole && sc.revoir && !/(protocole|fiche|traitement|traiter|soigner|que faire|quoi faire)/.test(p)) sc.protocole = 0;
    let best = null;
    ['protocole', 'revoir', 'stock', 'planning'].forEach(k => { if (sc[k] > 0 && (!best || sc[k] > sc[best])) best = k; });
    if (best) return {intention: best, champs: extraireQuestion(best, P0, C, auj)};
    return {intention: 'inconnu', question};
  }

  /* une saisie attend : la phrase complète-t-elle ce qui manque ? → champs trouvés (seulement ceux-là) */
  function completer(P0, attente, C, auj) {
    const it = attente.intention, m0 = (attente.manque || [])[0];
    let ch = {};
    if (it === 'gnr_plein') {
      ch = extraireGnr(P0, C, auj);
      if (m0 === 'machine_autre' && !Object.keys(ch).length) ch.machine_autre = nettoyerMessage(P0.orig).replace(/\.$/, '');
      if (!Object.keys(ch).length && NUMERIQUES.includes(m0)) {
        const n = /^[a-z' ]{0,25}?(\d+(?:,\d+)?) ?$/.exec(milliers(P0.t).trim());
        if (n) ch[m0] = nombre(n[1]);
      }
    } else if (it === 'refus') {
      ch = extraireRefus(P0, C);
    } else if (it === 'consigne') {
      if (m0 === 'a' || !attente.champs || !attente.champs.a) {
        const d = lireDestinataire(P0.p.replace(/^(?:a|au|aux|pour) /, ''), C.personnes);
        if (d && d.a) ch.a = d.a;
        else if (d && d.inconnu && m0 === 'a') ch.aInconnu = d.inconnu;
      }
      if (m0 === 'texte' && !ch.a) ch.texte = nettoyerMessage(P0.orig);
      const j = lireJour(P0.p, auj);
      if (j && !ch.texte) ch.jour = j;
    }
    Object.keys(ch).forEach(k => { if (ch[k] === undefined || ch[k] === null || ch[k] === '') delete ch[k]; });
    return ch;
  }

  /* analyser(phrase, C, attente) : C = {personnes, machines, travaux, lots, roles, aliments, aujourdhui, moi}
     → {intention, champs, manque} ; intention : gnr_plein | refus | consigne | stock | planning | protocole | revoir |
       prix | aide | bonjour | confirmer | annuler | complement | inconnu | vide */
  function analyser(phrase, C, attente) {
    C = C || {};
    const P0 = preparer(phrase), auj = C.aujourdhui || isoDuJour();
    if (!P0.p) return {intention: 'vide'};
    const p = P0.p, nMots = p.split(' ').length;
    if (attente) {
      const m0 = (attente.manque || [])[0];
      if ((m0 === 'chauffe') && /^(oui|ouais|si|non|nan)([^a-z]|$)/.test(p) && nMots <= 3) return {intention: 'complement', champs: {[m0]: /^(oui|ouais|si)/.test(p) ? 'oui' : 'non'}};
      if (!(attente.manque || []).length && RE_OUI.test(p) && nMots <= 4) return {intention: 'confirmer'};
      if (RE_ANNULER.test(p) || (RE_NON.test(p) && nMots <= 2)) return {intention: 'annuler'};
    }
    /* « c'est surtout de la paille » pendant une saisie de refus : une réponse, pas une question sur le stock de paille */
    if (attente && attente.intention === 'refus' && lirePaille(P0.t).rep && !RE_QUESTION.test(p) && !/\?\s*$/.test(P0.orig)) {
      const c = completer(P0, attente, C, auj);
      if (!c.lot && !c.lotChoix && !c.reste || !/(^|[^a-z])refus([^a-z]|$)/.test(p)) return {intention: 'complement', champs: c};
    }
    const r = detecter(P0, C, auj);
    if (attente && r.intention === 'inconnu') {
      const c = completer(P0, attente, C, auj);
      if (Object.keys(c).length) return {intention: 'complement', champs: c};
    }
    return r;
  }

  /* ======================== réponses (fonctions pures : données → texte) ======================== */
  const fr = (n, d) => n == null || !isFinite(n) ? '—' : Number(n).toLocaleString('fr-FR', {maximumFractionDigits: d || 0}).replace(/[  ]/g, ' ');
  /* garde-fou : aucune ligne qui parle d'argent ne sort de l'assistant */
  const sansPrix = s => RE_PRIX.test(plat(s)) ? '(chiffre réservé à Kevin)' : String(s);
  function nomStockPlat(s) { return plat(s).replace(/n ?°/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function chercherStocks(cible, items) {
    const c = plat(cible).trim();
    if (!c) return items.slice();
    const silo = /silo (\d+)/.exec(c);
    if (silo) { const l = items.filter(x => contient(nomStockPlat(x.nom), 'silo ' + silo[1])); if (l.length) return l; }
    const mots = (c.match(/[a-z0-9]+/g) || []).filter(w => w.length >= 3 && !MOTS_VIDES.has(w));
    const etendus = new Set(mots); mots.forEach(w => (SYN_ALIM[w] || []).forEach(s => etendus.add(s)));
    const sc = items.map(x => { const n = nomStockPlat(x.nom); let s = 0; etendus.forEach(w => { if (contient(n, w)) s += mots.includes(w) ? 2 : 1; }); return {x, s}; });
    const max = Math.max(0, ...sc.map(o => o.s));
    return max ? sc.filter(o => o.s === max).map(o => o.x) : [];
  }
  const COUL_STOCK = {urgent: 'rouge', a_commander: 'orange', ok: 'vert', inconnu: 'gris', ferme: 'gris'};
  function repStocks(E, ch, auj) {
    ch = ch || {};
    if (!E) return {texte: "Je n'ai pas pu lire les stocks.", niveau: 'gris'};
    if (E.refuse) return {texte: E.refuse, niveau: 'gris'};
    const items = [];
    (E.silos || []).concat(E.cellules || []).forEach(s => items.push({nom: s.nom, jours: s.joursRestants, rupture: s.rupture, cmd: s.commanderAvant,
      niveau: s.niveau || 'inconnu', delaiInconnu: !!s.delaiInconnu, couloir: false}));
    (E.couloirs || []).forEach(s => items.push({nom: s.nom, jours: s.joursRestants, mois: s.mois, niveau: s.ferme ? 'ferme' : (s.joursRestants == null ? 'inconnu' : 'ok'), couloir: true}));
    if (!items.length) return {texte: "Aucun stock dans l'appli pour l'instant.", niveau: 'gris'};
    let L = ch.cible ? chercherStocks(ch.cible, items) : items.filter(x => x.niveau !== 'ferme');
    if (ch.cible && !L.length) return {texte: `Je ne trouve pas « ${ch.cible} » dans les stocks.`, niveau: 'gris',
      lignes: items.filter(x => x.niveau !== 'ferme').slice(0, 10).map(x => ({texte: x.nom, niveau: 'gris'}))};
    const ligne = x => {
      let s = x.nom + ' : ' + (x.jours == null ? (x.niveau === 'ferme' ? 'pas encore ouvert' : 'jours restants pas connus') : 'environ ' + fr(Math.floor(x.jours)) + ' j');
      if (x.couloir && x.mois != null && x.jours != null) s += ' (' + fr(x.mois, 1) + ' mois)';
      if (!x.couloir && x.rupture) s += ', vide vers le ' + jjmm(x.rupture);
      if (!x.couloir && x.cmd && (x.niveau === 'urgent' || x.niveau === 'a_commander')) s += (x.cmd < (auj || '') ? ' · date de commande dépassée (' + jjmm(x.cmd) + ')' : ' · commander avant le ' + jjmm(x.cmd));
      if (!x.couloir && x.delaiInconnu && (x.niveau === 'urgent' || x.niveau === 'a_commander')) s += ' · délai de livraison inconnu';
      return {texte: sansPrix(s), niveau: COUL_STOCK[x.niveau] || 'gris'};
    };
    if (ch.commander) {
      const c = L.filter(x => x.niveau === 'urgent' || x.niveau === 'a_commander');
      if (!c.length) return {texte: ch.cible ? `${L[0].nom} : rien à commander pour l'instant.` : "Rien à commander pour l'instant.", niveau: 'vert', lignes: L.filter(x => !x.couloir).map(ligne)};
      return {texte: `À commander : ${c.map(x => x.nom).join(', ')}.`, niveau: c.some(x => x.niveau === 'urgent') ? 'rouge' : 'orange', lignes: c.map(ligne),
        dire: c.map(x => ligne(x).texte).join('. ')};
    }
    L = L.slice().sort((a, b) => (a.niveau === 'ferme') - (b.niveau === 'ferme') || (a.jours == null) - (b.jours == null) || (a.jours || 0) - (b.jours || 0));
    const lignes = L.map(ligne);
    const urg = L.filter(x => x.niveau === 'urgent').length, cmd = L.filter(x => x.niveau === 'a_commander').length;
    const texte = ch.cible ? lignes[0].texte + (lignes.length > 1 ? ` (et ${lignes.length - 1} autre${lignes.length > 2 ? 's' : ''})` : '')
      : `Stocks : ${urg ? urg + ' urgent' + (urg > 1 ? 's' : '') : 'rien d\'urgent'}${cmd ? ', ' + cmd + ' à commander' : ''}. Le plus court : ${lignes[0].texte}`;
    return {texte, niveau: urg ? 'rouge' : cmd ? 'orange' : 'vert', lignes: ch.cible ? lignes : lignes, dire: ch.cible ? lignes.slice(0, 2).map(l => l.texte).join('. ') : texte,
      actions: [{titre: 'Ouvrir les stocks', aller: 'stocks'}]};
  }
  function repPlanning(pl, ch, moi, auj) {
    ch = ch || {};
    const jour = ch.jour || auj, quand = jourFr(jour, auj);
    if (!pl || pl.refuse) return {texte: (pl && pl.refuse) || `Je n'ai pas le planning ${quand === "aujourd'hui" ? "d'aujourd'hui" : 'de ' + quand}.`, niveau: 'gris'};
    const R = pl.roles || {}, cles = Object.keys(R).filter(k => (R[k] || []).length);
    if (!cles.length) return {texte: `Je n'ai pas le planning ${quand === "aujourd'hui" ? "d'aujourd'hui" : 'de ' + quand}${pl.erreur ? ' (' + pl.erreur + ')' : ''}. Il vient du fichier roles_planning.json.`, niveau: 'gris'};
    const liste = l => [].concat(l || []).join(', ');
    if (ch.role && !ch.moi && !ch.personne) {
      const l = R[ch.role];
      return l && l.length ? {texte: `${nomRole(ch.role)} ${quand} : ${liste(l)}.`, niveau: 'bleu'}
        : {texte: `Personne n'est noté pour « ${nomRole(ch.role).toLowerCase()} » ${quand} dans le planning.`, niveau: 'gris', lignes: cles.map(k => ({texte: nomRole(k) + ' : ' + liste(R[k]), niveau: 'bleu'}))};
    }
    const qui = ch.moi ? moi : ch.personne;
    if (qui) {
      const r = cles.filter(k => [].concat(R[k]).some(x => clePrenom(x) === clePrenom(qui)));
      const taches = (pl.taches || []).filter(x => !x.prenom || clePrenom(x.prenom) === clePrenom(qui));
      const lignes = r.map(k => ({texte: nomRole(k), niveau: 'bleu'})).concat(taches.map(x => ({texte: x.texte || x.titre || String(x), niveau: x.fait ? 'vert' : x.reportee ? 'orange' : 'jaune'})));
      if (!r.length && !taches.length) return {texte: `${ch.moi ? "Tu n'es" : qui + " n'est"} pas dans le planning ${quand}.`, niveau: 'gris'};
      return {texte: `${ch.moi ? 'Tu fais' : qui + ' fait'} ${quand} : ${r.map(k => nomRole(k).toLowerCase()).concat(taches.map(x => x.texte || x.titre || '')).filter(Boolean).join(', ')}.`, niveau: 'bleu', lignes};
    }
    return {texte: `Planning ${quand} :`, niveau: 'bleu', lignes: cles.map(k => ({texte: nomRole(k) + ' : ' + liste(R[k]), niveau: 'bleu'})),
      dire: cles.map(k => nomRole(k) + ' : ' + liste(R[k])).join('. ')};
  }
  const nonValide = f => /attente|a valider|brouillon|non valide|pas valide/.test(plat((f && (f.statut || f.validation)) || ''));
  function repFiches(S, ch) {
    ch = ch || {};
    if (!S) return {texte: "Je n'ai pas la liste des fiches santé. Ouvre une fois l'écran Santé avec du réseau.", niveau: 'gris'};
    if (S.refuse) return {texte: S.refuse, niveau: 'gris'};
    const fiches = S.fiches || [], signes = S.signes || [], q = plat(ch.cible || '');
    const nomFiche = f => `Fiche ${f.id} « ${f.titre} »` + (nonValide(f) ? ' (à valider par le vétérinaire : pas encore une consigne)' : '');
    const action = [{titre: 'Ouvrir Santé', aller: 'sante'}];
    if (!q) return {texte: fiches.length ? 'Fiches santé validées :' : "Aucune fiche santé validée dans la base pour l'instant.", niveau: 'bleu',
      lignes: fiches.map(f => ({texte: nomFiche(f), niveau: nonValide(f) ? 'jaune' : 'bleu'})), actions: action};
    const grp = maladies(plat(ch.phrase || q)), motsQ = (q.match(/[a-z]{4,}/g) || []).filter(w => !MOTS_VIDES.has(w));
    const score = txt => {
      const n = plat(txt); let s = 0;
      grp.forEach(g => { if (MALADIES[g].some(m => contient(n, m)) || contient(n, g.replace('_', ' '))) s += 3; });
      motsQ.forEach(w => { if (contient(n, w)) s += 1; });
      return s;
    };
    const pop = x => !ch.animal || !x.population || !x.population.length || [].concat(x.population).some(y => plat(y).indexOf(ch.animal) === 0);
    const tri = (l, f) => l.map(x => ({x, s: score(f(x))})).filter(o => o.s > 0 && pop(o.x)).sort((a, b) => b.s - a.s);
    const F = tri(fiches, f => f.titre + ' ' + (f.id || '')), G = tri(signes, s => s.nom);
    const maxF = F.length ? F[0].s : 0, maxG = G.length ? G[0].s : 0;
    const fOk = F.filter(o => o.s === maxF).map(o => o.x), gOk = G.filter(o => o.s === maxG).map(o => o.x).slice(0, 3);
    const lignes = fOk.map(f => ({texte: nomFiche(f), niveau: nonValide(f) ? 'jaune' : 'bleu'}))
      .concat(gOk.map(s => ({texte: `Soin guidé : Santé › « ${s.nom} »`, niveau: 'bleu'})));
    if (!fOk.length) return {texte: `Pas de fiche de traitement validée pour « ${ch.cible} ».` + (gOk.length ? ' Fais le soin guidé dans Santé.' : " Fais le soin guidé (Santé › « Qu'est-ce qui ne va pas ? »).") + ' En cas de doute : appelle Kevin, sinon Xavier.',
      niveau: 'jaune', lignes, actions: action};
    return {texte: fOk.map(nomFiche).join(' ; ') + '. Le soin guidé pas à pas est dans Santé.', niveau: 'bleu', lignes, actions: action,
      dire: fOk.map(f => `Fiche ${f.id}, ${f.titre}`).join('. ')};
  }
  const COUL_SANTE = {rouge: 'rouge', orange: 'orange', jaune: 'jaune', vert: 'vert'};
  function repRevoir(R, ch) {
    ch = ch || {};
    if (!R) return {texte: "Je n'ai pas pu lire les animaux à revoir.", niveau: 'gris'};
    if (R.refuse) return {texte: R.refuse, niveau: 'gris'};
    const L = (R.liste || []).filter(x => !ch.animal || (x.type || 'vache') === ch.animal);
    const src = R.source ? ` (${R.source})` : '';
    if (!L.length) return {texte: `Aucun${ch.animal === 'veau' ? ' veau' : 'e vache'} à revoir pour l'instant${src}.`, niveau: 'vert', actions: [{titre: 'Ouvrir Santé', aller: 'sante'}]};
    const ordre = {rouge: 0, orange: 1, jaune: 2, vert: 3};
    const T = L.slice().sort((a, b) => (ordre[a.niveau] ?? 4) - (ordre[b.niveau] ?? 4));
    const lignes = T.map(x => ({texte: sansPrix(`${x.type === 'veau' ? 'Veau' : 'Vache'} ${x.animal}` + (x.motif ? ' : ' + x.motif : '') + (x.quand ? ' · ' + x.quand : '')), niveau: COUL_SANTE[x.niveau] || 'jaune'}));
    const n = T.length;
    const nom = ch.animal === 'veau' ? (n > 1 ? 'veaux' : 'veau') : (n > 1 ? 'animaux' : 'animal');
    return {texte: `${n} ${nom} à revoir${src}.`,
      niveau: T.some(x => x.niveau === 'rouge') ? 'rouge' : 'orange', lignes, actions: [{titre: 'Ouvrir Santé', aller: 'sante'}],
      dire: `${n} à revoir : ` + T.slice(0, 4).map(x => x.animal + (x.motif ? ', ' + x.motif : '')).join(' ; ')};
  }
  /* ======================== paquets envoyés aux modules (purs : testés contre Gnr.gs et Refus.gs) ======================== */
  const RAISON_VOIX = 'Saisie à la voix (assistant) : pas de photo';
  /* s = saisie en attente {id, phrase, champs, photos, aConfirmer, alertes} → données de gnr.plein (mêmes champs que l'écran Plein) */
  function paquetGnr(s, auj) {
    const c = s.champs || {}, ph = s.photos || {};
    return {_ecriture: true, _id: s.id, id: s.id, date: c.date || auj, machine: c.machine, machine_autre: c.machine === 'AUT' ? (c.machine_autre || '') : '',
      heures: c.heures == null ? null : c.heures, litres_gnr: c.litres_gnr, plein_complet: c.plein_complet !== false,
      adblue_l: c.adblue_l == null ? null : c.adblue_l, adblue_plein: !!c.adblue_plein, index_cuve_apres: c.index_cuve_apres,
      travail_avant: c.travail_avant || '', travail_apres: c.travail_apres || c.travail_avant || '',
      remarque: ('Dicté à l\'assistant : « ' + (s.phrase || '') + ' »').slice(0, 480),
      photo_pompe: ph.pompe || null, photo_heures: ph.heures || null,
      raison_sans_photo_pompe: ph.pompe ? '' : RAISON_VOIX, raison_sans_photo_heures: ph.heures ? '' : RAISON_VOIX,
      confirme: (s.aConfirmer || []).slice(), alertes: (s.alertes || []).slice()};
  }
  /* d = décision du module Refus (decider) ; maintenant = Date → données de refus.enregistrer (mêmes champs que l'écran Refus) */
  function paquetRefus(s, d, maintenant) {
    const c = s.champs || {}, ph = s.photos || {}, z = n => String(n).padStart(2, '0');
    return {_ecriture: true, _id: s.id, id: 'R' + maintenant.getTime().toString(36) + '-' + c.lot + '-as', lot: c.lot, nomLot: (d.lot && d.lot.nom) || c.lot,
      heure: z(maintenant.getHours()) + ':' + z(maintenant.getMinutes()), kgRestant: Math.round(d.kg), consoKgH: Math.round(d.consoH * 10) / 10,
      resteMin: d.reste, fin: d.fin, chauffe: c.chauffe || 'non', paille: c.paille || '', gratte: c.gratte || '', cas: d.cas, consigne: d.consigneNotee || d.consigne, impose: !!(d.impose || d.jete),
      message: d.chauffeur.texte, pasAvant: d.chauffeur.heure || '', typeChauffeur: d.chauffeur.type,
      photos: {entree: ph.entree || null, fond: ph.fond || null},
      raisons: {entree: ph.entree ? '' : RAISON_VOIX, fond: ph.fond ? '' : RAISON_VOIX}, exemples: {entree: '', fond: ''}};
  }
  const AIDE = ['Je réponds et je note, sans rien enregistrer sans ton accord. Exemples :',
    '« Combien de jours de stock ? » · « Il reste combien de soja ? » · « Qu\'est-ce qu\'il faut commander ? »',
    '« Qui fait la mélangeuse aujourd\'hui ? » · « Je fais quoi demain ? »',
    '« Quel protocole pour une mammite ? » · « Quelles vaches à revoir ? »',
    '« Plein de 186 litres sur le 6R1 » · « Refus des VL moins d\'une heure »',
    '« Dis à Mathéo que la barrière case 3 est cassée »',
    'Les chiffres d\'argent restent réservés à Kevin.'];

  return {
    sansAccents, propre, plat, clePrenom, nombre, motsEnChiffres, decimales, milliers, preparer, lireJour, jourFr, ajouterJours, isoDuJour, jjmm,
    motifCode, trouverMachine, trouverLot, trouverPersonne, trouverTravail, lireReste, estimerMinutes, texteReste, nettoyerMessage,
    extraireGnr, extraireRefus, lirePaille, extraireConsigne, manques, completer, detecter, analyser, maladies,
    chercherStocks, repStocks, repPlanning, repFiches, repRevoir, sansPrix, nomRole, AIDE, RE_PRIX, LOTS_MOTS, paquetGnr, paquetRefus, RAISON_VOIX
  };
})();

if (typeof module === 'object' && module && module.exports) module.exports = P;

/* ======================================================================================================
   2. INTERFACE (téléphone : panneau par-dessus l'écran ; ordinateur : page « Assistant » du groupe Plus)
   ====================================================================================================== */
const A = racine.ARVORIK = racine.ARVORIK || {};
A.modules = A.modules || {};
const doc = racine.document;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const RAISON_VOIX = P.RAISON_VOIX;
const LS = {
  lire(k) { try { return JSON.parse(racine.localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
};
const etat = {ctx: null, el: null, panneau: null, page: false, attente: null, rec: null, ecoute: false, voix: false, cache: {}, gnr: null, refusJour: null, n: 0};
const CHAMPS_NOMS = {machine: 'la machine', machine_autre: 'quelle machine', litres_gnr: 'les litres GNR', heures: 'les heures au compteur', index_cuve_apres: "l'index TOTAL de la cuve après",
  lot: 'le lot', reste: 'ce qui reste dans l\'auge (heures ou kg)', chauffe: 'si ça chauffe ou si c\'est surtout de la paille', a: 'à qui', texte: 'le message'};
const NIVEAUX = {rouge: 'r', orange: 'o', jaune: 'j', vert: 'v', bleu: 'b', gris: 'g'};

function U() { return (etat.ctx && etat.ctx.utilisateur) || {}; }
function auj() { return (etat.ctx && etat.ctx.aujourdhui) || P.isoDuJour(); }
function voit(nom) { try { return !etat.ctx || typeof etat.ctx.voit !== 'function' || etat.ctx.voit(nom) || U().role === 'kevin'; } catch (e) { return true; } }
function personnes() { try { return (etat.ctx && typeof etat.ctx.personnes === 'function' && etat.ctx.personnes()) || []; } catch (e) { return []; } }
function machinesGnr() {
  const d = etat.gnr || LS.lire('arvorik_gnr_cache') || {};
  const def = A.modules.gnr && A.modules.gnr._calc && A.modules.gnr._calc.DEFAUT || {};
  const m = (d.machines && d.machines.length ? d.machines : def.machines || []).filter(x => x && x.actif !== false);
  const tr = (d.travaux && d.travaux.length ? d.travaux : def.travaux || []);
  return {machines: m, travaux: tr};
}
function lotsRefus() { const R = A.modules.refus; return R && R.LOTS ? R.LOTS : Object.keys(P.LOTS_MOTS).map(code => ({code, nom: code})); }
function contexteParseur() {
  const g = machinesGnr();
  return {personnes: personnes(), machines: g.machines, travaux: g.travaux, lots: lotsRefus(), aujourdhui: auj(), moi: U().prenom,
    roles: (etat.cache['planning|' + auj()] && etat.cache['planning|' + auj()].v && etat.cache['planning|' + auj()].v.roles) || {}};
}
const estErreurAbsente = e => /inconnue|non prévue|introuvable/i.test(String(e && e.message || e));
async function api(action, donnees) { return etat.ctx.api(action, donnees || {}); }

/* ---------- lecture des données (assistant.contexte, sinon chaque module) ---------- */
async function contexte(quoi, jour) {
  const cle = quoi + '|' + (jour || auj());
  const c = etat.cache[cle];
  if (c && Date.now() - c.t < 60000) return c.v;
  let v = null;
  try {
    const r = await api('assistant.contexte', {quoi, jour: jour || auj()});
    v = r && r[quoi];
  } catch (e) {
    if (!estErreurAbsente(e)) {
      v = horsReseau(quoi, jour || auj());          // pas de réseau : ce que le téléphone a gardé (jamais de prix)
      if (!v) return {refuse: e.message};
      return v;
    }
  }
  if (!v) v = await contexteSecours(quoi, jour || auj());
  etat.cache[cle] = {t: Date.now(), v};
  return v;
}
async function contexteSecours(quoi, jour) {
  try {
    if (quoi === 'stocks') {
      if (!voit('stocks')) return {refuse: "Tu n'as pas accès aux stocks. Demande à Kevin."};
      return await api('stocks.etat', {});
    }
    if (quoi === 'planning') {
      if (jour !== auj()) return {roles: {}, erreur: "l'assistant n'a que le planning du jour tant que l'API de l'assistant n'est pas en place"};
      const r = etat.ctx.rolesDuJour && etat.ctx.rolesDuJour();
      if (r && r.roles) return {jour, roles: r.roles, chauffeur: r.chauffeur, source: r.source};
      try { const j = await api('refus.jour', {}); return {jour, roles: j.roles || {}, chauffeur: j.chauffeur, source: j.rolesSource}; } catch (e) { return {roles: {}}; }
    }
    if (quoi === 'protocoles') {
      if (!voit('sante')) return {refuse: "Le module santé n'est pas ouvert pour toi. Une vache malade : appelle Kevin."};
      let b = (LS.lire('arvorik_sante_base') || {}).base;
      if (!b) { const r = await api('sante.base', {}); b = r && r.base; }
      return protocolesDeBase(b);
    }
    if (quoi === 'revoir') {
      if (!voit('sante')) return {refuse: "Le module santé n'est pas ouvert pour toi. Une vache malade : appelle Kevin."};
      const liste = []; let source = '';
      try { const r = await api('sante.a_revoir', {}); (r.liste || r.donnees || []).forEach(x => liste.push(x)); source = 'suivi après soin'; } catch (e) { /* pas encore là */ }
      if (!liste.length) {
        try {
          const j = await api('sante.jour', {});
          (j.passages || []).filter(x => /rouge|orange|jaune/.test(x.niveau || '')).forEach(x => liste.push({animal: x.animal, motif: x.signe || '', niveau: x.niveau, quand: 'signalé à ' + (x.heure || '') + (x.prenom ? ' par ' + x.prenom : ''), type: /veau/i.test(x.signe || '') ? 'veau' : 'vache'}));
          if (liste.length) source = "signalés aujourd'hui";
        } catch (e) { /* rien */ }
      }
      return {liste, source};
    }
  } catch (e) { return {refuse: e.message}; }
  return null;
}
function horsReseau(quoi, jour) {
  let v = null;
  if (quoi === 'stocks' && voit('stocks')) v = LS.lire('arvorik_stocks_etat');
  if (quoi === 'planning' && jour === auj()) { const r = etat.ctx.rolesDuJour && etat.ctx.rolesDuJour(); if (r && r.roles) v = {jour, roles: r.roles, chauffeur: r.chauffeur}; }
  if (quoi === 'protocoles' && voit('sante')) v = protocolesDeBase((LS.lire('arvorik_sante_base') || {}).base);
  return v ? Object.assign({}, v, {horsLigne: true}) : null;
}
function protocolesDeBase(b) {
  if (!b) return null;
  return {fiches: [].concat(b.protocoles_valides || [], b.protocoles_pr || []).map(f => ({id: f.id, titre: f.titre, statut: f.statut || '', population: f.population || []})),
    signes: (b.signes || []).map(s => ({id: s.id, nom: s.nom, population: s.population || []}))};
}

/* ---------- affichage ---------- */
function fil() { return etat.panneau && etat.panneau.querySelector('.as-fil'); }
function defiler() { const f = fil(); if (f) f.scrollTop = f.scrollHeight; }
/* les bulles se placent AVANT la carte de saisie (qui reste en bas de la conversation) */
function poser(html) {
  const f = fil(); if (!f) return;
  const z = f.querySelector('.as-saisie-zone');
  if (z) z.insertAdjacentHTML('beforebegin', html); else f.insertAdjacentHTML('beforeend', html);
  defiler();
}
const frN = (n, d) => n == null || !isFinite(n) ? '—' : Number(n).toLocaleString('fr-FR', {maximumFractionDigits: d == null ? 1 : d});
function ajouterMoi(texte) { poser(`<div class="as-bulle as-moi">${esc(texte)}</div>`); }
function ajouterReponse(rep, donnees) {
  if (!fil() || !rep) return;
  if (donnees && donnees.horsLigne) rep.lignes = (rep.lignes || []).concat([{texte: 'Pas de réseau : réponse avec ce que le téléphone a gardé.', niveau: 'gris'}]);
  const niv = NIVEAUX[rep.niveau] || 'g';
  const lignes = (rep.lignes || []).map(l => `<li class="as-l as-${NIVEAUX[l.niveau] || 'g'}">${esc(P.sansPrix(l.texte))}</li>`).join('');
  const actions = (rep.actions || []).filter(a => !a.aller || voit(a.aller)).map(a => `<button type="button" class="as-btn as-sec" data-aller="${esc(a.aller)}">${esc(a.titre)}</button>`).join('');
  poser(`<div class="as-bulle as-rep as-${niv}"><div>${esc(P.sansPrix(rep.texte))}</div>${lignes ? `<ul class="as-lignes">${lignes}</ul>` : ''}${actions ? `<div class="as-actions">${actions}</div>` : ''}</div>`);
  dire(rep.dire || rep.texte);
}
function dire(texte) {
  if (!etat.voix || !racine.speechSynthesis || !racine.SpeechSynthesisUtterance) return;
  try {
    racine.speechSynthesis.cancel();
    const u = new racine.SpeechSynthesisUtterance(P.sansPrix(String(texte).slice(0, 400)));
    u.lang = 'fr-FR'; u.rate = 1.05;
    racine.speechSynthesis.speak(u);
  } catch (e) { /* pas de voix : tant pis */ }
}

/* ---------- traitement d'une phrase ---------- */
async function traiter(phrase, alternatives, voix) {
  phrase = String(phrase || '').trim();
  if (!phrase) return;
  etat.voix = !!voix;
  const C = contexteParseur();
  let r = P.analyser(phrase, C, etat.attente);
  /* plusieurs phrases entendues : celle que l'assistant comprend le mieux (saisie : celle où il manque le moins) */
  if (alternatives && alternatives.length > 1) {
    const note = x => x.intention === 'inconnu' ? -99 : -((x.manque || []).length) + Object.keys(x.champs || {}).length / 10;
    alternatives.slice(1, 4).forEach(alt => { const r2 = P.analyser(alt, C, etat.attente); if (note(r2) > note(r)) { r = r2; phrase = alt; } });
  }
  ajouterMoi(phrase);
  if (r.intention === 'inconnu') noter(phrase, r);
  try {
    switch (r.intention) {
      case 'vide': return;
      case 'annuler':
        if (etat.attente) { etat.attente = null; dessinerSaisie(); ajouterReponse({texte: "D'accord, je n'enregistre rien.", niveau: 'gris'}); }
        else ajouterReponse({texte: 'Rien en cours.', niveau: 'gris'});
        return;
      case 'confirmer': return await enregistrer();
      case 'complement': return completerSaisie(r.champs);
      case 'gnr_plein': case 'refus': case 'consigne': return await nouvelleSaisie(r, phrase);
      case 'stock': { const E = await contexte('stocks'); return ajouterReponse(P.repStocks(E, r.champs, auj()), E); }
      case 'planning': {
        const pl = await contexte('planning', r.champs.jour);
        return ajouterReponse(P.repPlanning(pl, r.champs, U().prenom, auj()), pl);
      }
      case 'protocole': { const S = await contexte('protocoles'); return ajouterReponse(P.repFiches(S, r.champs), S); }
      case 'revoir': return ajouterReponse(P.repRevoir(await contexte('revoir'), r.champs));
      /* (la réponse ne doit pas contenir les mots « prix », « MCA »… : le garde-fou la masquerait) */
      case 'prix': return ajouterReponse({texte: U().role === 'kevin' ? "Ces chiffres-là, je ne les donne pas ici : ils sont dans la Partie Kevin." : "Ces chiffres-là sont réservés à Kevin : je ne les donne pas.", niveau: 'gris'});   // aucun lien vers la Partie Kevin depuis l'assistant
      case 'bonjour': return ajouterReponse({texte: `Bonjour${U().prenom ? ' ' + U().prenom : ''} ! Dis-moi ce qu'il te faut.`, niveau: 'bleu', lignes: P.AIDE.slice(1).map(t => ({texte: t, niveau: 'gris'}))});
      case 'aide': return ajouterReponse({texte: P.AIDE[0], niveau: 'bleu', lignes: P.AIDE.slice(1).map(t => ({texte: t, niveau: 'gris'}))});
      default:
        if (etat.attente && etat.attente.manque.length) return ajouterReponse({texte: `Je n'ai pas compris. Il me manque encore ${CHAMPS_NOMS[etat.attente.manque[0]] || etat.attente.manque[0]}.`, niveau: 'jaune'});
        return ajouterReponse({texte: "Je n'ai pas compris. Essaie avec d'autres mots, ou touche « Aide ».", niveau: 'gris', lignes: P.AIDE.slice(1, 5).map(t => ({texte: t, niveau: 'gris'}))});
    }
  } catch (e) {
    ajouterReponse({texte: 'Problème : ' + (e && e.message || e), niveau: 'rouge'});
  }
}
function noter(phrase, r) {
  /* phrases pas comprises (onglet « Assistant phrases », pour améliorer les règles) : sans attendre, rien hors réseau, jamais en démo */
  if (!etat.ctx || etat.ctx.demo || (etat.ctx.enLigne && !etat.ctx.enLigne())) return;
  try { const x = api('assistant.noter', {phrase: phrase.slice(0, 300), intention: r.intention}); if (x && x.catch) x.catch(() => {}); } catch (e) { /* rien */ }
}

/* ---------- saisies à confirmer ---------- */
async function nouvelleSaisie(r, phrase) {
  const mod = r.intention === 'gnr_plein' ? 'gnr' : r.intention === 'refus' ? 'refus' : null;
  if (mod && !voit(mod)) return ajouterReponse({texte: `Tu n'as pas accès à l'écran ${mod === 'gnr' ? 'GNR' : 'Refus'}. Demande à Kevin.`, niveau: 'gris'});
  if (mod === 'refus' && !(A.modules.refus && A.modules.refus.decider)) return ajouterReponse({texte: "Le module Refus n'est pas chargé sur ce téléphone.", niveau: 'gris'});
  if (etat.attente) ajouterReponse({texte: 'Je laisse tomber la saisie précédente (rien enregistré).', niveau: 'gris'});
  etat.attente = {intention: r.intention, champs: Object.assign({}, r.champs), manque: r.manque || [], phrase, photos: {}, confirme: {}, id: 'as' + Date.now().toString(36) + (++etat.n)};
  const s = etat.attente;
  if (r.intention === 'gnr_plein') {
    if (!s.champs.date) s.champs.date = auj();
    if (s.champs.plein_complet == null) s.champs.plein_complet = true;
    chargerGnr().then(() => { if (etat.attente === s) dessinerSaisie(); }).catch(() => {});
  }
  if (r.intention === 'refus') {
    try { etat.refusJour = await api('refus.jour', {}); } catch (e) { etat.refusJour = etat.refusJour || null; }
  }
  if (r.intention === 'consigne' && !s.champs.jour) s.champs.jour = auj();
  recalculer();
  dessinerSaisie();
  annoncerSaisie();
}
function completerSaisie(champs) {
  const s = etat.attente;
  if (!s) return ajouterReponse({texte: "Je n'ai rien en cours à compléter.", niveau: 'gris'});
  if (champs.aInconnu) { ajouterReponse({texte: `Je ne trouve pas « ${champs.aInconnu} » dans les personnes de l'appli. À qui ?`, niveau: 'jaune'}); delete champs.aInconnu; }
  Object.assign(s.champs, champs);
  if (champs.reste) delete s.champs.kg;               // nouvelle durée dite : les kg sont recomptés
  if (champs.machine) delete s.champs.machineChoix;
  if (champs.lot) delete s.champs.lotChoix;
  if (champs.a) delete s.champs.aInconnu;
  recalculer();
  dessinerSaisie();
  annoncerSaisie();
}
function recalculer() {
  const s = etat.attente; if (!s) return;
  s.manque = P.manques(s.intention, s.champs);
  s.erreurs = []; s.aConfirmer = []; s.alertes = []; s.decision = null;
  if (s.intention === 'gnr_plein') analyserGnr(s);
  if (s.intention === 'refus') deciderRefus(s);
}
function annoncerSaisie() {
  const s = etat.attente; if (!s) return;
  if (s.champs.aInconnu && !s.champs.a) { ajouterReponse({texte: `Je ne trouve pas « ${s.champs.aInconnu} » dans les personnes de l'appli. À qui ?`, niveau: 'jaune'}); return; }
  if (s.manque.length) return ajouterReponse({texte: `Il me manque ${s.manque.map(k => CHAMPS_NOMS[k] || k).join(', ')}. Dis-le ou remplis la case.`, niveau: 'jaune'});
  if (s.erreurs.length) return ajouterReponse({texte: s.erreurs.join(' '), niveau: 'rouge'});
  ajouterReponse({texte: (s.intention === 'consigne' ? "C'est prêt. Je l'envoie ?" : "Tout y est. Je l'enregistre ?") + ' Dis « oui » ou touche le bouton.', niveau: 'jaune'});
}

/* GNR : données du carnet (machines, derniers pleins) et contrôles du module (mêmes règles que l'écran Plein) */
async function chargerGnr() {
  if (etat.gnr) return etat.gnr;
  const d = await api('gnr.donnees', {});
  etat.gnr = d || null;
  return etat.gnr;
}
function analyserGnr(s) {
  const c = s.champs, G = A.modules.gnr && A.modules.gnr._calc, ms = machinesGnr().machines;
  const m = ms.find(x => x.code === c.machine);
  s.machineInfo = m || null;
  if (m && m.resGnr && c.litres_gnr > m.resGnr) s.erreurs.push(`Un plein ne peut pas dépasser le réservoir : ${m.resGnr} L pour ${m.code}.`);
  if (!G || !G.analyser || s.manque.length) return;
  try {
    const pleins = (etat.gnr && etat.gnr.pleins) || (LS.lire('arvorik_gnr_cache') || {}).pleins || [];
    const avant = G.trier(pleins.map(G.normaliserPlein));
    const carnets = (etat.gnr && etat.gnr.carnets) || [];
    const a = G.analyser({id: s.id, date: c.date, machine: c.machine, machine_autre: c.machine_autre || '', heures: c.heures, litres_gnr: c.litres_gnr,
      index_cuve_apres: c.index_cuve_apres, plein_complet: c.plein_complet !== false, adblue_l: c.adblue_l == null ? null : c.adblue_l}, avant, ms, {indexDebut: carnets[0] ? carnets[0].indexDebut : null});
    s.erreurs = s.erreurs.concat(a.erreurs.filter(e => !s.erreurs.includes(e)));
    s.aConfirmer = a.confirmer.map(x => typeof x === 'string' ? x : (x.texte || String(x)));
    s.alertes = a.alertes.map(x => typeof x === 'string' ? x : (x.texte || String(x)));
    const dern = avant.filter(x => x.machine === c.machine && x.statut !== 'annulé').pop();
    s.dernier = dern ? {date: dern.date, heures: dern.heures, litres: dern.litres_gnr} : null;
    const idx = avant.filter(x => x.index_cuve_apres != null && x.statut !== 'annulé').map(x => x.index_cuve_apres);
    s.dernierIndex = idx.length ? Math.max.apply(null, idx) : null;
  } catch (e) { /* contrôles indisponibles : le serveur refait les contrôles bloquants */ }
}
/* Refus : la décision du module Refus (mêmes consignes, mêmes seuils, même message au chauffeur) */
function deciderRefus(s) {
  const R = A.modules.refus, c = s.champs;
  if (!R || !c.lot || !c.reste) return;
  const reg = R.reglagesDe(etat.ctx), J = etat.refusJour || {};
  const consoH = reg.conso[c.lot] || (J.consoH || {})[c.lot] || null;
  const lot = (R.LOTS || []).find(l => l.code === c.lot) || {code: c.lot, nom: c.lot, tournee: ''};
  if (!consoH) { s.erreurs.push(`Consommation du lot inconnue : je ne peux pas compter les heures. Ouvre l'écran Refus (Kevin règle « refus.conso_kg_h_${c.lot.toLowerCase()} »).`); return; }
  /* reste dit en heures : les MINUTES partent telles quelles à deciderLot, comme l'écran Refus ; les kg n'en sont que l'équivalent affiché
     (repasser par des kg arrondis changeait la consigne des petits lots à 1 h ou 2 h pile) */
  const kg = c.kg != null ? c.kg : c.reste.kg != null ? c.reste.kg : null;
  c.kgEstime = kg === null;
  /* v0.6.3 : deciderLot (refus.js) = la même consigne que l'écran Refus pour ce lot (hangar à paille ou jeter, lame orange, grattage) */
  const d = R.deciderLot({kg, resteMin: kg === null ? P.estimerMinutes(c.reste) : null, consoH, chauffe: c.chauffe || 'non', paille: c.paille || '', gratte: c.gratte || '', lotCode: c.lot, maintenant: new Date(), nomLot: lot.nom, temps: (J.tempsRef || {})[lot.tournee] || null}, reg, J);
  if (!d) return;
  const moi = P.clePrenom(U().prenom), ch = J.chauffeur || '';
  d.chauffeurSoi = !!(ch && moi && P.clePrenom(ch) === moi);
  d.envoyerMessage = reg.lotsMessage.includes(c.lot) && !d.chauffeurSoi;
  d.chauffeurNom = ch && !etat.ctx.demo ? ch : 'chauffeur';
  d.lot = lot;
  s.decision = d;
}

function champNombre(cle, titre, v, aide) {
  const manque = etat.attente.manque.includes(cle);
  return `<label class="as-champ${manque ? ' as-manque' : ''}"><span>${esc(titre)}</span><input inputmode="decimal" data-champ="${cle}" value="${v == null ? '' : esc(String(v).replace('.', ','))}" placeholder="${manque ? 'à dire ou à taper' : ''}">${aide ? `<small>${esc(aide)}</small>` : ''}</label>`;
}
function boutonsOuiNon(cle, v, titre, oblig) {
  return `<div class="as-champ${oblig && !v ? ' as-manque' : ''}"><span>${esc(titre)}</span><div class="as-2">${['oui', 'non'].map(x => `<button type="button" class="as-choix" data-oui-non="${cle}" data-v="${x}" aria-pressed="${v === x}">${x === 'oui' ? 'Oui' : 'Non'}</button>`).join('')}</div></div>`;
}
function dessinerSaisie() {
  const z = etat.panneau && etat.panneau.querySelector('.as-saisie-zone');
  if (!z) return;
  const s = etat.attente;
  etat.panneau.classList.toggle('as-en-saisie', !!s);
  if (!s) { z.innerHTML = ''; return; }
  const c = s.champs;
  let corps = '', titre = '';
  if (s.intention === 'gnr_plein') {
    titre = 'Plein GNR – vérifie avant d\'enregistrer';
    const ms = machinesGnr().machines, m = s.machineInfo;
    const choix = c.machineChoix && c.machineChoix.length ? c.machineChoix : null;
    corps += `<div class="as-champ${s.manque.includes('machine') ? ' as-manque' : ''}"><span>Machine</span>
      ${choix ? `<div class="as-puces">${choix.map(k => `<button type="button" class="as-choix" data-machine="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}
      <select data-champ="machine"><option value="">— choisir —</option>${ms.map(x => `<option value="${esc(x.code)}"${x.code === c.machine ? ' selected' : ''}>${esc(x.code)} · ${esc(x.nom || '')}</option>`).join('')}</select>
      ${m ? `<small>${esc(m.nom || '')}${m.resGnr ? ' · réservoir ' + m.resGnr + ' L' : ''}${s.dernier ? ' · dernier plein le ' + P.jjmm(s.dernier.date) + (s.dernier.heures != null ? ' à ' + frN(s.dernier.heures) + ' h' : '') : ''}</small>` : ''}</div>`;
    if (c.machine === 'AUT') corps += `<label class="as-champ${s.manque.includes('machine_autre') ? ' as-manque' : ''}"><span>Quelle machine ?</span><input data-champ="machine_autre" value="${esc(c.machine_autre || '')}"></label>`;
    corps += `<label class="as-champ"><span>Date</span><input type="date" data-champ="date" value="${esc(c.date || auj())}"></label>`;
    corps += champNombre('litres_gnr', 'Litres GNR (grand compteur)', c.litres_gnr);
    if (c.machine !== 'AUT') corps += champNombre('heures', 'Heures compteur (avant de remplir)', c.heures);
    corps += champNombre('index_cuve_apres', 'Index TOTAL cuve après', c.index_cuve_apres, s.dernierIndex != null ? 'dernier index noté : ' + frN(s.dernierIndex, 0) : '');
    corps += `<label class="as-coche"><input type="checkbox" data-champ="plein_complet"${c.plein_complet !== false ? ' checked' : ''}> Plein complet</label>`;
    corps += champNombre('adblue_l', 'AdBlue (L), facultatif', c.adblue_l);
    if (c.travail_avant) corps += `<div class="as-mut">Travail : ${esc(c.travail_avant)}</div>`;
    corps += photosHtml([['pompe', 'Photo compteur pompe'], ['heures', "Photo compteur d'heures"]]);
  } else if (s.intention === 'refus') {
    const R = A.modules.refus, lots = (R && R.LOTS) || [];
    const lot = lots.find(l => l.code === c.lot);
    titre = 'Refus' + (lot ? ' – ' + lot.nom : '') + ' – vérifie avant d\'enregistrer';
    const choix = c.lotChoix && c.lotChoix.length ? lots.filter(l => c.lotChoix.includes(l.code)) : lots;
    corps += `<div class="as-champ${s.manque.includes('lot') ? ' as-manque' : ''}"><span>Lot</span><div class="as-puces">${choix.map(l => `<button type="button" class="as-choix" data-lot="${esc(l.code)}" aria-pressed="${l.code === c.lot}">${esc(l.court || l.nom)}</button>`).join('')}</div></div>`;
    const d = s.decision;
    corps += `<div class="as-champ${s.manque.includes('reste') ? ' as-manque' : ''}"><span>Ce qui reste</span><b>${c.reste ? esc(P.texteReste(c.reste)) : 'à dire : « 2 heures », « moins d\'une heure », « 300 kilos »'}</b>
      ${d ? `<small>${c.kgEstime ? 'Estimation : ' : ''}${esc(d.phrase)}</small>` : ''}</div>`;
    if (d) corps += champNombre('kg', 'Kg brut restants (tu peux corriger)', d.kg);
    corps += boutonsOuiNon('chauffe', c.chauffe, 'Ça chauffe ?', c.paille !== 'oui');
    corps += boutonsOuiNon('paille', c.paille, 'C\'est surtout de la paille ?', false);
    if (c.paille === 'oui' && !c.chauffe) corps += '<div class="as-mut">Tu n\'as pas dit si ça chauffe : ce sera noté « non ».</div>';
    if (lot && R && R.reglagesDe(etat.ctx).lotsGrattage.includes(lot.code)) corps += boutonsOuiNon('gratte', c.gratte, 'Auge grattée ce matin ? (facultatif)', false);
    if (d) {
      corps += `<div class="as-consigne as-${d.couleur === 'rouge' ? 'r' : d.couleur === 'orange' ? 'o' : 'v'}"><b>Consigne notée : ${esc(d.consigne)}</b><div>${esc(d.detail)}</div></div>`;
      if (R.reglagesDe(etat.ctx).lotsMessage.includes(c.lot)) corps += `<div class="as-mut">${d.chauffeurSoi ? "C'est toi qui charges la mélangeuse : pas de message." : 'Message au chauffeur (' + esc(d.chauffeurNom) + ') : « ' + esc(d.chauffeur.texte) + ' »'}</div>`;
    }
    corps += photosHtml([['entree', "Photo de l'auge (entrée)"], ['fond', "Photo de l'auge (fond)"]]);
  } else if (s.intention === 'consigne') {
    titre = 'Consigne – vérifie avant d\'envoyer';
    const L = personnes();
    const spec = [['tous', 'Tout le monde'], ['chauffeur', 'Le chauffeur du jour'], ['salarie', 'Les salariés']];
    corps += `<label class="as-champ${s.manque.includes('a') ? ' as-manque' : ''}"><span>Pour</span><select data-champ="a"><option value="">— à qui ? —</option>
      ${L.map(p => `<option value="${esc(p.prenom)}"${p.prenom === c.a ? ' selected' : ''}>${esc(p.prenom)}</option>`).join('')}
      ${spec.map(x => `<option value="${x[0]}"${x[0] === c.a ? ' selected' : ''}>${x[1]}</option>`).join('')}
      ${c.a && !L.some(p => p.prenom === c.a) && !spec.some(x => x[0] === c.a) ? `<option value="${esc(c.a)}" selected>${esc(c.a)}</option>` : ''}</select></label>`;
    const j = [auj(), P.ajouterJours(auj(), 1), P.ajouterJours(auj(), 2)];
    if (c.jour && !j.includes(c.jour)) j.push(c.jour);
    corps += `<label class="as-champ"><span>Jour</span><select data-champ="jour">${j.map(x => `<option value="${x}"${x === c.jour ? ' selected' : ''}>${esc(P.jourFr(x, auj()))}</option>`).join('')}</select></label>`;
    corps += `<label class="as-champ${s.manque.includes('texte') ? ' as-manque' : ''}"><span>Message</span><textarea data-champ="texte" rows="3">${esc(c.texte || '')}</textarea></label>`;
    if (!A.modules.consignes) corps += '<div class="as-mut">Envoyée comme message (le module Consignes n\'est pas encore installé).</div>';
  }
  const err = (s.erreurs || []).map(e => `<div class="as-alerte as-r">${esc(e)}</div>`).join('');
  const conf = (s.aConfirmer || []).map((e, i) => `<label class="as-alerte as-o as-coche"><input type="checkbox" data-confirme="${i}"${s.confirme[i] ? ' checked' : ''}> ${esc(e)} <b>Je confirme, c'est bien ça.</b></label>`).join('');
  const al = (s.alertes || []).map(e => `<div class="as-alerte as-o">Kevin sera prévenu : ${esc(e)}</div>`).join('');
  const pret = !s.manque.length && !(s.erreurs || []).length && (s.aConfirmer || []).every((_, i) => s.confirme[i]);
  z.innerHTML = `<div class="as-carte ${pret ? 'as-j' : 'as-o'}"><h3>${esc(titre)}</h3>${corps}${err}${conf}${al}
    <div class="as-2 as-bas"><button type="button" class="as-btn as-ok" data-faire="enregistrer"${pret ? '' : ' disabled'}>${s.intention === 'consigne' ? 'Envoyer' : 'Enregistrer'}</button>
    <button type="button" class="as-btn as-sec" data-faire="annuler">Annuler</button></div>
    <p class="as-mut">Rien n'est enregistré tant que tu n'as pas touché « ${s.intention === 'consigne' ? 'Envoyer' : 'Enregistrer'} » ou dit « oui ».</p></div>`;
  defiler();
}
function photosHtml(liste) {
  const s = etat.attente;
  return `<div class="as-champ"><span>Photos (facultatif)</span><div class="as-2">${liste.map(([k, t]) => `<button type="button" class="as-choix" data-photo="${k}" aria-pressed="${!!s.photos[k]}">${s.photos[k] ? '✓ ' : ''}${esc(t)}</button>`).join('')}</div>
    <small>Sans photo, l'appli note pour Kevin : « ${esc(RAISON_VOIX)} ».</small></div>`;
}

async function enregistrer() {
  const s = etat.attente;
  if (!s) return ajouterReponse({texte: 'Rien à enregistrer.', niveau: 'gris'});
  recalculer();
  if (s.manque.length) { dessinerSaisie(); return ajouterReponse({texte: `Il me manque ${s.manque.map(k => CHAMPS_NOMS[k] || k).join(', ')}.`, niveau: 'jaune'}); }
  if (s.erreurs.length) { dessinerSaisie(); return ajouterReponse({texte: s.erreurs.join(' '), niveau: 'rouge'}); }
  if (!(s.aConfirmer || []).every((_, i) => s.confirme[i])) { dessinerSaisie(); return ajouterReponse({texte: "Coche « Je confirme » ou corrige les chiffres.", niveau: 'orange'}); }
  const b = etat.panneau.querySelector('[data-faire="enregistrer"]');
  if (b) { b.disabled = true; b.textContent = 'Envoi…'; }
  try {
    let r, texte;
    const c = s.champs;
    if (s.intention === 'gnr_plein') {
      r = await api('gnr.plein', P.paquetGnr(s, auj()));
      texte = `Plein noté : ${c.machine === 'AUT' ? c.machine_autre : c.machine}, ${P.nombre(c.litres_gnr)} L.`;
      etat.gnr = null;
      if (r && r.alertes && r.alertes.length) texte += ' Alerte pour Kevin : ' + r.alertes.join(' / ');
    } else if (s.intention === 'refus') {
      const d = s.decision;
      const pq = P.paquetRefus(s, d, new Date());
      r = await api('refus.enregistrer', pq);
      /* l'écran Refus garde la coche du lot, même si la saisie attend encore sur le téléphone */
      const att = A.modules.refus.noterReponse('enregistrer', pq, r);
      texte = `${att ? 'Gardé sur le téléphone, pas encore parti' : 'Refus noté'} (${d.lot.nom}) : ${d.consigne}. ${d.detail}`;
      if (d.envoyerMessage && etat.ctx.messages && etat.ctx.messages.envoyer) {
        try { const m = await etat.ctx.messages.envoyer({a: d.chauffeurNom, texte: d.chauffeur.texte, lien: 'melangeuse'}); texte += m && m.enAttente ? ' Le message au chauffeur attend aussi.' : ' Message envoyé au chauffeur.'; }
        catch (e) { texte += ' Message au chauffeur pas parti : ' + e.message; }
      }
      try { document.dispatchEvent(new CustomEvent('arvorik:tuile', {detail: {module: 'refus'}})); } catch (e) { /* rien */ }
    } else if (s.intention === 'consigne') {
      const pourQuand = c.jour && c.jour !== auj() ? ' (pour ' + P.jourFr(c.jour, auj()) + ')' : '';
      let fait = false;
      if (A.modules.consignes) {
        try { r = await api('consignes.creer', {_ecriture: true, _id: s.id, a: c.a, texte: c.texte, jour: c.jour || auj(), source: 'assistant'}); fait = true; texte = `Consigne envoyée à ${c.a}${pourQuand}.`; }
        catch (e) { if (!estErreurAbsente(e)) throw e; }
      }
      if (!fait) {
        await etat.ctx.messages.envoyer({a: c.a, texte: (pourQuand ? 'Pour ' + P.jourFr(c.jour, auj()) + ' : ' : '') + c.texte});
        texte = `Message envoyé à ${c.a === 'tous' ? 'tout le monde' : c.a}${pourQuand}.`;
      }
    }
    if (r && r.enAttente) texte += ' Pas de réseau : gardé sur le téléphone, ça partira tout seul.';
    etat.attente = null;
    dessinerSaisie();
    ajouterReponse({texte, niveau: s.intention === 'refus' && r && r.enAttente ? 'orange' : 'vert'});
  } catch (e) {
    if (b) { b.disabled = false; b.textContent = s.intention === 'consigne' ? 'Envoyer' : 'Enregistrer'; }
    ajouterReponse({texte: 'Pas enregistré : ' + (e && e.message || e), niveau: 'rouge'});
  }
}

/* ---------- micro (Web Speech API) ---------- */
function Reconnaissance() { return racine.SpeechRecognition || racine.webkitSpeechRecognition || null; }
function majMicro() {
  const b = etat.panneau && etat.panneau.querySelector('.as-micro');
  if (!b) return;
  b.setAttribute('aria-pressed', String(etat.ecoute));
  b.setAttribute('aria-label', etat.ecoute ? "Arrêter d'écouter" : 'Parler');
  const e = etat.panneau.querySelector('.as-ecoute');
  if (e) e.textContent = etat.ecoute ? "J'écoute…" : '';
}
function ecouter() {
  const SR = Reconnaissance();
  if (!SR) { ajouterReponse({texte: "Ce téléphone ne sait pas écouter dans l'appli : écris ta phrase.", niveau: 'gris'}); focusTexte(); return; }
  if (etat.ecoute && etat.rec) { try { etat.rec.stop(); } catch (e) { /* rien */ } return; }
  try { if (racine.speechSynthesis) racine.speechSynthesis.cancel(); } catch (e) { /* rien */ }
  const rec = new SR();
  rec.lang = 'fr-FR'; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
  etat.rec = rec; etat.ecoute = true; majMicro();
  let fini = false;
  rec.onresult = ev => {
    const res = ev.results[ev.results.length - 1];
    const e = etat.panneau && etat.panneau.querySelector('.as-ecoute');
    if (!res.isFinal) { if (e) e.textContent = '« ' + res[0].transcript + ' »'; return; }
    fini = true;
    const alts = Array.from(res).map(a => a.transcript).filter(Boolean);
    traiter(alts[0], alts, true);
  };
  rec.onerror = ev => {
    const m = {'not-allowed': "Le micro est refusé : autorise-le dans le navigateur, ou écris ta phrase.", 'service-not-allowed': "Le micro est refusé : écris ta phrase.",
      'no-speech': "Je n'ai rien entendu. Touche le micro et parle.", network: "L'écoute a besoin du réseau sur ce téléphone : écris ta phrase.",
      'audio-capture': 'Pas de micro trouvé : écris ta phrase.'}[ev.error];
    if (m && ev.error !== 'aborted') ajouterReponse({texte: m, niveau: 'gris'});
  };
  rec.onend = () => { etat.ecoute = false; etat.rec = null; majMicro(); if (!fini) { const e = etat.panneau && etat.panneau.querySelector('.as-ecoute'); if (e) e.textContent = ''; } };
  try { rec.start(); } catch (e) { etat.ecoute = false; majMicro(); }
}
function focusTexte() { const i = etat.panneau && etat.panneau.querySelector('.as-texte'); if (i) i.focus(); }

/* ---------- construction ---------- */
const ICONE_MICRO = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
const IDEES = [['Stocks', 'Combien de jours de stock ?'], ["Qui fait quoi", "Qui fait quoi aujourd'hui ?"], ['À revoir', 'Quelles vaches à revoir ?'],
  ['Protocole', 'Quel protocole pour une mammite ?'], ['Plein GNR', 'Plein de 186 litres sur le 6R1'], ['Refus', "Refus des VL moins d'une heure"],
  ['Consigne', 'Dis à Mathéo que la barrière case 3 est cassée'], ['Aide', 'aide']];
function chargerCss() {
  if (!doc || doc.querySelector('link[data-assistant-css], link[href*="assistant.css"]')) return;
  const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = 'modules/assistant.css'; l.setAttribute('data-assistant-css', '1');
  doc.head.appendChild(l);
}
function construire(conteneur, enPage) {
  const sr = !!Reconnaissance();
  conteneur.innerHTML = `<div class="as-panneau${enPage ? ' as-page' : ''}" role="${enPage ? 'region' : 'dialog'}" aria-label="Assistant"${enPage ? '' : ' aria-modal="true"'}>
    <div class="as-tete"><div><b>Assistant</b><small>Règles de la ferme, sans IA externe. Rien n'est enregistré sans ton accord.</small></div>
      ${enPage ? '' : '<button type="button" class="as-fermer" aria-label="Fermer">×</button>'}</div>
    <div class="as-fil" aria-live="polite"><div class="as-saisie-zone"></div></div>
    <div class="as-idees">${IDEES.map(([t, ph]) => `<button type="button" class="as-idee" data-phrase="${esc(ph)}">${esc(t)}</button>`).join('')}</div>
    <div class="as-ecoute" aria-live="polite"></div>
    <form class="as-form" autocomplete="off"><input class="as-texte" name="phrase" placeholder="${sr ? 'Parle ou écris…' : 'Écris ta phrase…'}" enterkeyhint="send" aria-label="Ta phrase">
      <button type="submit" class="as-btn as-envoyer">Envoyer</button>
      ${sr ? `<button type="button" class="as-micro" aria-pressed="false" aria-label="Parler">${ICONE_MICRO}</button>` : ''}</form>
  </div>`;
  const pan = conteneur.querySelector('.as-panneau');
  etat.panneau = pan;
  pan.querySelector('.as-form').addEventListener('submit', ev => { ev.preventDefault(); const i = pan.querySelector('.as-texte'); const v = i.value; i.value = ''; traiter(v, null, false); });
  pan.addEventListener('click', ev => {
    const t = ev.target.closest('button'); if (!t || !pan.contains(t)) return;
    if (t.classList.contains('as-fermer')) return fermer();
    if (t.classList.contains('as-micro')) return ecouter();
    if (t.dataset.phrase) return traiter(t.dataset.phrase, null, false);
    if (t.dataset.aller) { const n = t.dataset.aller; if (!etat.page) fermer(); return etat.ctx.aller(n); }
    const s = etat.attente; if (!s) return;
    if (t.dataset.faire === 'enregistrer') return enregistrer();
    if (t.dataset.faire === 'annuler') { etat.attente = null; dessinerSaisie(); return ajouterReponse({texte: "D'accord, je n'enregistre rien.", niveau: 'gris'}); }
    if (t.dataset.machine) { s.champs.machine = t.dataset.machine; delete s.champs.machineChoix; recalculer(); return dessinerSaisie(); }
    if (t.dataset.lot) { s.champs.lot = t.dataset.lot; delete s.champs.lotChoix; recalculer(); return dessinerSaisie(); }
    if (t.dataset.ouiNon) { s.champs[t.dataset.ouiNon] = t.dataset.v; recalculer(); return dessinerSaisie(); }
    if (t.dataset.photo) return prendrePhoto(t.dataset.photo);
  });
  pan.addEventListener('change', ev => {
    const s = etat.attente, x = ev.target; if (!s || !x) return;
    if (x.dataset.confirme !== undefined) { s.confirme[x.dataset.confirme] = x.checked; return dessinerSaisie(); }
    const k = x.dataset.champ; if (!k) return;
    if (x.type === 'checkbox') s.champs[k] = x.checked;
    else if (['litres_gnr', 'heures', 'index_cuve_apres', 'adblue_l', 'kg'].includes(k)) { const v = P.nombre(x.value); s.champs[k] = v; }
    else s.champs[k] = x.value;
    if (k === 'machine') delete s.champs.machineChoix;
    s.confirme = {};
    recalculer(); dessinerSaisie();
  });
  if (!enPage) pan.addEventListener('keydown', ev => { if (ev.key === 'Escape') fermer(); });
}
async function prendrePhoto(cle) {
  const s = etat.attente; if (!s || !etat.ctx.photo) return;
  try {
    const ph = await etat.ctx.photo();
    if (ph && ph.base64) { s.photos[cle] = {base64: ph.base64, type: ph.type || 'image/jpeg'}; dessinerSaisie(); }
  } catch (e) { ajouterReponse({texte: 'Photo pas prise : ' + e.message, niveau: 'gris'}); }
}
function fermer() {
  try { if (etat.rec) etat.rec.abort(); } catch (e) { /* rien */ }
  try { if (racine.speechSynthesis) racine.speechSynthesis.cancel(); } catch (e) { /* rien */ }
  if (etat.el && !etat.page) {
    etat.el.remove(); etat.el = null; etat.panneau = null;
    const pg = doc.querySelector('.as-panneau.as-page');      // la page « Assistant » est restée ouverte derrière
    if (pg) { etat.panneau = pg; etat.page = true; etat.el = pg.parentNode; }
  }
  if (etat.retourFocus && etat.retourFocus.focus) try { etat.retourFocus.focus(); } catch (e) { /* rien */ }
}
function accueil() {
  const u = U();
  if (u.role === 'nutritionniste') { ajouterReponse({texte: "L'assistant n'est pas ouvert pour les nutritionnistes.", niveau: 'gris'}); return false; }
  ajouterReponse({texte: `Bonjour ${u.prenom || ''}. Que veux-tu savoir ou noter ?`.replace(' .', '.'), niveau: 'bleu'});
  return true;
}
/* bouton micro du socle */
function ouvrir(ctx) {
  if (!doc) return;
  etat.ctx = ctx || (A.socle && A.socle.ctx && A.socle.ctx('assistant')) || etat.ctx;
  if (!etat.ctx) return;
  chargerCss();
  if (etat.el && !etat.page) { focusTexte(); return; }
  etat.page = false; etat.attente = null; etat.voix = false;
  etat.retourFocus = doc.activeElement;
  const v = doc.createElement('div'); v.className = 'as-voile';
  v.addEventListener('click', ev => { if (ev.target === v) fermer(); });
  doc.body.appendChild(v); etat.el = v;
  construire(v, false);
  const ok = accueil();
  if (ok && Reconnaissance()) ecouter(); else focusTexte();
}
/* page « Assistant » (ordinateur : piloter ; liste des phrases pas comprises pour Kevin) */
async function rendre(el, ctx) {
  etat.ctx = ctx; etat.page = true; etat.attente = null; etat.el = el;
  chargerCss();
  el.innerHTML = '<div class="as-page-z"></div><div class="as-kevin"></div>';
  construire(el.querySelector('.as-page-z'), true);
  accueil();
  if (U().role === 'kevin' && !ctx.demo) {
    try {
      const r = await api('assistant.phrases', {pasComprises: true});
      const L = (r && r.phrases) || [];
      el.querySelector('.as-kevin').innerHTML = `<div class="card"><h3>Phrases pas comprises (pour améliorer les règles)</h3>${L.length ? `<ul class="as-lignes">${L.map(x => `<li class="as-l as-g">${esc(x.quand)} · ${esc(x.prenom)} : « ${esc(x.phrase)} »</li>`).join('')}</ul>` : '<p class="mut">Aucune.</p>'}</div>`;
    } catch (e) { /* API de l'assistant pas encore en place */ }
  }
}

/* ---------- démo (rien n'est enregistré ; données INVENTÉES, prises dans les démos des autres modules) ---------- */
function demoContexte(d, ctx) {
  const quoi = (d && d.quoi) || 'tout', jour = (d && d.jour) || (ctx && ctx.aujourdhui) || P.isoDuJour(), out = {};
  const aujD = (ctx && ctx.aujourdhui) || P.isoDuJour();
  const ferme = m => ctx && typeof ctx.voit === 'function' && !ctx.voit(m) && !(ctx.utilisateur && ctx.utilisateur.role === 'kevin');   // mêmes droits que les écrans
  if ((quoi === 'tout' || quoi === 'stocks') && ferme('stocks')) out.stocks = {refuse: "Tu n'as pas accès aux stocks. Demande à Kevin."};
  else if (quoi === 'tout' || quoi === 'stocks') {
    const S = A.modules.stocks && A.modules.stocks.demo;
    out.stocks = S && (S.etat || S['stocks.etat']) ? (S.etat || S['stocks.etat'])({}, ctx) : {silos: [{nom: 'Silo démo – correcteur', joursRestants: 5.5, rupture: P.ajouterJours(aujD, 5), commanderAvant: P.ajouterJours(aujD, 0), niveau: 'urgent'}], couloirs: []};
  }
  if (quoi === 'tout' || quoi === 'planning') {
    const p = jour === aujD ? {melangeuse: ['Matteo'], refus: ['Kevin'], vaches: ['Elise', 'Xavier'], veaux: ['Alexis']}
      : {melangeuse: ['Kevin'], refus: ['Kevin'], vaches: ['Kerian', 'Xavier'], veaux: ['Elise']};
    out.planning = {jour, roles: p, chauffeur: p.melangeuse[0], source: 'planning (démo)'};
  }
  const santeFermee = "Le module santé n'est pas ouvert pour toi. Une vache malade : appelle Kevin.";
  if ((quoi === 'tout' || quoi === 'protocoles' || quoi === 'revoir') && ferme('sante')) { out.protocoles = {refuse: santeFermee}; out.revoir = {refuse: santeFermee}; return out; }
  if (quoi === 'tout' || quoi === 'protocoles') {
    const S = A.modules.sante && A.modules.sante.demo, b = S && S.base ? (S.base({}) || {}).base : null;
    out.protocoles = protocolesDeBase(b) || {fiches: [{id: 'TS01', titre: 'Mammite clinique (démo)', statut: ''}], signes: []};
  }
  if (quoi === 'tout' || quoi === 'revoir') {
    out.revoir = {source: 'démo : numéros inventés', liste: [
      {animal: '9001', type: 'vache', motif: 'mammite, contrôle J+3 de la fiche', niveau: 'orange', quand: "aujourd'hui"},
      {animal: '9017', type: 'vache', motif: 'boiterie, « Pire » au dernier contrôle', niveau: 'rouge', quand: "aujourd'hui"},
      {animal: '9102', type: 'veau', motif: 'diarrhée, réhydratant jour 2 sur 3', niveau: 'jaune', quand: 'ce soir'}]};
  }
  return out;
}
const demo = {
  contexte: demoContexte,
  noter: () => ({note: true}),
  phrases: () => ({phrases: []}),
  /* v0.6.1 : coût du mois montré dans « Cette appli » (chiffres INVENTÉS pour la démo ; aucune API appelée) */
  cout: () => ({mois: new Date().toISOString().slice(0, 7), appels: 12, echecs: 0, jetons_entree: 9600, jetons_sortie: 2400, dollars: 0.0022,
    cle_presente: true, api_active: true, pause: null, notes_en_attente: 1, mois_precedents: []})
};
Object.keys(demo).forEach(k => { demo['assistant.' + k] = demo[k]; });

A.modules.assistant = {
  titre: 'Assistant',
  icone: ICONE_MICRO.replace('width="26" height="26" ', ''),
  groupe: 'plus',
  css: true,
  roles: ['salarie', 'chauffeur', 'kevin'],
  tuile() { return null; },        // pas de tuile : on l'ouvre par le micro (ou Plus › Assistant sur l'ordinateur)
  rendre,
  /* v0.6.1 : réglages de l'assistant par l'API (les mêmes que le serveur, Assistant.gs ASSISTANT_REGLAGES) */
  reglages: {
    'assistant.api': {defaut: 'oui', titre: 'Assistant : Claude lit les notes et les vocaux (oui / non ; non = les notes sont gardées telles quelles)'},
    'assistant.traitements_jours': {defaut: 60, titre: 'Bouton « Autre » (réforme) : traitements cherchés sur ce nombre de jours en arrière pour le délai viande avant un départ'}
  },
  demo
};
A.assistant = {ouvrir, fermer, traiter: (phrase, voix) => traiter(phrase, null, !!voix), parseur: P, etat: () => etat};
})(typeof window !== 'undefined' ? window : globalThis);
