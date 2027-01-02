#!/usr/bin/env node
/* Arvorik v0.6.0 – santé v6 – OUTIL DE CONSTRUCTION ET DE CONTRÔLE DU « PAQUET SANTÉ V6 » (format arvorik-sante6-1).

   Le paquet est de la DONNÉE de la ferme : il n'est jamais écrit dans le dépôt. Cet outil est du code : il lit les sources v6
   et les données préparées hors dépôt, contrôle tout et écrit un seul fichier JSON (déposé ensuite dans le Drive).

   Utilisation :
     node outils/sante6_paquet.js --sources <dir> --donnees <dir> --sortie <fichier.json>
          [--noms <fichier>]        liste des noms interdits (un par ligne) ; sinon ARVORIK_NOMS_INTERDITS="a ; b" ;
                                    sinon <donnees>/noms_interdits.txt. Sans liste : refus (le contrôle des noms est obligatoire).
          [--controle <fichier.md>] rapport de contrôle (défaut : à côté de la sortie, controle_paquet.md)
          [--xlsx <fichier.xlsx>]   table des doses à relire par Kevin (une ligne par dose, texte du PDF à côté, page)
          [--version <v>]           version imposée (défaut : v6.0-<date>-<empreinte du contenu>)
     node outils/sante6_paquet.js --demo          régénère sante6/demo.js depuis tests/donnees/sante6_paquet_FAUX.json
     node outils/sante6_paquet.js --verifier <paquet.json> [--noms …]   contrôles seuls (code de sortie 1 si erreur)

   Entrées lues (absentes = signalées, l'outil se relance quand elles arrivent) :
     <sources>/encyclopedie_v6_logiciel.json, encyclopedie_v6_reference.txt (+ le PDF, relu par pdftotext -raw s'il est installé)
     <donnees>/encyclopedie_v6_appli.json (v6 + déclaration du 20/12), statuts_v6_maj.json, table_doses.json, declencheurs_T.json,
     pharmacie_48.json, annexe_E.json, ecarts_pdf_json_cartes.json, ecarts_pdf_json_arbres.json, cas_attendus.json,
     preremplissage.json (lot 1), regles_S.json et classes_produits.json (lot 3),
     corrections_paquet_<date>.json (corrections de la table, avec la phrase du PDF qui les prouve),
     qui_kevin_<date>.json (décisions de Kevin sur « qui fait le geste » ; règle « jamais en veine par un salarié »).
   Le fichier écrit est en forme compacte (valeurs par défaut des cases et des lignes omises : S6.paquet.compacter) ; tout code
   qui le lit passe par S6.paquet.preparer ou S6.paquet.completer, qui remettent la forme entière du contrat.
   Code de sortie : 0 conforme ; 1 non conforme (écrit sous <sortie>.NON_CONFORME.json) ; 3 conforme mais incomplet (données des
   lots 1 ou 3 absentes : ne pas déposer dans le Drive, relancer l'outil quand elles arrivent) ; 2 erreur d'usage.

   Règles tenues (mission) : rien d'inventé (ce qui manque reste « [À COMPLÉTER] ») ; le PDF fait foi (écarts corrigés et notés) ;
   aucune dose sans texte_source retrouvé dans le PDF ; ligne ou carte à compléter → aucun chiffre ; aucun mot de prix ;
   aucun nom de vétérinaire ; délais jamais sous la notice. En cas d'erreur, le paquet est écrit sous <sortie>.NON_CONFORME.json
   (jamais à l'adresse normale) et le code de sortie vaut 1. Les corrections et décisions sont des DONNÉES (fichiers ci-dessus),
   jamais écrites en dur ici. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const os = require('os');
const cp = require('child_process');

const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
require(path.join(RACINE, 'sante6', 'paquet.js'));
const C = S6.C, O = S6.outils;
const FAUX = path.join(RACINE, 'tests', 'donnees', 'sante6_paquet_FAUX.json');
const DEMO = path.join(RACINE, 'sante6', 'demo.js');
const FAUX7 = path.join(RACINE, 'tests', 'donnees', 'sante7_paquet_FAUX.json');   // format 2, inventé ; « _stock » : STOCK inventé
const TAILLE_MAX = 600000;
const TAILLE_MAX_V2 = 1100000;   // format 2 (encyclopédie v7 : cartes avec besoins)
const FORMULE = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
/* cartes que la mission range parmi les cartes sans dose (déclaration du 20/12) : toutes leurs lignes restent à compléter */
const CARTES_SANS_DOSE = ['M-07', 'M-08', 'M-09', 'M-10', 'M-11', 'PI-06', 'VE-08'];

/* ---------------------------------------------------------------- journal ---------------------------------------------------------------- */
function nouveauJournal() { return {erreurs: [], avertissements: [], corrections: [], infos: [], sans_prix: [], conditions: [], plans: [], manques: [], qui: [], notes: {}, statuts: null, entrees: {}}; }

/* ---------------------------------------------------------------- lecture ---------------------------------------------------------------- */
function lireJson(f) { return JSON.parse(fs.readFileSync(f, 'utf8')); }
function siExiste(dir, nom, J, role) {
  const f = path.join(dir || '', nom);
  if (dir && fs.existsSync(f)) {
    try { const d = lireJson(f); J.entrees[nom] = {fichier: f, empreinte: empreinte(fs.readFileSync(f)), modifie: fs.statSync(f).mtime.toISOString()}; return d; }
    catch (e) { J.erreurs.push(`${nom} illisible (${e.message}) : ${role}`); return null; }
  }
  J.entrees[nom] = {absent: true};
  return null;
}
function empreinte(buf) { return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12); }
function copie(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
/* JSON aux clés triées : deux objets égaux quel que soit l'ordre de leurs clés */
function canon(o) { return JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => { a[x] = v[x]; return a; }, {}) : v)); }

/* ---------------------------------------------------------------- texte du PDF ---------------------------------------------------------------- */
/* Normalisation pour chercher un texte « mot pour mot » : mêmes caractères, sans tenir compte des blancs ni des coupures de ligne. */
function nPdf(s) {
  return String(s || '').normalize('NFKC').replace(/[’‘ʼ]/g, "'").replace(/[«»“”]/g, '"').replace(/[–—−‐]/g, '-')
    .replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/\s+/g, '').toLowerCase();
}
function lirePdf(sources, J) {
  const pages = [];
  const txt = sources && path.join(sources, 'encyclopedie_v6_reference.txt');
  if (txt && fs.existsSync(txt)) fs.readFileSync(txt, 'utf8').split('\f').forEach((p, i) => { pages[i] = [nPdf(p)]; });
  else J.erreurs.push('Texte du PDF absent (encyclopedie_v6_reference.txt) : aucune ligne de dose ne peut être vérifiée.');
  const pdf = sources && path.join(sources, 'encyclopedie_v6_reference.pdf');
  if (pdf && fs.existsSync(pdf)) {
    try {
      const tmp = path.join(os.tmpdir(), 'arvorik_s6_raw_' + process.pid + '.txt');
      cp.execFileSync('pdftotext', ['-raw', pdf, tmp], {stdio: 'ignore', timeout: 120000});
      fs.readFileSync(tmp, 'utf8').split('\f').forEach((p, i) => { (pages[i] = pages[i] || []).push(nPdf(p)); });
      fs.unlinkSync(tmp);
      J.infos.push('PDF relu aussi par pdftotext -raw (ordre de lecture du PDF).');
    } catch (e) { J.infos.push('pdftotext absent ou en échec : seul le texte « layout » fourni est utilisé.'); }
  }
  const brut = txt && fs.existsSync(txt) ? fs.readFileSync(txt, 'utf8').split('\f') : [];
  return {pages, brut};
}
/* texte trouvé dans le PDF ? sur la page donnée d'abord, puis partout → {trouve, page_ok, pages} */
function chercherPdf(pdf, texte, page) {
  const q = nPdf(texte);
  if (!q || !pdf.pages.length) return {trouve: false, page_ok: false, pages: []};
  const dans = i => (pdf.pages[i] || []).some(t => t.indexOf(q) >= 0);
  if (Number.isInteger(page) && page >= 1 && dans(page - 1)) return {trouve: true, page_ok: true, pages: [page]};
  const pages = [];
  for (let i = 0; i < pdf.pages.length; i++) if (dans(i)) pages.push(i + 1);
  return {trouve: pages.length > 0, page_ok: false, pages};
}

/* ---------------------------------------------------------------- garde-fous : prix, noms ---------------------------------------------------------------- */
const MOTS_PRIX = /€|\beuros?\b|\bprix\b|\bco[uû]ts?\b|\bco[uû]teu|\btarif|\bfactur|\b(?:moins|plus|trop) cher\b|\bHT\b|\bTTC\b|\bmontants?\b/i;
/* retire d'un texte la partie qui parle d'argent, au plus près : mot d'une énumération (« noms, prix et photos »), parenthèse,
   morceau de phrase entre virgules, puis phrase entière ; note chaque retrait (rapport de contrôle) */
function sansPrix(texte, chemin, J) {
  if (typeof texte !== 'string' || !MOTS_PRIX.test(texte)) return texte;
  let t = texte.replace(/,\s*(?:les\s+|le\s+|des\s+)?(?:prix|co[uû]ts?)\s+et\s+/gi, ' et ');
  t = t.replace(/\s*\([^()]*\)/g, m => (MOTS_PRIX.test(m) ? '' : m));
  if (MOTS_PRIX.test(t)) {
    t = t.split(/(?<=[.;:!?])\s+/).map(seg => {
      if (!MOTS_PRIX.test(seg)) return seg;
      const fin = (/[.;:!?]\s*$/.exec(seg) || [''])[0].trim();
      const corps = fin ? seg.replace(/\s*[.;:!?]\s*$/, '') : seg;
      const garde = corps.split(/,\s+/).filter(c => !MOTS_PRIX.test(c));
      return garde.length ? garde.join(', ') + (fin === ':' || fin === ';' ? ' ' + fin : fin) : '';
    }).filter(Boolean).join(' ');
  }
  if (MOTS_PRIX.test(t)) t = '';
  t = t.replace(/\s+/g, ' ').replace(/^\s*[;:,]\s*/, '').replace(/\s*[;:,]\s*$/, '').trim();
  if (J) J.sans_prix.push({chemin, avant: texte, apres: t});
  return t;
}
function nettoyerPrix(o, chemin, J) {
  if (Array.isArray(o)) return o.map((x, i) => nettoyerPrix(x, chemin + '/' + i, J));
  if (o && typeof o === 'object') { Object.keys(o).forEach(k => { o[k] = nettoyerPrix(o[k], chemin + '/' + k, J); }); return o; }
  return typeof o === 'string' ? sansPrix(o, chemin, J) : o;
}
/* Noms interdits : la liste de base (les mêmes que tests/sante6_noms_test.js, écrits en morceaux pour que le dépôt public ne
   contienne pas le nom entier), plus ceux de --noms <fichier>, de ARVORIK_NOMS_INTERDITS (« a ; b » ou chemin d'un fichier) et
   de <donnees>/noms_interdits.txt. Le contrôle des noms n'est donc jamais sauté. Plus la forme « docteur » abrégé ou en entier suivi d'un nom propre. */
const NOMS_BASE = ['Si' + 'mon', 'Argu' + 'enon', 'Yan' + 'nick'];
function listeNoms(opts, J) {
  const sources = [];
  let brut = '';
  if (opts.noms) { brut += '\n' + fs.readFileSync(opts.noms, 'utf8'); sources.push('--noms'); }
  let env = process.env.ARVORIK_NOMS_INTERDITS || '';
  if (env) { try { if (fs.existsSync(env)) env = fs.readFileSync(env, 'utf8'); } catch (e) { /* valeur directe */ } brut += '\n' + env; sources.push('ARVORIK_NOMS_INTERDITS'); }
  if (opts.donnees && fs.existsSync(path.join(opts.donnees, 'noms_interdits.txt'))) { brut += '\n' + fs.readFileSync(path.join(opts.donnees, 'noms_interdits.txt'), 'utf8'); sources.push('noms_interdits.txt'); }
  const vus = new Set(), noms = [];
  NOMS_BASE.concat(brut.split(/[\n;,]+/).map(s => s.replace(/#.*/, '').trim())).filter(s => s.length >= 3).forEach(n => { const k = O.norm(n); if (!vus.has(k)) { vus.add(k); noms.push(n); } });
  if (J) J.infos.push(`Noms interdits : ${noms.length} (liste de base${sources.length ? ' + ' + sources.join(' + ') : ''}) + forme « docteur + nom ».`);
  return noms;
}
const RE_DOCTEUR = new RegExp('(^|[^A-Za-zÀ-ÿ])(D' + 'r\\.?|Doc' + 'teur) [A-ZÉÈ][a-zéèëï]+');
function chercherNoms(texteJson, noms) {
  const t = O.norm(texteJson), trouves = [];
  (noms || []).forEach(n => { const re = new RegExp('(^|[^a-z0-9])' + O.norm(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])'); if (re.test(t)) trouves.push(n); });
  const m = RE_DOCTEUR.exec(String(texteJson)); if (m) trouves.push(m[0].trim());
  return trouves;
}
function sansBalises(s) { return typeof s === 'string' ? s.replace(/<\/?(b|i|u|em|strong|br)\s*\/?>/gi, '') : s; }

/* ---------------------------------------------------------------- arbres et fiches T ---------------------------------------------------------------- */
const RE_ID_ARBRE = /^[AT]-\d+(?:\.\d+)?[a-z]?$/;
function estCase(id) { return /\//.test(String(id)); }
function construireArbres(enc, ecartsArbres, cartesCodes, J) {
  const arbres = {};
  const liste = (enc.arbres || []).map(a => [a, 'A']).concat((enc.fiches_T || []).map(a => [a, 'T']));
  liste.forEach(([a, type]) => {
    const cases = {};
    (a.cases || []).forEach(c => {
      const cs = {id: c.id, n: c.numero === undefined || c.numero === null ? null : String(c.numero), t: c.type, texte: sansBalises(c.texte || ''),
        sorties: (c.sorties || []).map(s => ({r: s.reponse || '', vers: s.vers})), cartes: [], arbres: [], cases_cibles: [],
        appel: null, urgent: false, photo: !!c.photo_prevue, photos: []};
      (c.cibles || []).forEach(x => { (estCase(x) ? cs.cases_cibles : cs.arbres).push(x); });
      const code = String(c.code || '').trim();
      if (/^URGENT$/i.test(code)) cs.urgent = true;
      if (/^APPEL$/i.test(code)) cs.appel = C.APPEL.FORMULE;
      code.split(/\s*[;,+]\s*|\s+et\s+|\s+ou\s+/).forEach(k => { if (cartesCodes.has(k.trim()) && cs.cartes.indexOf(k.trim()) < 0) cs.cartes.push(k.trim()); });
      const nt = O.norm(cs.texte);
      const formule = nt.indexOf('appeler kevin ou xavier') >= 0, direct = nt.indexOf('appeler directement le veterinaire') >= 0;
      if (formule) cs.appel = C.APPEL.FORMULE;
      else if (direct) cs.appel = C.APPEL.DIRECT;
      if (formule && direct) cs.aussi_direct = true;           // la case cite aussi une des deux exceptions (appel direct)
      if (/^\s*urgent\b/i.test(cs.texte)) cs.urgent = true;
      if (/rectale/.test(nt) && /vaginale/.test(nt) && (cs.t === 'observation' || cs.t === 'action')) cs.mesures = ['temperature_rectale', 'temperature_vaginale'];
      if (cs.t === 'protocole' && !cs.cartes.length) J.avertissements.push(`${c.id} : case protocole sans code de carte connu (code « ${code} »).`);
      cases[c.id] = cs;
    });
    const premier = (a.cases || [])[0];
    arbres[a.id] = {id: a.id, type, titre: a.titre || '', pour: a.pour || '', quand: a.quand || '', encadre: sansBalises(a.encadre || ''),
      depart: premier ? premier.id : null, cases};
  });
  corrigerArbres(arbres, ecartsArbres, J);
  return arbres;
}
/* pointeur écrit dans le texte d'une case (« case 4 », « A-6.3a, case 7 », « T-4b ») → id de case ou d'arbre ; libellé avant « : » */
function pointeurs(arbreId, texte, arbres) {
  const out = [];
  String(texte || '').split(/\n/).forEach(ligne => {
    let m, lib = '';
    const avant = ligne.split(/\s*:\s*(?=[^:]*$)/)[0];
    if (/:/.test(ligne)) lib = avant.replace(/^[•\-\s]+/, '').trim();
    if (/^puis\b/i.test(lib) || /^puis\b/i.test(ligne.trim())) lib = '';
    if ((m = /\(?\b([AT]-\d+(?:\.\d+)?[a-z]?)\s*,\s*case\s+(\d+)\)?/i.exec(ligne))) out.push({vers: m[1] + '/' + String(m[2]).padStart(2, '0'), r: lib, ligne});
    else if ((m = /\bcase\s+(\d+)\b/i.exec(ligne))) out.push({vers: arbreId + '/' + String(m[1]).padStart(2, '0'), r: lib, ligne});
    else if ((m = /\b([AT]-\d+(?:\.\d+)?[a-z]?)\b/.exec(ligne)) && arbres[m[1]] && m[1] !== arbreId) out.push({vers: m[1], r: lib, ligne});
  });
  return out.filter(p => estCase(p.vers) ? !!(arbres[p.vers.split('/')[0]] && arbres[p.vers.split('/')[0]].cases[p.vers]) : !!arbres[p.vers]);
}
function sansSortie(cs) { return !cs.sorties.length && !cs.arbres.length && !cs.cases_cibles.length && !cs.cartes.length; }
function atteignables(arbre) {
  const vus = new Set(), pile = [arbre.depart];
  while (pile.length) {
    const id = pile.pop(); if (!id || vus.has(id) || !arbre.cases[id]) continue;
    vus.add(id);
    const cs = arbre.cases[id];
    cs.sorties.forEach(s => pile.push(s.vers));
    cs.cases_cibles.forEach(x => pile.push(x));
  }
  return vus;
}
function corrigerArbres(arbres, ecarts, J) {
  const liste = (ecarts && ecarts.ecarts) || [];
  /* 1. badges « ☎ APPEL » du PDF absents du JSON */
  liste.filter(e => e.type === 'badge_urgence').forEach(e => {
    const a = arbres[String(e.id).split('/')[0]], cs = a && a.cases[e.id];
    if (!cs) { J.erreurs.push(`Écart arbres ${e.id} : case absente.`); return; }
    const badge = String(e.pdf || '');
    if (/APPEL/.test(badge) && !cs.appel) cs.appel = C.APPEL.FORMULE;
    if (/URGENT/.test(badge)) cs.urgent = true;
    cs.badge = badge;
    J.corrections.push({id: e.id, source: 'ecarts_pdf_json_arbres', quoi: `badge « ${badge} » du PDF (p. ${e.page_pdf}) : appel = « ${cs.appel} »`});
  });
  /* 2. entrées multiples écrites dans l'encadré (« 2 entrées : … → case 1 ; … → case 4 ») : case d'entrée « /00 » */
  Object.keys(arbres).forEach(aid => {
    const a = arbres[aid], m = /(\d+)\s+entr[ée]es?\s*:\s*([^.]*)/i.exec(a.encadre || '');
    if (!m) return;
    const sorties = [];
    m[2].split(/\s*;\s*/).forEach(seg => { const x = /^(.*?)\s*(?:→|->)\s*case\s+(\d+)/i.exec(seg); if (x) sorties.push({r: x[1].trim(), vers: aid + '/' + x[2].padStart(2, '0')}); });
    if (sorties.length < 2 || sorties.some(s => !a.cases[s.vers])) return;
    const id = aid + '/00';
    const cases = {}; cases[id] = {id, n: null, t: 'question', texte: m[0].trim(), sorties, cartes: [], arbres: [], cases_cibles: [], appel: null, urgent: false, photo: false, photos: [], ajoutee: 'encadré du PDF'};
    Object.keys(a.cases).forEach(k => { cases[k] = a.cases[k]; });
    a.cases = cases; a.depart = id;
    J.corrections.push({id, source: 'encadré de ' + aid, quoi: `case d'entrée ajoutée (le PDF écrit « ${m[0].trim()} ») : ${sorties.map(s => s.r + ' → ' + s.vers).join(' ; ')}`});
  });
  /* 3. impasses : case sans sortie dont le texte écrit la suite (« Puis revenir en case 1 », « (A-6.3a, case 7) », « T-4b ») */
  Object.keys(arbres).forEach(aid => {
    const a = arbres[aid];
    Object.keys(a.cases).forEach(id => {
      const cs = a.cases[id];
      if (!sansSortie(cs) || cs.t === 'fin' || cs.t === 'urgence' || cs.t === 'protocole') return;
      const p = pointeurs(aid, cs.texte, arbres);
      if (cs.t === 'renvoi' && !p.length) {
        cs.t = 'fin'; cs.renvoi_libre = true;
        J.corrections.push({id, source: 'ecarts_pdf_json_arbres', quoi: `renvoi sans cible écrite (« ${cs.texte} ») : affiché comme une fin (pas de cible inventée)`});
        return;
      }
      if (!p.length) return;
      const v = p[p.length - 1];
      cs.sorties.push({r: v.r, vers: v.vers});
      J.corrections.push({id, source: 'texte de la case (PDF)', quoi: `suite écrite dans la case (« ${v.ligne.trim()} ») → sortie vers ${v.vers}${v.r ? ' (« ' + v.r + ' »)' : ''}`});
    });
  });
  /* 4. cases inatteignables : une case de l'arbre écrit « … : case N » sans flèche → sortie ajoutée (le PDF fait foi) */
  Object.keys(arbres).forEach(aid => {
    const a = arbres[aid];
    let vus = atteignables(a);
    Object.keys(a.cases).forEach(id => {
      if (!vus.has(id)) return;
      const cs = a.cases[id];
      pointeurs(aid, cs.texte, arbres).forEach(p => {
        if (!estCase(p.vers) || p.vers.split('/')[0] !== aid || vus.has(p.vers)) return;
        if (cs.sorties.some(s => s.vers === p.vers)) return;
        cs.sorties.push({r: p.r, vers: p.vers});
        J.corrections.push({id, source: 'texte de la case (PDF)', quoi: `« ${p.ligne.trim()} » écrit dans la case sans flèche : sortie « ${p.r} » → ${p.vers} ajoutée`});
        vus = atteignables(a);
      });
    });
  });
}

/* ---------------------------------------------------------------- produits ---------------------------------------------------------------- */
function statutOrdonnance(t) {
  const n = O.norm(t);
  if (!n || n === '-' || n === '—' || /^sans ordonnance|^biocide|^—/.test(n)) return 'sans_objet';
  if (/^(le )?veterinaire\.?$/.test(n)) return 'sans_objet';          // le vétérinaire décide et prescrit lui-même à sa visite
  if (/^\[a completer\]/.test(n)) return 'a_photographier';
  if (/^(protocole de soins|fiche jointe au protocole de soins|ordonnance \(preventif du protocole de soins\))/.test(n)) return 'protocole_de_soins';
  if (/ordonnance recue/.test(n)) return 'recue';
  if (/protocole de soins/.test(n)) return 'protocole_de_soins';
  if (/ordonnance a obtenir|a photographier/.test(n)) return 'a_photographier';
  if (/^ordonnance\b/.test(n)) return 'recue';            // déclaration du 20/12 : Kevin a reçu toutes les ordonnances nécessaires
  return 'a_photographier';
}
function idsProduits(t) { return (String(t || '').match(/P-\d{3}/g) || []); }
function construireProduits(enc, pharma, classesLot3, J) {
  const produits = {};
  const ph = {};
  ((pharma && pharma.gardes) || []).forEach(x => { ph[x.id] = x; });
  ((pharma && pharma.retires) || []).forEach(x => { ph[x.id] = x; });
  const classesDe = id => {
    if (!classesLot3) return null;
    const src = classesLot3.produits || classesLot3.classes || classesLot3;
    const v = Array.isArray(src) ? (src.filter(x => x.id === id || x.produit === id)[0] || null) : src[id];
    if (!v) return [];
    return Array.isArray(v) ? v : (v.classes || []);
  };
  (enc.produits || []).forEach(p => {
    const garde = O.norm(p.statut) === 'garde';
    const x = ph[p.id] || {};
    const pr = {id: p.id, code: p.code || '', nom: p.nom, statut: garde ? 'garde' : 'retire', classes: [], remplace_par: null, remplace_texte: '',
      stock_restant_texte: '', famille: p.famille || x.famille || '', rang: p.rang || x.rang || '',
      conditionnement: null, stock_minimum: null, delai_lait_notice: p.delai_lait_notice || '', delai_viande_notice: p.delai_viande_notice || '',
      ordonnance: {statut: garde ? statutOrdonnance(p.ordonnance) : 'sans_objet', texte: garde ? (p.ordonnance || '') : ''},
      antibiotique: false, noms_horizon: [], photos: [], page_pdf: x.page_fiche || x.page || null};
    if (garde) {
      const cd = x.conditionnement || {};
      let cont = typeof cd.nombre === 'number' ? cd.nombre : null, uc = cd.unite || null;
      if (uc === 'L' && cont !== null) { cont = cont * 1000; uc = 'mL'; }
      pr.conditionnement = {texte: cd.texte || p.conditionnement || '', unite: cd.forme || null, contenance: cont, unite_contenance: uc};
      const sm = x.stock_minimum || {};
      pr.stock_minimum = {texte: sm.texte || p.stock_minimum || '', quantite: typeof sm.nombre === 'number' ? sm.nombre : null, au_besoin: !!sm.au_besoin};
    } else {
      const liste = Array.isArray(x.remplace_par) ? x.remplace_par.map(r => r.id).filter(Boolean) : idsProduits(p.remplace_par);
      pr.remplace_par = liste[0] || null;
      if (liste.length > 1) pr.remplace_par_liste = liste;
      pr.remplace_texte = x.remplace_par_texte || p.remplace_par || '';
      pr.stock_restant_texte = p.stock_restant || x.stock_restant || '';
      pr.raison_courte = x.raison_courte || '';
    }
    const cl = classesDe(p.id);
    if (cl === null) {
      pr.classes = [];
      pr.antibiotique = /antibiotique/i.test(pr.famille);
    } else {
      pr.classes = cl.filter(k => C.CLASSES.indexOf(k) >= 0);
      cl.filter(k => C.CLASSES.indexOf(k) < 0).forEach(k => J.erreurs.push(`${p.id} : classe inconnue « ${k} » (S6.C.CLASSES).`));
      pr.antibiotique = pr.classes.indexOf('antibiotique') >= 0;
    }
    produits[p.id] = pr;
  });
  if (!classesLot3) J.manques.push('classes_produits.json (lot 3) absent : classes des produits vides, « antibiotique » déduit de la famille du produit (S-05, S-06, S-07, S-10 ne peuvent pas jouer).');
  /* remplaçants : la cible doit exister ; une cible elle-même retirée est signalée « à confirmer par Kevin » (P-040 → P-038) */
  Object.keys(produits).forEach(id => {
    const p = produits[id];
    (p.remplace_par_liste || (p.remplace_par ? [p.remplace_par] : [])).forEach(r => {
      if (!produits[r]) { J.erreurs.push(`${id} : remplace_par ${r} inconnu.`); return; }
      if (produits[r].statut === 'retire') {
        p.remplace_a_confirmer = `${produits[r].nom} (${r}) est lui-même retiré : remplaçant à confirmer par Kevin`;
        J.corrections.push({id, source: 'ecarts_pdf_json_cartes (bloquant)', quoi: `remplace_par ${r} gardé tel que le PDF l'écrit, signalé « à confirmer par Kevin » (${r} est retiré)`});
      }
    });
  });
  return produits;
}

/* ---------------------------------------------------------------- cartes et lignes de dose ---------------------------------------------------------------- */
function quiDe(t) {
  const n = O.norm(t), q = [];
  if (/salarie/.test(n) && !/(jamais|pas)( par)? (un|le|les|des) salaries?/.test(n)) q.push(C.QUI.SALARIE_FORME);
  if (/kevin|xavier/.test(n) && !/salarie forme, avec kevin|avec kevin/.test(n)) q.push(C.QUI.DIRECTION);
  if (/veterinaire/.test(n) && !/avis du veterinaire|conseil au veterinaire/.test(n)) q.push(C.QUI.VETERINAIRE);
  if (!q.length && /kevin/.test(n)) q.push(C.QUI.DIRECTION);
  return q;
}
const VOIES = {im: 'IM', sc: 'SC', iv: 'IV', intramammaire: 'intramammaire', orale: 'orale', bolus: 'bolus', drench: 'drench', cutanee: 'locale', locale: 'locale',
  'intra-uterine': 'intra_uterine', 'intra uterine': 'intra_uterine', pansement: 'pansement', autre: 'autre'};
function voieDe(t, produit) {
  if (t === null || t === undefined || t === '') return {voie: null};
  const parts = String(t).split(/\s+ou\s+/).map(s => VOIES[O.norm(s)] || null);
  if (parts.some(x => !x)) return {voie: 'autre', voie_texte: String(t)};
  if (parts.length > 1) return {voie: 'autre', voie_texte: String(t), voies: parts};
  let v = parts[0];
  if (v === 'orale' && produit) { if (produit.classes.indexOf('bolus') >= 0) v = 'bolus'; else if (produit.classes.indexOf('drench') >= 0) v = 'drench'; }
  return {voie: v};
}
function heures(j) { const x = O.num(j); return x === null ? null : Math.round(x * 24); }
function heuresNotice(t) {
  /* « 4 j », « 0 h » ; « 0 h (condition) » : la parenthèse est la condition écrite par la notice (fiche produit du PDF) */
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(j|h|jours?|heures?)\s*(?:\([^()]*\))?\s*$/i.exec(String(t || ''));
  if (!m) return null;
  const x = O.num(m[1]); return /^h/i.test(m[2]) ? x : Math.round(x * 24);
}
function delaiDe(j, regle, texte, aCompleter, cote, carte, ligneId, produit, J) {
  const r = O.norm(regle || ''), h = heures(j), t = texte || '';
  const vide = {h: 0, type: 'a_completer', notice_h: null, minimum_h: null, ordonnance_h: null, texte: t || '[À COMPLÉTER]', cite: ''};
  if (/^sans objet/.test(r)) return {h: 0, type: 'sans_objet', notice_h: null, minimum_h: null, ordonnance_h: null, texte: t, cite: ''};
  if (aCompleter || /^a completer/.test(r)) return vide;
  if (/^interdit/.test(r)) return {h: null, type: 'interdit', notice_h: null, minimum_h: null, ordonnance_h: null, texte: t, cite: ''};
  if (h === null) { J.avertissements.push(`${ligneId} : délai ${cote} sans nombre (règle « ${regle} ») : servi « à compléter ».`); return vide; }
  const d = {h, type: 'notice', notice_h: null, minimum_h: h, ordonnance_h: null, texte: t, cite: ''};
  if (r === 'notice') { d.type = 'notice'; d.notice_h = h; }
  else if (/1,5|1\.5|ferme|cascade|hors/.test(r)) d.type = 'hors_notice';
  else if (/ordonnance/.test(r)) { d.type = 'ordonnance'; d.ordonnance_h = h; }
  else J.avertissements.push(`${ligneId} : règle de délai inconnue « ${regle} » (gardée comme notice).`);
  const mN = /(\d+(?:[.,]\d+)?)\s*(j|h)\s*[×x]\s*1,5/.exec(t);
  if (mN && d.notice_h === null) d.notice_h = /h/.test(mN[2]) ? O.num(mN[1]) : Math.round(O.num(mN[1]) * 24);
  const mO = /ordonnance[^.;()]{0,40}?(?:dit|selon kevin|:)?\s*(\d+(?:[.,]\d+)?)\s*(j|h)\b/i.exec(t);
  if (mO && d.type !== 'ordonnance') {
    d.ordonnance_h = /h/.test(mO[2]) ? O.num(mO[1]) : Math.round(O.num(mO[1]) * 24);
    if (d.ordonnance_h < d.h) d.cite = t;
    if (d.ordonnance_h > d.h) J.erreurs.push(`${ligneId} : l'ordonnance (${mO[0]}) donne plus long que le délai retenu (${j} j) : la règle 4 veut l'ordonnance.`);
  }
  /* règle 4 : jamais moins que la notice */
  const notice = produit ? heuresNotice(cote === 'lait' ? produit.delai_lait_notice : produit.delai_viande_notice) : null;
  if (notice !== null) {
    if (d.h < notice) J.erreurs.push(`${ligneId} : délai ${cote} ${d.h} h sous la notice du produit (${notice} h).`);
    else if (d.type === 'hors_notice' && notice > 0 && d.h < Math.ceil(notice * 1.5)) J.avertissements.push(`${ligneId} : délai ${cote} hors notice ${d.h} h < 1,5 × notice (${notice} h) : à relire.`);
    /* délai hors notice : la notice du produit est gardée aussi (S6.doses en a besoin pour allonger le délai d'une dose fixe donnée à
       une vache plus légère que poids_notice_min_kg ; sinon il ne peut pas calculer 1,5 fois la notice) */
    if (d.notice_h === null && (d.type === 'notice' || d.type === 'hors_notice')) d.notice_h = notice;
  }
  return d;
}
/* condition écrite → faits (seulement les cas sans ambiguïté ; le reste reste du texte que l'écran montre) */
function conditionsDe(cond, autres) {
  const t = String(cond || ''), n = O.norm(t), si = [];
  if (/\bnon gestante\b/.test(n) && !/ou gestante/.test(n)) si.push({fait: 'animal.gestante', op: '=', valeur: false});
  else if (/jamais pendant la gestation/.test(n)) si.push({fait: 'animal.gestante', op: '=', valeur: false});
  else if (/(vache|genisse) pleine|\(gestante\)/.test(n) && !/\bou\b/.test(n)) si.push({fait: 'animal.gestante', op: '=', valeur: true});
  let m;
  if ((m = /gestante de (\d+) j(?:ours)? et plus/.exec(n))) { si.length = 0; si.push({fait: 'animal.gestation_j', op: '>=', valeur: Number(m[1])}); }
  if (/ne recoit pas le propylene du robot|vache hors robot/.test(n)) si.push({fait: 'animal.propylene_robot', op: '=', valeur: false});
  else if (/recoit le propylene du robot/.test(n)) si.push({fait: 'animal.propylene_robot', op: '=', valeur: true});
  if ((m = /bhb de (\d+(?:,\d+)?) a (\d+(?:,\d+)?)/.exec(n))) {
    const a = O.num(m[1]), b = O.num(m[2]);
    /* « de 1,2 à 2 » puis « de 2 à 2,4 » : la borne commune va à la tranche suivante (écrite plus loin sur la carte) */
    const suivante = (autres || []).some(x => new RegExp('bhb de ' + m[2].replace(',', ',') + ' a').test(O.norm(x)));
    si.push({fait: 'etat.bhb', op: '>=', valeur: a}); si.push({fait: 'etat.bhb', op: suivante ? '<' : '<=', valeur: b});
  } else if ((m = /bhb au-dessus de (\d+(?:,\d+)?)/.exec(n))) si.push({fait: 'etat.bhb', op: '>', valeur: O.num(m[1])});
  if ((m = /veau de plus de (\d+) jours et de moins de (\d+) semaines/.exec(n))) { si.push({fait: 'animal.age_j', op: '>', valeur: Number(m[1])}); si.push({fait: 'animal.age_j', op: '<', valeur: Number(m[2]) * 7}); }
  return si;
}
/* 2.5 → « 2,5 » ; 7.5 → « 7,5 » ; 0.25 → « 0,25 » ; 70 → « 70 » (sans zéro inutile) */
function frCourt(x) { const n = O.num(x); return n === null ? '' : String(Math.round(n * 1000) / 1000).replace('.', ','); }
function formatDose(l) {
  if (l.a_completer) return '[À COMPLÉTER]';
  const u = l.unite || '';
  let s;
  if (l.mode === 'par_poids' && l.ml_par_kg !== null) s = `${frCourt(l.ml_par_kg * 100)}${l.ml_par_kg_max ? ' à ' + frCourt(l.ml_par_kg_max * 100) : ''} ${u}/100 kg`;
  else if (l.mode === 'fixe' && l.dose_fixe !== null) s = `${frCourt(l.dose_fixe)} ${u}`;
  else if (l.mode === 'par_quartier' && l.dose_fixe !== null) s = `${frCourt(l.dose_fixe)} ${u} par quartier`;
  else if (l.mode === 'par_onglon' && l.dose_fixe !== null) s = `${frCourt(l.dose_fixe)} ${u} par onglon`;
  else if (l.dose_texte) return `${l.dose_texte} (texte, pas de chiffre calculé)`;
  else return 'pas de chiffre calculé : texte du PDF montré';
  if (l.mode === 'fixe' && l.poids_notice_min_kg) s += ` pour toute vache (sous ${frCourt(l.poids_notice_min_kg)} kg : plus que la notice, délais allongés)`;
  if (l.max_par_point_ml) s += `, ${frCourt(l.max_par_point_ml)} mL au plus par point`;
  if (l.dose_max_ml && !(l.mode === 'fixe' && l.dose_max_ml === l.dose_fixe)) s += `, ${frCourt(l.dose_max_ml)} mL au plus`;
  if (l.exemple) s += ` (exemple : ${l.exemple.dose} pour ${O.fr(l.exemple.poids_kg)} kg)`;
  return s;
}
function bandeauxDe(enAttente) {
  return String(enAttente || '').split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean).map(s => {
    const m = /^(QK-\d+|QY-\d+|ORD|RX)\s*:\s*(.*)$/.exec(s);
    if (!m) return {type: 'note', id: '', texte: s};
    return {type: /^QK/.test(m[1]) ? 'qk' : /^QY/.test(m[1]) ? 'qy' : 'ordonnance', id: /^Q/.test(m[1]) ? m[1] : '', texte: m[2]};
  });
}
function pageCarte(pdf, code) {
  const q = nPdf('Carte ' + code + ' · v6');
  for (let i = 0; i < pdf.pages.length; i++) if ((pdf.pages[i] || []).some(t => t.indexOf(q) >= 0)) return i + 1;
  return null;
}
function ajouterRetire(texte, pdfTexte) {
  /* le PDF écrit « Nom (retiré) » ; le JSON a perdu « (retiré) » : on le remet après chaque nom que le PDF marque ainsi */
  let t = texte;
  const re = /([A-Za-zÀ-ÿ][\wÀ-ÿ+'’ -]*?) \(retiré\)/g; let m;
  while ((m = re.exec(pdfTexte))) {
    const nom = m[1].split(/[(;,]/).pop().trim().split(' ').slice(-2).join(' ').replace(/^(plutôt que|que|et|cité|=)\s+/i, '').trim();
    const mots = nom.split(' ');
    for (let k = mots.length; k >= 1; k--) {
      const n = mots.slice(-k).join(' ');
      if (t.indexOf(n) >= 0 && t.indexOf(n + ' (retiré)') < 0) { t = t.replace(n, n + ' (retiré)'); break; }
    }
  }
  return t;
}
function construireCartes(enc, table, statuts, ecartsCartes, produits, pdf, J, corrections) {
  const cartes = {};
  const lignesDe = {};
  ((table && table.lignes) || []).forEach(t => { (lignesDe[t.carte] = lignesDe[t.carte] || []).push(t); });
  corrigerTable(lignesDe, corrections || [], pdf, J);
  if (!table) J.erreurs.push('table_doses.json absent : aucune ligne de dose (toutes les cartes sans dose).');
  const aCompleterStatuts = {};
  ((statuts && statuts.a_completer) || []).forEach(x => String(x.carte).split(/\s*,\s*/).forEach(c => { (aCompleterStatuts[c] = aCompleterStatuts[c] || []).push(x); }));
  const ecartsDe = {};
  (ecartsCartes || []).forEach(e => { (ecartsDe[e.id] = ecartsDe[e.id] || []).push(e); });

  (enc.protocoles || []).forEach(p => {
    const code = p.code;
    const texte = {dose_et_consigne: p.dose_et_consigne || '', rythme_duree: p.rythme_duree || '', delai_lait: p.delai_lait || '', delai_viande: p.delai_viande || '', interdits: p.interdits || ''};
    let ordTexte = p.ordonnance || '', decision = p.decision || '';
    (ecartsDe[code] || []).forEach(e => {
      if (/ponctuation/.test(e.nature) && texte[e.champ] !== undefined && /\s\|\s/.test(texte[e.champ])) {
        texte[e.champ] = texte[e.champ].replace(/\s*\|\s*/g, '\n');
        J.corrections.push({id: code, source: 'ecarts_pdf_json_cartes', quoi: `${e.champ} : séparateurs « | » du JSON remplacés par un retour à la ligne (le PDF enchaîne les phrases)`});
      } else if (/\(retiré\)/.test(e.nature)) {
        if (e.champ === 'ordonnance') { const av = ordTexte; ordTexte = ajouterRetire(ordTexte, e.pdf); if (av !== ordTexte) J.corrections.push({id: code, source: 'ecarts_pdf_json_cartes', quoi: `ordonnance : « (retiré) » remis comme dans le PDF (p. ${e.page_pdf})`}); else J.infos.push(`${code} : ordonnance déjà réécrite par la déclaration du 20/12 (« (retiré) » sans objet).`); }
        if (e.champ === 'decision') { const av = decision; decision = ajouterRetire(decision, e.pdf); if (av !== decision) J.corrections.push({id: code, source: 'ecarts_pdf_json_cartes', quoi: `décision : « (retiré) » remis comme dans le PDF (p. ${e.page_pdf})`}); }
      } else if (e.champ === 'statut' && /absent de la (page|carte)/.test(e.pdf + e.nature)) {
        J.corrections.push({id: code, source: 'ecarts_pdf_json_cartes', quoi: `statut : ${e.json} — la carte du PDF ne cite pas QK-08 : aucun bandeau QK-08 sur cette carte`});
      }
    });
    const page = pageCarte(pdf, code);
    if (!page) J.avertissements.push(`${code} : page de la carte introuvable dans le PDF.`);
    const statutTexte = p.statut || '';
    const qui = quiDe(p.qui);
    const c = {code, nom: p.nom, appareil: p.appareil || '', statut: 'complet', statut_texte: statutTexte, manque: '',
      ordonnance: {statut: statutOrdonnance(ordTexte), date: /ordonnance reçue/.test(ordTexte) ? '2026-12-20' : '', texte: ordTexte},
      qui, qui_texte: p.qui || '', lignes: [], consignes: [], texte, controles: [],
      bandeaux: bandeauxDe(p.en_attente).filter(b => !(b.id === 'QK-08' && (ecartsDe[code] || []).some(e => e.champ === 'statut' && /QK-08/.test(e.json)))),
      page_pdf: page, photos: []};
    J.notes['carte:' + code] = {decision};             // « décision » de la v6 : hors du paquet (revue du chef § 2), gardée pour le contrôle
    const tl = (lignesDe[code] || []).slice().sort((a, b) => (a.ligne || 0) - (b.ligne || 0));
    const autresConditions = tl.map(x => x.condition || '');
    tl.forEach(t => c.lignes.push(ligneDe(t, c, produits, pdf, autresConditions, J)));
    /* état de la carte : « à compléter » si aucune ligne n'est donnable ; « appel seul » sans ligne du tout */
    const donnables = c.lignes.filter(l => !l.a_completer);
    if (!c.lignes.length) c.statut = 'appel_seul';
    else if (!donnables.length) c.statut = 'a_completer';
    if (CARTES_SANS_DOSE.indexOf(code) >= 0 && donnables.length) {
      J.erreurs.push(`${code} : la mission la range parmi les cartes sans dose, mais ${donnables.length} ligne(s) ont une dose : mises « à compléter ».`);
      c.lignes.forEach(l => viderLigne(l)); c.statut = 'a_completer';
    }
    /* « ce qui manque » des statuts ne vaut plus quand les réponses de Kevin ont complété toutes les lignes de la carte */
    const ac = (c.statut !== 'complet' || c.lignes.some(l => l.a_completer)) ? (aCompleterStatuts[code] || []) : [];
    if (ac.length || /compl[ée]ter/i.test(statutTexte)) {
      c.manque = ac.map(x => (x.condition ? x.condition + ' : ' : '') + x.quoi).join(' ; ') || statutTexte;
      /* la consigne d'appel va sur la carte seulement quand rien n'y est donnable ; sinon chaque ligne à compléter la porte */
      if (c.statut !== 'complet') ac.forEach(x => { if (x.consigne_appel && c.consignes.indexOf(x.consigne_appel) < 0) c.consignes.push(x.consigne_appel); });
      if (c.statut !== 'complet' && !c.consignes.length) c.consignes.push(FORMULE);
    }
    cartes[code] = c;
  });
  Object.keys(lignesDe).forEach(code => { if (!cartes[code]) J.erreurs.push(`table_doses : carte ${code} inconnue.`); });
  return cartes;
}
function viderLigne(l) {
  ['ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml', 'exemple', 'nb', 'nb_max', 'intervalle_h', 'duree_j', 'duree_j_max'].forEach(k => { l[k] = null; });
  l.a_completer = true;
  if (l.mode !== 'texte') l.mode = 'texte';
  ['lait', 'viande'].forEach(k => { if (l.delai[k].type !== 'sans_objet') l.delai[k] = {h: 0, type: 'a_completer', notice_h: null, minimum_h: null, ordonnance_h: null, texte: l.delai[k].texte || '[À COMPLÉTER]', cite: ''}; });
  l.variantes = [];
}
function ligneDe(t, carte, produits, pdf, autresConditions, J) {
  const id = `${t.carte}#${t.ligne}`;
  const prod = t.produit_id ? produits[t.produit_id] : null;
  if (t.produit_id && !prod) J.erreurs.push(`${id} : produit ${t.produit_id} inconnu.`);
  if (prod && prod.statut === 'retire') J.avertissements.push(`${id} : produit retiré ${prod.id} ${prod.nom} sur une ligne de dose.`);
  const modes = {par_poids: 1, fixe: 1, par_quartier: 1, par_onglon: 1};
  let mode = modes[t.mode_dose] ? t.mode_dose : 'texte';
  const v = voieDe(t.voie, prod);
  const cat = O.norm(t.categorie) === 'genisse' ? 'genisse' : (t.categorie || 'tous');
  const l = {id, produit: prod ? prod.id : null, produit_nom: t.produit_nom || (prod ? prod.nom : ''), choix: t.choix === 1 || t.choix === 2 ? t.choix : null,
    condition: {texte: t.condition || '', si: conditionsDe(t.condition, autresConditions)},
    categorie: cat, voie: v.voie, mode,
    ml_par_kg: O.num(t.dose_ml_par_kg), ml_par_kg_max: null, dose_fixe: O.num(t.dose_fixe), dose_max_ml: O.num(t.dose_max), unite: t.unite || null,
    max_par_point_ml: O.num(t.max_par_point_ml),
    nb: O.num(t.nb_administrations), nb_max: null, intervalle_h: O.num(t.intervalle_h), duree_j: O.num(t.duree_j), duree_j_max: null,
    rythme_texte: t.rythme_texte || '',
    delai: null, qui: quiDe(t.qui), qui_texte: t.qui || '', a_completer: !!t.a_completer, verifie_pdf: t.verifie_pdf === true,
    texte_source: t.texte_source || '', page_pdf: Number.isInteger(t.page_pdf) ? t.page_pdf : O.num(t.page_pdf),
    exemple: null, variantes: []};
  /* ce qui ne sert qu'à la relecture (remarque de la table, pages où le texte est retrouvé) reste hors du paquet : table à relire */
  const note = J.notes[id] = {remarque: t.remarque || '', pages_source: [], non_retrouve: [], qui_pdf: t.qui || ''};
  if (v.voie_texte) l.voie_texte = v.voie_texte;
  if (v.voies) l.voies = v.voies;
  if (l.condition.si.length) J.conditions.push({ligne: id, texte: l.condition.texte, si: l.condition.si});
  if (/^kevin$/i.test(String(t.qui || '').trim())) l.kevin_seul = true;
  if (!l.qui.length) J.avertissements.push(`${id} : « qui » non reconnu (« ${t.qui} »).`);
  /* délais */
  const depart = String(t.point_depart_delai || '');
  l.delai = {lait: delaiDe(t.delai_lait_j, t.delai_lait_regle, t.delai_lait_texte, l.a_completer, 'lait', carte, id, prod, J),
    viande: delaiDe(t.delai_viande_j, t.delai_viande_regle, t.delai_viande_texte, l.a_completer, 'viande', carte, id, prod, J),
    depart: 'derniere_administration'};
  if (/lait\s*:\s*v[êe]lage/i.test(depart)) l.delai.lait.depart = 'velage';
  /* chiffres utilisables ? sinon texte du PDF seulement */
  if (mode === 'par_poids' && l.ml_par_kg === null) mode = 'texte';
  if ((mode === 'fixe' || mode === 'par_quartier' || mode === 'par_onglon') && l.dose_fixe === null) mode = 'texte';
  l.mode = mode;
  /* exemple écrit dans le PDF (sert de test : retrouvé à l'identique par S6.doses) */
  if (O.num(t.poids_exemple_kg) !== null && O.num(t.dose_exemple) !== null) {
    l.exemple = {poids_kg: O.num(t.poids_exemple_kg), dose: O.fr(O.num(t.dose_exemple)) + ' ' + (t.unite || 'mL'), dose_ml: O.num(t.dose_exemple)};
  }
  /* vérification contre le PDF : chaque morceau de texte_source retrouvé mot pour mot */
  const morceaux = String(l.texte_source).split(/\s*\|\|\s*/).map(s => s.trim()).filter(Boolean);
  if (!morceaux.length && !l.a_completer && mode !== 'texte') { J.erreurs.push(`${id} : dose sans texte_source.`); l.verifie_pdf = false; }
  const pagesVues = new Set(), absents = [];
  morceaux.forEach(m => {
    const r = chercherPdf(pdf, m, l.page_pdf);
    if (!r.trouve) absents.push(m); else r.pages.forEach(p => pagesVues.add(p));
  });
  note.pages_source = Array.from(pagesVues).sort((a, b) => a - b);
  if (absents.length) {
    if (l.verifie_pdf) J.avertissements.push(`${id} : texte_source non retrouvé dans le PDF (${absents.map(s => '« ' + s.slice(0, 80) + ' »').join(' ; ')}) → ligne non vérifiée.`);
    l.verifie_pdf = false;
    note.non_retrouve = absents;
  }
  if (l.page_pdf && note.pages_source.length && note.pages_source.indexOf(l.page_pdf) < 0) J.infos.push(`${id} : texte retrouvé p. ${note.pages_source.join(', ')} (page annoncée ${l.page_pdf}).`);
  /* exemple du PDF recalculé comme S6.doses (lot 2) : mL/kg × poids, plafond écrit compris, AVANT l'arrondi d'affichage ;
     écart permis 0,05 mL + 1 % (le PDF écrit « 1,25 mL pour 50 kg ») ; au-delà, la ligne n'est pas vérifiée */
  if (l.exemple && mode === 'par_poids' && !l.a_completer) {
    const exact = l.ml_par_kg * l.exemple.poids_kg;
    const plaf = l.dose_max_ml !== null ? Math.min(exact, l.dose_max_ml) : exact;
    if (Math.abs(plaf - l.exemple.dose_ml) > 0.05 + 0.01 * l.exemple.dose_ml + 1e-9) {
      J.avertissements.push(`${id} : exemple du PDF ${l.exemple.dose} pour ${l.exemple.poids_kg} kg ≠ calcul ${O.fr(plaf, 2)} mL → ligne non vérifiée.`);
      l.verifie_pdf = false;
    }
  }
  /* texte pris sur plusieurs pages (la carte et la fiche du produit) : toutes les pages, la carte d'abord (revue du chef § 1 n° 2) */
  if (note.pages_source.length && note.pages_source.some(p => p !== l.page_pdf)) l.pages_pdf = [l.page_pdf].concat(note.pages_source.filter(p => p !== l.page_pdf)).filter(Boolean);
  /* ligne sans chiffre calculable (mode « texte ») : aucun nombre servi, ni dose ni quantité à sortir du stock (revue § 1 n° 7) */
  if (l.mode === 'texte' && !l.a_completer) {
    const vus = ['ml_par_kg', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml'].filter(k => l[k] !== null);
    if (vus.length) { note.chiffres_texte = vus.map(k => k + ' ' + l[k]).join(', '); vus.forEach(k => { l[k] = null; }); }
    l.exemple = null;
  }
  planDe(l, t, J);
  if (l.a_completer) viderLigne(l);
  return l;
}
/* Quand une ligne ne commence pas tout de suite ou n'a pas un rythme régulier, S6.doses lit debut_h (décalage du début) et
   plan_h (heures de chaque administration). Seulement pour des phrases écrites sans ambiguïté sur la carte ; chaque cas est
   listé dans le rapport de contrôle et dans la table à relire. */
function planDe(l, t, J) {
  const ct = O.norm(t.condition || ''), rt = O.norm(t.rythme_texte || '');
  let m;
  if ((m = /\bj(\d)\s+et\s+j(\d)\b/.exec(ct)) && Number(m[1]) > 1) {
    l.debut_h = (Number(m[1]) - 1) * 24;
    J.plans.push({ligne: l.id, texte: t.condition, quoi: `commence ${l.debut_h} h après le début du traitement (J${m[1]})`});
  } else if (/^drenchs 2, 3 et 4\b/.test(ct) && l.intervalle_h) {
    l.debut_h = l.intervalle_h;
    J.plans.push({ligne: l.id, texte: t.rythme_texte, quoi: `drench 2 ${l.intervalle_h} h après le drench 1, puis toutes les ${l.intervalle_h} h`});
  }
  /* « 2 injections à 12 h le 1er jour, puis 1 par jour » (Linco-Spectin) : le plan vient de la décision de Kevin (fichier de
     corrections), jamais de ce texte */
  if (/puis \d+ bolus le lendemain/.test(rt) && l.nb === 2 && !l.intervalle_h) {
    l.plan_h = [0, 24];
    J.plans.push({ligne: l.id, texte: t.rythme_texte, quoi: '2e prise le lendemain, 24 h après la 1re'});
  }
}

/* ---------------------------------------------------------------- corrections de la table (données) ----------------------------------------------------------------
   Fichiers <donnees>/corrections_paquet_<date>.json : {lignes: [{ligne, champs, pourquoi, source, preuve?: {texte, page}}],
   reglages_qk?: [réponses de Kevin aux QK, voir decisionsQK]}. Autres formes d'entrée (décision écrite de Kevin obligatoire) :
   {nouvelle, copie_de, table} (ligne ajoutée), {carte, champs: {nom|controles|consignes}, bandeaux: [{id|type, texte}]},
   {case, remplace: {avant, apres}} (morceau du texte d'une case), {case, champs: {mesures, cartes}, preuve}.
   Un chiffre ou une voie n'est appliqué que si la preuve (phrase du PDF) est retrouvée mot pour mot à sa page. Sur une ligne à
   compléter, aucun chiffre n'est servi (noté seulement). Chaque correction est listée dans le rapport et dans la table à relire. */
const CHAMPS_CHIFFRES = ['ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml', 'exemple'];
const CHIFFRES_TABLE = ['dose_ml_par_kg', 'dose_fixe', 'dose_max', 'max_par_point_ml', 'poids_exemple_kg', 'dose_exemple', 'nb_administrations', 'intervalle_h', 'duree_j',
  'delai_lait_j', 'delai_viande_j', 'a_completer'];
const estDecisionKevin = x => /d[ée]cision de Kevin/i.test(String(x.source || ''));
/* champs d'une carte qu'une décision de Kevin peut changer (fichier de corrections, entrée {carte, champs, bandeaux}) */
const CHAMPS_CARTE = ['nom', 'controles', 'consignes'];
/* une correction qui change un chiffre doit avoir sa preuve : phrase du PDF retrouvée à sa page, ou décision écrite de Kevin */
function preuveOk(x, sensibles, pdf, J, quoi) {
  if (!sensibles.length) return true;
  if (x.preuve) {
    const r = chercherPdf(pdf, x.preuve.texte, x.preuve.page);
    if (!r.page_ok) { J.erreurs.push(`Correction ${quoi} : preuve « ${String(x.preuve.texte).slice(0, 60)} » non retrouvée p. ${x.preuve.page} : non appliquée.`); return false; }
    return true;
  }
  if (estDecisionKevin(x) && x.decision_kevin) return true;
  J.erreurs.push(`Correction ${quoi} : chiffre sans preuve du PDF ni décision de Kevin : non appliquée.`); return false;
}
/* corrections au niveau de la table des doses (avant la construction : délais, vérification et exemple refaits par ligneDe) */
function corrigerTable(lignesDe, corrections, pdf, J) {
  const par = {};
  Object.keys(lignesDe).forEach(code => lignesDe[code].forEach((t, i) => { par[`${t.carte}#${t.ligne}`] = {code, i}; }));
  corrections.forEach(f => (f.lignes || []).forEach(x => {
    if (!x.table && !x.nouvelle) return;
    const quoi = x.nouvelle || x.ligne, tab = x.table || {};
    if (!preuveOk(x, Object.keys(tab).filter(k => CHIFFRES_TABLE.indexOf(k) >= 0 && tab[k] !== null && tab[k] !== false), pdf, J, quoi)) return;
    if (x.nouvelle) {
      const src = par[x.copie_de];
      if (!src) { J.erreurs.push(`Correction ${quoi} : ligne à recopier ${x.copie_de} inconnue.`); return; }
      const t = Object.assign(copie(lignesDe[src.code][src.i]), tab);
      if (`${t.carte}#${t.ligne}` !== x.nouvelle || par[x.nouvelle]) { J.erreurs.push(`Correction ${quoi} : id de la nouvelle ligne invalide ou déjà pris.`); return; }
      lignesDe[src.code].push(t); par[x.nouvelle] = {code: src.code, i: lignesDe[src.code].length - 1};
    } else {
      const p = par[x.ligne];
      if (!p) { J.erreurs.push(`Correction ${quoi} : ligne inconnue.`); return; }
      lignesDe[p.code][p.i] = Object.assign(copie(lignesDe[p.code][p.i]), tab);
    }
    J.corrections.push({id: quoi, source: x.source || f.source || 'corrections_paquet',
      quoi: (x.nouvelle ? `ligne ajoutée (copie de ${x.copie_de}) : ` : 'table : ') + Object.keys(tab).map(k => `${k} = ${JSON.stringify(tab[k])}`).join(', ') + ' — ' + (x.decision_kevin ? '« ' + x.decision_kevin + ' » ' : '') + (x.pourquoi || '')});
  }));
}
function lireCorrections(dir, J) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => /^corrections_paquet_.*\.json$/.test(n)).sort().map(n => siExiste(dir, n, J, 'corrections de la table')).filter(Boolean);
}
function appliquerCorrections(cartes, corrections, pdf, J, arbres) {
  const ix = {}, cases = {};
  Object.keys(cartes).forEach(code => cartes[code].lignes.forEach(l => { ix[l.id] = l; }));
  Object.keys(arbres || {}).forEach(a => Object.keys(arbres[a].cases).forEach(id => { cases[id] = arbres[a].cases[id]; }));
  corrections.forEach(f => (f.lignes || []).forEach(x => {
    if (x.case && x.remplace) {                     // case d'un arbre : morceau de texte remplacé par une décision écrite de Kevin
      const cs = cases[x.case], r = x.remplace;
      if (!cs) { J.erreurs.push(`Correction ${x.case} : case inconnue.`); return; }
      if (!estDecisionKevin(x) || !x.decision_kevin) { J.erreurs.push(`Correction ${x.case} : texte d'une case changé sans décision écrite de Kevin : non appliquée.`); return; }
      if (!r.avant || !r.apres || String(cs.texte).indexOf(r.avant) < 0) { J.erreurs.push(`Correction ${x.case} : le texte de la case ne contient pas « ${String(r.avant || '').slice(0, 60)} » : non appliquée.`); return; }
      cs.texte = String(cs.texte).replace(r.avant, r.apres);
      J.corrections.push({id: x.case, source: x.source || f.source, quoi: `texte : « ${r.avant} » → « ${r.apres} » — « ${x.decision_kevin} » ${x.pourquoi || ''}`});
      return;
    }
    if (x.case) {                                   // case d'un arbre : seulement des mesures connues, la case doit en parler
      const cs = cases[x.case], m = (x.champs || {}).mesures || [];
      if (!cs) { J.erreurs.push(`Correction ${x.case} : case inconnue.`); return; }
      if (m.some(k => !C.MESURES[k])) { J.erreurs.push(`Correction ${x.case} : mesure inconnue.`); return; }
      if (!x.preuve || nPdf(cs.texte).indexOf(nPdf(x.preuve.texte)) < 0) { J.erreurs.push(`Correction ${x.case} : le texte de la case ne dit pas « ${(x.preuve || {}).texte} ».`); return; }
      /* cartes : une case qui cite une carte par son code sans l'ouvrir (le code doit être écrit dans la case, la carte doit exister) */
      const ct = (x.champs || {}).cartes || [];
      if (ct.some(k => !cartes[k] || nPdf(cs.texte).indexOf(nPdf(k)) < 0)) { J.erreurs.push(`Correction ${x.case} : carte inconnue ou non citée dans le texte de la case.`); return; }
      if (m.length) cs.mesures = Array.from(new Set((cs.mesures || []).concat(m)));
      if (ct.length) cs.cartes = Array.from(new Set((cs.cartes || []).concat(ct)));
      J.corrections.push({id: x.case, source: x.source || f.source, quoi: `${m.length ? 'mesures = ' + JSON.stringify(cs.mesures) + ' ' : ''}${ct.length ? 'cartes = ' + JSON.stringify(cs.cartes) + ' ' : ''}— ${x.pourquoi || ''}`});
      return;
    }
    if (x.carte) {                                  // carte : nom, contrôles, consignes, bandeaux (direction) changés par une décision de Kevin
      const c = cartes[x.carte];
      if (!c) { J.erreurs.push(`Correction carte ${x.carte} : carte inconnue.`); return; }
      if (!estDecisionKevin(x) || !x.decision_kevin) { J.erreurs.push(`Correction carte ${x.carte} : sans décision écrite de Kevin : non appliquée.`); return; }
      const ch = x.champs || {}, quoi = [];
      Object.keys(ch).forEach(k => {
        if (CHAMPS_CARTE.indexOf(k) < 0) { J.erreurs.push(`Correction carte ${x.carte} : champ « ${k} » non permis.`); return; }
        c[k] = copie(ch[k]); quoi.push(`${k} = ${JSON.stringify(ch[k])}`);
      });
      /* bandeau de la direction : la règle en attente devient la décision de Kevin ; l'ancien texte reste dans texte_avant
         (déclaration du 20/12 toujours vérifiable) */
      (x.bandeaux || []).forEach(b => {
        const vise = (c.bandeaux || []).filter(y => (b.id ? y.id === b.id : y.type === b.type) && !y.texte_avant)[0];
        if (vise) { vise.texte_avant = vise.texte; vise.texte = b.texte; if (b.type_nouveau) vise.type = b.type_nouveau; }
        else (c.bandeaux = c.bandeaux || []).push({type: b.type || 'note', id: b.id || '', texte: b.texte});
        quoi.push(`bandeau ${b.id || b.type} : « ${b.texte} »`);
      });
      J.corrections.push({id: x.carte, source: x.source || f.source, quoi: quoi.join(' ; ') + ' — « ' + x.decision_kevin + ' » ' + (x.pourquoi || '')});
      return;
    }
    const id = x.nouvelle || x.ligne, l = ix[id];
    if (!l) { J.erreurs.push(`Correction ${id} : ligne inconnue.`); return; }
    const champs = copie(x.champs || {}), cles = Object.keys(champs);
    const sensibles = cles.filter(k => (CHAMPS_CHIFFRES.indexOf(k) >= 0 && champs[k] !== null) || /^voie/.test(k) || k === 'mode' || k === 'plan_h');
    if (!x.table && !x.nouvelle && !preuveOk(x, sensibles, pdf, J, id)) return;
    if (l.a_completer) cles.filter(k => CHAMPS_CHIFFRES.indexOf(k) >= 0 || k === 'mode' || k === 'plan_h').forEach(k => { delete champs[k]; });
    Object.keys(champs).forEach(k => { l[k] = champs[k]; });
    if (champs.exemple && l.mode === 'par_poids') {
      const e = champs.exemple, ok = (k, d) => d === undefined || d === null || Math.abs(k * e.poids_kg - d) <= 0.05 + 0.01 * d + 1e-9;
      if (!ok(l.ml_par_kg, e.dose_ml) || (l.ml_par_kg_max !== null && !ok(l.ml_par_kg_max, e.dose_max_ml))) { J.erreurs.push(`Correction ${id} : exemple ${e.dose} pour ${e.poids_kg} kg non retrouvé par le calcul.`); l.verifie_pdf = false; }
    }
    /* décision de Kevin : trace sur la ligne (et en tête de la relecture) */
    if (estDecisionKevin(x)) { l.source = 'décision de Kevin du 20/12/2026'; if (x.decision_kevin) l.decision_kevin = x.decision_kevin; }
    const n = J.notes[l.id] || (J.notes[l.id] = {});
    n.corrections = (n.corrections || []).concat([(x.decision_kevin ? 'Kevin : « ' + x.decision_kevin + ' » ' : '') + (x.pourquoi || '')]);
    if (cles.length) J.corrections.push({id, source: x.source || f.source || 'corrections_paquet', quoi: cles.map(k => `${k} = ${JSON.stringify(x.champs[k])}`).join(', ') + (l.a_completer && cles.length !== Object.keys(champs).length ? ' (ligne à compléter : chiffres notés, pas servis)' : '') + ' — ' + (x.pourquoi || '')});
  }));
  /* statut des cartes après corrections (une ligne rendue donnable peut rendre une carte complète) */
  Object.keys(cartes).forEach(code => {
    const c = cartes[code], donnables = c.lignes.filter(l => !l.a_completer);
    const st = !c.lignes.length ? 'appel_seul' : donnables.length ? 'complet' : 'a_completer';
    if (st !== c.statut) { J.infos.push(`${code} : statut ${c.statut} → ${st} après corrections.`); c.statut = st; }
  });
}

/* ---------------------------------------------------------------- qui fait le geste : décisions de Kevin ----------------------------------------------------------------
   Fichiers <donnees>/qui_kevin_<date>.json (données, jamais en dur), appliqués dans l'ordre des dates : une entrée par carte
   {carte, qui?, phrase, lignes: [{ligne, qui_pdf, qui, pourquoi?}]} et une règle générale regle_iv {voie, qui, texte}
   (« aucune injection en veine par un salarié »). La carte et la ligne gardent la trace : qui_pdf (colonne de la v6),
   qui_source (« décision de Kevin du … »), decision_kevin (phrase de Kevin). */
function lireDecisionsQui(dir, J) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => /^qui_kevin_.*\.json$/.test(n)).sort().map(n => siExiste(dir, n, J, 'décisions de Kevin (qui)')).filter(Boolean);
}
function dateFrCourte(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || ''); }
function appliquerQuiKevin(cartes, decisions, J) {
  if (!decisions.length) { J.infos.push('Aucun fichier qui_kevin_*.json : colonne « qui » de la v6.'); return; }
  decisions.forEach(dq => {
    const src = `décision de Kevin du ${dateFrCourte(dq.date)}`;
    (dq.cartes || []).forEach(e => {
      const c = cartes[e.carte];
      if (!c) { J.erreurs.push(`${src} : carte ${e.carte} inconnue.`); return; }
      if (e.qui) {
        if (c.qui_pdf === undefined) c.qui_pdf = c.qui_texte;
        c.qui_texte = e.qui; c.qui = quiDe(e.qui);
      }
      c.decision_kevin = {date: dq.date || '', texte: e.phrase || ''};
      (e.lignes || []).forEach(x => {
        const l = c.lignes.filter(y => y.id === x.ligne)[0];
        if (!l) { J.erreurs.push(`${src} : ligne ${x.ligne} inconnue.`); return; }
        const avant = (J.notes[l.id] || {}).qui_pdf || l.qui_texte;
        if ((x.qui_pdf || x.qui_v6) && O.norm(x.qui_pdf || x.qui_v6) !== O.norm(avant)) J.avertissements.push(`${l.id} : le « qui » de la v6 a changé depuis la ${src} (« ${avant} » au lieu de « ${x.qui_pdf || x.qui_v6} ») : décision appliquée, à relire.`);
        if (l.qui_pdf === undefined) l.qui_pdf = l.qui_texte;
        l.qui_texte = x.qui; l.qui = quiDe(x.qui); l.qui_source = src;
        if (x.pourquoi) l.qui_pourquoi = x.pourquoi;
        if (/^kevin$/i.test(String(x.qui).trim())) l.kevin_seul = true; else delete l.kevin_seul;
        if (!l.qui.length) J.erreurs.push(`${l.id} : « qui » de la décision non reconnu (« ${x.qui} »).`);
        J.qui.push({ligne: l.id, avant: l.qui_pdf, apres: x.qui, pourquoi: x.pourquoi || e.phrase || '', source: src});
      });
    });
    /* règle générale : aucune injection en veine par un salarié */
    const iv = dq.regle_iv;
    if (iv && iv.voie) Object.keys(cartes).forEach(code => cartes[code].lignes.forEach(l => {
      if ((l.qui || []).indexOf(C.QUI.SALARIE_FORME) < 0) return;
      const voies = l.voies || [l.voie];
      if (voies.indexOf(iv.voie) < 0) return;
      if (voies.length > 1) {
        l.voies_salarie = voies.filter(v => v !== iv.voie);
        J.qui.push({ligne: l.id, avant: l.voie_texte || voies.join(' ou '), apres: 'salarié : ' + l.voies_salarie.join(' ou ') + ' seulement', pourquoi: iv.texte, source: src});
      } else {
        if (l.qui_pdf === undefined) l.qui_pdf = l.qui_texte;
        l.qui_texte = iv.qui; l.qui = quiDe(iv.qui); l.qui_source = src; l.qui_pourquoi = iv.texte;
        J.qui.push({ligne: l.id, avant: l.qui_pdf, apres: iv.qui, pourquoi: iv.texte, source: src});
      }
    }));
  });
}

/* ---------------------------------------------------------------- règles S ---------------------------------------------------------------- */
const TYPES_PREVUS = {'S-01': 'rappel', 'S-02': 'ordonnance', 'S-03': 'calcul', 'S-04': 'reserve', 'S-05': 'association', 'S-06': 'interdit', 'S-07': 'interdit',
  'S-08': 'interdit', 'S-09': 'interdit', 'S-10': 'plafond', 'S-11': 'rappel', 'S-12': 'fenetre'};
function construireRegles(enc, reglesLot3, ecartsCartes, J) {
  const textePdf = {};
  (ecartsCartes || []).filter(e => /^S-\d+$/.test(e.id) && e.champ === 'regle').forEach(e => { textePdf[e.id] = String(e.pdf || '').replace(/^☎\s*/, '').trim(); });
  const base = {};
  (enc.regles_securite || []).forEach(r => { base[r.id] = r; });
  let regles;
  const src = reglesLot3 && (Array.isArray(reglesLot3) ? reglesLot3 : reglesLot3.regles);
  if (src && src.length) {
    regles = copie(src).map(r => {
      const pdfT = textePdf[r.id] || (base[r.id] ? base[r.id].regle : '');
      if (textePdf[r.id] && nPdf(r.texte) !== nPdf(textePdf[r.id])) {
        J.corrections.push({id: r.id, source: 'ecarts_pdf_json_cartes', quoi: 'texte de la règle remplacé par celui du PDF (p. 4)'});
        r.texte = textePdf[r.id];
      }
      if (!r.texte) r.texte = pdfT;
      return r;
    });
    J.infos.push(`Règles S : ${regles.length} règles déclaratives du lot 3 (regles_S.json).`);
  } else {
    J.manques.push('regles_S.json (lot 3) absent : règles S servies comme simples rappels (aucun contrôle bloquant) — relancer l\'outil quand le lot 3 l\'aura livré.');
    regles = (enc.regles_securite || []).map(r => {
      const t = textePdf[r.id] || r.regle;
      if (textePdf[r.id]) J.corrections.push({id: r.id, source: 'ecarts_pdf_json_cartes', quoi: 'texte de la règle remplacé par celui du PDF (p. 4)'});
      return {id: r.id, texte: t, source: r.source || '', type: 'rappel', type_prevu: TYPES_PREVUS[r.id] || '', niveau: 'rappel', quand: {}, si: [], demander: [],
        message: t, appel: r.id === 'S-11' ? null : C.APPEL.FORMULE, levee: null, reglage: null};
    });
  }
  return regles;
}

/* ---------------------------------------------------------------- déclencheurs des fiches T ---------------------------------------------------------------- */
function heurePassage(p) { const m = /^(\d{1,2})\s*h$/.exec(String(p).trim()); return m ? String(m[1]).padStart(2, '0') + ':00' : String(p); }
const OPS_SIMPLES = {'>': 1, '<': 1, '>=': 1, '<=': 1};
function construireDeclencheurs(decl, arbres, J) {
  const out = [];
  if (!decl) { J.erreurs.push('declencheurs_T.json absent : aucun déclencheur des fiches T.'); return out; }
  (decl.fiches || []).forEach(f => {
    if (!arbres[f.id]) J.erreurs.push(`Déclencheurs : fiche ${f.id} absente des arbres.`);
    (f.declencheurs || []).forEach((d, i) => {
      const def = d.reglage_defaut || {};
      const num = v => (typeof v === 'number' ? v : null);
      const orange = num(def.orange), rouge = num(def.rouge);
      const op = OPS_SIMPLES[def.comparaison] ? def.comparaison : null;
      let etat = 'actif';
      const rappel = /rappel/i.test(String(d.seuil_orange || ''));
      if (rappel) etat = 'manuel';
      else if (!d.seuil_ecrit) etat = 'sans_seuil';
      else if (!d.donnee_disponible) etat = 'sans_donnee';
      else if (orange === null && rouge === null) etat = 'manuel';
      else if (!op && !/(>=|<=|>|<)/.test(String(def.comparaison || ''))) etat = 'manuel';   // « reste_h < », « hausse > » : lus par Sante6Troupeau.gs
      const params = {};
      Object.keys(def).forEach(k => { if (['orange', 'rouge', 'comparaison', 'unite'].indexOf(k) < 0) params[k] = def[k]; });
      const x = {id: d.id, fiche: f.id, titre: d.indicateur, mesure: d.id, fenetre_j: num(def.fenetre_j),
        op: op || (def.comparaison ? String(def.comparaison) : null), orange: d.seuil_ecrit ? orange : null, rouge: d.seuil_ecrit ? rouge : null,
        passages: (d.passages || f.passages || []).map(heurePassage), texte_source: d.texte_seuil_pdf || '', page_pdf: d.page_pdf || f.page_pdf || null, etat,
        unite: d.unite || def.unite || ''};
      /* « >=/> » : opérateur de l'orange / du rouge */
      const mo = /^\s*(>=|<=|>|<)\s*\/\s*(>=|<=|>|<)\s*$/.exec(String(def.comparaison || ''));
      if (mo) { x.op_orange = mo[1]; x.op_rouge = mo[2]; x.op = mo[1]; }
      if (Object.keys(params).length) x.params = params;
      /* seuil choisi par Kevin (déclencheur sans seuil écrit dans la fiche) : donnée du fichier des déclencheurs, jamais en dur.
         {orange, rouge, fenetre_j, op, source, phrase} ; {manuel: true} = pas d'alerte automatique. Donnée absente : sans_donnee. */
      const k = d.seuil_kevin;
      if (k) {
        if (!/choix de Kevin|d[ée]cision de Kevin/i.test(String(k.source || ''))) J.erreurs.push(`${d.id} : seuil sans source « choix de Kevin ».`);
        x.origine_seuil = k.source;
        if (k.phrase) x.decision_kevin = k.phrase;
        if (k.manuel) { x.etat = 'manuel'; x.orange = null; x.rouge = null; }
        else {
          const ko = num(k.orange), kr = num(k.rouge), op = OPS_SIMPLES[k.op] ? k.op : '>=';
          if (ko === null && kr === null) J.erreurs.push(`${d.id} : seuil de Kevin sans chiffre.`);
          x.orange = ko; x.rouge = kr; x.op = op;
          if (ko !== null) x.op_orange = op; else delete x.op_orange;
          if (kr !== null) x.op_rouge = op; else delete x.op_rouge;
          if (num(k.fenetre_j) !== null) x.fenetre_j = num(k.fenetre_j);
          if (k.unite) x.unite = k.unite;
          x.etat = d.donnee_disponible ? 'actif' : 'sans_donnee';
          if (k.repere_pdf) { x.texte_source = k.repere_pdf.texte; x.page_pdf = (k.repere_pdf.pages || [])[0] || x.page_pdf; }
        }
        J.infos.push(`${d.id} : seuil de Kevin (${k.source}) : ${k.manuel ? 'manuel' : `orange ${x.orange === null ? '—' : x.orange}, rouge ${x.rouge === null ? '—' : x.rouge}${x.fenetre_j ? ', ' + x.fenetre_j + ' j' : ''}`} → état ${x.etat}.`);
      }
      out.push(x);
    });
  });
  return out;
}

/* ---------------------------------------------------------------- pré-remplissage (lot 1) ---------------------------------------------------------------- */
function construirePreremplissage(prer, arbres, J) {
  const out = {};
  if (!prer) { J.manques.push('preremplissage.json (lot 1) absent : aucune réponse proposée par le robot.'); return out; }
  const src = prer.preremplissage || prer.cases || prer;
  const liste = Array.isArray(src) ? src : Object.keys(src).filter(k => estCase(k)).map(k => Object.assign({case: k}, src[k]));
  const jamais = [];
  const toutes = {};
  Object.keys(arbres).forEach(a => Object.keys(arbres[a].cases).forEach(id => { toutes[id] = arbres[a].cases[id]; }));
  liste.forEach(x => {
    const id = x.case || x.id;
    const cs = toutes[id];
    if (!cs) { J.erreurs.push(`Pré-remplissage : case ${id} inconnue.`); return; }
    /* « jamais » : case que le robot ne remplit jamais (urgence, températures) : documentation du lot 1, pas une entrée du paquet */
    if (x.usage === 'jamais') { jamais.push(id); return; }
    const p = copie(x);
    ['case', 'id', 'texte_case', 'arbre', 'page_arbre', 'page_pdf', 'raison', 'reponses'].forEach(k => { delete p[k]; });   // relecture du lot 1 : hors du paquet
    const rs = cs.sorties.map(s => s.r);
    const reps = [p.oui, p.non].concat((Array.isArray(p.cas) ? p.cas : []).map(k => k && k.r)).filter(r => r !== undefined && r !== null);
    if (!reps.length) { J.erreurs.push(`Pré-remplissage ${id} : aucune réponse (oui, non ou cas).`); return; }
    const hors = reps.filter(r => rs.indexOf(r) < 0);
    if (hors.length) { J.erreurs.push(`Pré-remplissage ${id} : réponse « ${hors.join(' / ')} » absente des sorties (${rs.join(' / ')}).`); return; }
    out[id] = p;
  });
  J.infos.push(`Pré-remplissage : ${Object.keys(out).length} cases (lot 1) ; ${jamais.length} cases que le robot ne remplit jamais (${jamais.join(', ')}) : non servies.`);
  return out;
}

/* ---------------------------------------------------------------- règles en attente (QK) ---------------------------------------------------------------- */
function construireReglagesQK(statuts, cartes, J, corrections) {
  const out = [];
  const qs = ((statuts && statuts.questions) || []).filter(q => q.type === 'QK' || /^QK-/.test(q.id));
  if (!qs.length) J.erreurs.push('statuts_v6_maj.json absent ou sans questions QK : réglages QK-01 à QK-10 manquants.');
  qs.forEach(q => {
    const n = Number(String(q.id).replace(/\D/g, ''));
    const opts = (q.options || []).filter(o => o && typeof o === 'object');
    const lettres = {}; opts.forEach(o => { lettres[o.code] = (lettres[o.code] || 0) + 1; });
    const options = opts.map(o => {
      const x = {code: String(o.valeur), libelle: o.texte || String(o.valeur), recommande: !!o.recommande, en_vigueur: !!o.en_vigueur, effets: []};
      if (o.code && lettres[o.code] === 1) x.lettre = String(o.code).replace(/[()]/g, '');
      if (o.note) x.note = o.note;
      return x;
    });
    let enV = (opts.filter(o => o.en_vigueur)[0] || {}).valeur;
    if (enV === undefined) enV = q.reglage_valeur;
    if (enV !== undefined && enV !== null && !options.some(o => o.code === String(enV))) options.push({code: String(enV), libelle: q.regle_en_vigueur || String(enV), recommande: false, en_vigueur: true, effets: []});
    const r = {id: q.id, cle: C.CLE_QK(n), titre: q.texte || q.id, en_vigueur: String(enV === undefined || enV === null ? '' : enV),
      texte_en_vigueur: q.regle_en_vigueur || '', proposition: q.proposition || '', cartes: q.cartes_touchees || [], effets_texte: q.effet_dose_ou_delai || '', options};
    if (q.reglages_lies) r.lies = q.reglages_lies.map(x => ({cle: x.cle, valeur: x.valeur, question: x.question, options: (x.options || []).map(o => ({code: String(o.valeur), libelle: o.texte, en_vigueur: !!o.en_vigueur}))}));
    out.push(r);
  });
  effetsQK02(out, cartes, J);
  decisionsQK(out, cartes, corrections || [], J);
  completerEffets(out, cartes, J);
  /* ce que fait chaque option dans l'appli : en_vigueur | calcule (doses ou délais changés par preparer) | a_venir (choix noté,
     l'appli garde la règle en vigueur jusqu'à la v7 : l'effet n'est pas écrit sans ambiguïté dans la v6) */
  out.forEach(q => {
    const base = (q.options.filter(o => o.code === q.en_vigueur)[0] || {effets: []}).effets;
    const sig = e => JSON.stringify((e || []).map(x => [x.cible, x.id, x.champs]).sort());
    q.options.forEach(o => { o.effet = o.code === q.en_vigueur ? 'en_vigueur' : (o.effets.length && sig(o.effets) !== sig(base) ? 'calcule' : 'a_venir'); });
  });
  return out;
}
/* QK-02 (Ketink : 5 mL au plus par point ?) : seul effet chiffré écrit sans ambiguïté dans la v6 (p. 20, bandeau des cartes) :
   option « 5 mL par point » → 5 mL au plus par point sur toutes les lignes du Ketink ; délais de la notice 0 h / 4 j seulement là
   où la v6 l'écrit (mamelle et pieds : cartes citées par la question) ; fièvre de lait, fièvre, vêlage, métrite restent hors notice. */
function effetsQK02(regs, cartes, J) {
  const q = regs.filter(r => r.id === 'QK-02')[0];
  if (!q) return;
  const opt = q.options.filter(o => /5\s*ml/i.test(o.code + ' ' + o.libelle) && !o.en_vigueur)[0];
  const m = /\((\d+)\s*h\s*\/\s*(\d+)\s*j seulement si 5 mL au plus par point\)/i.exec(q.texte_en_vigueur || '');
  const notice = /pour la mamelle et l'appareil locomoteur \(([^)]*)\)/i.exec(q.effets_texte || '');
  if (!opt || !m) { J.avertissements.push('QK-02 : effets non structurés (texte attendu absent).'); return; }
  const cartesNotice = notice ? (notice[1].match(/[A-Z]{1,2}-\d+[A-Z]?/g) || []) : [];
  Object.keys(cartes).forEach(code => cartes[code].lignes.forEach(l => {
    if (l.produit !== 'P-051' || l.a_completer) return;
    const champs = {max_par_point_ml: 5};
    if (cartesNotice.indexOf(code) >= 0) {
      const lait = Number(m[1]), viande = Number(m[2]) * 24;
      champs.delai = copie(l.delai);
      champs.delai.lait = {h: lait, type: 'notice', notice_h: lait, minimum_h: lait, ordonnance_h: null, texte: `${m[1]} h (notice, 5 mL au plus par point : QK-02)`, cite: ''};
      champs.delai.viande = {h: viande, type: 'notice', notice_h: viande, minimum_h: viande, ordonnance_h: null, texte: `${m[2]} j (notice, 5 mL au plus par point : QK-02)`, cite: ''};
    }
    opt.effets.push({cible: 'ligne', id: l.id, champs});
  }));
  J.infos.push(`QK-02 : ${opt.effets.length} lignes du Ketink touchées par l'option « ${opt.code} » (délais de la notice sur ${cartesNotice.join(', ')}).`);
}
/* Réponses de Kevin aux QK (fichiers de corrections, tableau reglages_qk : {id, en_vigueur, option?: {libelle}, texte_en_vigueur,
   decision_kevin, source, lies?}) : l'option choisie devient la règle EN VIGUEUR (une option nouvelle est ajoutée quand Kevin a
   écrit une règle qui n'était pas proposée). Si l'option choisie change des chiffres (effets calculés, ex. QK-02), ses effets sont
   écrits dans les lignes elles-mêmes et l'ancienne règle garde les valeurs d'avant dans ses propres effets : le réglage
   sante.v6.qkNN peut toujours revenir en arrière. La règle porte `decide` (date, source, phrase de Kevin). */
function decisionsQK(regs, cartes, corrections, J) {
  const ix = {};
  Object.keys(cartes).forEach(code => cartes[code].lignes.forEach(l => { ix['ligne|' + l.id] = l; }));
  Object.keys(cartes).forEach(code => { ix['carte|' + code] = cartes[code]; });
  corrections.forEach(f => (f.reglages_qk || []).forEach(x => {
    const q = regs.filter(r => r.id === x.id)[0];
    if (!q) { J.erreurs.push(`Décision ${x.id} : règle en attente inconnue.`); return; }
    if (!estDecisionKevin(x) || !x.decision_kevin) { J.erreurs.push(`Décision ${x.id} : sans décision écrite de Kevin : non appliquée.`); return; }
    const code = String(x.en_vigueur === undefined || x.en_vigueur === null ? '' : x.en_vigueur);
    let opt = q.options.filter(o => o.code === code)[0];
    if (!opt) {
      if (!x.option || !x.option.libelle) { J.erreurs.push(`Décision ${x.id} : option « ${code} » inconnue et sans libellé.`); return; }
      opt = {code, libelle: x.option.libelle, recommande: false, en_vigueur: false, effets: []};
      q.options.push(opt);
    }
    const ancien = q.options.filter(o => o.code === q.en_vigueur)[0];
    if (ancien && ancien !== opt) opt.effets.forEach(e => {
      const obj = ix[e.cible + '|' + e.id];
      if (!obj) { J.erreurs.push(`Décision ${x.id} : cible ${e.cible} ${e.id} absente.`); return; }
      let ea = ancien.effets.filter(y => y.cible === e.cible && y.id === e.id)[0];
      if (!ea) ancien.effets.push(ea = {cible: e.cible, id: e.id, champs: {}});
      Object.keys(e.champs).forEach(k => { if (!(k in ea.champs)) ea.champs[k] = copie(obj[k]); obj[k] = copie(e.champs[k]); });
    });
    q.options.forEach(o => { o.en_vigueur = o === opt; });
    const avant = q.en_vigueur;
    q.en_vigueur = opt.code;
    q.texte_en_vigueur = x.texte_en_vigueur || opt.libelle;
    q.decide = {le: x.le || '2026-12-20', source: x.source, texte: x.decision_kevin};
    (x.lies || []).forEach(li => {
      const y = (q.lies || []).filter(z => z.cle === li.cle)[0];
      if (!y) { J.erreurs.push(`Décision ${x.id} : réglage lié ${li.cle} inconnu.`); return; }
      Object.keys(li).forEach(k => { y[k] = copie(li[k]); });
    });
    J.corrections.push({id: x.id, source: x.source, quoi: `règle en vigueur : « ${avant} » → « ${opt.code} »${opt.effets.length ? ` (${opt.effets.length} ligne(s) changée(s))` : ''} — « ${x.decision_kevin} »`});
  }));
}
/* chaque option fixe TOUS les champs touchés par une option de la même question (valeur d'origine sinon) :
   le résultat de preparer ne dépend que du réglage, même sur un paquet déjà préparé */
function completerEffets(regs, cartes, J) {
  const ix = {};
  Object.keys(cartes).forEach(code => cartes[code].lignes.forEach(l => { ix['ligne|' + l.id] = l; }));
  Object.keys(cartes).forEach(code => { ix['carte|' + code] = cartes[code]; });
  regs.forEach(q => {
    const touches = {};
    q.options.forEach(o => o.effets.forEach(e => Object.keys(e.champs).forEach(k => { (touches[e.cible + '|' + e.id] = touches[e.cible + '|' + e.id] || {})[k] = 1; })));
    q.options.forEach(o => {
      const par = {};
      o.effets.forEach(e => { par[e.cible + '|' + e.id] = e; });
      Object.keys(touches).forEach(cle => {
        const obj = ix[cle]; if (!obj) { J.erreurs.push(`${q.id} : cible ${cle} absente.`); return; }
        const e = par[cle] || (par[cle] = {cible: cle.split('|')[0], id: cle.split('|')[1], champs: {}});
        Object.keys(touches[cle]).forEach(k => { if (!(k in e.champs)) e.champs[k] = copie(obj[k]); });
      });
      o.effets = Object.keys(par).map(k => par[k]);
    });
  });
}

/* ---------------------------------------------------------------- bloc direction ---------------------------------------------------------------- */
function construireDirection(statuts, annexe, decl, cartes, produits, J, reglages) {
  const d = {a_completer: [], annexe_e: [], questions: [], ordonnances: [], relecture: []};
  /* questions déjà tranchées par Kevin : QK décidées (règle `decide`), seuils des fiches T choisis (seuil_kevin, repondu) */
  const decidees = new Set((reglages || []).filter(q => q.decide).map(q => q.id));
  const seuilKevin = new Set();
  ((decl && decl.fiches) || []).forEach(f => (f.declencheurs || []).forEach(x => { if (x.seuil_kevin) seuilKevin.add(x.id); }));
  const nomsProduits = Object.keys(produits).map(id => [id, O.norm(produits[id].nom)]);
  const produitParNom = nom => { const n = O.norm(nom); const x = nomsProduits.filter(p => p[1].indexOf(n) === 0 || n.indexOf(p[1].split(' ')[0]) === 0)[0]; return x ? x[0] : ''; };
  ((statuts && statuts.a_completer) || []).forEach(x => String(x.carte).split(/\s*,\s*/).forEach(code => {
    if (!cartes[code]) { J.erreurs.push(`À compléter : carte ${code} inconnue.`); return; }
    /* une réponse de Kevin a pu compléter la carte depuis les statuts (ex. V-01, PI-04, QY gardées actives) : elle n'est plus « à compléter »
       quand aucune de ses lignes ne l'est ; la photo de l'ordonnance reste demandée dans « ordonnances » */
    if (cartes[code].statut !== 'a_completer' && cartes[code].lignes.length && !cartes[code].lignes.some(l => l.a_completer)) {
      J.infos.push(`À compléter : ${code} retirée de la liste (plus aucune ligne à compléter après les réponses de Kevin).`); return;
    }
    d.a_completer.push({carte: code, nom: cartes[code].nom, condition: x.condition || '', manque: x.quoi || '', question: (String(x.quoi || '').match(/Q[KY]-\d+/g) || []).join(' ; '),
      consigne_appel: x.consigne_appel || FORMULE, page_pdf: O.num(x.page_pdf) || cartes[code].page_pdf});
  }));
  ((statuts && statuts.ordonnances_a_photographier) || []).forEach((x, i) => {
    const cs = String(x.carte || '').split(/\s*,\s*/).filter(Boolean);
    d.ordonnances.push({id: 'O-' + String(i + 1).padStart(2, '0'), carte: cs[0] || '', cartes: cs, produit: x.produit || '', produit_id: produitParNom(x.produit || ''), texte: x.pourquoi || ''});
  });
  if (!statuts) J.erreurs.push('statuts_v6_maj.json absent : bloc direction incomplet.');
  if (annexe) {
    (annexe.saisies || []).forEach(x => {
      const y = copie(x); delete y.visible_par; d.annexe_e.push(y);
    });
    J.infos.push(`Annexe E : ${d.annexe_e.length} lignes (E.1 seulement ; E.2 = prix, exclue) dans le bloc direction.`);
  } else J.erreurs.push('annexe_E.json absent : saisies Horizon à corriger manquantes.');
  ((statuts && statuts.questions) || []).forEach(q => {
    if (decidees.has(q.id)) { J.infos.push(`Question ${q.id} retirée des questions ouvertes : tranchée par Kevin (règle en vigueur du paquet).`); return; }
    d.questions.push({id: q.id, type: q.type, etat: q.etat || '', question: q.texte || '', proposition: q.proposition || '', regle_en_vigueur: q.regle_en_vigueur || '',
      en_attendant: q.regle_en_vigueur || '', cartes: q.cartes_touchees || [], pages_pdf: q.pages_pdf || [], etat_detail: q.etat_detail || ''});
  });
  if (decl) {
    (decl.questions_communes || []).forEach(q => {
      if ((q.fiches || []).length && q.fiches.every(id => seuilKevin.has(id))) { J.infos.push(`Question commune ${q.id} retirée : Kevin a choisi un seuil pour chacun de ses déclencheurs.`); return; }
      d.questions.push({id: q.id, type: 'QG', question: q.question, quoi: q.quoi || '', declencheurs: q.fiches || [],
        options: (q.options || []).map((o, i) => ({code: String(i + 1), libelle: o.valeur, d_ou: o.d_ou || '', orange: null, rouge: null}))});
    });
    (decl.fiches || []).forEach(f => (f.seuils_manquants || []).forEach(s => {
      if (s.repondu) { J.infos.push(`Seuil ${s.reglage_cle || f.id} : retiré des questions (${s.repondu}).`); return; }
      const m = /^sante\.t\.(.+)\.(D\d+)$/.exec(String(s.reglage_cle || ''));
      const did = m ? m[1].replace(/_/g, '.') + '/' + m[2] : '';
      d.questions.push({id: 'SEUIL-' + (did || f.id), type: 'seuil_T', fiche: f.id, declencheur: did, quoi: s.quoi || '', question: s.question || '', page_pdf: s.page_pdf || f.page_pdf || null,
        question_commune: s.question_commune || '', options: (s.options || []).map((o, i) => ({code: String(i + 1), libelle: o.valeur, d_ou: o.d_ou || '', orange: null, rouge: null}))});
    }));
    (decl.indicateurs_sans_fiche || []).forEach((x, i) => d.questions.push({id: 'IND-' + (i + 1), type: 'indicateur_sans_fiche', question: x.question, quoi: x.indicateur,
      options: (x.options || []).map((o, k) => ({code: String(k + 1), libelle: o.valeur, d_ou: o.d_ou || ''}))}));
  }
  Object.keys(cartes).forEach(code => {
    const c = cartes[code], fiche = c.lignes.filter(l => l.source_dose === 'fiche produit').map(l => l.id), kev = c.lignes.filter(l => l.source).map(l => l.id);
    const x = {carte: code, nom: c.nom, lignes: c.lignes.length, lignes_a_completer: c.lignes.filter(l => l.a_completer).length,
      lignes_non_verifiees: c.lignes.filter(l => !l.a_completer && l.verifie_pdf !== true).length, page_pdf: c.page_pdf, relu: false};
    if (fiche.length) x.dose_fiche_produit = fiche;
    if (kev.length) x.decision_kevin = kev;
    if (fiche.length || kev.length) x.en_premier = [kev.length ? 'changée par une décision de Kevin du 20/12' : '', fiche.length ? 'dose prise sur la fiche du produit, pas sur la carte' : ''].filter(Boolean).join(' ; ');
    d.relecture.push(x);
  });
  /* en tête : les cartes changées par une décision de Kevin ou dont une dose vient de la fiche du produit, puis l'ordre des cartes */
  d.relecture.sort((a, b) => (b.en_premier ? 1 : 0) - (a.en_premier ? 1 : 0));
  return d;
}

/* ---------------------------------------------------------------- construction ---------------------------------------------------------------- */
function construire(opts) {
  const J = nouveauJournal();
  const src = opts.sources, don = opts.donnees;
  const encSrc = siExiste(src, 'encyclopedie_v6_logiciel.json', J, 'source v6');
  let enc = siExiste(don, 'encyclopedie_v6_appli.json', J, 'v6 + déclaration du 20/12');
  if (!enc) { J.erreurs.push('encyclopedie_v6_appli.json absent : la déclaration du 20/12 n\'est pas appliquée (source v6 brute utilisée).'); enc = encSrc; }
  if (!enc) throw new Error('Aucune encyclopédie v6 lisible (sources/encyclopedie_v6_logiciel.json).');
  const statuts = siExiste(don, 'statuts_v6_maj.json', J, 'statuts du 20/12');
  const table = siExiste(don, 'table_doses.json', J, 'table des doses');
  const decl = siExiste(don, 'declencheurs_T.json', J, 'déclencheurs T');
  const pharma = siExiste(don, 'pharmacie_48.json', J, 'pharmacie');
  const annexe = siExiste(don, 'annexe_E.json', J, 'annexe E');
  const ecC = siExiste(don, 'ecarts_pdf_json_cartes.json', J, 'écarts cartes');
  const ecA = siExiste(don, 'ecarts_pdf_json_arbres.json', J, 'écarts arbres');
  const prer = siExiste(don, 'preremplissage.json', J, 'pré-remplissage (lot 1)');
  const regS = siExiste(don, 'regles_S.json', J, 'règles S (lot 3)');
  const cls = siExiste(don, 'classes_produits.json', J, 'classes (lot 3)');
  let cas = siExiste(don, 'cas_attendus.json', J, 'cas attendus');
  /* l'oracle garde le PDF ; les valeurs décidées par Kevin viennent de la surcouche cas_decisions_kevin_*.json (outils/sante6_oracle.js) */
  if (cas) { try { const SUR = require('./sante6_oracle.js').charger(path.dirname(don)); cas = SUR.oracle; SUR.erreurs.forEach(e => J.erreurs.push('Surcouche des cas : ' + e)); if (SUR.changements.length) J.infos.push(`Cas attendus : ${SUR.changements.length} valeur(s) changée(s) par une décision de Kevin (surcouche).`); } catch (e) { J.avertissements.push('Surcouche des cas illisible : ' + e.message); } }
  if (!ecA) J.avertissements.push('ecarts_pdf_json_arbres.json absent : écarts des arbres non appliqués.');
  if (!ecC) J.avertissements.push('ecarts_pdf_json_cartes.json absent : écarts des cartes non appliqués.');
  const pdf = lirePdf(src, J);

  const cartesCodes = new Set((enc.protocoles || []).map(p => p.code));
  const produits = construireProduits(enc, pharma, cls, J);
  const arbres = construireArbres(enc, ecA, cartesCodes, J);
  const corrections = lireCorrections(don, J);
  const cartes = construireCartes(enc, table, statuts, ecC, produits, pdf, J, corrections);
  appliquerCorrections(cartes, corrections, pdf, J, arbres);
  const decisionsQui = lireDecisionsQui(don, J);
  appliquerQuiKevin(cartes, decisionsQui, J);
  const regles = construireRegles(enc, regS, ecC, J);
  const declencheurs = construireDeclencheurs(decl, arbres, J);
  const preremplissage = construirePreremplissage(prer, arbres, J);
  const reglages = construireReglagesQK(statuts, cartes, J, corrections);
  const direction = construireDirection(statuts, annexe, decl, cartes, produits, J, reglages);
  /* QK-08 : la question parle de prix (mot seul) : texte de l'appli sans ce mot (statuts_v6_maj : « À fournir : noms exacts et photos d'ordonnances ») */
  const paquet = {format: C.FORMAT_PAQUET, version: '', source: {encyclopedie: enc.version || 'v6', date: enc.date || '', declaration: (statuts && statuts.date) || '',
    construit_le: new Date().toISOString(), entrees: {}},
  formule_appel: enc.formule_appel || FORMULE, appel_direct: enc.exceptions_appel_direct || [],
  arbres, cartes, produits, regles, declencheurs, preremplissage, reglages, direction};
  if (paquet.formule_appel !== FORMULE) J.erreurs.push(`Formule d'appel différente de la mission : « ${paquet.formule_appel} ».`);
  nettoyerPrix(paquet, '', J);
  Object.keys(J.entrees).forEach(k => { if (!J.entrees[k].absent) paquet.source.entrees[k] = J.entrees[k].empreinte; });
  const corps = JSON.stringify(Object.assign({}, paquet, {source: Object.assign({}, paquet.source, {construit_le: ''})}));
  paquet.version = opts.version || ('v6.0-' + (statuts && statuts.date || new Date().toISOString().slice(0, 10)) + '-' + empreinte(corps).slice(0, 8));
  return {paquet, J, cas, pdf, statuts, regle_iv: decisionsQui.some(d => d.regle_iv && d.regle_iv.voie)};
}

/* ---------------------------------------------------------------- contrôles ---------------------------------------------------------------- */
function controler(paquet, J, opts) {
  opts = opts || {};
  const E = J.erreurs, A = J.avertissements, comptes = {};
  const v2 = paquet.format === C.FORMAT_PAQUET_2;
  if (!v2 && paquet.format !== C.FORMAT_PAQUET) E.push(`format « ${paquet.format} » ≠ ${C.FORMAT_PAQUET}.`);
  const statutsProduit = v2 ? ['garde', 'retire', 'a_finir'] : ['garde', 'retire'];
  if (!paquet.version) E.push('version vide.');
  if (paquet.formule_appel !== FORMULE) E.push('formule d\'appel inexacte.');
  const toutes = {}, arbreDe = {};
  const ids = Object.keys(paquet.arbres || {});
  ids.forEach(a => Object.keys(paquet.arbres[a].cases).forEach(id => { toutes[id] = paquet.arbres[a].cases[id]; arbreDe[id] = a; }));
  comptes.arbres_A = ids.filter(a => paquet.arbres[a].type === 'A').length;
  comptes.fiches_T = ids.filter(a => paquet.arbres[a].type === 'T').length;
  comptes.cases = Object.keys(toutes).length;
  comptes.cases_ajoutees = Object.keys(toutes).filter(id => toutes[id].ajoutee).length;
  comptes.cartes = Object.keys(paquet.cartes || {}).length;
  const prods = paquet.produits || {};
  comptes.produits = Object.keys(prods).length;
  comptes.gardes = Object.keys(prods).filter(k => prods[k].statut === 'garde').length;
  comptes.retires = Object.keys(prods).filter(k => prods[k].statut === 'retire').length;
  if (v2) comptes.a_finir = Object.keys(prods).filter(k => prods[k].statut === 'a_finir').length;
  comptes.regles = (paquet.regles || []).filter(r => /^S-\d{2}$/.test(r.id)).length;
  comptes.regles_cartes = (paquet.regles || []).length - comptes.regles;
  comptes.declencheurs = (paquet.declencheurs || []).length;
  comptes.preremplissage = Object.keys(paquet.preremplissage || {}).length;
  comptes.reglages_qk = (paquet.reglages || []).length;
  if (opts.reel && v2) {
    /* format 2 : comptes attendus calculés par outils/sante7_paquet.js depuis la base, la v7 et les retouches */
    Object.keys(opts.attendu || {}).forEach(k => { if (comptes[k] !== opts.attendu[k]) E.push(`compte ${k} = ${comptes[k]} (attendu ${opts.attendu[k]}).`); });
  } else if (opts.reel) {
    const attendu = {arbres_A: 56, fiches_T: 24, cartes: 50, produits: 101, gardes: 48, retires: 53, regles: 12, reglages_qk: 10};
    Object.keys(attendu).forEach(k => { if (comptes[k] !== attendu[k]) E.push(`compte ${k} = ${comptes[k]} (attendu ${attendu[k]}).`); });
    if (comptes.cases - comptes.cases_ajoutees !== 863) E.push(`cases du PDF = ${comptes.cases - comptes.cases_ajoutees} (attendu 863).`);
  }
  /* intégrité des arbres */
  const existe = v => !!(toutes[v] || paquet.arbres[v]);
  ids.forEach(a => {
    const ar = paquet.arbres[a];
    if (!ar.cases[ar.depart]) E.push(`${a} : départ ${ar.depart} absent.`);
    Object.keys(ar.cases).forEach(id => {
      const cs = ar.cases[id];
      if (C.TYPES_CASE.indexOf(cs.t) < 0) E.push(`${id} : type « ${cs.t} » inconnu.`);
      (cs.sorties || []).forEach(s => { if (!existe(s.vers)) E.push(`${id} : sortie vers ${s.vers} inexistante.`); });
      (cs.arbres || []).forEach(x => { if (!paquet.arbres[x]) E.push(`${id} : renvoi vers l'arbre ${x} inexistant.`); });
      (cs.cases_cibles || []).forEach(x => { if (!toutes[x]) E.push(`${id} : renvoi vers la case ${x} inexistante.`); });
      (cs.cartes || []).forEach(x => { if (!paquet.cartes[x]) E.push(`${id} : carte ${x} inexistante.`); });
      if (cs.t === 'protocole' && !(cs.cartes || []).length) E.push(`${id} : case protocole sans carte.`);
      if (sansSortie(cs) && ['fin', 'urgence', 'protocole'].indexOf(cs.t) < 0) E.push(`${id} : impasse (${cs.t} sans suite).`);
      (cs.mesures || []).forEach(m => { if (!C.MESURES[m]) E.push(`${id} : mesure ${m} inconnue.`); });
      if (cs.appel && [C.APPEL.FORMULE, C.APPEL.DIRECT].indexOf(cs.appel) < 0) E.push(`${id} : appel « ${cs.appel} » inconnu.`);
    });
    const vus = atteignables(ar);
    Object.keys(ar.cases).forEach(id => { if (!vus.has(id)) E.push(`${id} : case inatteignable depuis ${ar.depart}.`); });
  });
  if (!paquet.arbres[C.ARBRE_ENTREE]) E.push(`arbre d'entrée ${C.ARBRE_ENTREE} absent.`);
  /* cartes et lignes */
  let nl = 0, nac = 0, nnv = 0, nver = 0;
  const vusL = {};
  Object.keys(paquet.cartes || {}).forEach(code => {
    const c = paquet.cartes[code];
    if (C.STATUTS_CARTE.indexOf(c.statut) < 0) E.push(`${code} : statut « ${c.statut} » inconnu.`);
    if (C.STATUTS_ORDONNANCE.indexOf((c.ordonnance || {}).statut) < 0) E.push(`${code} : ordonnance « ${(c.ordonnance || {}).statut} » inconnue.`);
    (c.qui || []).forEach(q => { if (Object.values(C.QUI).indexOf(q) < 0) E.push(`${code} : qui « ${q} » inconnu.`); });
    (c.lignes || []).forEach(l => {
      nl++;
      if (vusL[l.id]) E.push(`ligne ${l.id} en double.`); vusL[l.id] = 1;
      if (l.produit && !prods[l.produit]) E.push(`${l.id} : produit ${l.produit} inexistant.`);
      if (C.MODES_DOSE.indexOf(l.mode) < 0) E.push(`${l.id} : mode « ${l.mode} » inconnu.`);
      if (l.voie !== null && !(l.voie in C.VOIES)) E.push(`${l.id} : voie « ${l.voie} » inconnue.`);
      if (['vache', 'genisse', 'veau', 'tous'].indexOf(l.categorie) < 0) E.push(`${l.id} : catégorie « ${l.categorie} » inconnue.`);
      (l.qui || []).forEach(q => { if (Object.values(C.QUI).indexOf(q) < 0) E.push(`${l.id} : qui « ${q} » inconnu.`); });
      ['lait', 'viande'].forEach(k => { const d = l.delai && l.delai[k]; if (!d || C.TYPES_DELAI.indexOf(d.type) < 0) E.push(`${l.id} : délai ${k} invalide.`); else if (['notice', 'hors_notice', 'ordonnance'].indexOf(d.type) >= 0 && !(d.h >= 0)) E.push(`${l.id} : délai ${k} sans heures.`); });
      const chiffres = ['ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml'].filter(k => l[k] !== null && l[k] !== undefined);
      if (l.a_completer) { nac++; if (chiffres.length || l.exemple) E.push(`${l.id} : ligne à compléter avec un chiffre (${chiffres.join(', ')}).`); }
      else if (l.verifie_pdf !== true) nnv++;
      else nver++;
      if (chiffres.length && !String(l.texte_source || '').trim()) E.push(`${l.id} : dose sans texte_source.`);
      if (l.mode === 'par_poids' && !(l.ml_par_kg > 0) && !l.a_completer) E.push(`${l.id} : par_poids sans mL/kg.`);
      chiffres.forEach(k => { if (!(Number(l[k]) >= 0) || !isFinite(Number(l[k]))) E.push(`${l.id} : ${k} invalide.`); });
      (l.condition && l.condition.si || []).forEach(f => { if (C.OPS.indexOf(f.op) < 0) E.push(`${l.id} : opérateur « ${f.op} » inconnu.`); });
    });
    if (c.statut === 'a_completer' && (c.lignes || []).some(l => !l.a_completer)) E.push(`${code} : carte à compléter avec une ligne donnable.`);
    /* décision de Kevin du 20/12 : jamais d'injection en veine par un salarié */
    (c.lignes || []).forEach(l => {
      if (!opts.regle_iv || (l.qui || []).indexOf(C.QUI.SALARIE_FORME) < 0) return;
      const voies = l.voies_salarie || l.voies || [l.voie];
      if (voies.indexOf('IV') >= 0) E.push(`${l.id} : injection en veine ouverte au salarié.`);
    });
    /* mission : M-07 à M-11, PI-06, VE-08 sans dose ; D-02 chez la vache gestante (120 j et plus) sans dose */
    if (opts.reel && CARTES_SANS_DOSE.indexOf(code) >= 0 && (c.lignes || []).some(l => !l.a_completer)) E.push(`${code} : carte sans dose (mission) avec une ligne donnable.`);
    /* … sauf décision écrite de Kevin (20/12, 15 h 39 : « voir notice ») : la ligne porte alors source et decision_kevin */
    if (opts.reel && code === 'D-02') (c.lignes || []).filter(l => (l.condition.si || []).some(f => f.fait === 'animal.gestation_j' && f.op === '>=')).forEach(l => { if (!l.a_completer && !(/d[ée]cision de Kevin/.test(l.source || '') && l.decision_kevin)) E.push(`${l.id} : D-02 vache gestante avec une dose (la mission la range sans dose).`); });
    /* dose fixe décidée par Kevin : poids sous lequel la dose fixe dépasse la notice ; texte de dose sans chiffre */
    (c.lignes || []).forEach(l => {
      if (l.poids_notice_min_kg !== undefined && !(l.mode === 'fixe' && l.dose_fixe > 0 && l.poids_notice_min_kg > 0)) E.push(`${l.id} : poids_notice_min_kg sur une ligne qui n'a pas de dose fixe.`);
      if (l.dose_texte !== undefined && (l.mode !== 'texte' || /\d/.test(String(l.dose_texte)))) E.push(`${l.id} : dose_texte seulement en mode texte et sans chiffre.`);
    });
  });
  comptes.lignes = nl; comptes.lignes_a_completer = nac; comptes.lignes_non_verifiees = nnv; comptes.lignes_verifiees = nver;
  /* catégories : chaque animal qui arrive sur une carte par un arbre (champ « pour » de l'arbre) doit y trouver une ligne
     (catégorie de la ligne ou « tous ») ; sinon la carte sortirait vide pour lui (revue du chef § 1 n° 10) */
  const catsDe = t => { const n = O.norm(String(t || '').replace(/\([^)]*\)/g, ' ')), c = new Set();
    if (/vache|primipare|tarie|tarir|lactation|troupeau|fraiche/.test(n)) c.add('vache'); if (/genisse/.test(n)) c.add('genisse'); if (/veau/.test(n)) c.add('veau'); return c; };
  const arrivent = {};
  ids.forEach(a => Object.keys(paquet.arbres[a].cases).forEach(id => (paquet.arbres[a].cases[id].cartes || []).forEach(code => {
    catsDe(paquet.arbres[a].pour).forEach(k => { ((arrivent[code] = arrivent[code] || {})[k] = arrivent[code][k] || []).push(a); });
  })));
  J.categories = [];
  Object.keys(arrivent).forEach(code => {
    const c = paquet.cartes[code]; if (!c || !(c.lignes || []).length) return;
    const ont = new Set(c.lignes.map(l => l.categorie));
    Object.keys(arrivent[code]).forEach(k => { if (!ont.has(k) && !ont.has('tous')) J.categories.push({carte: code, categorie: k, arbres: Array.from(new Set(arrivent[code][k]))}); });
  });
  comptes.cartes_categorie_manquante = J.categories.length;
  J.categories.forEach(x => A.push(`${x.carte} : un animal « ${x.categorie} » peut arriver (arbre ${x.arbres.join(', ')}) mais la carte n'a pas de ligne pour lui : l'écran donnera la consigne d'appel (à faire trancher par Kevin).`));
  comptes.cartes_a_completer = Object.keys(paquet.cartes || {}).filter(k => paquet.cartes[k].statut === 'a_completer').length;
  /* produits */
  Object.keys(prods).forEach(id => {
    const p = prods[id];
    if (statutsProduit.indexOf(p.statut) < 0) E.push(`${id} : statut « ${p.statut} ».`);
    (p.classes || []).forEach(k => { if (C.CLASSES.indexOf(k) < 0) E.push(`${id} : classe « ${k} » inconnue.`); });
    if (p.remplace_par && !prods[p.remplace_par]) E.push(`${id} : remplace_par ${p.remplace_par} inexistant.`);
    if (p.remplace_par && prods[p.remplace_par] && prods[p.remplace_par].statut === 'retire' && !p.remplace_a_confirmer) E.push(`${id} : remplaçant retiré non signalé.`);
    if (p.statut === 'garde' && C.STATUTS_ORDONNANCE.indexOf((p.ordonnance || {}).statut) < 0) E.push(`${id} : ordonnance « ${(p.ordonnance || {}).statut} ».`);
    if ('fournisseur' in p || Object.keys(p).some(k => /^conso/.test(k))) E.push(`${id} : champ fournisseur ou consommation présent.`);
  });
  if (v2) controlerBesoins(paquet, E, comptes);
  /* règles */
  const rids = (paquet.regles || []).map(r => r.id);
  for (let i = 1; i <= 12; i++) { const id = 'S-' + String(i).padStart(2, '0'); if (rids.indexOf(id) < 0 && opts.reel) E.push(`règle ${id} absente.`); }
  (paquet.regles || []).forEach(r => {
    if (C.TYPES_REGLE.indexOf(r.type) < 0) E.push(`${r.id} : type « ${r.type} » inconnu.`);
    if (C.NIVEAUX_REGLE.indexOf(r.niveau) < 0) E.push(`${r.id} : niveau « ${r.niveau} » inconnu.`);
    if (!String(r.texte || '').trim()) E.push(`${r.id} : texte vide.`);
    const q = r.quand || {};
    (q.produits || []).forEach(p => { if (!prods[p]) E.push(`${r.id} : produit ${p} inexistant.`); });
    (q.classes || []).forEach(k => { if (C.CLASSES.indexOf(k) < 0) E.push(`${r.id} : classe « ${k} » inconnue.`); });
    (q.cartes || []).forEach(k => { if (!paquet.cartes[k]) E.push(`${r.id} : carte ${k} inexistante.`); });
    (r.si || []).concat((r.demander || [])).forEach(f => { if (f.op && C.OPS.indexOf(f.op) < 0) E.push(`${r.id} : opérateur « ${f.op} ».`); });
  });
  /* déclencheurs */
  (paquet.declencheurs || []).forEach(d => {
    if (!paquet.arbres[d.fiche]) E.push(`${d.id} : fiche ${d.fiche} absente.`);
    if (C.ETATS_DECLENCHEUR.indexOf(d.etat) < 0) E.push(`${d.id} : état « ${d.etat} ».`);
    if (d.etat === 'sans_seuil' && (d.orange !== null || d.rouge !== null)) E.push(`${d.id} : seuil chiffré sans seuil écrit.`);
  });
  /* pré-remplissage */
  Object.keys(paquet.preremplissage || {}).forEach(id => { if (!toutes[id]) E.push(`pré-remplissage : case ${id} inexistante.`); });
  /* réglages QK : chaque option préparée garde un paquet cohérent */
  (paquet.reglages || []).forEach(q => {
    if (!/^sante\.v6\.qk\d{2}$/.test(q.cle)) E.push(`${q.id} : clé « ${q.cle} » hors contrat.`);
    if (!(q.options || []).some(o => String(o.code) === String(q.en_vigueur))) E.push(`${q.id} : règle en vigueur « ${q.en_vigueur} » absente des options.`);
    (q.options || []).forEach(o => {
      const r = {}; r[q.cle] = o.code;
      let pr; try { pr = S6.paquet.preparer(paquet, r); } catch (e) { E.push(`${q.id}=${o.code} : preparer plante (${e.message}).`); return; }
      if (pr._prepare.ignores.length) E.push(`${q.id}=${o.code} : ${pr._prepare.ignores.join(' ; ')}.`);
      Object.keys(pr.cartes).forEach(code => pr.cartes[code].lignes.forEach(l => { if (l.produit && !pr.produits[l.produit]) E.push(`${q.id}=${o.code} : ${l.id} produit perdu.`); }));
    });
  });
  /* un paquet préparé deux fois avec des réglages différents puis remis en vigueur = paquet d'origine (sur les champs touchés) */
  if ((paquet.reglages || []).length) {
    const r1 = {}; paquet.reglages.forEach(q => { const o = (q.options || []).filter(x => String(x.code) !== String(q.en_vigueur))[0]; if (o) r1[q.cle] = o.code; });
    const aller = S6.paquet.preparer(paquet, r1), retour = S6.paquet.preparer(aller, {});
    const base = S6.paquet.preparer(paquet, {});
    if (JSON.stringify(retour.cartes) !== JSON.stringify(base.cartes)) E.push('preparer : retour à la règle en vigueur ≠ paquet d\'origine.');
  }
  /* bloc direction */
  const dir = paquet.direction;
  if (!dir) E.push('bloc direction absent.');
  else ['a_completer', 'annexe_e', 'questions', 'ordonnances', 'relecture'].forEach(k => { if (!Array.isArray(dir[k])) E.push(`direction.${k} absent.`); });
  if (dir && opts.reel && !(dir.annexe_e || []).length) E.push('annexe E absente du bloc direction.');
  /* prix et noms */
  const texte = JSON.stringify(paquet);
  const prix = []; JSON.stringify(paquet, (k, v) => { if (typeof v === 'string' && MOTS_PRIX.test(v)) prix.push(v.slice(0, 120)); if (MOTS_PRIX.test(k)) prix.push('clé ' + k); return v; });
  prix.forEach(p => E.push(`mot de prix : « ${p} ».`));
  if (opts.noms === null || opts.noms === undefined) { if (opts.reel) E.push('liste des noms interdits absente : contrôle des noms impossible (refus).'); }
  else chercherNoms(texte, opts.noms).forEach(n => E.push(`nom interdit trouvé dans le paquet : « ${n} ».`));
  /* taille : celle du fichier écrit (forme compacte des cases, S6.paquet.compacter) ; la forme compacte doit redonner le paquet */
  const compact = S6.paquet.compacter(paquet);
  comptes.taille = Buffer.byteLength(JSON.stringify(compact), 'utf8');
  comptes.taille_forme_entiere = Buffer.byteLength(texte, 'utf8');
  const max = v2 ? TAILLE_MAX_V2 : TAILLE_MAX;
  if (comptes.taille > max) E.push(`paquet trop gros : ${comptes.taille} octets (au plus ${max}).`);
  const rond = S6.paquet.completer(copie(compact));
  ['arbres', 'cartes'].forEach(k => { if (canon(rond[k]) !== canon(paquet[k])) E.push(`forme compacte : completer(compacter(paquet)) ≠ paquet (${k}).`); });
  /* version salarié */
  const sal = S6.paquet.filtrer(paquet, 'salarie', {});
  const ts = JSON.stringify(sal);
  comptes.taille_salarie = Buffer.byteLength(ts, 'utf8');
  S6.paquet.completer(sal);
  if (sal.direction) E.push('version salarié : bloc direction présent.');
  if (/"bandeaux"|"decision"|"note_direction"|"en_attente"/.test(ts)) E.push('version salarié : champ réservé à la direction présent.');
  /* annexe E : la saisie Horizon (n° d'animal, date, produit) ne doit jamais être dans la version salarié */
  (paquet.direction && paquet.direction.annexe_e || []).forEach(x => { const t = x.saisi_horizon || x.saisie || ''; if (t.length > 25 && ts.indexOf(JSON.stringify(t).slice(1, -1)) >= 0) E.push(`version salarié : saisie de l'annexe E ${x.id} présente.`); });
  let doseVue = 0;
  Object.keys(sal.cartes).forEach(code => sal.cartes[code].lignes.forEach(l => {
    const chiffres = ['ml_par_kg', 'dose_fixe', 'max_par_point_ml', 'dose_max_ml'].some(k => l[k] !== null && l[k] !== undefined) || !!l.exemple;
    if (chiffres) doseVue++;
    if (chiffres && (l.a_completer || l.verifie_pdf !== true || (l.qui || []).indexOf('salarie_forme') < 0)) E.push(`version salarié : ${l.id} montre une dose (à compléter, non vérifiée ou réservée).`);
  }));
  comptes.lignes_dose_salarie = doseVue;
  /* moteur du lot 1, s'il est livré */
  const fm = path.join(RACINE, 'sante6', 'moteur.js');
  if (fs.existsSync(fm)) {
    try {
      require(fm);
      if (S6.moteur && typeof S6.moteur.verifier === 'function') {
        const err = S6.moteur.verifier(S6.paquet.preparer(paquet, {})) || [];
        comptes.moteur_verifier = err.length;
        err.slice(0, 50).forEach(e => E.push('S6.moteur.verifier : ' + (typeof e === 'string' ? e : JSON.stringify(e))));
      }
    } catch (e) { J.manques.push('sante6/moteur.js présent mais pas encore utilisable : ' + e.message); }
  } else J.manques.push('sante6/moteur.js (lot 1) absent : S6.moteur.verifier non lancé.');
  return comptes;
}
/* format 2 : chaque choix désigne des lignes de sa carte, du même produit et du même besoin ; « appeler » = aucune ligne ;
   chaque « exige » vise un besoin de la carte ; chaque produit existe ; les identifiants ne sont pas en double */
function controlerBesoins(paquet, E, comptes) {
  let nb = 0, nc = 0;
  Object.keys(paquet.cartes || {}).forEach(code => {
    const c = paquet.cartes[code], lignes = {}, besoins = {}, choixVus = {}, citees = {};
    (c.lignes || []).forEach(l => { lignes[l.id] = l; });
    (c.besoins || []).forEach(b => {
      nb++;
      if (!b.id || besoins[b.id]) E.push(`${code} : besoin « ${b.id} » en double ou sans identifiant.`);
      besoins[b.id] = b;
      if (!b.si_rien || ['appeler', 'sans'].indexOf(b.si_rien.type) < 0) E.push(`${code}/${b.id} : « si_rien » absent ou inconnu.`);
    });
    (c.besoins || []).forEach(b => {
      if (b.exige && !besoins[b.exige]) E.push(`${code}/${b.id} : exige « ${b.exige} », besoin absent de la carte.`);
      (b.choix || []).forEach(ch => {
        nc++;
        if (!ch.id || choixVus[ch.id]) E.push(`${code} : choix « ${ch.id} » en double ou sans identifiant.`);
        choixVus[ch.id] = 1;
        if (ch.produit && !(paquet.produits || {})[ch.produit]) E.push(`${ch.id} : produit ${ch.produit} inexistant.`);
        if (ch.usage === 'appeler' && (ch.lignes || []).length) E.push(`${ch.id} : « appeler » avec des lignes de dose.`);
        (ch.lignes || []).forEach(id => {
          const l = lignes[id]; citees[id] = 1;
          if (!l) { E.push(`${ch.id} : ligne ${id} absente de la carte.`); return; }
          if (l.produit !== ch.produit) E.push(`${ch.id} : la ligne ${id} est d'un autre produit (${l.produit} au lieu de ${ch.produit}).`);
          if (l.besoin !== b.id || l.choix_id !== ch.id) E.push(`${ch.id} : la ligne ${id} dit un autre besoin ou un autre choix.`);
        });
      });
    });
    (c.lignes || []).forEach(l => { if ((l.besoin || l.choix_id) && !citees[l.id]) E.push(`${l.id} : ligne rattachée à un besoin mais citée par aucun choix.`); });
  });
  comptes.besoins = nb; comptes.choix = nc;
}
/* les 10 cas de la mission : chemin de cases, carte, produits (signalés, la vérification complète est faite par les tests des lots) */
function controlerCas(paquet, cas, J) {
  const out = [];
  if (!cas) return out;
  const ix = S6.paquet.index(paquet);
  (cas.cas || []).forEach(k => {
    const pb = [], notes = [];
    (k.chemin || []).forEach((e, i) => {
      if (!ix.cases[e.case]) { pb.push(`case ${e.case} absente`); return; }
      const suiv = (k.chemin || [])[i + 1];
      if (!suiv || !ix.cases[suiv.case]) return;
      const cs = ix.cases[e.case], cible = suiv.case;
      const liens = cs.sorties.map(s => s.vers).concat(cs.cases_cibles, cs.arbres.map(a => paquet.arbres[a] && paquet.arbres[a].depart));
      const viaArbre = cs.sorties.map(s => paquet.arbres[s.vers] && paquet.arbres[s.vers].depart);
      const departs = liens.concat(viaArbre).map(v => (paquet.arbres[v] ? paquet.arbres[v].depart : v));
      /* un arbre dont la case de départ a été ajoutée (« /00 ») : la case suivante est une de ses sorties */
      const via00 = departs.filter(Boolean).filter(v => /\/00$/.test(v)).some(v => ix.cases[v].sorties.some(s => s.vers === cible));
      /* « puis T-11a » : retour dans une fiche déjà ouverte plus haut dans le chemin ; le moteur reprend à la case qui suivait */
      const retour = cs.sorties.some(s => paquet.arbres[s.vers] && cible.split('/')[0] === s.vers && (k.chemin || []).slice(0, i).some(x => String(x.case).split('/')[0] === s.vers));
      if (retour) notes.push(`${e.case} → ${cible} : retour dans ${cible.split('/')[0]} (le moteur reprend la fiche là où elle s'était arrêtée)`);
      else if (departs.indexOf(cible) < 0 && !via00) pb.push(`${e.case} → ${cible} : pas de lien`);
    });
    if (k.carte && !paquet.cartes[k.carte]) pb.push(`carte ${k.carte} absente`);
    const c = k.carte && paquet.cartes[k.carte];
    (k.produits || []).forEach(p => {
      if (!c || !p.produit_id) return;
      const ls = c.lignes.filter(l => l.produit === p.produit_id);
      if (!ls.length) {
        /* un test ou un geste cité par le cas mais qui n'est pas une ligne de dose de la carte (ex. Mastigram+ fait à la case A-1.2/02) */
        const nom = O.norm(String((paquet.produits[p.produit_id] || {}).nom || p.nom || '').split(/[ (]/)[0]);
        const cite = nom && O.norm(JSON.stringify(c.texte)).indexOf(nom) >= 0;
        if (!cite && O.num(p.dose_valeur) !== null && /^test/i.test(String(p.unite || ''))) { notes.push(`${p.produit_id} (${p.nom}) : test fait dans l'arbre, pas une ligne de dose de ${k.carte}`); return; }
        pb.push(`${p.produit_id} absent de ${k.carte}`); return;
      }
      if (O.num(p.dose_valeur) !== null) {
        const ok = ls.some(l => (l.mode === 'par_poids' && l.ml_par_kg !== null && Math.abs(Math.min(l.ml_par_kg * (k.animal.poids_kg || 700), l.dose_max_ml || 1e9) - p.dose_valeur) <= 0.05 + 0.01 * p.dose_valeur)
          || (l.mode !== 'par_poids' && l.dose_fixe !== null && Math.abs(l.dose_fixe - p.dose_valeur) < 0.05)
          || (l.mode === 'texte' && nPdf(l.texte_source).indexOf(nPdf(O.fr(p.dose_valeur))) >= 0));
        if (!ok) pb.push(`${p.produit_id} : ${p.dose_valeur} ${p.unite || ''} non retrouvé sur les lignes de ${k.carte}`);
      }
    });
    out.push({id: k.id, titre: k.titre, carte: k.carte, ok: !pb.length, problemes: pb, notes});
    if (pb.length) J.avertissements.push(`Cas ${k.id} (${k.titre}) : ${pb.join(' ; ')}.`);
  });
  return out;
}

/* ---------------------------------------------------------------- déclaration du 20/12 : chaque statut retrouvé dans le paquet ----------------------------------------------------------------
   statuts_v6_maj.json liste, champ par champ, ce que la déclaration de Kevin a changé (avant → après). On vérifie que le paquet
   porte bien l'« après » (aux corrections près : « (retiré) » remis comme dans le PDF, mention de prix retirée). */
const DECLARATION_ORDONNANCES = ['Ampiclox', 'Ketink', 'Trisulmix', 'Dimazon', 'Calcitat Fort', 'Catosal', 'Metacam', 'Tévémyxine', 'Linco-Spectin', 'Shotapen', 'Ubrolexin'];
const QY_ACCEPTEES = ['QY-01', 'QY-02', 'QY-04', 'QY-05', 'QY-06', 'QY-07', 'QY-08', 'QY-10', 'QY-16', 'QY-17'];
const QY_SANS_PROPOSITION = ['QY-03', 'QY-09', 'QY-11', 'QY-12', 'QY-13', 'QY-14', 'QY-15'];
function controlerStatuts(paquet, statuts, J) {
  const R = {verifies: 0, non_portes: 0, ecarts: [], ordonnances: [], qy: []};
  J.statuts = R;
  if (!statuts) return R;
  const sansRetire = t => nPdf(String(t || '').replace(/\s*\(retiré\)/g, ''));
  const egal = (a, b) => sansRetire(a) === sansRetire(b) || sansRetire(a) === sansRetire(sansPrix(b, '', null));
  const ecart = (id, champ, attendu, trouve) => { R.ecarts.push({id, champ, attendu, trouve}); J.erreurs.push(`Déclaration du 20/12 : ${id}.${champ} attendu « ${String(attendu).slice(0, 90)} », paquet « ${String(trouve).slice(0, 90)} ».`); };
  (statuts.protocoles || []).forEach(p => {
    const c = paquet.cartes[p.code]; if (!c) { ecart(p.code, 'carte', 'présente', 'absente'); return; }
    Object.keys(p.champs_changes || {}).forEach(ch => {
      const apres = p.champs_changes[ch].apres;
      if (ch === 'ordonnance') { if (egal(c.ordonnance.texte, apres)) R.verifies++; else ecart(p.code, ch, apres, c.ordonnance.texte); }
      else if (ch === 'statut') { if (egal(c.statut_texte, apres)) R.verifies++; else ecart(p.code, ch, apres, c.statut_texte); }
      else if (ch === 'decision') {                          // hors du paquet servi (revue § 2) : contrôlée à la construction seulement
        const n = J.notes['carte:' + p.code];
        if (!n) R.non_portes++; else if (egal(n.decision, apres)) R.verifies++; else ecart(p.code, ch, apres, n.decision);
      }
      else if (ch === 'en_attente') {
        /* un bandeau remplacé depuis par une décision de Kevin garde son ancien texte (texte_avant) */
        const vus = (c.bandeaux || []).map(b => nPdf(b.texte)).concat((c.bandeaux || []).filter(b => b.texte_avant).map(b => nPdf(b.texte_avant)));
        const manque = bandeauxDe(apres).filter(b => b.texte && vus.indexOf(nPdf(b.texte)) < 0 && !(b.id === 'QK-08'));
        if (!manque.length) R.verifies++; else ecart(p.code, ch, manque.map(b => (b.id ? b.id + ' : ' : '') + b.texte).join(' | '), (c.bandeaux || []).map(b => b.texte).join(' | '));
      } else if (ch === 'produits') {
        const ids = idsProduits(apres), dans = new Set(c.lignes.map(l => l.produit)), txt = JSON.stringify(c.texte);
        const absents = ids.filter(id => !dans.has(id) && txt.indexOf((paquet.produits[id] || {}).nom || id) < 0 && !(paquet.produits[id] && paquet.produits[id].statut === 'retire'));
        if (!absents.length) R.verifies++; else ecart(p.code, ch, apres, 'produits sans ligne ni mention : ' + absents.join(', '));
      } else R.non_portes++;
    });
  });
  (statuts.produits || []).forEach(p => {
    const x = paquet.produits[p.id]; if (!x) { ecart(p.id, 'produit', 'présent', 'absent'); return; }
    Object.keys(p.champs_changes || {}).forEach(ch => {
      const apres = p.champs_changes[ch].apres;
      if (ch === 'ordonnance') { if (egal(x.ordonnance.texte, apres)) R.verifies++; else ecart(p.id, ch, apres, x.ordonnance.texte); }
      else if (ch === 'stock_restant') { if (egal(x.stock_restant_texte, apres)) R.verifies++; else ecart(p.id, ch, apres, x.stock_restant_texte); }
      else R.non_portes++;                                    // protocoles, role, delais_hors_notice : hors du contrat Produit (les lignes de dose portent les délais)
    });
  });
  /* ordonnances déclarées reçues : le produit gardé dit « ordonnance reçue » et n'est pas bloqué par S-02 */
  DECLARATION_ORDONNANCES.forEach(nom => {
    const ids = Object.keys(paquet.produits).filter(id => paquet.produits[id].statut === 'garde' && O.norm(paquet.produits[id].nom).indexOf(O.norm(nom)) === 0);
    ids.forEach(id => {
      const o = paquet.produits[id].ordonnance, ok = /ordonnance re[çc]ue/i.test(o.texte) && ['recue', 'protocole_de_soins'].indexOf(o.statut) >= 0;
      R.ordonnances.push({nom, id, statut: o.statut, ok});
      if (!ok) J.erreurs.push(`Déclaration du 20/12 : ordonnance de ${nom} (${id}) non marquée reçue (« ${o.texte.slice(0, 80)} »).`);
    });
    if (!ids.length) J.erreurs.push(`Déclaration du 20/12 : produit ${nom} introuvable parmi les produits gardés.`);
  });
  /* QY : acceptées (proposition appliquée) / sans proposition (à compléter, carte dans le bloc direction) */
  const qs = {}; ((paquet.direction || {}).questions || []).forEach(q => { qs[q.id] = q; });
  const sq = {}; (statuts.questions || []).forEach(q => { sq[q.id] = q; });
  QY_ACCEPTEES.concat(QY_SANS_PROPOSITION).forEach(id => {
    const q = qs[id], s0 = sq[id] || {}, sans = QY_SANS_PROPOSITION.indexOf(id) >= 0;
    const etat = q ? q.etat : '(absente)';
    const ok = !!q && (sans ? /compl[ée]ter/i.test(etat) : !/compl[ée]ter|attente/i.test(etat)) && etat === (s0.etat || etat);
    R.qy.push({id, etat, ok, attendu: sans ? 'à compléter' : 'acceptée'});
    if (!ok) J.erreurs.push(`Déclaration du 20/12 : ${id} « ${etat} » (attendu : ${sans ? 'à compléter' : 'proposition acceptée'}).`);
  });
  return R;
}

/* ---------------------------------------------------------------- rapport de contrôle ---------------------------------------------------------------- */
function rapportMd(paquet, J, comptes, casRes, opts) {
  const L = [];
  const ok = !J.erreurs.length;
  L.push(`# Contrôle du paquet santé v6 — ${ok ? (J.manques.length ? 'CONFORME, INCOMPLET (données des autres lots attendues)' : 'CONFORME') : 'NON CONFORME'}`);
  L.push('');
  L.push(`Version \`${paquet.version}\` · construit le ${paquet.source.construit_le} · ${opts.sortieEcrite || ''}`);
  L.push('');
  L.push('## Comptes');
  L.push('| Quoi | Nombre |'); L.push('|---|---|');
  Object.keys(comptes).forEach(k => L.push(`| ${k} | ${comptes[k]} |`));
  L.push('');
  L.push('## Entrées');
  Object.keys(J.entrees).forEach(k => L.push(`- ${k} : ${J.entrees[k].absent ? '**absent**' : 'lu (' + J.entrees[k].empreinte + ', modifié ' + J.entrees[k].modifie + ')'}`));
  L.push('');
  L.push(`## Erreurs (${J.erreurs.length})`); J.erreurs.forEach(e => L.push('- ' + e)); if (!J.erreurs.length) L.push('Aucune.');
  L.push('');
  L.push(`## Données attendues des autres lots (${J.manques.length}) — relancer l'outil quand elles arrivent`); J.manques.forEach(e => L.push('- ' + e)); if (!J.manques.length) L.push('Aucune : toutes les entrées sont là.');
  L.push('');
  L.push(`## Avertissements (${J.avertissements.length})`); J.avertissements.forEach(e => L.push('- ' + e)); if (!J.avertissements.length) L.push('Aucun.');
  L.push('');
  L.push(`## Écarts PDF / JSON corrigés et autres corrections (${J.corrections.length}) — le PDF fait foi`);
  J.corrections.forEach(c => L.push(`- **${c.id}** (${c.source}) : ${c.quoi}`));
  L.push('');
  if (J.statuts) {
    const S = J.statuts;
    L.push(`## Déclaration de Kevin du 20/12 retrouvée dans le paquet`);
    L.push(`- Champs changés par la déclaration (statuts_v6_maj.json) retrouvés : ${S.verifies} ; écarts : ${S.ecarts.length} ; champs hors du contrat (non portés par le paquet) : ${S.non_portes}.`);
    L.push(`- Ordonnances déclarées reçues : ${S.ordonnances.map(o => o.nom + ' ' + o.id + (o.ok ? ' ✓' : ' ✗')).join(', ')}.`);
    L.push(`- QY : ${S.qy.map(q => q.id + ' ' + (q.ok ? '✓' : '✗') + ' (' + q.etat + ')').join(', ')}.`);
    L.push('');
  }
  L.push(`## Qui fait le geste : décisions de Kevin appliquées (${J.qui.length})`);
  J.qui.forEach(q => L.push(`- ${q.ligne} : « ${q.avant} » → « ${q.apres} » (${q.source})`));
  L.push('');
  L.push(`## Catégories qui arrivent sur une carte sans ligne pour elles (${(J.categories || []).length})`);
  (J.categories || []).forEach(x => L.push(`- ${x.carte} : ${x.categorie} (par ${x.arbres.join(', ')})`));
  L.push('');
  L.push(`## Plans d'administration lus dans le texte (${J.plans.length}) — à relire par Kevin`);
  J.plans.forEach(p => L.push(`- ${p.ligne} « ${p.texte} » → ${p.quoi}`));
  L.push('');
  const libres = [];
  Object.keys(paquet.cartes).forEach(code => paquet.cartes[code].lignes.forEach(l => { if (!l.a_completer && l.condition.texte && !(l.condition.si || []).length && paquet.cartes[code].lignes.filter(y => !y.a_completer).length > 1) libres.push(`${l.id} « ${l.condition.texte} »`); }));
  L.push(`## Lignes dont la condition reste du texte (${libres.length}) — l'écran les fait choisir (S6.doses.prescrire, options.lignes)`);
  libres.forEach(x => L.push('- ' + x));
  L.push('');
  L.push(`## Conditions de ligne structurées (${J.conditions.length}) — à relire par Kevin`);
  J.conditions.forEach(c => L.push(`- ${c.ligne} « ${c.texte} » → ${c.si.map(f => f.fait + ' ' + f.op + ' ' + JSON.stringify(f.valeur)).join(' ET ')}`));
  L.push('');
  L.push(`## Mentions de prix retirées (${J.sans_prix.length})`);
  J.sans_prix.forEach(x => L.push(`- \`${x.chemin}\` : « ${x.avant.slice(0, 160)} » → « ${x.apres.slice(0, 160)} »`));
  L.push('');
  if (casRes && casRes.length) {
    L.push('## Les 10 cas de la mission (chemin, carte, doses)');
    casRes.forEach(k => L.push(`- ${k.id} ${k.titre} → ${k.carte || '—'} : ${k.ok ? 'ok' : k.problemes.join(' ; ')}${k.notes && k.notes.length ? ' (' + k.notes.join(' ; ') + ')' : ''}`));
    L.push('');
  }
  L.push(`## Informations (${J.infos.length})`); J.infos.forEach(e => L.push('- ' + e));
  L.push('');
  return L.join('\n');
}

/* ---------------------------------------------------------------- table des doses (xlsx, sans dépendance) ---------------------------------------------------------------- */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(fichiers) {
  const parts = [], central = []; let off = 0;
  fichiers.forEach(f => {
    const nom = Buffer.from(f.nom, 'utf8'), data = Buffer.from(f.contenu, 'utf8'), comp = zlib.deflateRawSync(data), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nom.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, nom, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nom.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32);
    c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36); c.writeUInt32LE(0, 38); c.writeUInt32LE(off, 42);
    central.push(c, nom);
    off += h.length + nom.length + comp.length;
  });
  const cd = Buffer.concat(central), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(0, 4); fin.writeUInt16LE(0, 6); fin.writeUInt16LE(fichiers.length, 8); fin.writeUInt16LE(fichiers.length, 10);
  fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(off, 16); fin.writeUInt16LE(0, 20);
  return Buffer.concat(parts.concat([cd, fin]));
}
function xmlEsc(s) { return String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function colonne(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
/* feuilles : [{nom, colonnes: [{titre, largeur}], lignes: [[valeurs]], styleLigne?: fn(ligne) → n° de style}] */
function ecrireXlsx(fichier, feuilles) {
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF2F5233"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFCE4D6"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border/><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const fichiers = [];
  const feuillesXml = feuilles.map((f, fi) => {
    const cols = f.colonnes.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largeur}" customWidth="1"/>`).join('');
    const ligne = (vals, r, st) => `<row r="${r}">` + vals.map((v, i) => {
      const ref = colonne(i) + r, s = Array.isArray(st) ? st[i] : st;
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    }).join('') + '</row>';
    const rows = [ligne(f.colonnes.map(c => c.titre), 1, 1)].concat(f.lignes.map((l, k) => ligne(l, k + 2, f.styleLigne ? f.styleLigne(l, k) : 0)));
    const nb = f.lignes.length + 1, der = colonne(f.colonnes.length - 1);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${der}${nb}"/>
<sheetViews><sheetView workbookViewId="0" zoomScale="100"><pane xSplit="${f.figerColonnes || 0}" ySplit="1" topLeftCell="${colonne(f.figerColonnes || 0)}2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="16"/><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData>
<autoFilter ref="A1:${der}${nb}"/><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  });
  fichiers.push({nom: '[Content_Types].xml', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${feuilles.map((f, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`});
  fichiers.push({nom: '_rels/.rels', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`});
  fichiers.push({nom: 'xl/workbook.xml', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>
${feuilles.map((f, i) => `<sheet name="${xmlEsc(f.nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
<definedNames>${feuilles.map((f, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlEsc(f.nom)}'!$A$1:$${colonne(f.colonnes.length - 1)}$${f.lignes.length + 1}</definedName>`).join('')}</definedNames></workbook>`});
  fichiers.push({nom: 'xl/_rels/workbook.xml.rels', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${feuilles.map((f, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`});
  fichiers.push({nom: 'xl/styles.xml', contenu: styles});
  feuillesXml.forEach((x, i) => fichiers.push({nom: `xl/worksheets/sheet${i + 1}.xml`, contenu: x}));
  fs.writeFileSync(fichier, zip(fichiers));
}
function delaiTexte(d) {
  if (!d) return '';
  if (d.type === 'sans_objet') return 'sans objet' + (d.texte ? ' — ' + d.texte : '');
  if (d.type === 'a_completer') return '[À COMPLÉTER]';
  if (d.type === 'interdit') return 'jamais (interdit)';
  const j = d.h / 24;
  return `${Number.isInteger(j) ? j + ' j' : d.h + ' h'} (${d.type === 'notice' ? 'notice' : d.type === 'hors_notice' ? 'hors notice' : 'ordonnance'})${d.depart === 'velage' ? ' après le vêlage' : ''}${d.cite ? ' — ' + d.cite : ''}`;
}
function planTexte(l) {
  const t = [];
  if (l.debut_h) t.push(`commence ${l.debut_h} h après le début`);
  if (Array.isArray(l.plan_h) && l.plan_h.length) t.push(`heures : ${l.plan_h.join(', ')}`);
  return t.join(' ; ');
}
/* Table des doses à relire par Kevin (xlsx sans dépendance) : une ligne par dose, le texte du PDF à côté, la page, une colonne
   « Relu par Kevin » vide. Phrases simples. Aucun prix (chaque case passe par sansPrix) ; aucun nom de vétérinaire (contrôlé). */
function tableDesDoses(paquet, fichier, J, noms) {
  J = J || nouveauJournal();
  const lignes = [];
  const prods = paquet.produits;
  const propre = v => (typeof v === 'string' ? sansPrix(v, 'table', null) : v);
  let nAc = 0, nNv = 0, nRes = 0;
  Object.keys(paquet.cartes).forEach(code => {
    const c = paquet.cartes[code];
    c.lignes.forEach(l => {
      const note = J.notes[l.id] || {};
      const salarie = (l.qui || []).indexOf('salarie_forme') >= 0;
      let etat;
      if (l.a_completer) { etat = 'À COMPLÉTER : pas de dose dans l\'appli, la consigne d\'appel à la place'; nAc++; }
      else if (l.verifie_pdf !== true) { etat = 'NON VÉRIFIÉE : pas de dose pour les salariés'; nNv++; }
      else if (!salarie) { etat = 'Geste réservé : le salarié voit le produit, pas la dose'; nRes++; }
      else etat = 'Le salarié voit la dose';
      const voie = l.voies_salarie ? `${l.voie_texte || l.voie} (salarié : ${l.voies_salarie.join(' ou ')} seulement)` : (l.voie_texte || l.voie || '');
      lignes.push([code + ' · ' + c.nom, l.produit_nom || (l.produit && prods[l.produit] ? prods[l.produit].nom : ''), l.condition.texte || 'toujours',
        formatDose(l), String(l.texte_source || '').split(/\s*\|\|\s*/).join('\n'),
        [l.source ? 'décision de Kevin du 20/12 : À RELIRE EN PREMIER' : '', l.source_dose === 'fiche produit' ? 'fiche du produit : À RELIRE EN PREMIER' : ''].filter(Boolean).join(' ; ') || 'carte',
        ((p) => (p.length === 1 ? p[0] : p.join(', ')))((l.pages_pdf || [l.page_pdf]).filter(Boolean)), '',
        [voie, l.rythme_texte, planTexte(l)].filter(Boolean).join(' · '), delaiTexte(Object.assign({}, l.delai.lait, {depart: l.delai.lait.depart})), delaiTexte(l.delai.viande),
        l.qui_texte + (l.qui_source ? ' (' + l.qui_source + ')' : ''), l.qui_pdf !== undefined ? l.qui_pdf : (note.qui_pdf || l.qui_texte), etat, l.id,
        [note.remarque, l.qui_pourquoi].concat(note.corrections || []).filter(Boolean).join(' — ')].map(propre));
    });
  });
  /* en tête : les doses prises sur la fiche du produit (revue du chef § 1 n° 3) ; sinon l'ordre des cartes */
  lignes.sort((a, b) => (/PREMIER/.test(b[5]) ? 1 : 0) - (/PREMIER/.test(a[5]) ? 1 : 0));
  const lire = [
    ['Table des doses de l\'appli santé v6, à relire par Kevin.'],
    [`Version du paquet : ${paquet.version}. ${lignes.length} lignes, ${Object.keys(paquet.cartes).length} cartes.`],
    ['Une ligne = un produit pour un cas.'],
    ['À gauche : ce que l\'appli montre (« Dose dans l\'appli »). À côté : la phrase de l\'encyclopédie v6, mot pour mot, et sa page.'],
    ['Les premières lignes sont à relire en premier : changées par tes réponses du 20/12, ou dose prise sur la fiche du produit (pas sur la carte).'],
    ['Si c\'est juste : écris OK dans la colonne « Relu par Kevin ». Sinon : écris la correction dans cette colonne.'],
    [`Lignes en orange (${nAc + nNv}) : à compléter ou non vérifiées. L'appli n'y montre aucune dose aux salariés : seulement la consigne d'appel.`],
    [`Gestes réservés (${nRes}) : le salarié voit le produit et « réservé à … », sans la dose.`],
    ['Colonne « Qui le fait » : tes réponses du 20/12 (par exemple : les salariés font tout sauf les injections en veine). La colonne d\'à côté rappelle ce qu\'écrivait la v6.'],
    ['Délais : jamais moins que la notice ; au-delà de la notice, au moins 1,5 fois la notice.'],
    ['Les salariés n\'auront l\'appli santé v6 qu\'après ton accord écrit, quand toute la table est relue.'],
    ['Cette table ne parle jamais d\'argent, et le vétérinaire n\'y est jamais nommé.']
  ];
  const tout = JSON.stringify(lignes) + JSON.stringify(lire);
  if (MOTS_PRIX.test(tout)) J.erreurs.push('Table des doses : un mot de prix reste dans la table.');
  chercherNoms(tout, noms || listeNoms({}, null)).forEach(n => J.erreurs.push(`Table des doses : nom interdit « ${n} ».`));
  ecrireXlsx(fichier, [
    {nom: 'À lire d\'abord', colonnes: [{titre: 'Comment relire', largeur: 120}], lignes: lire, styleLigne: () => 0},
    {nom: 'Doses à relire', figerColonnes: 1,
      colonnes: [{titre: 'Carte', largeur: 24}, {titre: 'Produit', largeur: 20}, {titre: 'Pour quel cas', largeur: 24}, {titre: 'Dose dans l\'appli', largeur: 30},
        {titre: 'Texte du PDF (mot pour mot)', largeur: 48}, {titre: 'D\'où vient la dose', largeur: 16}, {titre: 'Page du PDF', largeur: 9}, {titre: 'Relu par Kevin (OK ou correction)', largeur: 22},
        {titre: 'Voie et rythme', largeur: 30}, {titre: 'Délai lait', largeur: 24}, {titre: 'Délai viande', largeur: 24},
        {titre: 'Qui le fait (décision de Kevin du 20/12)', largeur: 22}, {titre: 'Qui le fait (v6)', largeur: 18},
        {titre: 'Ce que voit le salarié', largeur: 24}, {titre: 'N° de ligne', largeur: 10}, {titre: 'Remarque', largeur: 50}],
      lignes,
      styleLigne: l => { const etat = l[13]; const st = /À COMPLÉTER|NON VÉRIFIÉE/.test(etat) ? 3 : 0; return l.map((v, i) => (i === 7 ? 2 : i === 0 ? 4 : i === 5 && /PREMIER/.test(v) ? 3 : st)); }}
  ]);
  return lignes.length;
}

/* ---------------------------------------------------------------- démo ---------------------------------------------------------------- */
/* texte exact de sante6/demo.js pour le paquet FAUX donné (un test vérifie que le fichier du dépôt est à jour) */
function texteDemo(faux, faux7) {
  const p7 = copie(faux7 || lireJson(FAUX7)), stock = p7._stock; delete p7._stock;
  return `/* Arvorik v0.6.0 – santé v6 – DÉMO : paquet INVENTÉ (FAUX) pour le mode démo et les tests. JS pur.
   FICHIER GÉNÉRÉ par « node outils/sante6_paquet.js --demo » depuis tests/donnees/sante6_paquet_FAUX.json : ne pas modifier à la main
   (un test vérifie qu'il est identique au FAUX). Aucune donnée de la ferme : aucun produit, aucune dose, aucun seuil réel. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6;
  else if (typeof window !== 'undefined') { window.ARVORIK = window.ARVORIK || {modules: {}}; window.ARVORIK.sante6 = S6; }
  S6.DEMO_PAQUET = ${JSON.stringify(faux)};
  S6.DEMO_PAQUET_7 = ${JSON.stringify(p7)};
  S6.DEMO_STOCK = ${JSON.stringify(stock)};
  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;
}
function genererDemo() {
  fs.writeFileSync(DEMO, texteDemo(lireJson(FAUX)));
  return DEMO;
}

/* ---------------------------------------------------------------- ligne de commande ---------------------------------------------------------------- */
function lireArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--demo') o.demo = true;
    else if (/^--(sources|donnees|sortie|noms|controle|xlsx|version|verifier)$/.test(a)) o[a.slice(2)] = argv[++i];
    else if (a === '--aide' || a === '-h' || a === '--help') o.aide = true;
    else throw new Error('Argument inconnu : ' + a);
  }
  return o;
}
function principal(argv) {
  const o = lireArgs(argv);
  if (o.aide) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return 0; }
  if (o.demo) { console.log('Démo écrite : ' + genererDemo()); return 0; }
  if (o.verifier) {
    const J = nouveauJournal(), paquet = S6.paquet.completer(lireJson(o.verifier));
    const noms = listeNoms(o, J);
    const comptes = controler(paquet, J, {reel: !/FAUX/.test(paquet.version), noms, regle_iv: !/FAUX/.test(paquet.version)});
    console.log(JSON.stringify(comptes));
    J.erreurs.forEach(e => console.log('ERREUR ' + e));
    return J.erreurs.length ? 1 : 0;
  }
  if (!o.sources || !o.donnees || !o.sortie) { console.error('Il faut --sources, --donnees et --sortie (voir --aide).'); return 2; }
  const {paquet, J, cas, statuts, regle_iv} = construire(o);
  const noms = listeNoms(o, J);
  controlerStatuts(paquet, statuts, J);
  const comptes = controler(paquet, J, {reel: true, noms, regle_iv});
  const casRes = controlerCas(paquet, cas, J);
  comptes.cas_ok = casRes.filter(k => k.ok).length + ' / ' + casRes.length;
  const conforme = !J.erreurs.length, complet = !J.manques.length;
  /* incomplet (données des lots 1 et 3 pas encore là) : écrit à l'adresse normale, marqué dans source.incomplet et dans le
     rapport ; code de sortie 3 : à ne pas déposer dans le Drive tant que l'outil n'a pas été relancé avec toutes les données */
  if (!complet) paquet.source.incomplet = J.manques.slice();
  const sortie = conforme ? o.sortie : o.sortie.replace(/\.json$/, '') + '.NON_CONFORME.json';
  fs.mkdirSync(path.dirname(path.resolve(sortie)), {recursive: true});
  fs.writeFileSync(sortie, JSON.stringify(S6.paquet.compacter(paquet)));
  if (conforme) { const nc = o.sortie.replace(/\.json$/, '') + '.NON_CONFORME.json'; if (fs.existsSync(nc)) fs.unlinkSync(nc); }
  if (!conforme && fs.existsSync(o.sortie)) J.infos.push(`Ancien paquet conforme laissé en place : ${o.sortie}.`);
  const ctrl = o.controle || path.join(path.dirname(path.resolve(o.sortie)), 'controle_paquet.md');
  if (o.xlsx) { fs.mkdirSync(path.dirname(path.resolve(o.xlsx)), {recursive: true}); const n = tableDesDoses(paquet, o.xlsx, J, noms); J.infos.push(`Table des doses à relire : ${n} lignes → ${o.xlsx}.`); }
  fs.writeFileSync(ctrl, rapportMd(paquet, J, comptes, casRes, {sortieEcrite: 'écrit : ' + sortie}));
  const etat = !conforme ? 'NON CONFORME' : complet ? 'CONFORME' : 'CONFORME, INCOMPLET';
  console.log(`${etat} · ${paquet.version} · ${comptes.taille} octets (salarié ${comptes.taille_salarie}) · ${J.erreurs.length} erreur(s), ${J.manques.length} donnée(s) attendue(s), ${J.avertissements.length} avertissement(s), ${J.corrections.length} correction(s)`);
  console.log('Paquet : ' + sortie + '\nContrôle : ' + ctrl);
  J.erreurs.slice(0, 30).forEach(e => console.log('ERREUR ' + e));
  J.manques.forEach(e => console.log('ATTENDU ' + e));
  return !conforme ? 1 : complet ? 0 : 3;
}

module.exports = {construire, controler, controlerCas, controlerStatuts, genererDemo, texteDemo, ecrireXlsx, tableDesDoses, nPdf, chercherPdf, sansPrix,
  chercherNoms, listeNoms, controlerBesoins, TAILLE_MAX_V2, conditionsDe, statutOrdonnance, quiDe, appliquerQuiKevin, nouveauJournal, canon, MOTS_PRIX, FORMULE, TAILLE_MAX};
if (require.main === module) {
  try { process.exitCode = principal(process.argv.slice(2)); }
  catch (e) { console.error('Échec : ' + (e && e.stack || e)); process.exitCode = 2; }
}
