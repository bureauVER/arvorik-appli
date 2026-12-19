/* Arvorik v0.5.12 : lecture de l'écran de la balance de la mélangeuse (afficheur LCD à 7 segments) sur une photo.
   Tout se fait dans le téléphone, sans réseau. Remplace, pour la mélangeuse, la lecture générique (Tesseract) qui
   se trompait presque toujours (elle lisait toute la photo comme du texte).
   lireAfficheur7(image, {pas, attendu}) → {nombre, texte, confiance (0-99), lcd, chiffres, essais}
     image   : {width, height, data RGBA}, réduite à ≈ 210 000 pixels (voir lireAfficheur7.reduire) ;
     pas     : pas de la balance en kg (5 : le chiffre des unités est 0 ou 5 ; 1 : pas de contrôle) ;
     attendu : la cible de l'ingrédient (une lecture proche compte un peu plus ; jamais imposée).
   Étapes :
   1. on cherche l'écran : zone claire et pas jaune, à peu près rectangulaire, avec des « trous » (les chiffres),
      ou bien le grand trou plus sombre d'un boîtier clair (écran gris en plein jour) ; plusieurs seuils sont essayés ;
   2. dans l'écran (enveloppe convexe, pour garder un chiffre collé au bord), seuil d'Otsu sur le canal rouge :
      les chiffres sont foncés, qu'ils soient gris ou bleus ;
   3. on remet la ligne de chiffres à plat (rotation), on garde la bande la plus haute (pas « Farm Scale » ni les boutons),
      puis on redresse l'italique ;
   4. grille à pas fixe en partant de la droite (les chiffres sont calés à droite), lecture des 7 segments ;
   5. vote entre tous les essais ; une lecture incomplète (« 35 » pour « 395 ») soutient la lecture complète. */
(function (root) {
  'use strict';
  // ordre des segments : a b c d e f g
  const SEG = { '1111110': 0, '0110000': 1, '1101101': 2, '1111001': 3, '0110011': 4, '1011011': 5, '1011111': 6, '1110000': 7, '1111111': 8, '1111011': 9,
    '0011111': 6, '1110011': 9, '1110010': 7 };

  function composantes(M, W, H) {
    const lab = new Int32Array(W * H), st = [], pile = new Int32Array(W * H);
    let n = 0;
    for (let p = 0; p < W * H; p++) {
      if (!M[p] || lab[p]) continue;
      n++; let sp = 0; pile[sp++] = p; lab[p] = n;
      let x0 = W, y0 = H, x1 = -1, y1 = -1, a = 0;
      while (sp) {
        const q = pile[--sp], x = q % W, y = (q - x) / W; a++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && M[q - 1] && !lab[q - 1]) { lab[q - 1] = n; pile[sp++] = q - 1; }
        if (x < W - 1 && M[q + 1] && !lab[q + 1]) { lab[q + 1] = n; pile[sp++] = q + 1; }
        if (y > 0 && M[q - W] && !lab[q - W]) { lab[q - W] = n; pile[sp++] = q - W; }
        if (y < H - 1 && M[q + W] && !lab[q + W]) { lab[q + W] = n; pile[sp++] = q + W; }
      }
      st.push({ id: n, x0, y0, x1, y1, a });
    }
    return { lab, st };
  }

  /* masque « rempli » d'une composante (elle + ses trous), dans sa boîte */
  function remplir(lab, id, c, W) {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, dehors = new Uint8Array(w * h), pile = [];
    const dans = (x, y) => lab[(y + c.y0) * W + x + c.x0] === id;
    for (let x = 0; x < w; x++) pile.push(x, 0, x, h - 1);
    for (let y = 0; y < h; y++) pile.push(0, y, w - 1, y);
    while (pile.length) {
      const y = pile.pop(), x = pile.pop();
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = y * w + x; if (dehors[k] || dans(x, y)) continue;
      dehors[k] = 1; pile.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    const F = new Uint8Array(w * h); let nF = 0, nT = 0;
    for (let k = 0; k < w * h; k++) if (!dehors[k]) { F[k] = 1; nF++; if (!dans(k % w, (k / w) | 0)) nT++; }
    return { F, w, h, nF, nT };
  }


  /* enveloppe convexe d'un masque local (l'écran est un quadrilatère : un chiffre collé au bord reste dedans) */
  function enveloppe(Mloc, w, h) {
    const pts = [];
    for (let y = 0; y < h; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < w; x++) if (Mloc[y * w + x]) { if (a < 0) a = x; b = x; }
      if (a >= 0) { pts.push([a, y]); if (b !== a) pts.push([b, y]); }
    }
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const poly = lo.slice(0, -1).concat(up.slice(0, -1));
    const F = new Uint8Array(w * h); let nF = 0;
    for (let y = 0; y < h; y++) {
      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        if ((p[1] <= y && q[1] >= y) || (q[1] <= y && p[1] >= y)) {
          if (p[1] === q[1]) { mn = Math.min(mn, p[0], q[0]); mx = Math.max(mx, p[0], q[0]); }
          else { const x = p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1]); mn = Math.min(mn, x); mx = Math.max(mx, x); }
        }
      }
      for (let x = Math.max(0, Math.ceil(mn)); x <= Math.min(w - 1, Math.floor(mx)); x++) { F[y * w + x] = 1; nF++; }
    }
    return { F, w, h, nF };
  }

  function eroder(F, w, h) {
    const E = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; E[k] = F[k] && F[k - 1] && F[k + 1] && F[k - w] && F[k + w] ? 1 : 0; }
    return E;
  }

  function otsu(vals) {
    const hist = new Float64Array(256); vals.forEach(v => hist[Math.max(0, Math.min(255, v | 0))]++);
    const n = vals.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, t = 128, sep = 0;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; t = i; sep = mF - mB; }
    }
    return { t, sep };
  }

  /* lit la ligne de chiffres dans le masque D (w×h) */
  function lireChiffres(D, w, h, pas) {
    const C = composantes(D, w, h);
    const petit = Math.max(2, 0.05 * h);
    const garde = C.st.filter(s => s.a >= 3 && ((s.y1 - s.y0 + 1) >= petit || (s.x1 - s.x0 + 1) >= petit));
    if (!garde.length) return null;
    const ids = new Set(garde.map(s => s.id)), xs = [], ys = [];
    for (let k = 0; k < w * h; k++) if (ids.has(C.lab[k])) { xs.push(k % w); ys.push((k / w) | 0); }
    let n = xs.length; if (n < 20) return null;
    const cx = xs.reduce((a, b) => a + b, 0) / n;
    /* 1. pente de la ligne : les segments horizontaux s'alignent quand la ligne est à plat */
    let pente = 0, best = -1;
    for (let a = -0.50; a <= 0.501; a += 0.02) {
      const hist = new Float64Array(h * 3); for (let i = 0; i < n; i++) { const yy = Math.round(ys[i] - a * (xs[i] - cx)) + h; if (yy >= 0 && yy < hist.length) hist[yy]++; }
      let sc = 0; for (let i = 0; i < hist.length; i++) sc += hist[i] * hist[i];
      if (sc > best) { best = sc; pente = a; }
    }
    const Y2 = ys.map((y, i) => y - pente * (xs[i] - cx));
    /* ligne des chiffres = la bande horizontale la plus chargée (au-dessus : « Farm Scale », en dessous : boutons) */
    let ymn = Infinity, ymx = -Infinity; for (let i = 0; i < n; i++) { if (Y2[i] < ymn) ymn = Y2[i]; if (Y2[i] > ymx) ymx = Y2[i]; }
    const NH = Math.ceil(ymx - ymn) + 1, hl = new Float64Array(NH); for (let i = 0; i < n; i++) hl[Math.round(Y2[i] - ymn)]++;
    const hs = new Float64Array(NH); for (let i = 0; i < NH; i++) hs[i] = (hl[i - 1] || 0) + hl[i] + (hl[i + 1] || 0);
    const hmax = Math.max.apply(null, hs), seuilL = 0.10 * hmax, bandes = [];
    for (let i = 0; i < NH;) { if (hs[i] <= seuilL) { i++; continue; } const a = i; let m = 0; while (i < NH && hs[i] > seuilL) { m += hl[i]; i++; } const bd = bandes[bandes.length - 1]; if (bd && a - bd.b <= 1) { bd.b = i - 1; bd.m += m; } else bandes.push({ a, b: i - 1, m }); }
    // la bande des chiffres est la plus haute parmi les bandes bien chargées (« Farm Scale » et les boutons sont moins hauts)
    const mMax = Math.max.apply(null, bandes.map(b => b.m));
    const bande = bandes.filter(b => b.m >= 0.25 * mMax).sort((p, q) => (q.b - q.a) - (p.b - p.a))[0];
    const ya = bande.a + ymn - 1, ybb = bande.b + ymn + 1, hB = ybb - ya;
    // on écarte les objets qui débordent nettement de la bande (bord de l'écran, cadre)
    const yMinC = new Float64Array(C.st.length + 2).fill(Infinity), yMaxC = new Float64Array(C.st.length + 2).fill(-Infinity), labP = [];
    for (let k = 0, i = 0; k < w * h; k++) if (ids.has(C.lab[k])) { const L = C.lab[k]; labP.push(L); const yy = Y2[i]; if (yy < yMinC[L]) yMinC[L] = yy; if (yy > yMaxC[L]) yMaxC[L] = yy; i++; }
    const sel = []; for (let i = 0; i < n; i++) { const L = labP[i]; if (Y2[i] >= ya && Y2[i] <= ybb && yMinC[L] >= ya - 0.12 * hB && yMaxC[L] <= ybb + 0.12 * hB) sel.push(i); }
    if (sel.length < 20) return null;
    const xs2 = sel.map(i => xs[i]), Y2b = sel.map(i => Y2[i]);
    xs.length = 0; ys.length = 0; Y2.length = 0; xs2.forEach(v => xs.push(v)); Y2b.forEach(v => Y2.push(v));
    n = xs.length;
    const tri = Y2.slice().sort((a, b) => a - b), yt = tri[Math.floor(0.03 * n)], yb = tri[Math.floor(0.97 * n)], ymid = (yt + yb) / 2;
    /* 2. italique : les segments verticaux s'alignent quand le chiffre est droit */
    let pencher = 0; best = -1;
    for (let s = -0.60; s <= 0.301; s += 0.02) {
      const hist = new Float64Array(w * 3); for (let i = 0; i < n; i++) { const xx = Math.round(xs[i] + s * (Y2[i] - ymid)) + w; if (xx >= 0 && xx < hist.length) hist[xx]++; }
      let sc = 0; for (let i = 0; i < hist.length; i++) sc += hist[i] * hist[i];
      if (sc > best) { best = sc; pencher = s; }
    }
    const X2 = xs.map((x, i) => x + pencher * (Y2[i] - ymid));
    /* 3. image redressée */
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { if (X2[i] < minX) minX = X2[i]; if (X2[i] > maxX) maxX = X2[i]; if (Y2[i] < minY) minY = Y2[i]; if (Y2[i] > maxY) maxY = Y2[i]; }
    const RW = Math.ceil(maxX - minX) + 3, RH = Math.ceil(maxY - minY) + 3, R = new Uint8Array(RW * RH);
    for (let i = 0; i < n; i++) { const x = Math.round(X2[i] - minX) + 1, y = Math.round(Y2[i] - minY) + 1; R[y * RW + x] = 1; }
    // petit bouchage (trous d'arrondi après redressement)
    const R2 = new Uint8Array(R);
    for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++) { const k = y * RW + x; if (!R[k] && ((R[k - 1] && R[k + 1]) || (R[k - RW] && R[k + RW]))) R2[k] = 1; }
    /* 4. blocs séparés par des colonnes vides ; on garde ceux qui ont la hauteur d'un chiffre */
    const col = new Float64Array(RW); for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) col[x] += R2[y * RW + x];
    const blocs = []; let x = 0;
    while (x < RW) { if (!col[x]) { x++; continue; } const x0 = x; while (x < RW && col[x]) x++; blocs.push({ x0, x1: x - 1 }); }
    blocs.forEach(b => { b.t = RH; b.b = -1; b.n = 0; for (let y = 0; y < RH; y++) for (let xx = b.x0; xx <= b.x1; xx++) if (R2[y * RW + xx]) { b.n++; if (y < b.t) b.t = y; if (y > b.b) b.b = y; } b.h = b.b - b.t + 1; b.w = b.x1 - b.x0 + 1; });
    const Hmax = Math.max.apply(null, blocs.map(b => b.h));
    let hauts = blocs.filter(b => b.h >= 0.62 * Hmax && b.n >= 0.03 * Hmax * Hmax);
    if (!hauts.length) return null;
    // on ne garde que le groupe de droite (les chiffres sont calés à droite ; à gauche : logo, NET…)
    for (let i = hauts.length - 1; i > 0; i--) if (hauts[i].x0 - hauts[i - 1].x1 > 0.45 * Hmax) { hauts = hauts.slice(i); break; }
    let T = Math.min.apply(null, hauts.map(b => b.t)), B = Math.max.apply(null, hauts.map(b => b.b)), HH = B - T + 1;
    // les unités ne peuvent pas être un « 1 » (balance au pas de 5 kg) : un trait fin tout à droite est le bord de l'écran
    if (pas > 1 && pas % 10 !== 1) {
      while (hauts.length > 1 && hauts[hauts.length - 1].w < 0.22 * HH) hauts.pop();
      T = Math.min.apply(null, hauts.map(b => b.t)); B = Math.max.apply(null, hauts.map(b => b.b)); HH = B - T + 1;
    }
    /* 5. grille à pas fixe en partant de la droite (afficheur à chiffres de même largeur) */
    const simples = hauts.map(b => b.w).filter(l => l >= 0.30 * HH && l <= 0.48 * HH).sort((a, b) => a - b);
    const Ld = simples.length ? simples[Math.floor(simples.length / 2)] : 0.38 * HH;
    const P = Ld + 0.055 * HH, marge = Math.max(1, Math.round(0.09 * HH));
    const xl = hauts[0].x0, xr = hauts[hauts.length - 1].x1;
    const colB = new Float64Array(RW); for (let y = T; y <= B; y++) for (let xx = 0; xx < RW; xx++) colB[xx] += R2[y * RW + xx];
    const cellules = []; let droite = xr + 1;
    for (let k = 0; k < 7 && droite > xl; k++) {
      const att = Math.round(droite - P);
      let gauche = att, mn = Infinity;
      for (let xx = att - marge; xx <= att + marge; xx++) { const v = xx < 0 ? 0 : (xx >= RW ? 0 : colB[xx]); const sc = v * 4 + Math.abs(xx - att) * 0.3; if (sc < mn) { mn = sc; gauche = xx; } }
      if (gauche < xl - marge) gauche = Math.max(0, Math.min(gauche, xl));
      cellules.unshift({ x0: Math.max(0, gauche + 1), x1: droite - 1 });
      droite = gauche + 1;
      if (droite <= xl) break;
    }
    const res = [];
    cellules.forEach(c => {
      // encre de la cellule
      let ix0 = RW, ix1 = -1, n = 0, it = RH, ib = -1;
      for (let y = T; y <= B; y++) for (let xx = c.x0; xx <= c.x1; xx++) if (R2[y * RW + xx]) { n++; if (xx < ix0) ix0 = xx; if (xx > ix1) ix1 = xx; if (y < it) it = y; if (y > ib) ib = y; }
      if (n < 0.03 * HH * HH) return;   // cellule vide (zéros non affichés)
      const iw = ix1 - ix0 + 1;
      if (iw < 0.55 * Ld) {
        const haut = ib - it + 1;
        res.push({ c: 1, code: '0110000', dist: haut >= 0.75 * HH && ix1 >= c.x1 - 0.35 * Ld ? 0 : 1, x0: ix0, x1: ix1 });
        return;
      }
      const x0 = ix1 - Math.max(iw, Ld) + 1, W2 = ix1 - x0 + 1;
      const fr = (xa, xb, ya, yb2) => { let on = 0, tot = 0; for (let y = Math.round(T + ya * HH); y < Math.round(T + yb2 * HH); y++) for (let xx = Math.round(x0 + xa * W2); xx < Math.round(x0 + xb * W2); xx++) { tot++; if (xx >= 0 && y >= 0 && xx < RW && y < RH) on += R2[y * RW + xx]; } return tot ? on / tot : 0; };
      const segs = [fr(0.30, 0.70, 0.00, 0.14), fr(0.70, 1.00, 0.14, 0.44), fr(0.70, 1.00, 0.56, 0.86), fr(0.30, 0.70, 0.86, 1.00), fr(0.00, 0.30, 0.56, 0.86), fr(0.00, 0.30, 0.14, 0.44), fr(0.30, 0.70, 0.43, 0.57)];
      const code = segs.map(v => v > 0.18 ? '1' : '0').join('');
      let cc = SEG[code], dist = 0;
      if (cc === undefined) {
        let bd = 9; Object.keys(SEG).forEach(k => { let d = 0; for (let i = 0; i < 7; i++) if (k[i] !== code[i]) d++; if (d < bd) { bd = d; cc = SEG[k]; } }); dist = bd;
      }
      res.push({ c: cc, code, dist, segs, x0: ix0, x1: ix1 });
    });
    // chiffre des unités sur une balance au pas de 5 : 0 ou 5 ; on tranche avec les segments de gauche et du milieu (le bord droit est souvent rogné)
    const u = res[res.length - 1];
    if (u && pas === 5 && u.c !== 0 && u.c !== 5 && u.segs) {
      const on = v => v > 0.18, s = u.segs;
      if (on(s[6]) && !on(s[4]) && on(s[5])) { u.c = 5; u.force = true; u.dist = 0; }
      else if (on(s[4]) && !on(s[6]) && on(s[5])) { u.c = 0; u.force = true; u.dist = 0; }
    }
    res.forEach(r => { if (r.segs) r.segs = r.segs.map(v => Math.round(v * 100) / 100); });
    if (!res.length) return null;
    return { chiffres: res, pente, pencher, HH };
  }

  function lireAfficheur(img, opts) {
    opts = opts || {};
    const pas = opts.pas == null ? 5 : opts.pas, attendu = Number(opts.attendu) || 0;
    const W = img.width, H = img.height, d = img.data, N = W * H;
    const Y = new Uint8Array(N), R = new Uint8Array(N), OK = new Uint8Array(N);
    for (let p = 0, i = 0; p < N; p++, i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      Y[p] = (0.299 * r + 0.587 * g + 0.114 * b) | 0; R[p] = r;
      OK[p] = (b - r >= -20 && (mx ? (mx - mn) / mx : 0) <= 0.55) ? 1 : 0;   // pas jaune/orange, pas trop coloré
    }
    const ech = []; for (let p = 0; p < N; p += 5) ech.push(Y[p]); ech.sort((a, b) => a - b);
    const cands = [], vus = [];
    const dejaVu = (x0, y0, x1, y1) => vus.some(v => { const ix = Math.min(x1, v[2]) - Math.max(x0, v[0]), iy = Math.min(y1, v[3]) - Math.max(y0, v[1]); if (ix <= 0 || iy <= 0) return false; const i = ix * iy, u = (x1 - x0) * (y1 - y0) + (v[2] - v[0]) * (v[3] - v[1]) - i; return i / u > 0.9; });
    const ajouter = (x0, y0, w, h, Mloc, nPix, score, src) => {
      if (w < 0.10 * W || h < 0.035 * H) return;
      const asp = w / h; if (asp < 1.1 || asp > 5) return;
      if (dejaVu(x0, y0, x0 + w, y0 + h)) return;
      vus.push([x0, y0, x0 + w, y0 + h]);
      cands.push({ x0, y0, w, h, Mloc, score, src });
    };
    for (const q of [0.25, 0.35, 0.45, 0.55, 0.65, 0.72, 0.78, 0.84, 0.89, 0.93, 0.96, 0.98]) {
      const t = ech[Math.floor(q * (ech.length - 1))];
      let M = new Uint8Array(N); for (let p = 0; p < N; p++) M[p] = Y[p] >= t && OK[p] ? 1 : 0;
      // 0 : tel quel ; 1 et 2 : rogné d'1 ou 2 px pour couper le fin liseré entre l'écran et le boîtier
      for (let r = 0; r <= 2; r++) {
        if (r) M = eroder(M, W, H);
        const C = composantes(M, W, H);
        C.st.forEach(c => {
          const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, A = w * h;
          if (c.a < 0.004 * N || w < 0.10 * W || h < 0.035 * H) return;
          if (c.x0 <= r && c.x1 >= W - 1 - r) return;
          const f = remplir(C.lab, c.id, c, W);
          const plein = f.nF / A, fracT = f.nT / f.nF;
          if (plein < 0.45) return;
          // a) la zone claire est l'écran (les chiffres sont ses trous)
          if (fracT >= 0.015 && fracT <= 0.5) {
            const Ml = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (C.lab[(y + c.y0) * W + x + c.x0] === c.id) Ml[y * w + x] = 1;
            ajouter(c.x0, c.y0, w, h, Ml, c.a, plein * Math.min(1, A / (0.04 * N)), 'clair' + q + '/' + r);
          }
          // b) la zone claire est le boîtier : l'écran (plus sombre) est son plus grand trou
          if (fracT >= 0.08) {
            const Tr = new Uint8Array(w * h); for (let k2 = 0; k2 < w * h; k2++) if (f.F[k2] && C.lab[(((k2 / w) | 0) + c.y0) * W + (k2 % w) + c.x0] !== c.id) Tr[k2] = 1;
            const CT = composantes(Tr, w, h);
            CT.st.forEach(s => {
              const sw = s.x1 - s.x0 + 1, sh = s.y1 - s.y0 + 1;
              if (s.a < 0.12 * f.nT || s.a < 0.004 * N) return;
              const Ml = new Uint8Array(sw * sh); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (CT.lab[(y + s.y0) * w + x + s.x0] === s.id) Ml[y * sw + x] = 1;
              ajouter(c.x0 + s.x0, c.y0 + s.y0, sw, sh, Ml, s.a, 0.9 * (s.a / (sw * sh)) * Math.min(1, sw * sh / (0.04 * N)), 'trou' + q + '/' + r);
            });
          }
        });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    const essais = [];
    for (const k of cands.slice(0, 24)) {
      const f = enveloppe(k.Mloc, k.w, k.h), vals = [];
      let E = eroder(eroder(f.F, f.w, f.h), f.w, f.h);
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (E[y * f.w + x]) vals.push(R[(y + k.y0) * W + x + k.x0]);
      if (vals.length < 50) continue;
      const o = otsu(vals);
      if (o.sep < 25) continue;   // pas de contraste : pas de chiffres
      const D = new Uint8Array(f.w * f.h);
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const k2 = y * f.w + x; if (E[k2] && R[(y + k.y0) * W + x + k.x0] <= o.t) D[k2] = 1; }
      // on enlève les longs traits du bord de l'écran (ombre du pare-soleil, cadre)
      const CC = composantes(D, f.w, f.h), nb = new Float64Array(CC.st.length + 1);
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const k2 = y * f.w + x; if (D[k2] && (x <= 1 || y <= 1 || x >= f.w - 2 || y >= f.h - 2 || !E[k2 - 1] || !E[k2 + 1] || !E[k2 - f.w] || !E[k2 + f.w])) nb[CC.lab[k2]]++; }
      const enlever = new Set();
      CC.st.forEach(s => {
        const cw = s.x1 - s.x0 + 1, ch = s.y1 - s.y0 + 1;
        if (nb[s.id] && (cw > 0.55 * f.w || ch > 0.75 * f.h)) enlever.add(s.id);          // trait du bord
        else if (cw > 0.6 * f.w) enlever.add(s.id);                                          // long trait horizontal
        else if (cw > 0.3 * f.w && ch > 0.3 * f.h && s.a < 0.06 * cw * ch) enlever.add(s.id);  // contour (cadre de l'écran)
      });
      for (let k2 = 0; k2 < D.length; k2++) if (D[k2] && enlever.has(CC.lab[k2])) D[k2] = 0;
      const r = lireChiffres(D, f.w, f.h, pas);
      if (!r) continue;
      const texte = r.chiffres.map(x => x.c).join(''), dist = r.chiffres.reduce((s, x) => s + (x.dist || 0), 0);
      essais.push({ texte, dist, n: r.chiffres.length, lcd: { x0: k.x0, y0: k.y0, x1: k.x0 + k.w - 1, y1: k.y0 + k.h - 1 }, chiffres: r.chiffres, pente: r.pente, pencher: r.pencher, src: k.src, HH: r.HH, hLcd: f.h });
    }
    if (!essais.length) return { nombre: null, texte: '', confiance: 0, essais };
    const votes = {};
    essais.forEach(e => {
      if (!e.texte || (e.texte.length > 1 && e.texte[0] === '0')) return;
      const v = Number(e.texte);
      e.valide = !(pas > 1 && v % pas !== 0);
      if (!e.valide) return;
      let p = e.dist === 0 ? 1 : (e.dist === 1 ? 0.35 : 0);
      if (e.n === 1) p *= 0.4; else if (e.n === 2) p *= 0.7;
      if (e.chiffres.some(c => c.force)) p *= 0.7;
      if (attendu > 0 && Math.abs(v - attendu) <= 0.4 * attendu) p *= 1.3;
      if (!p) return;
      const o = votes[e.texte] || (votes[e.texte] = { p: 0, n: 0, e });
      o.p += p; o.n++; if (e.dist < o.e.dist) o.e = e;
    });
    // une lecture à laquelle il manque des chiffres (« 35 » pour « 395 ») soutient la lecture complète
    const sousSuite = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };
    const L0 = Object.keys(votes);
    L0.forEach(t => { votes[t].total = votes[t].p; L0.forEach(u => { if (u !== t && u.length < t.length && sousSuite(u, t)) votes[t].total += 0.5 * votes[u].p; }); });
    const liste = Object.values(votes).sort((a, b) => b.total - a.total || b.p - a.p);
    if (!liste.length) return { nombre: null, texte: '', confiance: 0, essais };
    const best = liste[0];
    // la 2e lecture qui contredit la 1re (pas une lecture incomplète de celle-ci)
    const rival = liste.slice(1).find(o => !sousSuite(o.e.texte, best.e.texte));
    const second = rival ? rival.total : 0;
    // confiance : force du vote et écart avec la lecture concurrente
    let conf = 100 * (1 - Math.exp(-1.1 * best.total)) * (best.total / (best.total + second));
    return { nombre: Number(best.e.texte), texte: best.e.texte, confiance: Math.round(Math.max(0, Math.min(99, conf))), lcd: best.e.lcd, chiffres: best.e.chiffres, essais };
  }

  /* réduction « boîte » (moyenne des pixels) : à garder, une réduction simple du navigateur crénèle les segments fins */
  function reduire(img, aire) {
    const k = Math.max(1, Math.sqrt((img.width * img.height) / (aire || 210000)));
    if (k <= 1.01) return img;
    const W = Math.max(1, Math.round(img.width / k)), H = Math.max(1, Math.round(img.height / k)), out = new Uint8ClampedArray(W * H * 4), s = img.data;
    for (let y = 0; y < H; y++) {
      const ya = Math.floor(y * k), yb = Math.max(ya + 1, Math.floor((y + 1) * k));
      for (let x = 0; x < W; x++) {
        const xa = Math.floor(x * k), xb = Math.max(xa + 1, Math.floor((x + 1) * k));
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = ya; yy < yb && yy < img.height; yy++) for (let xx = xa; xx < xb && xx < img.width; xx++) { const i = (yy * img.width + xx) * 4; r += s[i]; g += s[i + 1]; b += s[i + 2]; n++; }
        const o = (y * W + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    return { width: W, height: H, data: out };
  }

  lireAfficheur.reduire = reduire;
  root.lireAfficheur7 = lireAfficheur;
  if (typeof module !== 'undefined') module.exports = { lireAfficheur, reduire };
})(typeof window !== 'undefined' ? window : globalThis);
