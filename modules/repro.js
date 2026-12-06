/* Module « Repro » de l'appli Arvorik (v0.3).
   - Prévisionnel sur 36 mois, mois par mois : vaches à la traite à Bréhand et à Plessala, taries, prépa, vêlages.
   - Détail des vêlages à venir (sûrs, probables, estimés).
   - Indicateurs : IVV, IVIA1, réussite en IA1, TG21 (+ TS21, semence sexée, âge au 1er vêlage).
   Données : exports Horizon du dossier 08 (action repro.donnees de l'API, voir apps-script/Repro.gs).
   Aucun prix. Formules : docs/repro.md. Le calcul (calculer) tourne aussi sous Node pour les tests. */
(function () {
'use strict';
const G = typeof globalThis !== 'undefined' ? globalThis : window;
G.ARVORIK = G.ARVORIK || {};
G.ARVORIK.modules = G.ARVORIK.modules || {};
const SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';

/* ---------- dates : nombre de jours depuis le 01/01/1970 ---------- */
const J = s => { if (!s) return null; const t = Date.parse(String(s).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? null : Math.round(t / 864e5); };
const ISO = d => new Date(d * 864e5).toISOString().slice(0, 10);
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const moisCle = d => ISO(d).slice(0, 7);
const moisNom = cle => MOIS[+cle.slice(5, 7) - 1] + ' ' + cle.slice(0, 4);
const moisCourt = cle => MOIS[+cle.slice(5, 7) - 1].replace('.', '') + ' ' + cle.slice(2, 4);
const jjmm = d => ISO(d).slice(8, 10) + '/' + ISO(d).slice(5, 7);
const jjmmaa = d => jjmm(d) + '/' + ISO(d).slice(0, 4);
const MOIS_J = 30.44;
const moy = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const med = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const taux = (ok, n) => n ? ok / n : null;

/* Semence sexée : règle de Kevin (05/12/2026) = un « X » à la fin du nom du taureau (après un espace). */
function semence(taureau, type) {
  if (type === 'E') return 'embryon';
  const t = String(taureau || '').trim();
  if (!t) return null;
  return /\sX$/.test(t) ? 'sexee' : 'conventionnelle';
}

/* ---------- réglages (modifiables par Kevin : ctx.reglage('repro.<cle>', defaut)) ----------
   defaut '' = valeur observée dans les exports Horizon (ou repli indiqué). */
const REGLAGES = [
  {cle: 'tarissement_j', titre: 'Tarissement avant le vêlage', unite: 'jours', defaut: 60, source: 'Kevin'},
  {cle: 'prepa_j', titre: 'Entrée en prépa vêlage avant le vêlage', unite: 'jours', defaut: 14, source: 'Kevin (environ 2 semaines)'},
  {cle: 'reforme_pct', titre: 'Réforme des vaches', unite: '% par an', defaut: 30, source: 'Kevin (environ 30 %)'},
  {cle: 'npi_lait_seuil', titre: '« Ne pas inséminer » (réforme décidée) : la vache sort quand elle fait moins de', unite: 'L / jour', defaut: 25, source: 'Kevin (06/12)'},
  {cle: 'baisse_lait_pct', titre: 'Baisse du lait d\'une vache par mois (pour dater sa sortie)', unite: '% par mois', defaut: 8, source: 'proposé'},
  {cle: 'npi_delai_j', titre: '« Ne pas inséminer » sans lait connu : sortie étalée sur', unite: 'jours', defaut: 60, source: 'proposé'},
  {cle: 'attente_j', titre: 'Attente après vêlage avant la 1re IA (pour le TG21)', unite: 'jours', defaut: 50, source: 'proposé'},
  {cle: 'jours_ouverts_j', titre: 'Vêlage → IA fécondante (médiane, prévisionnel)', unite: 'jours', defaut: '', source: 'observé', repli: 110},
  {cle: 'gestation_j', titre: 'Durée de gestation', unite: 'jours', defaut: '', source: 'observé', repli: 280},
  {cle: 'reussite_vache_pct', titre: 'Réussite des IA des vaches (prévisionnel)', unite: '%', defaut: '', source: 'observé', repli: 38},
  {cle: 'reussite_genisse_pct', titre: 'Réussite des IA des génisses (prévisionnel)', unite: '%', defaut: '', source: 'observé', repli: 55},
  {cle: 'age_velage1_mois', titre: 'Âge au 1er vêlage (médiane, prévisionnel)', unite: 'mois', defaut: '', source: 'observé', repli: 24},
  {cle: 'femelles_par_velage_pct', titre: 'Veaux femelles gardés pour 100 vêlages', unite: '%', defaut: '', source: 'observé', repli: 42},
  {cle: 'perte_genisses_pct', titre: 'Pertes et ventes de génisses', unite: '% par an', defaut: '', source: 'observé', repli: 5},
  {cle: 'cap_brehand', titre: 'Places à la traite à Bréhand (4 robots)', unite: 'vaches', defaut: 210, source: 'Kevin'},
  {cle: 'cap_plessala', titre: 'Places à la traite à Plessala', unite: 'vaches', defaut: 110, source: 'Kevin'},
  {cle: 'plessala_autres', titre: 'Vaches des Trois Villages à Plessala (saisie à la main en attendant le logiciel de Plessala)', unite: 'vaches', defaut: 0, source: 'Kevin (saisie)'},
  {cle: 'plessala_autres_date', titre: 'Effectif des Trois Villages saisi le', unite: 'AAAA-MM-JJ', defaut: '', source: 'automatique', texte: true},
  {cle: 'nouvelle_stabu_mois', titre: 'Nouvelle stabulation (400 places) en service à partir de', unite: 'AAAA-MM', defaut: '2028-04', source: 'Kevin (printemps 2028)', texte: true},
  {cle: 'cap_nouvelle', titre: 'Places à Bréhand avec la nouvelle stabulation', unite: 'vaches', defaut: 400, source: 'Kevin'},
  {cle: 'delai_resultat_j', titre: 'Délai avant de juger une IA', unite: 'jours', defaut: 45, source: 'proposé'},
  {cle: 'periode_mois', titre: 'Période des indicateurs', unite: 'mois', defaut: 12, source: 'proposé'},
  {cle: 'horizon_mois', titre: 'Durée du prévisionnel', unite: 'mois', defaut: 36, source: 'Kevin'}
];
const DEFAUTS = Object.fromEntries(REGLAGES.map(r => [r.cle, r.defaut]));
const nombre = v => { if (v === '' || v === null || v === undefined) return null; const n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; };

/* ---------- préparation des données ---------- */
function normaliser(D) {
  D = D || {};
  const cols = D.colsAnimaux;
  const animaux = (D.animaux || []).map(r => Array.isArray(r) ? Object.fromEntries(cols.map((c, i) => [c, r[i]])) : r);
  animaux.forEach(a => { a.npi = a.npi === true || a.npi === 1 || a.npi === '1' || a.npi === 'oui'; a.rang = Number(a.rang) || 0; });
  return {animaux, velages: D.velages || [], ia: D.ia || [], sorties: D.sorties || [], effectifs: D.effectifs || {}, lait: D.lait || {}, laitInvente: !!D.laitInvente,
    dateInventaire: D.dateInventaire || '', dateExport: D.dateExport || D.dateInventaire || '', sources: D.sources || []};
}

function indexer(D) {
  const fiches = new Map();
  const fiche = id => { let f = fiches.get(id); if (!f) { f = {id, a: null, n: '', vel: [], ia: [], sortie: null, sortieCat: '', dernier: -1e9}; fiches.set(id, f); } return f; };
  D.animaux.forEach(a => { const f = fiche(a.id); f.a = a; f.n = a.n; });
  D.velages.forEach(v => { const d = J(v[0]); if (d === null) return; const f = fiche(v[1]); f.vel.push({d, rang: Number(v[2]) || 0, ev: v[3] === 'A' ? 'A' : 'V', fem: Number(v[4]) || 0}); if (!f.n && v[5]) f.n = String(v[5]); f.dernier = Math.max(f.dernier, d); });
  D.ia.forEach(x => { const d = J(x[0]); if (d === null) return; const f = fiche(x[1]); f.ia.push({d, cat: x[2], rangLac: Number(x[3]) || 0, jl: x[4] === null || x[4] === '' ? null : Number(x[4]), rang: Number(x[5]) || 0, taureau: x[6] || '', type: x[7] || 'I', sem: semence(x[6], x[7])}); if (!f.n && x[8]) f.n = String(x[8]); f.dernier = Math.max(f.dernier, d); });
  D.sorties.forEach(s => { const d = J(s[0]); if (d === null || !s[1]) return; const f = fiche(s[1]); f.sortie = d; f.sortieCat = s[2] || ''; f.sortieType = s[3] || ''; f.sortieSexe = s[4] || ''; });
  fiches.forEach(f => { f.vel.sort((a, b) => a.d - b.d); f.ia.sort((a, b) => a.d - b.d); });
  return fiches;
}

/* ---------- calcul complet ---------- */
function calculer(D0, reglages, aujourdhui) {
  const D = normaliser(D0);
  const R = Object.assign({}, DEFAUTS);
  Object.keys(reglages || {}).forEach(k => { if (reglages[k] !== undefined && reglages[k] !== null) R[k] = reglages[k]; });
  const auj = J(aujourdhui) || J(new Date().toISOString());
  const inv = J(D.dateInventaire) || auj;
  const fiches = indexer(D);
  const delai = nombre(R.delai_resultat_j) ?? 45, VWP = nombre(R.attente_j) ?? 50, periodeJ = Math.round((nombre(R.periode_mois) || 12) * MOIS_J);
  const avert = [];

  /* présence dans le troupeau */
  fiches.forEach(f => {
    if (f.a) { f.statut = 'present'; f.entree = J(f.a.arr) ?? J(f.a.nais) ?? Math.min(...f.vel.map(v => v.d), ...f.ia.map(x => x.d), inv); f.finConnue = f.sortie ?? 1e9; }
    else if (f.sortie !== null) { f.statut = 'sorti'; f.finConnue = f.sortie; }
    else if (f.dernier >= auj - 450 && f.vel.length) { f.statut = 'plessala'; f.finConnue = f.dernier + 1; }   // ni à l'inventaire de Bréhand, ni sortie : vache passée à Plessala
    else { f.statut = 'disparu'; f.finConnue = f.dernier + 1; }
    if (f.entree === undefined) f.entree = Math.min(...f.vel.map(v => v.d), ...f.ia.map(x => x.d));
  });

  /* durée de gestation observée : vêlage moins IA fécondante (IA 260 à 300 j avant) */
  const diffs = [];
  fiches.forEach(f => f.vel.forEach(v => { if (v.ev !== 'V') return; const m = dernierAvant(f.ia, v.d - 300, v.d - 260); if (m) diffs.push(v.d - m.d); }));
  const gestObs = med(diffs);
  const GJ = Math.round(nombre(R.gestation_j) ?? gestObs ?? 280);

  /* conceptions : IA fécondante (si trouvée) sinon vêlage moins la gestation ; gestation en cours = dernière IA ou vêlage prévu moins la gestation */
  fiches.forEach(f => {
    f.conc = [];
    f.vel.forEach(v => {
      if (v.ev === 'V') { const m = dernierAvant(f.ia, v.d - 300, v.d - 260); f.conc.push({c: m ? m.d : v.d - GJ, fin: v.d, ia: m || null, rang: v.rang}); }
      else { const m = dernierAvant(f.ia, v.d - 250, v.d - 30); if (m) f.conc.push({c: m.d, fin: v.d, ia: m, avort: true}); }
    });
    const a = f.a;
    if (a && a.gest === 'oui' && a.vp && !f.vel.some(v => v.d > inv - 3)) {
      const vp = J(a.vp), dia = J(a.dia);
      const c = (dia !== null && Math.abs(vp - dia - GJ) <= 30) ? dia : vp - GJ;
      f.conc.push({c, fin: vp, ia: f.ia.find(x => x.d === c) || null, enCours: true, rang: a.cat === 'G' ? 1 : a.rang + 1});
    }
  });

  /* résultat d'une IA : ok, echec, inconnu, attente */
  function resultat(f, x) {
    if (x.d > auj - delai) return 'attente';
    if (f.conc.some(c => c.ia === x || (!c.ia && Math.abs(c.c - x.d) <= 5))) return 'ok';
    if (f.ia.some(y => y.d > x.d + 3 && y.d <= x.d + 250)) return 'echec';
    const v = f.vel.find(w => w.d > x.d);
    if (v) return v.d - x.d < 250 ? 'inconnu' : 'echec';
    if (f.a && x.d < inv) {
      if (f.a.gest === 'non') return 'echec';
      if (f.a.gest === 'oui') { const c = f.conc.find(k => k.enCours); return c && c.c > x.d ? 'echec' : 'inconnu'; }
    }
    return 'inconnu';
  }
  const enceinte = (f, d) => f.conc.some(c => c.c <= d && d < c.fin);

  /* ---------- indicateurs sur une période [fin - période, fin] ---------- */
  function indicateurs(fin) {
    const deb = fin - periodeJ, debR = deb - delai, finR = fin - delai;
    const ivv = [], ivia1 = [], age1v = [], age1ia = []; let ivvExclus = 0;
    const g = () => ({ok: 0, echec: 0, inconnu: 0});
    const re = {ia1V: g(), ia1G: g(), toutesV: g(), toutesG: g(), sexee: g(), conventionnelle: g(), embryon: g()};
    let nIA = 0, nSexee = 0, nEmbryon = 0, nSansTaureau = 0;
    fiches.forEach(f => {
      f.vel.forEach((v, i) => {
        if (v.ev !== 'V' || v.d <= deb || v.d > fin) return;
        if (v.rang >= 2) { const p = f.vel.slice(0, i).reverse().find(w => w.ev === 'V'); if (p) { const x = v.d - p.d; if (x >= 300 && x <= 1000) ivv.push(x); else ivvExclus++; } }
        if (v.rang === 1 && f.a && J(f.a.nais) !== null) age1v.push((v.d - J(f.a.nais)) / MOIS_J);
      });
      f.ia.forEach(x => {
        if (x.d > deb && x.d <= fin) {
          nIA++; if (x.sem === 'sexee') nSexee++; if (x.sem === 'embryon') nEmbryon++; if (x.sem === null) nSansTaureau++;
          if (x.cat === 'V' && x.rang === 1 && x.jl > 0 && x.jl < 400) ivia1.push(x.jl);
          if (x.cat === 'G' && x.rang === 1 && f.a && J(f.a.nais) !== null) age1ia.push((x.d - J(f.a.nais)) / MOIS_J);
        }
        if (x.d > debR && x.d <= finR) {
          const r = resultat(f, x); if (r === 'attente') return;
          const add = k => re[k][r]++;
          if (x.cat === 'V') { add('toutesV'); if (x.rang === 1) add('ia1V'); } else { add('toutesG'); if (x.rang === 1) add('ia1G'); }
          if (x.sem) add(x.sem);
        }
      });
    });
    /* TG21 et TS21 des vaches : cycles de 21 jours */
    let elig = 0, gest = 0, ins = 0;
    for (let a0 = debR; a0 + 21 <= finR; a0 += 21) {
      fiches.forEach(f => {
        if (!f.vel.length || f.entree > a0 || f.finConnue < a0 + 21) return;
        const lv = dernierAvant(f.vel, -1e9, a0);
        if (!lv || a0 - lv.d < VWP || enceinte(f, a0)) return;
        if (f.a && f.a.npi && !f.conc.some(c => c.c > lv.d)) {
          const der = dernierAvant(f.ia, lv.d, 1e9);
          if (a0 > (der ? der.d + 21 : lv.d + VWP + 21)) return;   // réforme décidée : plus à inséminer
        }
        elig++;
        if (f.conc.some(c => c.c >= a0 && c.c < a0 + 21)) gest++;
        if (f.ia.some(x => x.d >= a0 && x.d < a0 + 21)) ins++;
      });
    }
    const t = k => ({taux: taux(re[k].ok, re[k].ok + re[k].echec), ...re[k], n: re[k].ok + re[k].echec});
    return {
      debut: ISO(deb), fin: ISO(fin), debutResultats: ISO(debR), finResultats: ISO(finR),
      ivv: {moy: moy(ivv), med: med(ivv), n: ivv.length, exclus: ivvExclus},
      ivia1: {moy: moy(ivia1), med: med(ivia1), n: ivia1.length},
      reussiteIA1Vaches: t('ia1V'), reussiteIA1Genisses: t('ia1G'), reussiteVaches: t('toutesV'), reussiteGenisses: t('toutesG'),
      reussiteSexee: t('sexee'), reussiteConventionnelle: t('conventionnelle'), reussiteEmbryon: t('embryon'),
      tg21: {taux: taux(gest, elig), gestations: gest, eligibles: elig}, ts21: {taux: taux(ins, elig), inseminees: ins, eligibles: elig},
      semence: {ia: nIA, sexee: nSexee, embryon: nEmbryon, sansTaureau: nSansTaureau, partSexee: taux(nSexee, nIA - nEmbryon - nSansTaureau)},
      age1velage: {moy: moy(age1v), med: med(age1v), n: age1v.length}, age1ia: {moy: moy(age1ia), med: med(age1ia), n: age1ia.length}
    };
  }
  const ind = indicateurs(auj), indAvant = indicateurs(auj - periodeJ);

  /* ---------- valeurs observées pour le prévisionnel ---------- */
  let nVel = 0, nFem = 0, sortVache = 0, sortGen = 0;
  fiches.forEach(f => {
    f.vel.forEach(v => { if (v.ev === 'V' && v.d > auj - 730 && v.d <= auj) { nVel++; nFem += v.fem; } });
    if (f.sortie !== null && f.sortie > auj - 365 && f.sortie <= auj && f.sortieType !== 'Mort-né') {
      if (f.sortieCat === 'Vache') sortVache++;
      if (f.sortieCat === 'Génisse' || (f.sortieCat === 'Veau' && f.sortieSexe === 'Femelle')) sortGen++;
    }
  });
  const nVaches = D.animaux.filter(a => a.cat === 'V').length, nGen = D.animaux.filter(a => a.cat === 'G').length;
  const obs = {
    gestation_j: gestObs, reussite_vache_pct: pct(ind.reussiteVaches.taux), reussite_genisse_pct: pct(ind.reussiteGenisses.taux),
    tg21_pct: pct(ind.tg21.taux), age_velage1_mois: ind.age1velage.med !== null ? Math.round(ind.age1velage.med * 10) / 10 : null,
    femelles_par_velage_pct: nVel ? Math.round(nFem / nVel * 100) : null,
    perte_genisses_pct: nGen ? Math.round(sortGen / (nGen + sortGen / 2) * 100) : null,
    reforme_pct: nVaches ? Math.round(sortVache / (nVaches + sortVache / 2) * 100) : null
  };
  /* distributions observées (24 derniers mois) : jours vêlage → conception (vaches), âge à la conception (génisses) */
  const dOuv = [], aConc = [];
  fiches.forEach(f => f.conc.forEach(c => {
    if (c.avort || c.c < auj - 730 || c.c > auj) return;
    if (c.rang >= 2) { const lv = dernierAvant(f.vel.filter(v => v.ev === 'V'), -1e9, c.c - 1); if (lv) { const x = c.c - lv.d; if (x >= 20 && x <= 700) dOuv.push(x); } }
    else if (c.rang === 1 && f.a && J(f.a.nais) !== null) { const x = c.c - J(f.a.nais); if (x > 250 && x < 1200) aConc.push(x); }
  }));
  obs.jours_ouverts_j = dOuv.length >= 10 ? Math.round(med(dOuv)) : null;
  obs.age_velage1_mois = aConc.length >= 10 ? Math.round((med(aConc) + GJ) / MOIS_J * 10) / 10 : obs.age_velage1_mois;
  obs.tg21_pct = pct(ind.tg21.taux);
  const val = (cle) => { const r = REGLAGES.find(x => x.cle === cle); const v = nombre(R[cle]); if (v !== null) return v; if (obs[cle] !== null && obs[cle] !== undefined) return obs[cle]; return r.repli; };
  const P = {
    tar: val('tarissement_j'), prepa: val('prepa_j'), reforme: val('reforme_pct') / 100, npiDelai: val('npi_delai_j'), VWP,
    G: GJ, pV: Math.min(0.95, Math.max(0.05, val('reussite_vache_pct') / 100)), pG: Math.min(0.95, Math.max(0.05, val('reussite_genisse_pct') / 100)),
    TG: Math.min(0.9, Math.max(0.03, (obs.tg21_pct ?? 20) / 100)), age1V: val('age_velage1_mois'), joursOuverts: val('jours_ouverts_j'), fem: val('femelles_par_velage_pct') / 100,
    perteG: val('perte_genisses_pct') / 100, capB: val('cap_brehand'), capP: val('cap_plessala'), autresP: val('plessala_autres'),
    nouvelle: String(R.nouvelle_stabu_mois || '').trim().slice(0, 7), capN: val('cap_nouvelle'), horizon: Math.max(1, Math.min(60, Math.round(val('horizon_mois')))),
    npiSeuil: val('npi_lait_seuil'), baisseLait: Math.min(0.5, Math.max(0.01, val('baisse_lait_pct') / 100)),
    autresDate: String(R.plessala_autres_date || '').trim().slice(0, 10)
  };
  /* RP2 : une vache « ne pas inséminer » sort quand son lait passe sous le seuil (25 L/j). Lait du jour connu :
     date estimée avec une baisse régulière par mois ; déjà sous le seuil : sortie dans la semaine. Lait inconnu : null. */
  const npiListe = [];
  function sortieNpi(a) {
    const L0 = nombre(D.lait[a.n] ?? D.lait[a.id]);
    if (L0 === null || a.prod === 'T') return null;
    if (L0 < P.npiSeuil) return auj + 7;
    return auj + Math.min(730, Math.max(7, Math.round(Math.log(P.npiSeuil / L0) / Math.log(1 - P.baisseLait) * MOIS_J)));
  }

  /* ---------- prévisionnel ---------- */
  const mois = []; { const d0 = new Date(auj * 864e5); for (let i = 0; i < P.horizon; i++) { const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + i, 1)); mois.push(d.toISOString().slice(0, 7)); } }
  const finH = J(new Date(Date.UTC(+mois[mois.length - 1].slice(0, 4), +mois[mois.length - 1].slice(5, 7), 1)).toISOString());
  const idxMois = []; for (let d = auj; d < finH; d++) idxMois.push(mois.indexOf(moisCle(d)));
  const acc = mois.map(m => ({mois: m, jours: 0, LB: 0, LS: 0, T: 0, P: 0, Gn: 0, velV: 0, velG: 0, velSur: 0, velProb: 0, velEst: 0, reformes: 0, reformesDecidees: 0, pertesG: 0, naissF: 0}));
  idxMois.forEach(i => acc[i].jours++);
  /* distributions décalées pour que leur médiane = réglage de Kevin (sinon = observé) */
  const decal = (liste, cible) => { const m = med(liste); return liste.map(x => x + (m === null ? 0 : cible - m)).sort((a, b) => a - b); };
  const dOuvS = dOuv.length >= 10 ? decal(dOuv, P.joursOuverts) : [];
  const aConcS = aConc.length >= 10 ? decal(aConc, P.age1V * MOIS_J - P.G) : [];
  const ouvMoy = dOuvS.length ? moy(dOuvS) : P.joursOuverts;
  P.intervalle = Math.round(ouvMoy + P.G);          // intervalle vêlage-vêlage utilisé après un vêlage prévu
  const K = 6;
  function quantiles(liste, seuil) { const c = liste.filter(x => x > seuil); if (c.length < 5) return null; const k = Math.min(K, c.length); return Array.from({length: k}, (_, i) => c[Math.floor((i + 0.5) / k * c.length)]); }
  function geo(debut, p, w) { const r = []; let reste = w; for (let k = 1; k <= 8; k++) { const wk = w * p * Math.pow(1 - p, k - 1); r.push({c: Math.round(debut + 21 * (k - 0.5)), w: wk}); reste -= wk; } r.push({c: Math.round(debut + 21 * 8.5), w: reste}); return r; }
  /* conception d'une vache vide : loi observée « jours vêlage → conception », sachant qu'elle est encore vide au seuil */
  function concVache(dv, seuil, w) {
    const base = dv ?? auj - 60, t = Math.max(seuil, auj) - base, q = quantiles(dOuvS, t);
    if (q) return q.map(x => ({c: Math.max(auj, base + x), w: w / q.length}));
    return geo(Math.max(seuil, auj, base + P.VWP), P.TG, w);
  }
  function concGenisse(nais, seuil, w) {
    const base = nais ?? auj - 450, t = Math.max(seuil, auj) - base, q = quantiles(aConcS, t);
    if (q) return q.map(x => ({c: Math.max(auj, base + x), w: w / q.length}));
    return geo(Math.max(seuil, auj), P.pG, w);
  }
  const nNpi = D.animaux.filter(a => a.cat === 'V' && a.npi).length;
  const hV = -Math.log(1 - Math.min(0.95, P.reforme)) / 365;
  const hV1 = -Math.log(1 - Math.min(0.95, Math.max(0, P.reforme - (nVaches ? nNpi / nVaches : 0)))) / 365;   // 1re année : les « ne pas inséminer » font déjà partie des 30 %
  const hG = -Math.log(1 - Math.min(0.95, P.perteG)) / 365;
  const branches = [];
  const detail = [];

  function branche(o) {
    /* o : {f, cat, site, w, etat 'L'|'T'|'G', V (prochain vêlage), dv, sortie, statut, debut, spawn} */
    const pts = [[o.debut ?? auj, o.etat]], vels = [];
    let V = o.V === null || o.V === undefined ? null : Math.round(o.V), etat = o.etat;   // jours entiers
    while (V !== null && V - P.tar < finH) {          // le tarissement d'un vêlage juste après la fin compte aussi
      if (etat !== 'G') pts.push([Math.max(o.debut ?? auj, V - P.tar), 'T']);
      pts.push([Math.max(o.debut ?? auj, V - P.prepa), 'P']);
      pts.push([V, 'L']); if (V < finH) vels.push(V);
      etat = 'L';
      V = V + P.intervalle;
    }
    let fin = finH;
    if (o.sortie !== null && o.sortie !== undefined && o.sortie < finH) { fin = o.sortie; }
    const p2 = pts.filter(p => p[0] < fin).sort((a, b) => a[0] - b[0]);
    const b = {f: o.f, cat: o.cat, site: o.site, w: o.w, pts: p2, vels: vels.filter(v => v < fin), fin, sortieDecidee: fin < finH, statut: o.statut, debut: o.debut ?? auj, spawn: o.spawn !== false, premierVelage: o.V};
    branches.push(b);
    const v1 = b.vels[0];
    if (v1 !== undefined && (o.statut === 'sur' || o.statut === 'probable') && v1 < auj + 400) detail.push({d: v1, n: o.f ? o.f.n : '', cat: o.cat, rang: o.f && o.f.a ? o.f.a.rang : null, lieu: o.f && o.f.a ? (o.f.a.lieu || '') : (o.site === 'S' ? 'Plessala' : ''), statut: o.statut, chance: o.w, npi: !!(o.f && o.f.a && o.f.a.npi), ia: o.ia ?? null});
    return b;
  }
  const vides = (liste, base) => liste.forEach(x => branche({...base, V: x.c + P.G, statut: 'estime', w: x.w}));
  const npiSorties = (base) => [1, 3, 5].forEach(i => branche({...base, V: null, statut: 'reforme', w: 1 / 3, sortie: auj + Math.round(P.npiDelai * i / 6)}));
  let departB = 0, departS = 0;

  fiches.forEach(f => {
    const a = f.a;
    if (a) {
      const site = a.site === 'S' ? 'S' : 'B';
      const velPost = f.vel.filter(v => v.d > inv && v.d <= auj && v.ev === 'V').pop();
      const sNpi = a.npi && a.cat === 'V' ? sortieNpi(a) : null;
      if (a.npi && a.cat === 'V') npiListe.push({n: a.n, lait: nombre(D.lait[a.n] ?? D.lait[a.id]), sortie: sNpi === null ? null : ISO(sNpi), estimee: sNpi === null});
      const sortie = a.npi ? (sNpi ?? auj + P.npiDelai) : null;
      if (a.cat === 'V' || velPost) {
        let etat = a.prod === 'T' ? 'T' : 'L', V = null, dv = J(a.dv);
        if (velPost) { etat = 'L'; dv = velPost.d; }
        else if (a.gest === 'oui' && a.vp) V = Math.max(auj + 1, J(a.vp));
        else if (etat === 'T') V = a.vp ? Math.max(auj + 1, J(a.vp)) : auj + P.prepa;
        if (etat === 'L') { if (site === 'S') departS++; else departB++; }
        const base = {f, cat: 'V', site, etat, dv, sortie};
        if (V !== null) branche({...base, V, statut: 'sur', w: 1});
        else if (a.npi && sNpi !== null) branche({...base, V: null, statut: 'reforme', w: 1, sortie: sNpi});
        else if (a.npi) npiSorties(base);
        else if (a.gest === '?' && a.dia && auj - J(a.dia) < P.G - 10) {
          branche({...base, V: J(a.dia) + P.G, statut: 'probable', w: P.pV, ia: J(a.dia)});
          vides(concVache(dv, J(a.dia) + 21, 1 - P.pV), base);
        } else vides(concVache(dv, auj, 1), base);
      } else if (a.cat === 'G') {
        const nais = J(a.nais), base = {f, cat: 'G', site: 'B', etat: 'G', sortie};
        if (a.gest === 'oui' && a.vp) branche({...base, V: Math.max(auj + 1, J(a.vp)), statut: 'sur', w: 1});
        else if (a.npi) npiSorties(base);
        else if (a.gest === '?' && a.dia && auj - J(a.dia) < P.G - 10) {
          branche({...base, V: J(a.dia) + P.G, statut: 'probable', w: P.pG, ia: J(a.dia)});
          vides(concGenisse(nais, J(a.dia) + 21, 1 - P.pG), base);
        } else vides(concGenisse(nais, auj, 1), base);
      }
    } else if (f.statut === 'plessala') {
      /* vaches d'Arvorik passées à Plessala : état reconstitué avec leurs derniers événements */
      const lv = dernierAvant(f.vel, -1e9, auj), dIA = lv ? f.ia.filter(x => x.d > lv.d) : f.ia;
      const x = dIA[dIA.length - 1];
      const enLait = !lv || !x || auj < x.d + P.G - P.tar;
      if (enLait) departS++;
      const base = {f, cat: 'V', site: 'S', etat: 'L', dv: lv ? lv.d : null};
      if (x && auj - x.d < P.G - 10) {
        branche({...base, V: x.d + P.G, statut: 'probable', w: P.pV, ia: x.d});
        vides(concVache(base.dv, x.d + 21, 1 - P.pV), base);
      } else vides(concVache(base.dv, auj, 1), base);
    }
  });

  /* simulation jour par jour : poids = probabilité que l'animal soit encore là (réforme, pertes) */
  const futures = [];   // naissances de femelles groupées par mois
  function simuler(b) {
    let w = b.w, k = 0;
    const premierV = b.vels.length ? b.vels[0] : 1e9;
    const velSet = new Set(b.vels);
    for (let d = b.debut; d < b.fin; d++) {
      if (d < auj) continue;
      while (k + 1 < b.pts.length && b.pts[k + 1][0] <= d) k++;
      const st = b.pts[k][1], m = idxMois[d - auj], A = acc[m];
      if (st === 'L') A[b.site === 'S' ? 'LS' : 'LB'] += w; else if (st === 'T') A.T += w; else if (st === 'P') A.P += w; else if (st === 'G') A.Gn += w;
      if (velSet.has(d)) {
        if (b.cat === 'G' || b.cat === 'futur') { if (d === premierV) A.velG += w; else A.velV += w; } else A.velV += w;
        if (d === premierV) A[b.statut === 'sur' ? 'velSur' : b.statut === 'probable' ? 'velProb' : 'velEst'] += w; else A.velEst += w;
        A.naissF += w * P.fem;
        if (b.spawn && d + P.age1V * MOIS_J * 0.85 < finH) { const i = idxMois[d - auj]; const x = futures[i] = futures[i] || {w: 0, dw: 0}; x.w += w * P.fem; x.dw += d * w * P.fem; }
      }
      if (b.sortieDecidee && b.statut === 'reforme') continue;   // sortie à date fixe, pas de réforme au hasard en plus
      const h = (d < premierV && (b.cat === 'G' || b.cat === 'futur')) ? hG : (d - auj < 365 ? hV1 : hV);
      const wn = w * Math.exp(-h);
      if (d < premierV && (b.cat === 'G' || b.cat === 'futur')) A.pertesG += w - wn; else A.reformes += w - wn;
      w = wn;
    }
    if (b.sortieDecidee && b.fin < finH && b.fin >= auj) { const A = acc[idxMois[b.fin - auj]]; A.reformesDecidees += w; A.reformes += w; }
  }
  branches.slice().forEach(simuler);
  /* génisses nées pendant le prévisionnel : 1er vêlage à l'âge réglé */
  futures.forEach(x => {
    if (!x || x.w <= 0) return;
    const d = Math.round(x.dw / x.w);
    concGenisse(d, d, x.w).forEach(c => simuler(branche({f: null, cat: 'futur', site: 'B', etat: 'G', V: c.c + P.G, statut: 'estime', w: c.w, debut: d, spawn: false})));
  });

  /* répartition entre Bréhand et Plessala, dans la limite des places */
  const lignes = acc.map(A => {
    const n = A.jours || 1, LB = A.LB / n, LS = A.LS / n;
    const neuve = P.nouvelle && A.mois >= P.nouvelle;
    const capB = neuve ? P.capN : P.capB, capP = P.capP, autres = P.autresP;
    let B, S, exc;
    if (neuve) { const pool = LB + LS; B = Math.min(pool, capB); const resteS = Math.min(pool - B, Math.max(0, capP - autres)); S = autres + resteS; exc = pool - B - resteS; }
    else { B = Math.min(LB, capB); S = autres + LS + (LB - B); exc = Math.max(0, S - capP); S -= exc; }
    return {mois: A.mois, jours: A.jours, brehand: B, plessala: S, plessalaArvorik: Math.max(0, S - autres), excedent: exc, total: LB + LS + autres,
      capBrehand: capB, capPlessala: capP, nouvelleStabu: !!neuve, taries: A.T / n, prepa: A.P / n, genisses: A.Gn / n,
      velages: A.velV + A.velG, velagesVaches: A.velV, velagesGenisses: A.velG, velagesSurs: A.velSur, velagesProbables: A.velProb, velagesEstimes: A.velEst,
      reformes: A.reformes, reformesDecidees: A.reformesDecidees, pertesGenisses: A.pertesG, naissancesFemelles: A.naissF};
  });

  /* détail des vêlages (12 prochains mois environ) */
  detail.sort((a, b) => a.d - b.d);
  const parMois = {};
  detail.forEach(x => { const m = moisCle(x.d); (parMois[m] = parMois[m] || []).push(x); });

  /* alertes */
  const alertes = [];
  const exc = lignes.filter(l => l.excedent >= 0.5);
  if (exc.length) { const mx = exc.reduce((a, b) => b.excedent > a.excedent ? b : a); alertes.push({niveau: 'w', texte: `Plus de vaches à la traite que de places de ${moisNom(exc[0].mois)} à ${moisNom(exc[exc.length - 1].mois)} : jusqu'à ${Math.round(mx.excedent)} vaches en trop (${moisNom(mx.mois)}). Elles sont comptées « en trop » : pas vendues dans le calcul (elles restent et vêlent).`}); }
  /* RP3 : vaches des Trois Villages saisies à la main (en attendant le logiciel de Plessala) */
  if (!P.autresDate) alertes.push({niveau: 'i', texte: `Vaches des Trois Villages : effectif pas encore saisi (${frN(P.autresP)} compté). Saisis-le dans « Vaches des Trois Villages », en attendant le logiciel de Plessala.`});
  else if (J(P.autresDate) !== null && auj - J(P.autresDate) > 31) alertes.push({niveau: 'w', texte: `Vaches des Trois Villages : effectif saisi le ${jjmmaa(J(P.autresDate))} (${frN(P.autresP)}). À mettre à jour.`});
  const creux = lignes.filter((l, i) => i > 0 && i < 13 && l.velages < 8);
  if (creux.length) alertes.push({niveau: 'i', texte: `Peu de vêlages (moins de 8) en ${creux.map(l => moisNom(l.mois)).join(', ')}.`});
  const ageIA = ind.age1ia.med ?? 15;
  const retard = D.animaux.filter(a => a.cat === 'G' && !a.npi && a.gest !== 'oui' && !a.dia && J(a.nais) !== null && (auj - J(a.nais)) / MOIS_J > ageIA + 3);
  if (retard.length) alertes.push({niveau: 'w', texte: `${retard.length} génisse(s) de plus de ${Math.round(ageIA + 3)} mois jamais inséminée(s).`, animaux: retard.map(a => a.n)});
  const nonConf = D.animaux.filter(a => a.gest === '?' && a.dia && auj - J(a.dia) > 60);
  if (nonConf.length) alertes.push({niveau: 'w', texte: `${nonConf.length} animal(aux) inséminé(s) depuis plus de 60 jours sans gestation confirmée : contrôle de gestation à faire.`, animaux: nonConf.map(a => a.n)});
  const age = auj - (J(D.dateExport) ?? auj);
  if (age > 7) alertes.push({niveau: 'b', texte: `Données Horizon du ${jjmmaa(J(D.dateExport))} (il y a ${age} jours) : demander un nouvel export.`});

  return {
    version: 1, aujourdhui: ISO(auj), dateInventaire: D.dateInventaire, dateExport: D.dateExport, sources: D.sources,
    parametres: P, observe: obs, reglages: R, indicateurs: ind, indicateursAvant: indAvant,
    depart: {brehand: departB, plessala: departS, effectifsHorizon: D.effectifs, nPlessalaReconstituees: [...fiches.values()].filter(f => f.statut === 'plessala').length},
    premiereIA: D.ia.length ? D.ia.map(x => x[0]).sort()[0] : null,
    mois: lignes, velages: detail, velagesParMois: parMois, alertes, avertissements: avert,
    npi: npiListe.sort((a, b) => (a.sortie || '9') < (b.sortie || '9') ? -1 : 1), laitInvente: D.laitInvente
  };
}
function dernierAvant(liste, min, max) { let r = null; for (const x of liste) { if (x.d >= min && x.d <= max) r = x; } return r; }
function pct(t) { return t === null || t === undefined ? null : Math.round(t * 100); }

/* =====================================================================
   Interface
   ===================================================================== */
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const frN = (n, d = 0) => n === null || n === undefined || isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d});
const frP = t => t === null || t === undefined ? '—' : frN(t * 100, 0) + ' %';
const estKevin = ctx => { const r = ((ctx && ctx.utilisateur) || {}).role; return r === 'kevin' || r === 'admin'; };
const CACHE = 'arvorik_repro_donnees', RESUME = 'arvorik_repro_resume';
const stock = {get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }};
const COUL = {B: '#15803D', S: '#2563EB'};

async function lireReglages(ctx) {
  const R = {};
  for (const r of REGLAGES) {
    let v = r.defaut;
    try { if (ctx && typeof ctx.reglage === 'function') v = await ctx.reglage('repro.' + r.cle, r.defaut); } catch (e) {}
    R[r.cle] = v;
  }
  return R;
}

async function chargerDonnees(ctx, forcer) {
  try {
    const r = await ctx.api('repro.donnees', {forcer: !!forcer});
    const D = (r && r.donnees) || r;
    if (D && D.animaux) { stock.set(CACHE, D); return {D, horsLigne: false}; }
    throw new Error((r && r.erreur) || 'Données repro absentes.');
  } catch (e) {
    const D = stock.get(CACHE);
    if (D) return {D, horsLigne: true, erreur: e.message};
    throw e;
  }
}

function rendre(el, ctx) {
  const etat = {onglet: 'prev', D: null, R: null, res: null, essai: null, choisi: null};
  el.innerHTML = `<div class="repro"><h2>Repro et renouvellement</h2>
    <div class="repro-onglets" role="tablist">
      <button class="repro-onglet" data-o="prev" aria-pressed="true">Prévisionnel</button>
      <button class="repro-onglet" data-o="vel" aria-pressed="false">Vêlages</button>
      <button class="repro-onglet" data-o="ind" aria-pressed="false">Indicateurs</button>
      <button class="repro-onglet" data-o="reg" aria-pressed="false">Réglages</button>
    </div>
    <div class="repro-info"></div><div class="repro-zone"><p class="mut">Chargement des exports Horizon…</p></div></div>`;
  const zone = el.querySelector('.repro-zone'), info = el.querySelector('.repro-info');
  /* jour du calcul : aujourd'hui ; en démo, le lendemain de l'export (les chiffres restent ceux du 06/12/2026) */
  const jour = () => ctx.aujourdhui || (ctx.demo && etat.D && etat.D.dateExport ? ISO(J(etat.D.dateExport) + 1) : undefined);
  el.querySelector('.repro-onglets').addEventListener('click', e => {
    const b = e.target.closest('[data-o]'); if (!b) return;
    etat.onglet = b.dataset.o;
    el.querySelectorAll('.repro-onglet').forEach(x => x.setAttribute('aria-pressed', x === b));
    dessiner();
  });
  zone.addEventListener('click', async e => {
    const bar = e.target.closest('[data-i]');
    if (bar) { etat.choisi = +bar.dataset.i; legendeChoisie(); return; }
    const b = e.target.closest('[data-action]'); if (!b) return;
    const a = b.dataset.action;
    if (a === 'essayer' || a === 'garder') {
      const R = Object.assign({}, etat.R);
      zone.querySelectorAll('[data-reg]').forEach(i => { R[i.dataset.reg] = i.value.trim(); });
      if (a === 'garder' && typeof ctx.reglageEcrire === 'function') {
        for (const r of REGLAGES) if (String(R[r.cle]) !== String(etat.R[r.cle])) await ctx.reglageEcrire('repro.' + r.cle, R[r.cle]);
        etat.R = R; etat.essai = null; etat.res = calculer(etat.D, etat.R, jour());
        info.innerHTML = '<div class="alert o">Réglages enregistrés.</div>';
      } else {
        etat.essai = R; etat.res = calculer(etat.D, R, jour());
        info.innerHTML = '<div class="alert i">Essai : réglages changés sur ce téléphone seulement, rien n\'est enregistré.</div>';
      }
      dessiner();
    }
    if (a === 'tv') {   // RP3 : effectif des Trois Villages saisi à la main
      const v = nombre((zone.querySelector('[data-tv]') || {}).value);
      if (v === null || v < 0 || v > 400) { info.innerHTML = '<div class="alert b">Effectif des Trois Villages : un nombre de vaches (0 à 400).</div>'; return; }
      const R = Object.assign({}, etat.R, {plessala_autres: v, plessala_autres_date: ISO(J(jour() || new Date().toISOString()))});
      if (typeof ctx.reglageEcrire === 'function') {
        try { await ctx.reglageEcrire('repro.plessala_autres', R.plessala_autres); await ctx.reglageEcrire('repro.plessala_autres_date', R.plessala_autres_date); }
        catch (x) { info.innerHTML = `<div class="alert b">${escH(x.message)}</div>`; return; }
        etat.R = R; info.innerHTML = '<div class="alert o">Effectif des Trois Villages enregistré.</div>';
      } else { etat.essai = Object.assign({}, etat.essai || etat.R, {plessala_autres: R.plessala_autres, plessala_autres_date: R.plessala_autres_date}); info.innerHTML = '<div class="alert i">Essai sur ce téléphone seulement.</div>'; }
      etat.res = calculer(etat.D, etat.essai || etat.R, jour());
      dessiner();
    }
    if (a === 'annuler') { etat.essai = null; etat.res = calculer(etat.D, etat.R, jour()); info.innerHTML = ''; dessiner(); }
    if (a === 'recharger') { zone.innerHTML = '<p class="mut">Rechargement…</p>'; demarrer(true); }
  });

  function legendeChoisie() {
    const l = etat.res && etat.res.mois[etat.choisi], z = zone.querySelector('.repro-choisi');
    if (!l || !z) return;
    z.innerHTML = `<b>${moisNom(l.mois)}</b> : Bréhand ${frN(l.brehand)} · Plessala ${frN(l.plessala)}${l.excedent >= 0.5 ? ` · <span class="repro-exc">${frN(l.excedent)} en trop</span>` : ''} · ${frN(l.velages)} vêlages`;
    zone.querySelectorAll('.repro-graphe [data-i]').forEach(r => r.classList.toggle('repro-sel', +r.dataset.i === etat.choisi));
  }

  async function demarrer(forcer) {
    try {
      const [{D, horsLigne, erreur}, R] = await Promise.all([chargerDonnees(ctx, forcer), lireReglages(ctx)]);
      etat.D = D; etat.R = R;
      etat.res = calculer(D, etat.essai || R, jour());
      const l0 = etat.res.mois[0];
      stock.set(RESUME, {mois: l0.mois, velages: Math.round(l0.velages), brehand: Math.round(l0.brehand), plessala: Math.round(l0.plessala), alerte: etat.res.alertes.some(a => a.niveau !== 'i'), le: etat.res.aujourdhui});
      info.innerHTML = horsLigne ? `<div class="alert w">Pas de réseau : derniers chiffres gardés sur ce téléphone. ${escH(erreur || '')}</div>` : '';
      dessiner();
    } catch (e) {
      zone.innerHTML = `<div class="alert b">Prévisionnel indisponible : ${escH(e.message)}</div><div class="btns"><button class="btn" data-action="recharger">Réessayer</button></div>`;
    }
  }

  function dessiner() {
    const r = etat.res; if (!r) return;
    if (etat.onglet === 'prev') zone.innerHTML = vuePrevisionnel(r, etat, ctx);
    if (etat.onglet === 'vel') zone.innerHTML = vueVelages(r);
    if (etat.onglet === 'ind') zone.innerHTML = vueIndicateurs(r);
    if (etat.onglet === 'reg') zone.innerHTML = vueReglages(r, etat, ctx);
    if (etat.onglet === 'prev') { if (etat.choisi === null) etat.choisi = 0; legendeChoisie(); }
  }
  demarrer(false);
}

function sourceLigne(r) {
  return `<p class="mut repro-source">Source : exports Horizon du ${escH(r.dateExport ? jjmmaa(J(r.dateExport)) : '?')} (inventaire du ${escH(r.dateInventaire ? jjmmaa(J(r.dateInventaire)) : '?')}). Calcul du ${escH(jjmmaa(J(r.aujourdhui)))}.</p>`;
}

function vuePrevisionnel(r, etat, ctx) {
  const L = r.mois, l0 = L[0], kev = estKevin(ctx), P = r.parametres;
  const vel3 = L.slice(0, 3).reduce((s, l) => s + l.velages, 0);
  const maxExc = Math.max(...L.map(l => l.excedent));
  let h = `<div class="tiles repro-tuiles">
    <div class="tile"><span>À la traite à Bréhand</span><b>${frN(r.depart.brehand)}</b><span>aujourd'hui (${frN(l0.capBrehand)} places)</span></div>
    <div class="tile"><span>À la traite à Plessala</span><b>${frN(r.depart.plessala + (r.parametres.autresP || 0))}</b><span>vaches d'Arvorik${r.parametres.autresP ? ' + Trois Villages' : ''}</span></div>
    <div class="tile"><span>Vêlages, 3 mois</span><b>${frN(vel3)}</b><span>${moisCourt(L[0].mois)} à ${moisCourt(L[2].mois)}</span></div>
    <div class="tile"><span>Au-dessus des places</span><b>${frN(maxExc)}</b><span>au plus fort, sur ${L.length} mois</span></div>
  </div>`;
  h += r.alertes.map(a => `<div class="alert ${escH(a.niveau)}">${escH(a.texte)}${a.animaux && a.animaux.length ? `<br><small>${escH(a.animaux.slice(0, 25).join(', '))}${a.animaux.length > 25 ? '…' : ''}</small>` : ''}</div>`).join('');
  /* RP3 : Trois Villages (pas dans Horizon) – saisie à la main en attendant le logiciel de Plessala */
  h += `<div class="card repro-tv"><h3>Vaches des Trois Villages (Plessala)</h3>
    <p class="mut">Pas dans Horizon. Plus tard : lues dans le logiciel de Plessala. En attendant : Kevin écrit l'effectif.</p>
    <p>Compté : <b>${frN(P.autresP)} vaches</b>${P.autresDate ? ` · saisi le ${escH(jjmmaa(J(P.autresDate)))}` : ' · jamais saisi'}</p>
    ${kev ? `<div class="repro-tv-l"><label>Effectif aujourd'hui<input data-tv inputmode="numeric" value="${escH(P.autresP || '')}" placeholder="vaches"></label><button class="btn p" data-action="tv">Enregistrer</button></div>` : ''}</div>`;
  /* RP2 : vaches « ne pas inséminer » et leur sortie (lait sous le seuil) */
  if (r.npi && r.npi.length) {
    const conn = r.npi.filter(x => !x.estimee);
    h += `<details class="card repro-npi"><summary><b>« Ne pas inséminer » : ${frN(r.npi.length)} vaches</b> · sortie quand moins de ${frN(P.npiSeuil)} L/j</summary>
      ${r.laitInvente ? '<p class="mut">Démo : lait du jour inventé.</p>' : ''}
      <table class="repro-table"><thead><tr><th>Vache</th><th class="num">Lait (L/j)</th><th class="num">Sortie estimée</th></tr></thead><tbody>
      ${r.npi.slice(0, 40).map(x => `<tr><td>${escH(x.n)}</td><td class="num">${x.lait === null ? '—' : frN(x.lait)}</td><td class="num">${x.sortie ? escH(jjmmaa(J(x.sortie))) : `dans les ${frN(P.npiDelai)} j (lait inconnu)`}</td></tr>`).join('')}
      </tbody></table><p class="mut">${frN(conn.length)} avec le lait du jour. Baisse supposée : ${frN(P.baisseLait * 100)} % par mois (réglable).</p></details>`;
  }
  h += `<div class="card"><h3>Vaches à la traite, par mois</h3>${graphe(L)}<div class="repro-choisi mut" aria-live="polite"></div>
    <p class="mut">Touche une barre pour voir le mois. Moyenne du mois. Les vaches en trop à Bréhand vont à Plessala, dans la limite des places.</p></div>`;
  h += `<div class="card repro-table-carte"><h3>Mois par mois</h3><div class="repro-defile"><table class="repro-table repro-mm">
    <thead><tr><th>Mois</th><th class="num">Bréhand</th><th class="num">Plessala</th><th class="num">Trop</th><th class="num">Taries</th><th class="num">Prépa</th><th class="num">Vêl.</th><th class="num">Réf.</th></tr></thead><tbody>
    ${L.map(l => `<tr${l.nouvelleStabu && l.mois === r.parametres.nouvelle ? ' class="repro-neuve"' : ''}><td>${moisCourt(l.mois)}</td><td class="num">${frN(l.brehand)}</td><td class="num">${frN(l.plessala)}</td><td class="num">${l.excedent >= 0.5 ? frN(l.excedent) : '–'}</td><td class="num">${frN(l.taries)}</td><td class="num">${frN(l.prepa)}</td><td class="num">${frN(l.velages)}</td><td class="num">${frN(l.reformes)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="mut">Taries = 1re phase (Maguelo). Prépa = ${frN(r.parametres.prepa)} derniers jours avant le vêlage, génisses comprises. Vêl. = vêlages des vaches et des génisses. Réf. = réformes : estimées (${frN(r.parametres.reforme * 100)} % par an) + « ne pas inséminer ».${r.parametres.nouvelle ? ` Nouvelle stabulation (${frN(r.parametres.capN)} places) à partir de ${moisNom(r.parametres.nouvelle)}.` : ''}</p></div>`;
  h += `<details class="card"><summary><b>Hypothèses du calcul</b></summary>${hypotheses(r)}</details>`;
  return h + sourceLigne(r);
}

function hypotheses(r) {
  const P = r.parametres;
  return `<ul class="repro-liste">
    <li>Tarissement ${frN(P.tar)} j avant le vêlage, prépa ${frN(P.prepa)} j avant, gestation ${frN(P.G)} j.</li>
    <li>Vache vide : date de l'IA fécondante tirée de ce qui s'est passé ces 2 dernières années dans le troupeau (médiane ${frN(P.joursOuverts)} j après le vêlage), en tenant compte des jours déjà passés. Ensuite, un vêlage tous les ${frN(P.intervalle)} j.</li>
    <li>Inséminée sans gestation confirmée : ${frN(P.pV * 100)} % de chances (vaches), ${frN(P.pG * 100)} % (génisses).</li>
    <li>Génisse vide : âge à la conception tiré des génisses de ces 2 dernières années (1er vêlage vers ${frN(P.age1V, 1)} mois). Pertes et ventes de génisses ${frN(P.perteG * 100)} % par an.</li>
    <li>Réforme ${frN(P.reforme * 100)} % par an. « Ne pas inséminer » : la vache sort quand elle fait moins de ${frN(P.npiSeuil)} L/j (lait du jour, baisse de ${frN(P.baisseLait * 100)} % par mois) ; lait inconnu : sortie étalée sur les ${frN(P.npiDelai)} prochains jours.</li>
    <li>Vaches en trop (plus que les places) : comptées « en trop », pas vendues dans le calcul.</li>
    <li>Nouvelle stabulation : ${P.nouvelle ? frN(P.capN) + ' places à partir de ' + moisNom(P.nouvelle) : 'pas comptée'}.</li>
    <li>${frN(P.fem * 100)} veaux femelles gardés pour 100 vêlages ; elles vêlent à leur tour dans les ${r.mois.length} mois si elles naissent assez tôt.</li>
    <li>Vaches d'Arvorik à Plessala retrouvées dans l'historique : ${frN(r.depart.nPlessalaReconstituees)} (Horizon en compte ${frN((r.depart.effectifsHorizon || {}).S_lait)} en lait le ${escH(((r.depart.effectifsHorizon || {}).date) || '?')}).</li>
  </ul>`;
}

function graphe(L) {
  const W = 360, H = 210, g = 30, d = 8, b = 22, pw = W - g - d, ph = H - b - 12;
  const maxV = Math.max(...L.map(l => l.brehand + l.plessala + l.excedent), ...L.map(l => l.capBrehand)) * 1.08 || 1;
  const pas = maxV > 500 ? 200 : 100;
  const y = v => 12 + ph - v / maxV * ph, bw = pw / L.length, lw = Math.max(2, bw - 2);
  let s = `<svg class="repro-graphe" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vaches à la traite par mois à Bréhand et à Plessala">
    <defs><pattern id="reproHach" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#ffffff"/><line x1="0" y1="0" x2="0" y2="4" stroke="#B91C1C" stroke-width="2"/></pattern></defs>`;
  for (let v = 0; v <= maxV; v += pas) s += `<line x1="${g}" x2="${W - d}" y1="${y(v)}" y2="${y(v)}" class="repro-grille"/><text x="${g - 4}" y="${y(v) + 4}" text-anchor="end" class="repro-axe">${v}</text>`;
  L.forEach((l, i) => {
    const x = g + i * bw + 1, yB = y(l.brehand), yS = y(l.brehand + l.plessala), yE = y(l.brehand + l.plessala + l.excedent);
    const t = `${moisNom(l.mois)} : Bréhand ${frN(l.brehand)}, Plessala ${frN(l.plessala)}${l.excedent >= 0.5 ? ', en trop ' + frN(l.excedent) : ''}`;
    s += `<g data-i="${i}" class="repro-barre"><title>${escH(t)}</title><rect x="${g + i * bw}" y="12" width="${bw}" height="${ph}" fill="transparent"/>`;
    s += `<rect x="${x}" y="${yB}" width="${lw}" height="${Math.max(0, y(0) - yB)}" fill="${COUL.B}" rx="1.5"/>`;
    if (l.plessala > 0.2) s += `<rect x="${x}" y="${yS}" width="${lw}" height="${Math.max(0, yB - yS - 1)}" fill="${COUL.S}" rx="1.5"/>`;
    if (l.excedent >= 0.5) s += `<rect x="${x}" y="${yE}" width="${lw}" height="${Math.max(0, yS - yE - 1)}" fill="url(#reproHach)" stroke="#B91C1C" stroke-width=".8" rx="1.5"/>`;
    s += `</g>`;
    if (i % 6 === 0) s += `<text x="${g + i * bw + bw / 2}" y="${H - 6}" text-anchor="start" class="repro-axe">${moisCourt(l.mois)}</text>`;
  });
  let chemin = '';
  L.forEach((l, i) => { const yy = y(l.capBrehand); chemin += `${i ? 'L' : 'M'}${g + i * bw},${yy}H${g + (i + 1) * bw}`; });
  s += `<path d="${chemin}" fill="none" class="repro-cap"/>`;
  s += `<line x1="${g}" x2="${W - d}" y1="${y(0)}" y2="${y(0)}" class="repro-base"/></svg>`;
  const leg = `<div class="repro-legende"><span><i style="background:${COUL.B}"></i>Bréhand</span><span><i style="background:${COUL.S}"></i>Plessala</span><span><i class="repro-leg-hach"></i>En trop</span><span><i class="repro-leg-cap"></i>Places Bréhand</span></div>`;
  return leg + s;
}

function vueVelages(r) {
  const mois = r.mois.slice(0, 13);
  let h = `<p class="mut">Sûr = gestation confirmée dans Horizon. Probable = inséminée, pas encore confirmée (chance en %). Estimé = vache ou génisse vide, date calculée.</p>`;
  mois.forEach((l, i) => {
    const liste = (r.velagesParMois[l.mois] || []).filter(x => x.statut !== 'estime');
    const autres = l.velages - liste.reduce((s, x) => s + x.chance, 0);
    h += `<details class="card repro-mois" ${i < 3 ? 'open' : ''}><summary><b>${moisNom(l.mois)}</b> · ${frN(l.velages)} vêlages<br><small class="mut">sûrs ${frN(l.velagesSurs)} · probables ${frN(l.velagesProbables, 1)} · estimés ${frN(l.velagesEstimes, 1)} · génisses ${frN(l.velagesGenisses)}</small></summary>
      ${liste.length ? `<table class="repro-table"><thead><tr><th>Date</th><th>N°</th><th>Animal</th><th>Où</th></tr></thead><tbody>${liste.map(x => `<tr${x.npi ? ' class="repro-npi"' : ''}>
        <td>${x.statut === 'sur' ? '' : '~ '}${jjmm(x.d)}</td><td><b>${escH(x.n)}</b></td>
        <td>${x.cat === 'G' ? 'génisse' : 'vache, ' + escH((x.rang || 0) + 1) + 'e veau'}${x.statut === 'probable' ? `<br><small>si l'IA du ${jjmm(x.ia)} a pris (${frN(x.chance * 100)} %)</small>` : ''}${x.npi ? '<br><small>réforme décidée</small>' : ''}</td>
        <td><small>${escH(x.lieu)}</small></td></tr>`).join('')}</tbody></table>` : ''}
      ${autres >= 0.5 ? `<p class="mut">+ environ ${frN(autres)} vêlage(s) estimé(s) (vaches et génisses vides aujourd'hui, ou 2e vêlage).</p>` : ''}
    </details>`;
  });
  return h + sourceLigne(r);
}

function vueIndicateurs(r) {
  const A = r.indicateurs, B = r.indicateursAvant;
  const j = x => x.moy === null ? '—' : `${frN(x.moy)} j`;
  const n = x => x.n !== undefined ? x.n : '';
  const lignes = [
    ['IVV', 'Intervalle vêlage-vêlage (moyenne)', j(A.ivv), j(B.ivv), `${n(A.ivv)} vêlages`, 'Pour chaque vêlage de la période (2e veau et plus) : date du vêlage moins date du vêlage précédent. Écarts de moins de 300 j ou plus de 1 000 j écartés (trous dans Horizon).'],
    ['IVIA1', 'Vêlage → 1re IA (moyenne)', j(A.ivia1), j(B.ivia1), `${n(A.ivia1)} IA`, 'Jours de lactation le jour de la 1re IA après le vêlage, vaches seulement.'],
    ['Réussite IA1 vaches', '1re IA qui donne une gestation', frP(A.reussiteIA1Vaches.taux), frP(B.reussiteIA1Vaches.taux), `${A.reussiteIA1Vaches.n} IA`, 'IA réussie = suivie d\'un vêlage 260 à 300 j après, ou gestation confirmée avec cette IA comme dernière IA. Ratée = autre IA dans les 250 j, ou animal vide. Les IA de moins de ' + frN(r.parametres && r.reglages ? r.reglages.delai_resultat_j : 45) + ' j et les cas inconnus (vendue, Plessala) ne comptent pas.'],
    ['Réussite IA1 génisses', '', frP(A.reussiteIA1Genisses.taux), frP(B.reussiteIA1Genisses.taux), `${A.reussiteIA1Genisses.n} IA`, 'Même règle, 1re IA des génisses.'],
    ['Réussite toutes IA', 'vaches', frP(A.reussiteVaches.taux), frP(B.reussiteVaches.taux), `${A.reussiteVaches.n} IA`, 'Toutes les IA des vaches, quel que soit leur rang.'],
    ['TG21', 'Taux de gestation à 21 jours (vaches)', frP(A.tg21.taux), frP(B.tg21.taux), `${A.tg21.eligibles} vaches × cycles`, `Période coupée en cycles de 21 j. Vache comptée dans un cycle si elle est là, vide, à plus de ${frN(r.parametres.VWP)} j de vêlage, sans réforme décidée. TG21 = gestations commencées dans le cycle ÷ vaches comptées.`],
    ['TS21', 'Taux d\'IA à 21 jours (vaches)', frP(A.ts21.taux), frP(B.ts21.taux), '', 'Mêmes vaches : part inséminée dans le cycle. TG21 ≈ TS21 × réussite.'],
    ['Semence sexée', 'part des IA (taureau finissant par « X »)', frP(A.semence.partSexee), frP(B.semence.partSexee), `${A.semence.ia} IA`, `IA dont le nom du taureau finit par « X » (règle de Kevin). Embryons (${A.semence.embryon}) et IA sans taureau (${A.semence.sansTaureau}) à part.`],
    ['Réussite sexée', '', frP(A.reussiteSexee.taux), frP(B.reussiteSexee.taux), `${A.reussiteSexee.n} IA`, 'Toutes IA en semence sexée, vaches et génisses.'],
    ['Réussite conventionnelle', '', frP(A.reussiteConventionnelle.taux), frP(B.reussiteConventionnelle.taux), `${A.reussiteConventionnelle.n} IA`, 'Toutes IA en semence non sexée.'],
    ['Âge au 1er vêlage', 'médiane', A.age1velage.med === null ? '—' : frN(A.age1velage.med, 1) + ' mois', B.age1velage.med === null ? '—' : frN(B.age1velage.med, 1) + ' mois', `${A.age1velage.n} génisses`, 'Seulement les animaux encore présents (date de naissance connue).'],
    ['Âge à la 1re IA', 'génisses, médiane', A.age1ia.med === null ? '—' : frN(A.age1ia.med, 1) + ' mois', B.age1ia.med === null ? '—' : frN(B.age1ia.med, 1) + ' mois', `${A.age1ia.n} génisses`, 'Seulement les animaux encore présents.']
  ];
  return `<div class="card"><table class="repro-table repro-ind"><thead><tr><th></th><th class="num">12 derniers mois</th><th class="num">12 mois d'avant</th></tr></thead><tbody>
    ${lignes.map(l => `<tr><td><b>${escH(l[0])}</b>${l[1] ? `<br><small class="mut">${escH(l[1])}</small>` : ''}<details><summary class="mut">calcul</summary><small>${escH(l[5])}</small></details></td><td class="num"><b>${l[2]}</b><br><small class="mut">${escH(l[4])}</small></td><td class="num">${l[3]}</td></tr>`).join('')}
    </tbody></table>
    ${r.premiereIA && r.premiereIA > B.debutResultats ? `<p class="mut">12 mois d'avant : IA connues seulement depuis le ${jjmmaa(J(r.premiereIA))} (export de 24 mois) : réussite, TG21 et TS21 incomplets.</p>` : ''}
    <p class="mut">Période : du ${jjmmaa(J(A.debut))} au ${jjmmaa(J(A.fin))}. Réussite et TG21 : IA du ${jjmmaa(J(A.debutResultats))} au ${jjmmaa(J(A.finResultats))} (il faut attendre le résultat). Objectifs : pas encore fixés par Kevin.</p></div>` + sourceLigne(r);
}

function vueReglages(r, etat, ctx) {
  const R = etat.essai || etat.R, kev = estKevin(ctx);
  let h = `<p class="mut">${kev ? 'Change une valeur puis « Essayer ». Case vide = valeur observée dans Horizon.' : 'Seul Kevin change ces réglages.'}</p><div class="card">`;
  REGLAGES.forEach(x => {
    const o = r.observe[x.cle];
    h += `<label class="repro-reg"><span>${escH(x.titre)}<small class="mut">${escH(x.unite)} · ${escH(x.source)}${o !== null && o !== undefined ? ' · observé : ' + escH(frN(o, x.cle === 'age_velage1_mois' ? 1 : 0)) : ''}${x.repli && (o === null || o === undefined) ? ' · sans donnée : ' + x.repli : ''}</small></span>
      <input data-reg="${escH(x.cle)}" value="${escH(R[x.cle] ?? '')}" ${kev ? '' : 'disabled'} ${x.texte ? 'inputmode="numeric" placeholder="' + escH(x.unite) + '"' : 'inputmode="decimal" placeholder="' + (x.source === 'observé' ? 'observé' : '') + '"'}></label>`;
  });
  h += '</div>';
  if (kev) h += `<div class="btns"><button class="btn p" data-action="essayer">Essayer</button>${typeof ctx.reglageEcrire === 'function' ? '<button class="btn ok" data-action="garder">Enregistrer pour tout le monde</button>' : ''}${etat.essai ? '<button class="btn" data-action="annuler">Revenir aux réglages</button>' : ''}<button class="btn" data-action="recharger">Relire les exports Horizon</button></div>`;
  return h + sourceLigne(r);
}

/* ---------- mode démo : exports Horizon anonymisés (modules/repro_demo.json) ---------- */
let demoPromesse = null;
function demoDonnees() {
  if (!demoPromesse) {
    const url = SCRIPT_SRC ? new URL('repro_demo.json', SCRIPT_SRC).href : 'modules/repro_demo.json';
    demoPromesse = fetch(url).then(r => { if (!r.ok) throw new Error('démo introuvable (' + r.status + ')'); return r.json(); }).catch(e => { demoPromesse = null; throw e; });
  }
  return demoPromesse;
}
/* démo : lait du jour INVENTÉ pour les vaches « ne pas inséminer » (pour montrer RP2) ; jamais dans les vraies données */
function demoAvecLait(D) {
  const c = {}; D.colsAnimaux.forEach((k, i) => { c[k] = i; });
  const fin = J(D.dateExport) || 0, lait = {};
  D.animaux.forEach(a => { if (a[c.cat] === 'V' && a[c.npi] && a[c.prod] !== 'T') { const dim = J(a[c.dv]) === null ? 200 : fin - J(a[c.dv]); lait[a[c.n]] = Math.round(Math.max(14, 40 - 0.05 * dim)); } });
  return Object.assign({}, D, {lait, laitInvente: true});
}
const demoDonneesAction = async () => ({ok: true, donnees: demoAvecLait(await demoDonnees())});

G.ARVORIK.modules.repro = {
  titre: 'Repro',
  icone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 15l2 2 5-5"/></svg>',
  groupe: 'plus',
  roles: ['kevin'],
  tuile(ctx) {
    const s = stock.get(RESUME);
    if (!s) return {titre: 'Repro et vêlages', sous: 'prévisionnel sur 36 mois', etat: 'ok'};
    return {titre: 'Repro et vêlages', sous: `${s.velages} vêlages en ${moisNom(s.mois)} · ${s.brehand} VL à Bréhand`, etat: s.alerte ? 'alerte' : 'ok', badge: s.alerte ? '!' : ''};
  },
  rendre,
  demo: {'donnees': demoDonneesAction, 'repro.donnees': demoDonneesAction},
  /* pour les tests et pour d'autres modules (ex. Veaux : vêlages attendus) */
  calculer, REGLAGES, semence, _J: J, _ISO: ISO
};
if (typeof module !== 'undefined' && module.exports) module.exports = G.ARVORIK.modules.repro;
})();
