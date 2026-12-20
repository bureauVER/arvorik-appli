/* Arvorik v0.6.0 – santé v6 – LES 10 CAS DE LA MISSION rejoués de bout en bout avec le PAQUET RÉEL.
   Pour chaque cas de l'oracle (donnees/cas_attendus.json, vérifié contre le PDF v6) :
     1. le chemin de cases est rejoué dans S6.moteur (entrée A-0, ou la fiche T) → même carte de fin, trace gardée case par case ;
     2. S6.doses.prescrire → mêmes doses, mêmes points d'injection, mêmes administrations, mêmes fins de délais lait et viande ;
     3. S6.controles.evaluer → mêmes blocages (S-04, S-05, S-07, S-09, S-10, S-12), chacun avec son pourquoi et sa consigne d'appel.
   Données réelles hors dépôt : ARVORIK_V6_DIR=/home/claude/travail_v6 (paquet/sante_v6_paquet.json + donnees/cas_attendus.json).
   Sans cette variable (ou sans ces fichiers) le test est SAUTÉ proprement (code 0). Aucune donnée de la ferme dans ce fichier :
   produits, doses et délais attendus sont lus dans l'oracle. Fichier du chef d'orchestre (PLAN § F.2).
   Lancer : ARVORIK_V6_DIR=/home/claude/travail_v6 node tests/sante6_cas_test.js [cas03 …] */
'use strict';
process.env.TZ = 'Europe/Paris';          // l'oracle écrit des heures locales de la ferme
const fs = require('fs');
const path = require('path');

const DIR = process.env.ARVORIK_V6_DIR;
const F_PAQUET = DIR && (process.env.ARVORIK_V6_PAQUET || path.join(DIR, 'paquet', 'sante_v6_paquet.json'));
const F_CAS = DIR && path.join(DIR, 'donnees', 'cas_attendus.json');
const F_TABLE = DIR && path.join(DIR, 'donnees', 'table_doses.json');
const F_DECL = DIR && path.join(DIR, 'donnees', 'declencheurs_T.json');
if (!DIR || !fs.existsSync(F_PAQUET) || !fs.existsSync(F_CAS)) {
  console.log('SAUTE sante6_cas_test : ' + (!DIR ? 'ARVORIK_V6_DIR absent' : 'paquet réel ou oracle absent (' + (fs.existsSync(F_CAS) ? F_PAQUET : F_CAS) + ')'));
  process.exit(0);
}

const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6', 'contrat.js'));
['moteur', 'horizon', 'doses', 'controles', 'paquet'].forEach(function (f) {
  const p = path.join(RACINE, 'sante6', f + '.js');
  if (fs.existsSync(p)) require(p);
});
const manquants = ['moteur', 'doses', 'controles'].filter(function (k) { return !S6[k]; });
if (manquants.length) { console.error('ÉCHEC sante6_cas_test : noyau absent (sante6/' + manquants.join('.js, sante6/') + '.js)'); process.exit(1); }

const O = S6.outils;
const FORMULE = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
const brut = JSON.parse(fs.readFileSync(F_PAQUET, 'utf8'));
const paquet = S6.paquet && typeof S6.paquet.preparer === 'function' ? (S6.paquet.preparer(brut, {}) || brut) : brut;
/* L'oracle garde le PDF. Ce que Kevin a décidé d'autre vient d'une surcouche hors dépôt (donnees/cas_decisions_kevin_*.json) :
   chaque changement cite la décision et la valeur du PDF qu'il remplace (vérifiée) ; tout le reste reste comparé au PDF. */
const SUR = require(path.join(RACINE, 'outils', 'sante6_oracle.js')).charger(DIR);
const oracle = SUR.oracle;
/* corrections de la table écrites par une décision de Kevin (donnees/corrections_paquet_*.json) : {« M-01C#1 »: {champ: valeur}} */
const TABLE_KEVIN = {}, LIGNES_KEVIN = {};
fs.readdirSync(path.join(DIR, 'donnees')).filter(function (f) { return /^corrections_paquet_.*\.json$/.test(f); }).forEach(function (f) {
  (JSON.parse(fs.readFileSync(path.join(DIR, 'donnees', f), 'utf8')).lignes || []).forEach(function (x) {
    if (!x.ligne || !/d[ée]cision de Kevin/i.test(String(x.source || '')) || !x.decision_kevin) return;
    LIGNES_KEVIN[x.ligne] = x.decision_kevin;
    Object.keys(x.table || {}).forEach(function (k) { (TABLE_KEVIN[x.ligne] = TABLE_KEVIN[x.ligne] || {})[k] = x.table[k]; });
  });
});
/* valeur attendue d'un champ de la table : la décision de Kevin si elle existe, sinon le PDF */
function attenduTable(t, champ) { const k = TABLE_KEVIN[t.carte + '#' + t.ligne]; return k && Object.prototype.hasOwnProperty.call(k, champ) ? k[champ] : t[champ]; }
/* maximum par point changé par une règle QK décidée par Kevin (trace « decide » ou « en_vigueur » dans le paquet) */
function maxPointQK(id) {
  let v;
  (brut.reglages || []).forEach(function (q) { (q.options || []).forEach(function (o) { if (!(o.en_vigueur || o.code === q.en_vigueur) || !/Kevin/.test(String(q.texte_en_vigueur || '') + JSON.stringify(q.decide || ''))) return;
    (o.effets || []).forEach(function (e) { if (e.cible === 'ligne' && e.id === id && e.champs && e.champs.max_par_point_ml !== undefined) v = e.champs.max_par_point_ml; }); }); });
  return v;
}
const seulement = process.argv.slice(2);

/* ---------- petit banc ---------- */
let nOk = 0, nKo = 0, nNote = 0, casCourant = '';
const echecs = [];
function ok(cond, quoi, detail) {
  if (cond) { nOk++; return true; }
  nKo++; const m = casCourant + ' · ' + quoi + (detail ? ' → ' + detail : ''); echecs.push(m); console.log('  ÉCHEC ' + m); return false;
}
function note(m) { nNote++; console.log('  note  ' + casCourant + ' · ' + m); }
function essai(quoi, f) { try { return f(); } catch (e) { ok(false, quoi, 'exception : ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); return undefined; } }
const instant = function (v) { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d.getTime(); };
const ISO_NU = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
const premierNombre = function (v) { if (typeof v === 'number') return v; const m = String(v === null || v === undefined ? '' : v).match(/^\s*(\d+(?:[.,]\d+)?)/); return m ? O.num(m[1]) : null; };
const codeCarte = function (s) { const m = String(s || '').match(/^[A-Z]{1,2}-\d+[A-Z]?/); return m ? m[0] : null; };
const idProduit = function (s) { const m = String(s || '').match(/P-\d{3}/g); return m || []; };
const regleS = function (s) { const m = String(s || '').match(/S-\d\d/); return m ? m[0] : null; };
const copie = function (o) { return JSON.parse(JSON.stringify(o)); };

/* ---------- contrôles généraux du paquet réel ---------- */
casCourant = 'paquet';
ok(SUR.erreurs.length === 0, 'surcouche des décisions de Kevin : chaque changement cite sa décision et la valeur du PDF (' + SUR.changements.length + ' changement(s))', SUR.erreurs.slice(0, 4).join(' ; '));
ok(paquet.format === S6.C.FORMAT_PAQUET, 'format du paquet', String(paquet.format));
ok(paquet.formule_appel === FORMULE, "formule d'appel exacte", String(paquet.formule_appel));
ok(Object.keys(paquet.arbres || {}).length === 80, '56 arbres A + 24 fiches T', String(Object.keys(paquet.arbres || {}).length));
ok(Object.keys(paquet.cartes || {}).length === 50, '50 cartes', String(Object.keys(paquet.cartes || {}).length));
ok(Object.keys(paquet.produits || {}).length === 101, '101 produits', String(Object.keys(paquet.produits || {}).length));
ok((paquet.regles || []).filter(function (r) { return /^S-\d\d$/.test(r.id); }).length === 12, '12 règles S', (paquet.regles || []).map(function (r) { return r.id; }).join(' '));
essai('S6.moteur.verifier', function () {
  const e = S6.moteur.verifier(paquet) || [];
  ok(e.length === 0, 'intégrité des arbres (S6.moteur.verifier)', e.slice(0, 5).join(' ; '));
});
/* aucun prix, aucun nom interdit dans ce que l'appli peut afficher (les noms interdits viennent d'une liste hors dépôt) */
essai('prix et noms', function () {
  const texte = JSON.stringify(paquet);
  const prix = texte.match(/€|\beuros?\b|\bprix\b|\bco[uû]ts?\b|\btarifs?\b|\d\s*HT\b|factur/i);
  ok(!prix, 'aucun mot de prix dans le paquet', prix ? '« ' + texte.substr(Math.max(0, prix.index - 60), 140) + ' »' : '');
  const fNoms = path.join(DIR, 'donnees', 'noms_interdits.txt');
  const noms = (process.env.ARVORIK_NOMS_INTERDITS ? O.liste(process.env.ARVORIK_NOMS_INTERDITS) : fs.existsSync(fNoms) ? fs.readFileSync(fNoms, 'utf8').split('\n') : [])
    .map(function (x) { return x.trim(); }).filter(Boolean)
    .concat(['Si' + 'mon', 'Argu' + 'enon', 'Yan' + 'nick', 'Ples' + 'sala']);   // liste de base, écrite en morceaux (dépôt public)
  const n = O.norm(texte);
  noms.forEach(function (nom) { ok(n.indexOf(O.norm(nom)) < 0, 'nom interdit absent du paquet', nom); });
});
/* chaque exemple du PDF (table des doses vérifiée) est retrouvé par l'arrondi commun */
if (fs.existsSync(F_TABLE)) essai('exemples de la table', function () {
  let n = 0;
  JSON.parse(fs.readFileSync(F_TABLE, 'utf8')).lignes.forEach(function (t) {
    if (t.a_completer || t.dose_ml_par_kg === null || t.poids_exemple_kg === null || t.dose_exemple === null) return;
    n++;
    const mlkg = attenduTable(t, 'dose_ml_par_kg');   // null = dose fixe décidée par Kevin (l'exemple du PDF reste recalculé ci-dessous)
    const calc = S6.doses.arrondir(t.dose_ml_par_kg * t.poids_exemple_kg, 0.5, t.dose_max);
    ok(calc === t.dose_exemple, 'exemple du PDF retrouvé ' + t.carte + '/' + t.ligne, t.dose_ml_par_kg + ' × ' + t.poids_exemple_kg + ' = ' + calc + ' ; PDF ' + t.dose_exemple);
    ok(t.dose_max !== null || O.arrondi(t.dose_ml_par_kg * t.poids_exemple_kg, 0.5) === calc, 'S6.outils.arrondi = S6.doses.arrondir ' + t.carte + '/' + t.ligne);
    /* la même ligne dans le paquet : même mL/kg, même maximum par point, même exemple */
    const carte = paquet.cartes[t.carte], l = carte && (carte.lignes || []).filter(function (x) { return x.id === t.carte + '#' + t.ligne; })[0];
    if (!ok(!!l, 'ligne présente dans le paquet ' + t.carte + '#' + t.ligne)) return;
    ok(O.num(l.ml_par_kg) === (mlkg === undefined ? null : mlkg), 'mL/kg du paquet = PDF, ou décision de Kevin notée ' + l.id, l.ml_par_kg + ' / ' + mlkg);
    if (mlkg === null) {
      ok(l.mode === 'fixe' && O.num(l.dose_fixe) === attenduTable(t, 'dose_fixe') && /Kevin/.test(String(l.source_dose || '')) && O.num(l.poids_notice_min_kg) > 0,
        'dose fixe de Kevin : valeur de la décision, source notée, poids sous lequel les délais s\'allongent ' + l.id, JSON.stringify([l.mode, l.dose_fixe, l.source_dose, l.poids_notice_min_kg]));
      /* garde-fou : au poids limite, la dose fixe ne dépasse pas la dose de la notice (PDF) */
      ok(O.num(l.dose_fixe) <= t.dose_ml_par_kg * O.num(l.poids_notice_min_kg) + 0.011, 'dose fixe ≤ dose du PDF au poids limite ' + l.id, l.dose_fixe + ' / ' + t.dose_ml_par_kg * l.poids_notice_min_kg);
    }
    const mp = maxPointQK(l.id) !== undefined ? maxPointQK(l.id) : attenduTable(t, 'max_par_point_ml');
    ok((O.num(l.max_par_point_ml) || null) === (mp || null), 'maximum par point du paquet = PDF, ou règle QK décidée par Kevin ' + l.id, l.max_par_point_ml + ' / ' + mp);
    ok(l.verifie_pdf === true && !l.a_completer, 'ligne prête et vérifiée dans le paquet ' + l.id);
  });
  ok(n >= 30, 'au moins 30 exemples du PDF recalculés (la table en a 36)', String(n));
});
/* une ligne « à compléter » de la table ne donne jamais de dose calculable dans le paquet */
const completeesParKevin = [];
if (fs.existsSync(F_TABLE)) essai('lignes à compléter', function () {
  JSON.parse(fs.readFileSync(F_TABLE, 'utf8')).lignes.forEach(function (t) {
    if (!t.a_completer) return;
    if (attenduTable(t, 'a_completer') === false) { completeesParKevin.push(t.carte + '#' + t.ligne); return; }   // complétée par une décision écrite de Kevin (corrections)
    const carte = paquet.cartes[t.carte], l = carte && (carte.lignes || []).filter(function (x) { return x.id === t.carte + '#' + t.ligne; })[0];
    if (!l) return;   // une carte sans médicament peut ne garder que ses consignes
    /* une ligne « à compléter » de la table ne devient prête que par une réponse écrite de Kevin (source notée sur la ligne) */
    const parKevin = /Kevin/.test(String(l.source_dose || '') + ' ' + String(l.source || '') + ' ' + String(l.rythme_texte || '') + ' ' + String((l.condition && l.condition.texte) || '') + ' ' + String(l.decision_kevin || ''));
    ok(l.a_completer === true || parKevin, 'ligne à compléter : marquée dans le paquet, ou complétée par une décision de Kevin notée (' + l.id + ')', JSON.stringify([l.a_completer, l.source_dose, l.rythme_texte]));
    if (l.a_completer !== true) completeesParKevin.push(l.id);
  });
});
if (completeesParKevin.length) { casCourant = 'paquet'; note('lignes complétées par une décision de Kevin du 20/12 : ' + completeesParKevin.join(', ')); }
/* déclencheurs : aucun seuil inventé (un déclencheur sans seuil écrit n'est jamais « actif ») */
if (fs.existsSync(F_DECL)) essai('déclencheurs', function () {
  const ecrits = {};
  JSON.parse(fs.readFileSync(F_DECL, 'utf8')).fiches.forEach(function (f) { (f.declencheurs || []).forEach(function (d) { ecrits[O.norm(d.id)] = d; }); });
  (paquet.declencheurs || []).forEach(function (d) {
    const src = ecrits[O.norm(d.id)];
    if (d.etat === 'actif') ok(O.num(d.orange) !== null || O.num(d.rouge) !== null || (d.orange && typeof d.orange === 'object'), 'déclencheur actif avec un seuil ' + d.id);
    if (d.etat === 'sans_seuil') ok(O.num(d.orange) === null && O.num(d.rouge) === null, 'déclencheur sans seuil : aucun chiffre ' + d.id, d.orange + ' / ' + d.rouge);
    if (src && src.seuil_ecrit === false) {
      const k = src.seuil_kevin;   // seuil choisi par Kevin (données) : les mêmes chiffres dans le paquet, avec l'origine notée
      if (k && d.etat === 'actif') ok((O.num(d.orange) === (k.orange === undefined ? null : O.num(k.orange))) && (O.num(d.rouge) === (k.rouge === undefined ? null : O.num(k.rouge))) && (k.fenetre_j === undefined || O.num(d.fenetre_j) === O.num(k.fenetre_j)) && /Kevin/.test(String(d.origine_seuil || '')),
        'seuil non écrit dans la fiche : actif seulement avec le choix de Kevin, mêmes chiffres ' + d.id, JSON.stringify([d.orange, d.rouge, d.fenetre_j, d.origine_seuil]) + ' / ' + JSON.stringify(k));
      else ok(d.etat !== 'actif', 'seuil non écrit dans la fiche : pas actif ' + d.id, String(d.etat));
    }
    if (!src) note('déclencheur du paquet absent de declencheurs_T.json : ' + d.id);
  });
});

/* ---------- construction du contexte d'un cas (valeurs de l'oracle) ---------- */
function contexteDe(cas, role) {
  const a = cas.animal || {}, cat = String(a.categorie || '');
  const textes = (a.signes || []).concat((cas.chemin || []).map(function (e) { return e.reponse; })).join(' ; ');
  const mBhb = textes.match(/BHB\s*(?:de\s*)?(\d+,\d+)/g), bhb = mBhb ? O.num(mBhb[mBhb.length - 1].replace(/[^\d,]/g, '')) : null;
  const robot = a.recoit_propylene_robot === true || /^oui/i.test(String(a.recoit_propylene_robot || ''));
  const animal = {
    numero: 'TEST-' + cas.id, nom: '', categorie: /veau/i.test(cat) ? 'veau' : /g[ée]nisse/i.test(cat) ? 'genisse' : 'vache',
    sexe: null, age_j: a.age_jours === undefined ? null : a.age_jours, lactation: a.lactation === undefined ? null : a.lactation,
    jours_lactation: a.jours_en_lait === undefined ? null : a.jours_en_lait, tarie: false,
    gestante: a.gestante === undefined ? (/veau/i.test(cat) ? false : null) : a.gestante, gestation_j: a.jours_gestation === undefined ? null : a.jours_gestation,
    poids_kg: a.poids_kg || null, poids_source: a.poids_kg ? 'pese' : null, au_robot: a.au_robot === true, propylene_robot: robot, lot: '',
    cellules: null, quartier_alerte: null, quartiers: {}, alertes_robot: [], mesures: {}, normale: {}, source: 'manuel'};
  const etat = {couchee: a.couchee === true, sur_sternum: true, avale: true, deshydrate: false, faible: false, a_jeun: false,
    diarrhee_depuis_h: a.duree_diarrhee_h === undefined ? null : a.duree_diarrhee_h,
    temperature_rectale: a.temperatures ? a.temperatures.rectale : null, temperature_vaginale: a.temperatures ? a.temperatures.vaginale : null,
    bhb: bhb, choc: false, ains_aujourdhui: false, corticoide_aujourdhui: false};
  const direction = role === 'direction';
  return {animal: animal, etat: etat, en_cours: [], maintenant: oracle.date_debut + ':00+01:00',
    utilisateur: {prenom: direction ? 'Kevin' : 'Salarié test', role: direction ? 'kevin' : 'salarie', direction: direction, forme: {injection: true, intramammaire: true, voie_orale: true}},
    reglages: {}, reponses_securite: {'etat.debout_avale': a.couchee !== true}};   // « Elle est debout et elle avale bien ? » : toujours demandée par l'appli ; ici la réponse du cas

}

/* ---------- 1. rejouer le chemin dans le moteur ---------- */
function arbreDe(idCase) { return String(idCase).split('/')[0]; }
function rejouer(cas, ctx) {
  const chemin = cas.chemin || [], cartes = [], fins = [];
  const depart = arbreDe(chemin[0].case), modeT = /^T-/.test(depart);
  if (!modeT) ok(depart === S6.C.ARBRE_ENTREE, 'le diagnostic individuel commence par ' + S6.C.ARBRE_ENTREE, depart);
  let s = S6.moteur.demarrer(paquet, {arbre: modeT ? depart : S6.C.ARBRE_ENTREE, animal: ctx.animal, mode: modeT ? 'T' : 'A'});
  function voirFin() {
    const f = S6.moteur.fin(paquet, s);
    if (f) { fins.push(f); (f.cartes || []).forEach(function (c) { if (cartes.indexOf(c) < 0) cartes.push(c); }); }
    return f;
  }
  for (let i = 0; i < chemin.length; i++) {
    const attendu = chemin[i].case, suivant = i + 1 < chemin.length ? chemin[i + 1].case : null;
    const cur = S6.moteur.courant(paquet, s), c = cur && cur.case;
    if (!c) { ok(false, 'chemin : case courante à ' + attendu, 'le moteur ne rend pas de case (statut ' + (s && s.statut) + ')'); break; }
    if (c.id !== attendu) {
      /* le moteur a pu passer seul une case sans question (renvoi à une cible, suite « auto ») : on accepte s'il est plus loin SUR le chemin */
      const plusLoin = chemin.slice(i).map(function (e) { return e.case; }).indexOf(c.id);
      if (plusLoin > 0) { i += plusLoin - 1; continue; }
      ok(false, 'chemin : case ' + attendu, 'le moteur est à ' + c.id); break;
    }
    nOk++;
    (c.cartes || []).forEach(function (k) { if (cartes.indexOf(k) < 0) cartes.push(k); });
    voirFin();
    if (!suivant) break;
    /* quelle sortie mène à la case suivante de l'oracle ? (par la cible, pas par le libellé : l'oracle écrit des réponses en clair) */
    const cible = function (v) { return v === suivant || (paquet.arbres[v] && paquet.arbres[v].depart === suivant); };
    const sortie = (c.sorties || []).filter(function (x) { return cible(x.vers); })[0];
    try {
      if (sortie) {
        const prop = cur.propose && cur.propose.r === sortie.r;
        s = S6.moteur.repondre(paquet, s, {r: sortie.r, src: sortie.r === '' ? S6.C.SRC.AUTO : prop ? S6.C.SRC.HORIZON_CONFIRME : S6.C.SRC.SALARIE});
      } else if ((c.cases_cibles || []).indexOf(suivant) >= 0) s = S6.moteur.choisir(paquet, s, suivant);
      else if ((c.arbres || []).filter(cible).length) s = S6.moteur.choisir(paquet, s, (c.arbres || []).filter(cible)[0]);
      else if ((c.arbres || []).indexOf(arbreDe(suivant)) >= 0 || (c.sorties || []).some(function (x) { return x.vers === arbreDe(suivant); })) {
        /* renvoi vers un arbre « puis case n » : la case précise doit être atteignable sans repasser par le début */
        s = S6.moteur.choisir(paquet, s, suivant);
      } else { ok(false, 'chemin : ' + c.id + ' → ' + suivant, 'aucune sortie ni cible (sorties : ' + JSON.stringify(c.sorties) + ', arbres : ' + JSON.stringify(c.arbres) + ', cases_cibles : ' + JSON.stringify(c.cases_cibles) + ')'); break; }
    } catch (e) { ok(false, 'chemin : ' + c.id + ' → ' + suivant, 'exception : ' + e.message); break; }
  }
  /* la trace : une étape par case passée, dans l'ordre, avec l'id de case (mission § 3.1 « garder la trace ») */
  const trace = (s.etapes || []).filter(function (e) { return !e.annule; }).map(function (e) { return e.case; });
  let pos = -1, manque = [];
  chemin.slice(0, -1).forEach(function (e) { const p = trace.indexOf(e.case, pos + 1); if (p < 0) manque.push(e.case); else pos = p; });
  ok(manque.length === 0, 'trace : chaque case du chemin est enregistrée dans l\'ordre', 'absentes : ' + manque.join(', ') + ' ; trace : ' + trace.join(' > '));
  ok((s.etapes || []).every(function (e) { return e.case && e.src && e.t; }), 'trace : chaque étape a case, src et heure');
  essai('session sérialisable', function () { ok(JSON.stringify(JSON.parse(JSON.stringify(s))) === JSON.stringify(s), 'la session (brouillon de reprise) se sérialise en JSON'); });
  return {session: s, cartes: cartes, fins: fins};
}

/* ---------- 2 et 3. prescription et sécurité d'une carte ---------- */
function retenue(lp) { return lp.etat === 'ok' || lp.etat === 'reserve' || lp.etat === 'texte' || lp.etat === 'a_completer'; }
function evaluer(P, ctx) {
  /* pose les questions de sécurité encore inconnues ; réponse = « non » (aucun fait aggravant inventé), deux tours au plus */
  let v = S6.controles.evaluer(paquet, P, ctx);
  for (let tour = 0; tour < 3 && v && (v.a_demander || []).length; tour++) {
    v.a_demander.forEach(function (f) { const connu = O.fait(ctx, f); ctx.reponses_securite[f] = connu !== null ? connu : false; if (process.env.S6_VOIR) console.log('    question de sécurité ' + casCourant + ' : ' + f + ' → ' + JSON.stringify(ctx.reponses_securite[f]) + (connu !== null ? ' (connu)' : ' (défaut non)')); });
    v = S6.controles.evaluer(paquet, P, ctx);
  }
  return v;
}
function bloquantsDe(v, produit, regle) {
  return ((v && v.bloquants) || []).filter(function (b) { return (!produit || b.produit === produit) && (!regle || b.regle === regle); });
}
function verifierBlocage(b, quoi) {
  ok(!!(b.message && String(b.message).trim().length > 5), quoi + ' : le blocage dit pourquoi', JSON.stringify(b));
  ok(b.appel === 'formule' || b.appel === 'direct', quoi + " : le blocage donne la consigne d'appel", String(b.appel));
  ok(!!b.texte_regle || !!b.regle, quoi + ' : le blocage cite sa règle');
}

function verifierCarte(cas, code, produitsOracle, principal) {
  const carte = paquet.cartes[code];
  if (!ok(!!carte, 'carte ' + code + ' présente dans le paquet')) return;
  const ctxD = contexteDe(cas, 'direction'), debut = ctxD.maintenant;
  const choix = {};
  produitsOracle.forEach(function (p) { if (/^2e choix/i.test(p.choix || '') && p.produit_id) choix[p.produit_id] = 2; });
  const deuxiemes = Object.keys(choix);

  const P1 = S6.doses.prescrire(paquet, code, ctxD, {debut: debut});            // 1er choix
  ok(!P1.erreur, 'prescrire ' + code, P1.erreur);
  ok(JSON.stringify(P1).indexOf('NaN') < 0 && JSON.stringify(P1).indexOf('null mL') < 0, code + ' : aucun « NaN » ni « null mL » dans la prescription');
  const V1 = evaluer(P1, ctxD);

  produitsOracle.forEach(function (p) {
    const pid = p.produit_id, lignesCarte = (carte.lignes || []).filter(function (l) { return l.produit === pid; });
    const quoi = code + ' · ' + (p.nom || pid);
    if (!pid) { ok(P1.complet === false, quoi + ' : produit à compléter → prescription incomplète'); return; }
    if (!lignesCarte.length) { note(quoi + ' : pas sur la carte ' + code + ' (geste de l\'arbre ou autre carte)'); return; }
    const P = choix[pid] ? S6.doses.prescrire(paquet, code, ctxD, {debut: debut, choix: (function () { const c = {}; c[pid] = 2; return c; })()}) : P1;
    const lps = (P.lignes || []).filter(function (lp) { return lp.produit === pid; });
    const gardees = lps.filter(function (lp) { return lp.etat === 'ok' || lp.etat === 'reserve'; });
    const dose = premierNombre(p.dose_valeur), enML = /^mL/i.test(String(p.unite || '')) || /mL/.test(String(p.dose_valeur || ''));

    if (p.bloque) {
      /* produit que l'appli doit refuser pour cet animal : soit la ligne n'est pas proposée, soit un contrôle la bloque */
      const bl = bloquantsDe(V1, pid);
      ok(gardees.length === 0 || bl.length > 0, quoi + ' : interdit pour cet animal (ligne non proposée ou bloquée)', 'lignes : ' + JSON.stringify(gardees.map(function (x) { return [x.ligne, x.etat, x.dose_texte]; })));
      bl.forEach(function (b) { verifierBlocage(b, quoi); });
      return;
    }
    if (dose === null) {
      /* dose absente de l'oracle = [À COMPLÉTER] : aucun chiffre calculé, jamais */
      ok(gardees.every(function (lp) { return lp.dose_ml === null || lp.dose_ml === undefined; }) && gardees.length === 0, quoi + ' : à compléter → aucune dose calculée',
        JSON.stringify(lps.map(function (x) { return [x.ligne, x.etat, x.dose_texte]; })));
      ok(lps.length === 0 || lps.some(function (lp) { return lp.etat === 'a_completer' || lp.etat === 'hors_condition' || lp.etat === 'texte'; }), quoi + ' : ligne montrée « à compléter »');
      return;
    }
    const chiffrees = gardees.filter(function (lp) { return O.num(lp.dose_ml) !== null || O.num(lp.quantite) !== null; });
    if (!chiffrees.length) {
      if (enML) ok(false, quoi + ' : dose attendue ' + dose + ' mL', 'aucune ligne retenue avec une dose (' + JSON.stringify(lps.map(function (x) { return [x.ligne, x.etat, x.raison]; })) + ')');
      else note(quoi + ' : quantité montrée en texte (' + (lps[0] ? lps[0].dose_texte || lps[0].etat : 'pas de ligne') + ') ; oracle ' + p.dose_valeur);
      return;
    }
    const bonne = chiffrees.filter(function (lp) { const q = O.num(lp.dose_ml) !== null ? O.num(lp.dose_ml) : O.num(lp.quantite); return Math.abs(q - dose) < 0.011 || Math.abs((O.num(lp.quantite_par_unite) || -1) - dose) < 0.011; });
    if (!ok(bonne.length > 0, quoi + ' : même dose que le PDF (' + dose + ' ' + (p.unite || '') + ')', 'appli : ' + chiffrees.map(function (x) { return x.ligne + ' = ' + x.dose_texte; }).join(' ; '))) return;
    const lp = bonne[0];
    /* points d'injection */
    if (p.nb_points === null || p.nb_points === undefined) ok(!lp.points || lp.points.n === null || lp.points.n === undefined, quoi + ' : pas de nombre de points inventé', JSON.stringify(lp.points));
    else ok(lp.points && lp.points.n === p.nb_points, quoi + ' : ' + p.nb_points + ' point(s)', JSON.stringify(lp.points));
    /* voie */
    if (/^(IM|SC|IV)$/.test(String(p.voie || ''))) ok(String(lp.voie).split(/\s*ou\s*/).indexOf(p.voie) >= 0, quoi + ' : voie ' + p.voie, String(lp.voie));
    /* administrations fermes de l'oracle (heures sans condition) : toutes présentes dans le plan */
    const fermes = (p.administrations || []).filter(function (x) { return ISO_NU.test(x); }).map(instant);
    const plan = [];   // toutes les lignes retenues du même produit (ex. drench 1, puis drenchs 2 à 4 : deux lignes)
    gardees.forEach(function (g) { (g.administrations || []).forEach(function (x) { plan.push(instant(x.prevu)); }); });
    if (fermes.length && (p.administrations || []).length === fermes.length && !/si pas mieux|si besoin/i.test(p.rythme || ''))
      ok(fermes.every(function (t) { return plan.indexOf(t) >= 0; }), quoi + ' : plan des administrations', 'oracle ' + p.administrations.join(', ') + ' ; appli ' + plan.map(function (t) { return new Date(t).toISOString(); }).join(', '));
    /* 2e choix : la fin du délai suit la durée la plus longue écrite (réponse de Kevin du 20/12 : 6 injections) */
    if (choix[pid]) {
      const vars = ((cas.delai_viande && cas.delai_viande.variantes) || []).filter(function (v) { return /^2e choix/i.test(v.si || '') && ISO_NU.test(v.fin || ''); }).map(function (v) { return instant(v.fin); });
      if (vars.length) {
        const fv = P.fin && P.fin.viande, t = fv ? instant(fv.prevue) : null;
        ok(t === Math.max.apply(null, vars), quoi + ' : 2e choix, fin viande = durée la plus longue du PDF', fv ? fv.prevue + ' ; plan : ' + (lp.administrations || []).map(function (x) { return x.prevu; }).join(', ') : 'pas de fin');
        ok((lp.administrations || []).length === 6 || !/2 injections à 12 h/.test(p.rythme || ''), quoi + ' : 6 injections (2 le 1er jour à 12 h, puis 1 par jour)', String((lp.administrations || []).length));
      }
    }
    /* aucun blocage sur un produit permis par le PDF pour cet animal */
    ok(bloquantsDe(V1, pid).length === 0 || !!choix[pid], quoi + ' : pas bloqué à tort', JSON.stringify(bloquantsDe(V1, pid)));
  });

  if (!principal) return;
  /* --- délais de la carte : calculés sur les lignes permises (les lignes bloquées ne sont pas données) --- */
  const bloquees = ((V1 && V1.bloquants) || []).map(function (b) { return b.ligne; }).filter(Boolean);
  const permises = (P1.lignes || []).filter(function (lp) { return retenue(lp) && bloquees.indexOf(lp.ligne) < 0; }).map(function (lp) { return lp.ligne; });
  const Pd = bloquees.length ? S6.doses.prescrire(paquet, code, ctxD, {debut: debut, lignes: permises}) : P1;
  [['lait', cas.delai_lait], ['viande', cas.delai_viande]].forEach(function (x) {
    const sens = x[0], att = x[1] || {}, fin = Pd.fin && Pd.fin[sens], quoi = code + ' · délai ' + sens;
    const tAtt = ISO_NU.test(String(att.fin || '')) ? instant(att.fin) : null, tApp = fin ? instant(fin.prevue) : null;
    if (tAtt !== null && att.complet !== false) {
      ok(tApp === tAtt, quoi + ' : même fin que le PDF (' + att.fin + ')', fin ? fin.prevue + ' (' + fin.h + ' h, ligne ' + fin.ligne + ', ' + fin.type + ')' : 'pas de fin calculée');
      if (fin && att.jours !== null && att.jours !== undefined) ok(Math.abs(O.num(fin.h) - att.jours * 24) < 0.01, quoi + ' : ' + att.jours + ' j', fin.h + ' h');
    } else if (tAtt !== null) {
      /* délai partiel connu (un produit reste à compléter) : jamais plus court que le connu, et jamais annoncé comme complet */
      ok(tApp === null || tApp >= tAtt, quoi + ' : jamais plus court que le délai connu (' + att.fin + ')', fin ? String(fin.prevue) : '');
      ok(Pd.complet === false, quoi + ' : prescription marquée incomplète');
    } else if (att.complet === false) {
      ok(Pd.complet === false, quoi + ' : à compléter → prescription incomplète');
      ok(!fin || fin.type === 'a_completer' || tApp === null, quoi + ' : pas de date annoncée pour un délai à compléter', fin ? JSON.stringify(fin) : '');
    } else {
      ok(!fin || tApp === null || O.num(fin.h) === 0 || fin.type === 'sans_objet', quoi + ' : aucun délai (sans objet)', fin ? JSON.stringify(fin) : '');
    }
  });

  /* --- qui peut le faire --- */
  const ctxS = contexteDe(cas, 'salarie'), PS = S6.doses.prescrire(paquet, code, ctxS, {debut: debut});
  /* « qui » vient du paquet (colonne du PDF corrigée par les décisions de Kevin du 20/12, DECISIONS_KEVIN.md) : l'oracle garde
     la colonne du PDF, il n'est donc pas comparé ici. Règles tenues quoi qu'il arrive : une ligne sans « salarié formé » n'est
     jamais « ok » pour un salarié ; aucune injection en veine par un salarié. */
  (PS.lignes || []).forEach(function (lp) {
    const l = (carte.lignes || []).filter(function (x) { return x.id === lp.ligne; })[0] || {};
    if (lp.etat !== 'ok') return;
    ok((l.qui || []).indexOf('salarie_forme') >= 0, code + ' : ligne ' + lp.ligne + ' « ok » pour un salarié seulement si « salarié formé »', JSON.stringify(l.qui));
    ok(!/^\s*IV\s*$/.test(String(lp.voie || '')), code + ' : aucune injection en veine par un salarié (' + lp.ligne + ')', String(lp.voie));
    if (/\bIV\b/.test(String(lp.voie || ''))) ok(/IM|SC/.test(String(lp.voie_salarie || lp.voie_texte || lp.dose_texte || '')) || !!lp.voie_salarie, code + ' : ligne « IV ou IM ou SC » ouverte au salarié en IM ou SC seulement (' + lp.ligne + ')', JSON.stringify([lp.voie, lp.voie_salarie]));
  });
  /* --- la carte du PDF sans interdit pour cet animal se valide (direction) --- */
  if (!produitsOracle.some(function (p) { return p.bloque; }) && cas.delai_lait && cas.delai_lait.complet !== false && !deuxiemes.length)
    ok(V1 && (V1.bloquants || []).length === 0, code + ' : aucun blocage pour cet animal (direction)', JSON.stringify((V1 && V1.bloquants) || []));
  if (V1) ok(typeof V1.ok === 'boolean' && Array.isArray(V1.bloquants) && Array.isArray(V1.a_demander || []), code + ' : forme du verdict');

  /* --- épreuves des interdits de l'oracle (« bloquer les mêmes interdits ») --- */
  const vus = {};
  (cas.interdits_bloques || []).forEach(function (it) {
    const regle = regleS(it.regle), ids = idProduit(it.produit); if (!regle) return;
    const cle = regle + '|' + ids.join(',') + '|' + it.produit; if (vus[cle]) return; vus[cle] = 1;
    essai('épreuve ' + regle, function () {
      if (regle === 'S-05' || (regle === 'S-06' && /anti-inflammatoire/i.test(it.raison || ''))) {
        /* un autre anti-inflammatoire (ou corticoïde, diurétique) donné aujourd'hui → la ligne de la carte est bloquée */
        const autres = ids.filter(function (id) { return !(carte.lignes || []).some(function (l) { return l.produit === id; }) && paquet.produits[id]; });
        const surCarte = (P1.lignes || []).some(function (lp) { return (lp.etat === 'ok' || lp.etat === 'reserve') && paquet.produits[lp.produit] && (paquet.produits[lp.produit].classes || []).some(function (c) { return c === 'ains' || c === 'corticoide' || c === 'diuretique'; }); });
        if (!autres.length || !surCarte) return;
        const autre = autres[0], ctx = contexteDe(cas, 'direction');
        ctx.en_cours = [{produit: autre, classes: paquet.produits[autre].classes || [], quantite: 1, unite: 'mL', quand: ctx.maintenant, soin: 's_test', source: 'appli'}];
        const v = evaluer(S6.doses.prescrire(paquet, code, ctx, {debut: debut}), ctx);
        const bl = (v.bloquants || []).filter(function (b) { return b.regle === 'S-05' || b.regle === 'S-06'; });
        ok(bl.length > 0 && v.ok === false, code + ' · ' + regle + ' : ' + (paquet.produits[autre].nom || autre) + ' déjà donné ce jour → bloqué', JSON.stringify(v.bloquants));
        bl.forEach(function (b) { verifierBlocage(b, code + ' · ' + regle); });
      } else if (regle === 'S-04') {
        /* vache couchée : jamais de bolus ni de drench par un salarié ; Kevin ou Xavier seulement si calée sur le sternum et qui avale */
        const orales = (carte.lignes || []).filter(function (l) { return S6.C.VOIES[l.voie] === 'voie_orale' && !l.a_completer; });
        if (!orales.length) return;
        const cS = contexteDe(cas, 'salarie'); cS.etat.couchee = true; cS.reponses_securite['etat.debout_avale'] = false;
        const vS = evaluer(S6.doses.prescrire(paquet, code, cS, {debut: debut, lignes: orales.map(function (l) { return l.id; })}), cS);
        ok(bloquantsDe(vS, null, 'S-04').length > 0 && vS.ok === false, code + ' · S-04 : vache couchée, salarié → bloqué', JSON.stringify(vS.bloquants));
        bloquantsDe(vS, null, 'S-04').forEach(function (b) { verifierBlocage(b, code + ' · S-04'); });
        const cD = contexteDe(cas, 'direction'); cD.etat.couchee = true; cD.etat.sur_sternum = false; cD.etat.avale = false; cD.reponses_securite['etat.debout_avale'] = false; cD.reponses_securite['etat.sur_sternum'] = false; cD.reponses_securite['etat.avale'] = false;
        const vD = evaluer(S6.doses.prescrire(paquet, code, cD, {debut: debut, lignes: orales.map(function (l) { return l.id; })}), cD);
        ok(bloquantsDe(vD, null, 'S-04').length > 0, code + ' · S-04 : vache à plat qui n\'avale pas → bloqué même pour Kevin ou Xavier', JSON.stringify(vD.bloquants));
        const cK = contexteDe(cas, 'direction'); cK.etat.couchee = true; cK.etat.sur_sternum = true; cK.etat.avale = true; cK.reponses_securite['etat.debout_avale'] = false; cK.reponses_securite['etat.sur_sternum'] = true; cK.reponses_securite['etat.avale'] = true;
        const vK = evaluer(S6.doses.prescrire(paquet, code, cK, {debut: debut, lignes: orales.map(function (l) { return l.id; })}), cK);
        ok(bloquantsDe(vK, null, 'S-04').filter(function (b) { return b.levee !== 'direction'; }).length === 0, code + ' · S-04 : calée sur le sternum et qui avale → Kevin ou Xavier peuvent', JSON.stringify(vK.bloquants));
        /* décision de Kevin du 20/12 : drench et bolus sur une vache DEBOUT qui avale = tous les salariés de l'écran Santé */
        const cV = contexteDe(cas, 'salarie'); cV.etat.couchee = false; cV.reponses_securite['etat.debout_avale'] = true;
        const vV = evaluer(S6.doses.prescrire(paquet, code, cV, {debut: debut, lignes: orales.map(function (l) { return l.id; })}), cV);
        ok(bloquantsDe(vV, null, 'S-04').length === 0, code + ' · S-04 : vache debout qui avale → pas de blocage S-04 pour un salarié', JSON.stringify(vV.bloquants));
        /* la question « debout et avale ? » n'est jamais déduite : sans réponse, elle est demandée */
        const cQ = contexteDe(cas, 'salarie'); delete cQ.reponses_securite['etat.debout_avale'];
        const vQ = S6.controles.evaluer(paquet, S6.doses.prescrire(paquet, code, cQ, {debut: debut, lignes: orales.map(function (l) { return l.id; })}), cQ);
        ok((vQ.a_demander || []).indexOf('etat.debout_avale') >= 0 && vQ.ok === false, code + ' · S-04 : « debout et avale ? » toujours demandée (jamais déduite)', JSON.stringify(vQ.a_demander));
      } else if (regle === 'S-10') {
        /* plafond de propylène : la dose « hors robot » demandée pour une vache qui reçoit le propylène du robot est ramenée ou bloquée */
        const prop = (carte.lignes || []).filter(function (l) { return paquet.produits[l.produit] && (paquet.produits[l.produit].classes || []).indexOf('propylene') >= 0 && !l.a_completer; });
        if (!prop.length) return;
        const cHors = contexteDe(cas, 'direction'); cHors.animal.propylene_robot = false; cHors.animal.au_robot = false;
        const Ph = S6.doses.prescrire(paquet, code, cHors, {debut: debut});
        const fortes = (Ph.lignes || []).filter(function (lp) { return (lp.etat === 'ok' || lp.etat === 'reserve') && prop.some(function (l) { return l.id === lp.ligne; }) && O.num(lp.quantite) > 300; });
        if (!fortes.length) { note(code + ' · S-10 : pas de ligne à plus de 300 mL sur cette carte'); return; }
        const cR = contexteDe(cas, 'direction'); cR.animal.propylene_robot = true; cR.animal.au_robot = true;
        const v = evaluer(Ph, cR);
        const aj = (v.ajuste || []).filter(function (a) { return fortes.some(function (lp) { return lp.ligne === a.ligne; }); });
        ok(bloquantsDe(v, null, 'S-10').length > 0 || aj.length > 0, code + ' · S-10 : 600 mL demandés, vache au propylène du robot → ramené à 300 mL ou bloqué', JSON.stringify({bloquants: v.bloquants, ajuste: v.ajuste}));
        aj.forEach(function (a) { ok(O.num(a.dose_ml) <= 300, code + ' · S-10 : dose ramenée à 300 mL au plus', String(a.dose_ml)); });
        /* et la vache du cas (au robot) reçoit bien la dose de l'oracle sans rien demander */
      } else if (regle === 'S-07' || regle === 'S-09' || regle === 'S-12') {
        /* le produit interdit est prescrit dans une situation permise, puis contrôlé dans la situation réelle du cas → bloqué */
        const cible = ids.filter(function (id) { return (carte.lignes || []).some(function (l) { return l.produit === id && !l.a_completer; }); })[0];
        if (!cible) return;
        const cOk = contexteDe(cas, 'direction');
        if (regle === 'S-07' || regle === 'S-09') { cOk.animal.gestante = false; cOk.animal.gestation_j = 0; }
        if (regle === 'S-12') { cOk.etat.diarrhee_depuis_h = 6; }
        const Pp = S6.doses.prescrire(paquet, code, cOk, {debut: debut});
        const lpC = (Pp.lignes || []).filter(function (lp) { return lp.produit === cible && (lp.etat === 'ok' || lp.etat === 'reserve'); });
        if (!ok(lpC.length > 0, code + ' · ' + regle + ' : hors interdit, le produit est bien proposé avec sa dose', JSON.stringify((Pp.lignes || []).filter(function (lp) { return lp.produit === cible; }).map(function (x) { return [x.ligne, x.etat, x.raison]; })))) return;
        const vOk = evaluer(Pp, cOk);
        ok(bloquantsDe(vOk, cible, regle).length === 0, code + ' · ' + regle + ' : pas de blocage quand la situation le permet', JSON.stringify(vOk.bloquants));
        const cReel = contexteDe(cas, 'direction');
        if (regle === 'S-12' && !/30 h|plus de 24 h/.test(it.raison || '')) { cReel.etat.diarrhee_depuis_h = 6; cReel.etat.a_jeun = true; }   // 2e interdit S-12 de l'oracle : à jeun, faible, déshydraté
        const v = evaluer(Pp, cReel), bl = bloquantsDe(v, cible, regle);
        ok(bl.length > 0 && v.ok === false, code + ' · ' + regle + ' : ' + (paquet.produits[cible].nom || cible) + ' bloqué pour cet animal', JSON.stringify(v.bloquants));
        bl.forEach(function (b) { verifierBlocage(b, code + ' · ' + regle); ok(b.levee !== 'direction', code + ' · ' + regle + ' : interdit que personne ne peut lever'); });
        if (regle === 'S-07') {
          /* réponses de Kevin du 20/12 : 1re injection en veine par Kevin ou Xavier ; s'ils sont absents, le salarié la fait en IM.
             Jamais d'injection en veine par un salarié. (Même animal, supposé non gestant.) */
          const cSal = contexteDe(cas, 'salarie'); cSal.animal.gestante = false; cSal.animal.gestation_j = 0;
          const Ps = S6.doses.prescrire(paquet, code, cSal, {debut: debut}), vs = evaluer(Ps, cSal);
          const ls = (Ps.lignes || []).filter(function (lp) { return lp.produit === cible; });
          const faisables = ls.filter(function (lp) { return lp.etat === 'ok' && bloquantsDe(vs, null, null).filter(function (b) { return b.ligne === lp.ligne; }).length === 0; });
          ok(faisables.length > 0, code + ' · Kevin 20/12 : Kevin et Xavier absents → le salarié peut faire le ' + (paquet.produits[cible].nom || cible) + ' (en IM)', JSON.stringify(ls.map(function (x) { return [x.ligne, x.etat, x.voie, x.voies_permises, x.raison]; })));
          faisables.forEach(function (lp) {
            const voies = lp.voies_permises || lp.voies || String(lp.voie || '').split(/\s*ou\s*/);
            ok(voies.indexOf('IV') < 0 && voies.length > 0, code + ' · aucune voie IV ouverte au salarié (' + lp.ligne + ')', JSON.stringify(voies));
          });
          const j1 = faisables.filter(function (lp) { return (lp.administrations || []).some(function (x) { return instant(x.prevu) === instant(debut); }); });
          ok(j1.length > 0, code + ' · Kevin 20/12 : la 1re injection (J1) est faisable par le salarié en IM', JSON.stringify(faisables.map(function (x) { return [x.ligne, (x.administrations || []).map(function (y) { return y.prevu; })]; })));
          const tot = {}; faisables.forEach(function (lp) { (lp.administrations || []).forEach(function (x) { tot[instant(x.prevu)] = 1; }); });
          ok(Object.keys(tot).length === 3, code + ' · 3 injections sur 3 jours pour le salarié (J1, J2, J3)', Object.keys(tot).map(function (t) { return new Date(Number(t)).toISOString(); }).join(', '));
          ok((lpC || []).some(function (lp) { return /IV/.test(String(lp.voie || '') + ' ' + JSON.stringify(lp.voies || [])); }), code + ' · la direction garde la 1re injection en veine lente (PDF)');
        }
        if (regle === 'S-12') {
          ['faible', 'deshydrate'].forEach(function (f) {
            const c2 = contexteDe(cas, 'direction'); c2.etat.diarrhee_depuis_h = 6; c2.etat[f] = true;
            ok(bloquantsDe(evaluer(Pp, c2), cible, 'S-12').length > 0, code + ' · S-12 : veau ' + f + ' → bloqué');
          });
        }
      }
    });
  });
}

/* ---------- les 10 cas ---------- */
(oracle.cas || []).forEach(function (cas) {
  if (seulement.length && seulement.indexOf(cas.id) < 0) return;
  casCourant = cas.id;
  console.log(cas.id + ' – ' + cas.titre);
  const ctx = contexteDe(cas, 'direction');
  const r = essai('rejouer le chemin', function () { return rejouer(cas, ctx); }) || {cartes: [], fins: []};
  const autres = (cas.autres_cartes || []).map(codeCarte).filter(Boolean);
  if (cas.carte) {
    ok(r.cartes.indexOf(cas.carte) >= 0, 'même carte que le PDF : ' + cas.carte, 'cartes vues sur le chemin : ' + (r.cartes.join(', ') || 'aucune'));
    autres.forEach(function (c) { ok(r.cartes.indexOf(c) >= 0, 'carte liée : ' + c, 'cartes vues : ' + r.cartes.join(', ')); });
    ok(r.fins.some(function (f) { return f.type === 'carte'; }), "l'arbre finit sur une carte de protocole", JSON.stringify(r.fins.map(function (f) { return f.type; })));
    const deLaCarte = function (code) {
      const lignes = (paquet.cartes[code] && paquet.cartes[code].lignes) || [];
      return (cas.produits || []).filter(function (p) { return !p.produit_id || lignes.some(function (l) { return l.produit === p.produit_id; }); });
    };
    essai('carte ' + cas.carte, function () {
      const prods = autres.length ? (cas.produits || []).filter(function (p) { return p.produit_id && deLaCarte(cas.carte).indexOf(p) >= 0; }) : (cas.produits || []);
      verifierCarte(cas, cas.carte, prods, true);
    });
    autres.forEach(function (c) {
      essai('carte ' + c, function () {
        /* carte liée (ex. traitement du lot) : si elle est « à compléter », aucune dose ne sort, quel que soit le produit */
        const P = S6.doses.prescrire(paquet, c, contexteDe(cas, 'direction'), {debut: ctx.maintenant});
        if (paquet.cartes[c] && paquet.cartes[c].statut === 'a_completer') {
          ok(P.complet === false, c + ' : carte à compléter → prescription incomplète');
          ok(!(P.lignes || []).some(function (lp) { return (lp.etat === 'ok' || lp.etat === 'reserve') && O.num(lp.dose_ml) !== null; }), c + ' : carte à compléter → aucune dose calculée',
            JSON.stringify((P.lignes || []).map(function (x) { return [x.ligne, x.etat, x.dose_texte]; })));
        } else note(c + ' : statut ' + (paquet.cartes[c] && paquet.cartes[c].statut));
      });
    });
  } else {
    /* cas de troupeau : pas de carte, la fiche se déroule jusqu'au bout ; chaque vache malade suit son arbre */
    ok(r.cartes.length === 0, 'fiche de troupeau : aucune carte de traitement', r.cartes.join(', '));
    ok((paquet.declencheurs || []).some(function (d) { return d.fiche === arbreDe(cas.chemin[0].case); }), 'la fiche ' + arbreDe(cas.chemin[0].case) + ' a au moins un déclencheur dans le paquet');
  }
  /* consigne d'appel du cas : la formule exacte quand l'oracle la demande */
  if (/^\s*(URGENT|appeler|PAS d)/i.test(cas.appel || '') && /appeler Kevin ou Xavier/.test(cas.appel || '')) {   // « Aucun appel imposé » ou appel conditionnel : rien à exiger
    const appels = (cas.chemin || []).map(function (e) { const a = paquet.arbres[arbreDe(e.case)]; return a && a.cases[e.case]; }).filter(function (c) { return c && c.appel; });
    ok(appels.length > 0 || (cas.carte && JSON.stringify(paquet.cartes[cas.carte]).indexOf(FORMULE) >= 0), "le chemin ou la carte porte la consigne d'appel", '');
    appels.forEach(function (c) { if (c.appel === 'formule') ok(O.norm(c.texte).replace(/’/g, "'").indexOf(O.norm('appeler Kevin ou Xavier')) >= 0, 'case ' + c.id + ' : formule d\'appel dans le texte'); });
  }
});

console.log('\nsante6_cas_test : ' + nOk + ' OK, ' + nKo + ' échec(s), ' + nNote + ' note(s)');
if (nKo) { console.log(echecs.map(function (e) { return ' - ' + e; }).join('\n')); process.exit(1); }
