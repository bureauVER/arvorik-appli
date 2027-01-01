/* v0.5.12 : test de lecture7.js (écran 7 segments de la balance de la mélangeuse) sur des images FABRIQUÉES ici :
   aucune photo de la ferme dans le dépôt (il est public). Le vrai banc d'essai sur les photos de Kevin reste hors dépôt.
   Scène : fond paille ou nuit, boîtier clair avec liseré bleu, « Farm Scale » au-dessus, boutons en dessous,
   écran gris-bleu (ou blanc rétroéclairé), chiffres italiques calés à droite, petits logos (PERIN, NET, kg),
   puis rotation, bruit et réduction comme dans l'appli.
   Usage : node tests/lecture7_test.js */
'use strict';
const path = require('path');
const { lireAfficheur, reduire } = require(path.join(__dirname, '..', 'lecture7.js'));

let graine = 12345;
const alea = () => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return graine / 0x7fffffff; };

function scene(valeur, o) {
  const W = 900, H = 1200, d = new Uint8ClampedArray(W * H * 4);
  const pix = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
  // fond
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = (alea() - 0.5) * 40;
    pix(x, y, o.nuit ? [60 + n, 50 + n, 15] : [190 + n, 160 + n, 100 + n * 0.5]);
  }
  const ang = o.angle * Math.PI / 180, cx = W / 2, cy = H / 2, co = Math.cos(ang), si = Math.sin(ang);
  // remplissage d'un polygone (coordonnées « boîtier », tournées autour du centre)
  const poly = (pts, c) => {
    const P = pts.map(([x, y]) => [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co]);
    const y0 = Math.floor(Math.min(...P.map(p => p[1]))), y1 = Math.ceil(Math.max(...P.map(p => p[1])));
    for (let y = y0; y <= y1; y++) {
      const xs = [];
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) pix(x, y, c);
    }
  };
  const rect = (x0, y0, x1, y1, c) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], c);
  const s = o.echelle, ox = 450 - 330 * s, oy = 520 - 260 * s;
  const X = v => ox + v * s, Y = v => oy + v * s;
  // boîtier, liseré, « Farm Scale », boutons
  rect(X(0), Y(0), X(660), Y(520), o.nuit ? [70, 75, 85] : [215, 218, 222]);
  rect(X(20), Y(20), X(640), Y(32), [60, 150, 215]); rect(X(20), Y(20), X(32), Y(500), [60, 150, 215]); rect(X(628), Y(20), X(640), Y(500), [60, 150, 215]);
  for (let i = 0; i < 9; i++) rect(X(120 + i * 48), Y(50), X(150 + i * 48), Y(95), o.nuit ? [30, 40, 120] : [40, 150, 220]);
  for (let i = 0; i < 6; i++) rect(X(60 + i * 95), Y(420), X(130 + i * 95), Y(470), [80, 150, 210]);
  // écran
  const fondEcran = o.nuit ? [250, 252, 255] : (o.gris ? [175, 182, 185] : [165, 190, 222]);
  const encre = o.nuit ? [70, 110, 245] : (o.gris ? [45, 50, 58] : [55, 80, 165]);
  rect(X(60), Y(115), X(600), Y(395), fondEcran);
  rect(X(80), Y(135), X(150), Y(150), encre);   // logo
  rect(X(80), Y(360), X(105), Y(372), encre);   // NET
  rect(X(575), Y(330), X(588), Y(340), encre);  // kg
  // chiffres 7 segments, italiques, calés à droite
  const txt = String(valeur), hc = 180, lc = 72, ep = 13, pasC = 88, pente = 0.18, base = 345, droite = 565;
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  [...txt].reverse().forEach((ch, k) => {
    const x0 = droite - lc - k * pasC, g = 3;
    const it = (x, y) => [X(x + pente * (base - y)), Y(y)];
    const seg = (xa, ya, xb, yb) => poly([it(xa, ya), it(xb, ya), it(xb, yb), it(xa, yb)], encre);
    const t = base - hc, m = base - hc / 2;
    for (const sgm of SEG[ch]) {
      if (sgm === 'a') seg(x0 + ep, t, x0 + lc - ep, t + ep);
      if (sgm === 'g') seg(x0 + ep, m - ep / 2, x0 + lc - ep, m + ep / 2);
      if (sgm === 'd') seg(x0 + ep, base - ep, x0 + lc - ep, base);
      if (sgm === 'f') seg(x0, t + g, x0 + ep, m - g);
      if (sgm === 'e') seg(x0, m + g, x0 + ep, base - g);
      if (sgm === 'b') seg(x0 + lc - ep, t + g, x0 + lc, m - g);
      if (sgm === 'c') seg(x0 + lc - ep, m + g, x0 + lc, base - g);
    }
  });
  // v0.6.7 : signe moins à gauche du nombre, point avant le dernier chiffre
  const bloc = (xa, ya, xb, yb) => poly([[xa, ya], [xb, ya], [xb, yb], [xa, yb]].map(([x, y]) => [X(x + pente * (base - y)), Y(y)]), encre);
  if (o.moins) { const x0 = droite - lc - txt.length * pasC; bloc(x0 + 10, base - hc / 2 - 7, x0 + lc - 10, base - hc / 2 + 7); }
  if (o.point) bloc(droite - pasC - 1, base - 14, droite - pasC + 15, base);
  // bruit de capteur
  for (let i = 0; i < W * H * 4; i += 4) { const n = (alea() - 0.5) * o.bruit; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  return { width: W, height: H, data: d };
}

let justes = 0, faux = 0, total = 0;
const ech = [];
const valeurs = [105, 1240, 470, 1865, 330, 2715, 2860, 1595, 245, 2610, 3170, 720, 3355, 2480, 315, 175, 3205, 2005, 3445, 10450, 75, 9000];   // valeurs inventées
for (let i = 0; i < 18; i++) valeurs.push(5 * Math.round(alea() * 2400));
valeurs.forEach((v, i) => {
  const o = { angle: (alea() - 0.5) * 16, echelle: 0.75 + alea() * 0.5, nuit: i % 4 === 1, gris: i % 4 === 2, bruit: 10 + alea() * 25 };
  const r = lireAfficheur(reduire(scene(v, o), 210000), { pas: 5 });
  total++;
  if (r.nombre === v) justes++;
  else { if (r.nombre !== null && r.confiance >= 50) faux++; ech.push(`${v} lu ${r.nombre} (conf ${r.confiance}) ${JSON.stringify(o)}`); }
});
// une photo sans écran ne doit rien donner de sûr
const vide = (() => { const W = 600, H = 800, d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < d.length; i += 4) { const n = alea() * 60; d[i] = 120 + n; d[i + 1] = 100 + n; d[i + 2] = 70; d[i + 3] = 255; } return { width: W, height: H, data: d }; })();
const rv = lireAfficheur(reduire(vide, 210000), { pas: 5 });
const okVide = rv.nombre === null || rv.confiance < 50;
// pas = 5 : une lecture qui ne finit ni par 0 ni par 5 n'est jamais rendue ; pas = 1 : elle l'est
const img3337 = reduire(scene(3337, { angle: 2, echelle: 1, nuit: false, gris: false, bruit: 15 }), 210000);
const r5 = lireAfficheur(img3337, { pas: 5 }), r1 = lireAfficheur(img3337, { pas: 1 });
const okPas = r5.nombre !== 3337 && r1.nombre === 3337;
console.log(`pas de 5 kg : « 3337 » ${r5.nombre === 3337 ? 'RENDU (erreur)' : 'écarté'} ; pas de 1 : lu ${r1.nombre}`);

console.log(`lecture7 : ${justes}/${total} justes, ${faux} fausse(s) « sûre(s) », photo sans écran ${okVide ? 'rien de sûr' : 'LU ' + rv.nombre}`);
ech.forEach(e => console.log('  écart : ' + e));
/* v0.6.7 : signe moins, point : « pas lu ». Mêmes images sans le signe : lues. Le poids prévu, donné par erreur, ne change rien. */
let signes = 0, sans = 0;
const cas = [[910, 2, true], [2385, 0, false], [675, -3, false], [445, 5, true]];
cas.forEach(([v, angle, nuit]) => {
  const lire = (o, plus) => { graine = 777; const fine = scene(v, Object.assign({ angle, echelle: 1, nuit, gris: false, bruit: 15 }, o)); return lireAfficheur(reduire(fine, 210000), Object.assign({ pas: 5, fine }, plus)); };
  const a = lire({}), b = lire({}, { attendu: v * 2 }), m = lire({ moins: true }), p = lire({ point: true });
  if (a.nombre === v && b.nombre === v && a.confiance === b.confiance) sans++;
  if (m.nombre === null && m.negatif) signes++; if (p.nombre === null && p.virgule) signes++;
});
console.log(`signe moins et point : ${signes}/${2 * cas.length} « pas lu » ; sans signe : ${sans}/${cas.length} lus, pareil avec un poids prévu`);
const ok = signes === 2 * cas.length && sans === cas.length && justes >= Math.ceil(0.9 * total) && faux === 0 && okVide && okPas;
console.log(ok ? 'OK' : 'ECHEC');
process.exit(ok ? 0 : 1);
