
const C = 8;
let W = 1280;
let H = 8904, D = 5004; // measured from the page, so the stone follows any layout change
function paint(ctx) {
 const img = ctx.createImageData(W, H), d = img.data;
 let seed = 7; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
 const tab = new Float32Array(65536); for (let i = 0; i < 65536; i++) tab[i] = rnd();
 // smooth noise, the base of the stone mottling; "per" makes it repeat without a seam
 const noise = (x, y, per, off) => { const xi = Math.floor(x), yi = Math.floor(y); let tx = x - xi, ty = y - yi; tx = tx*tx*(3-2*tx); ty = ty*ty*(3-2*ty);
  const a = ((yi % per)*256 + off) & 65535, b = ((((yi+1) % per))*256 + off) & 65535, x0 = xi % per, x1 = (xi+1) % per, p = tab[(a+x0) & 65535] + (tab[(a+x1) & 65535]-tab[(a+x0) & 65535])*tx, q = tab[(b+x0) & 65535] + (tab[(b+x1) & 65535]-tab[(b+x0) & 65535])*tx; return p + (q-p)*ty; };
 // one tile of fine grain and flecks, repeated down the page
 const S = 512, tile = new Float32Array(S*S);
 for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const m = (noise(x/8, y/8, 64, 7) - 0.5)*8 + (noise(x/2, y/2, 256, 900) - 0.5)*9 + (rnd() - 0.5)*9;
  // small irregular flecks that gather in patches, as on the box
  const f = noise(x/4, y/2, 128, 3000) * 0.55 + noise(x/2, y/4, 256, 5000) * 0.45, patch = noise(x/32, y/32, 16, 11000), edge = 0.77 - patch*0.13;
  let k = 0; if (f > edge) k = -Math.min(1, (f - edge)*9)*15; else if (noise(x/4, y/4, 128, 20000) > 0.86) k = 9;
  tile[y*S + x] = m + k;
 }
 // broad soft clouds, worked out on a coarse grid so they never repeat
 const Q = 8, qw = W/Q + 2, qh = Math.ceil(H/Q) + 2, cloud = new Float32Array(qw*qh);
 for (let j = 0; j < qh; j++) for (let i = 0; i < qw; i++) cloud[j*qw + i] = (noise(i*Q/170, j*Q/170, 256, 31000) - 0.5)*15 + (noise(i*Q/46, j*Q/46, 256, 47000) - 0.5)*10;
 const mix = (stops, y) => { let n = 1; while (n < stops.length-1 && y > stops[n][0]) n++; const A = stops[n-1], B = stops[n], k = Math.min(1, Math.max(0, (y-A[0])/(B[0]-A[0]))); return [0,1,2].map((i) => A[1][i] + (B[1][i]-A[1][i])*k); };
 const light = [[0,[196,205,190]],[500,[178,191,172]],[D*0.55,[186,197,180]],[D,[172,186,167]]], dark = [[D,[54,75,61]],[(D+H)/2,[37,55,44]],[H,[22,35,27]]];
 for (let y = 0; y < H; y++) {
  const night = y >= D, row = mix(night ? dark : light, y), g = night ? 0.62 : 1, qy = (y/Q)|0, ty = y/Q - qy, tr = (y & 511)*S;
  for (let x = 0; x < W; x++) {
   const qx = x >> 3, tx = (x & 7)/Q, n = qy*qw + qx, c0 = cloud[n] + (cloud[n+1] - cloud[n])*tx, c1 = cloud[n+qw] + (cloud[n+qw+1] - cloud[n+qw])*tx;
   const v = (c0 + (c1 - c0)*ty + tile[tr + (x & 511)])*g, i = (y*W + x)*4;
   d[i] = row[0] + v; d[i+1] = row[1] + v; d[i+2] = row[2] + v*0.94; d[i+3] = 255;
  }
 }
 ctx.putImageData(img, 0, 0);
}
function makeTexture(cv) {
 cv.width = W; cv.height = H;
 const ctx = cv.getContext('2d'), gw = Math.floor(W/C) + 2, gh = Math.floor(H/C) + 2;
 paint(ctx);
 const base = ctx.getImageData(0, 0, W, H).data;
 const s = { cv, gw, gh, a: new Float32Array(gw*gh), b: new Float32Array(gw*gh), gx: new Float32Array(gw*gh), gy: new Float32Array(gw*gh), live: 0, prev: null };
 s.drop = (px, py, f) => { const cx = Math.round(px/C), cy = Math.round(py/C); for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const x = cx+i, y = cy+j, d = Math.sqrt(i*i+j*j); if (x > 0 && y > 0 && x < gw-1 && y < gh-1 && d <= 4) s.a[y*gw+x] += f*(Math.cos(d/4*Math.PI)+1)*0.5; } s.live = 120; };
 s.step = () => {
  const a = s.a, b = s.b, gx = s.gx, gy = s.gy;
  for (let y = 1; y < gh-1; y++) for (let x = 1; x < gw-1; x++) { const i = y*gw+x; b[i] = ((a[i-1]+a[i+1]+a[i-gw]+a[i+gw])*0.5 - b[i])*0.95; }
  s.a = b; s.b = a; s.live--;
  const now = new Set(), TW = Math.ceil(W/128);
  for (let y = 1; y < gh-1; y++) for (let x = 1; x < gw-1; x++) { const i = y*gw+x; if (s.live <= 0) { b[i] = 0; a[i] = 0; } gx[i] = b[i+1]-b[i-1]; gy[i] = b[i+gw]-b[i-gw];
   if (Math.abs(gx[i]) + Math.abs(gy[i]) > 0.025) { for (let oy = -1; oy <= 1; oy += 2) for (let ox = -1; ox <= 1; ox += 2) { const tx = Math.floor(((x+ox)*C)/128), ty = Math.floor(((y+oy)*C)/128); if (tx >= 0 && ty >= 0 && tx < TW && ty*128 < H) now.add(ty*TW + tx); } } }
  const all = new Set(now); if (s.prev) s.prev.forEach((k) => all.add(k)); s.prev = now;
  all.forEach((k) => { const tx = k % TW, ty = (k - tx)/TW; s.draw([tx*128, ty*128, Math.min(W, tx*128+128), Math.min(H, ty*128+128)]); });
 };
 s.draw = (box) => {
  const bw = box[2]-box[0], bh = box[3]-box[1], img = ctx.createImageData(bw, bh), d = img.data, gx = s.gx, gy = s.gy;
  let o = 0;
  for (let y = box[1]; y < box[3]; y++) { const fy = y/C, cy = fy|0, ty = fy-cy;
   for (let x = box[0]; x < box[2]; x++, o += 4) { const fx = x/C, cx = fx|0, tx = fx-cx, k = cy*gw+cx;
    const ax = gx[k]+(gx[k+1]-gx[k])*tx, bx = gx[k+gw]+(gx[k+gw+1]-gx[k+gw])*tx, ay = gy[k]+(gy[k+1]-gy[k])*tx, by = gy[k+gw]+(gy[k+gw+1]-gy[k+gw])*tx;
    const dx = ax+(bx-ax)*ty, dy = ay+(by-ay)*ty;
    let u = (x + dx*17)|0, v = (y + dy*17)|0; u = u < 0 ? 0 : u >= W ? W-1 : u; v = v < 0 ? 0 : v >= H ? H-1 : v;
    const j = (v*W+u)*4, sp = (dx+dy)*-9;
    d[o] = base[j]+sp; d[o+1] = base[j+1]+sp; d[o+2] = base[j+2]+sp; d[o+3] = 255;
   }
  }
  ctx.putImageData(img, box[0], box[1]);
 };
 return s;
}

// the packaging's contour lines, drifting slowly and bending with the water ripple
function makeLines(cv) {
 cv.width = W; cv.height = H;
 const c = cv.getContext('2d');
 const fields = [[W - 50, 250, 14, 16, 12]]; for (let y = 190, n = 0; y < H + 200; y += 620, n++) fields.push([n % 2 ? W - 18 : 18, y, 12 + (n % 3)*2, 15 + (n % 2)*2, n + 1]);
 const rivers = []; for (let y = 1010, n = 0; y < H; y += 1380, n++) rivers.push([y, 0.9 + n*1.8]);
 const ink = (al) => { const g = c.createLinearGradient(0, 0, 0, H), k = D/H; g.addColorStop(0, 'rgba(24,44,32,' + al.toFixed(3) + ')'); g.addColorStop(k, 'rgba(24,44,32,' + al.toFixed(3) + ')'); g.addColorStop(k, 'rgba(194,216,186,' + (al*0.72).toFixed(3) + ')'); g.addColorStop(1, 'rgba(194,216,186,' + (al*0.72).toFixed(3) + ')'); return g; };
 const shades = []; for (let i = 0; i <= 10; i++) shades.push(ink(0.36 - i/10*0.2)); const faint = ink(0.16);
 const s = { cv };
 s.draw = (t, sim, top, bot) => {
  c.save(); c.beginPath(); c.rect(0, top, W, bot - top); c.clip();
  c.clearRect(0, top, W, bot - top); c.lineWidth = 1.1; c.lineJoin = 'round';
  const go = (x, y, first) => { if (sim && sim.live > 0) { const i = Math.round(x/C), j = Math.round(y/C); if (i > 0 && j > 0 && i < sim.gw-1 && j < sim.gh-1) { const k = j*sim.gw + i; x -= sim.gx[k]*17; y -= sim.gy[k]*17; } } if (first) c.moveTo(x, y); else c.lineTo(x, y); };
  for (const [cx, cy, n, wideGap, q] of fields) {
   const gap = wideGap*Math.max(0.42, Math.min(1, W/1280));
   const reach = n*gap*1.6 + 80; if (cy + reach < top || cy - reach > bot) continue;
   const breathe = 1 + 0.035*Math.sin(t*0.34 + q);
   for (let i = 1; i <= n; i++) { const R = (10 + i*gap)*breathe, grow = i/n, steps = 60 + i*7; c.beginPath();
    for (let j = 0; j <= steps; j++) { const a = j/steps*6.2832, w = 1 + 0.20*Math.sin(2*a + q*1.7 + grow*1.6 + t*0.17) + 0.12*Math.sin(3*a - q*2.3 + grow*2.4 - t*0.23) + 0.05*Math.sin(5*a + q + grow*4 + t*0.31);
     go(cx + Math.cos(a)*R*w*1.12 + grow*grow*46*Math.cos(q*2), cy + Math.sin(a)*R*w + grow*grow*34*Math.sin(q*3), !j); }
    c.strokeStyle = shades[Math.round(grow*10)]; c.stroke(); }
  }
  for (const [y0, q] of rivers) {
   if (y0 + 180 < top || y0 - 180 > bot) continue;
   for (let k = 0; k < 5; k++) { c.beginPath(); for (let x = -20; x <= W + 20; x += 9) go(x, y0 + 58*Math.sin(x*0.0046 + q + t*0.14) + 28*Math.sin(x*0.011 + q*2 + k*0.22 - t*0.2) + k*(9 + 7*Math.sin(x*0.006 + q)), x === -20); c.strokeStyle = faint; c.stroke(); }
  }
  c.restore();
 };
 return s;
}
const PHOTOS = {"profile": [40, 50], "front": [50, 45], "device": [40, 61], "basket": [50, 55], "grid": [50, 50], "pair": [38, 86], "wall": [55, 77], "trio": [44, 51]};
const SHAPES = {"model": "4:5", "product": "2:3", "mock": "1:1"};
const SAVED = {"modelLayout": "Left larger", "modelShape": "4:5", "modelWidth": 1000, "modelGap": 0, "modelSwap": false, "profileZoom": 1, "profileX": 40, "profileY": 50, "frontZoom": 1, "frontX": 50, "frontY": 45, "productLayout": "Side by side", "productShape": "2:3", "productWidth": 1120, "productGap": 0, "productSwap": false, "deviceZoom": 1, "deviceX": 40, "deviceY": 61, "basketZoom": 1, "basketX": 50, "basketY": 55, "mockLayout": "Side by side", "mockShape": "1:1", "mockWidth": 1120, "mockGap": 32, "mockSwap": false, "pairZoom": 1.35, "pairX": 38, "pairY": 86, "wallZoom": 1.2, "wallX": 55, "wallY": 77, "heroShape": "16:9", "heroWidth": 1200, "gridZoom": 1, "gridX": 50, "gridY": 50, "closingShape": "16:9", "closingWidth": 1120, "trioZoom": 1.15, "trioX": 44, "trioY": 51}; // settings last chosen in Tweaks
const COLS = { 'Side by side': 'minmax(0,1fr) minmax(0,1fr)', 'Left larger': 'minmax(0,1.6fr) minmax(0,1fr)', 'Right larger': 'minmax(0,1fr) minmax(0,1.6fr)', 'Staggered': 'minmax(0,1fr) minmax(0,1fr)', 'Stacked': 'minmax(0,1fr)' };
const HOME = [-44, 42]; // resting angle of the box: tilt, turn
const PEEK = 147, OPEN = 285; // how far the drawer slides on hover, and when opened
class Component extends DCLogic {
 renderVals() {
  if (!this.api) {
   const at = (el, e) => { const r = el.getBoundingClientRect(), k = Math.max(r.width/el.width, r.height/el.height) || 1; return [(e.clientX - r.left - (r.width - el.width*k)/2)/k, (e.clientY - r.top - (r.height - el.height*k)/2)/k]; };
   const box = this.box = { x: HOME[0], y: HOME[1], vx: 0, vy: 0, held: null, rest: 0, el: null, o: 0, open: false, hover: false, goal: null };
   const clamp = (v) => Math.max(-90, Math.min(90, v));
   const release = () => { box.held = null; box.rest = Date.now() + 3500; };
   this.api = {
    texRef: (el) => { if (el && this.texEl !== el) { this.texEl = el; this.build(); } },
    lineRef: (el) => { if (el && this.lineEl !== el) { this.lineEl = el; this.build(); } },
    move: (e) => { if (this.still || !this.tex || box.held) return; const p = at(this.tex.cv, e), s = this.tex; const v = s.last ? Math.min(1, Math.hypot(p[0]-s.last[0], p[1]-s.last[1])/40) : 0.3; s.last = p; s.drop(p[0], p[1], 0.1 + v*0.28); },
    boxRef: (el) => { if (el) { box.el = el; this.pose(); this.start(); } },
    stageRef: () => {},
    grab: (e) => { box.held = [e.clientX, e.clientY]; box.vx = box.vy = 0; box.goal = null; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} },
    turn: (e) => { if (!box.held) return; const dx = e.clientX - box.held[0], dy = e.clientY - box.held[1]; box.held = [e.clientX, e.clientY]; box.vy = dx*0.45; box.vx = -dy*0.45; box.y += box.vy; box.x = clamp(box.x + box.vx); this.pose(); },
    drop: release,
    over: (e) => { if (e.pointerType === 'touch') return; box.hover = true; this.settle(); },
    away: () => { box.hover = false; this.settle(); },
    toggle: () => { box.open = !box.open; if (box.open) { box.goal = [-50, box.y + ((((38 - box.y) % 360) + 540) % 360 - 180)]; box.vx = box.vy = 0; box.rest = Date.now() + 5000; } else { box.goal = null; box.hover = false; } this.setState({ open: box.open }); this.settle(); },
    key: (e) => { box.goal = null; const step = { ArrowLeft: [0,-15], ArrowRight: [0,15], ArrowUp: [15,0], ArrowDown: [-15,0] }[e.key]; if (!step) return; e.preventDefault(); box.x = clamp(box.x + step[0]); box.y += step[1]; box.vx = box.vy = 0; box.rest = Date.now() + 6000; this.pose(); },
    reset: () => { box.open = false; box.goal = null; this.setState({ open: false }); box.o = this.still ? 0 : box.o; box.x = HOME[0]; box.y = HOME[1]; box.vx = box.vy = 0; box.rest = Date.now() + 3500; this.pose(); }
   };
  }
  const open = !!(this.box && this.box.open);
  return Object.assign({ openLabel: open ? 'Close box' : 'Slide open', isOpen: open }, this.api, this.layout());
 }
 // photo crops and layouts, read from the Tweaks panel
 layout() {
  const p = Object.assign({}, SAVED); for (const k in (this.props || {})) if (this.props[k] !== undefined && this.props[k] !== null && this.props[k] !== '') p[k] = this.props[k];
  const num = (k, d) => { const v = Number(p[k]); return p[k] === undefined || p[k] === null || p[k] === '' || !isFinite(v) ? d : v; };
  const ph = {};
  for (const k in PHOTOS) ph[k] = { pos: num(k + 'X', PHOTOS[k][0]) + '% ' + num(k + 'Y', PHOTOS[k][1]) + '%', zoom: num(k + 'Zoom', 1) };
  const out = { ph };
  for (const g in SHAPES) {
   const kind = COLS[p[g + 'Layout']] ? p[g + 'Layout'] : 'Side by side', gap = num(g + 'Gap', 32), swap = p[g + 'Swap'] === true || p[g + 'Swap'] === 'true';
   const side = (second) => ({ order: second ? 2 : 1, top: kind === 'Staggered' && second ? '140px' : '0px' });
   out[g] = { cols: COLS[kind], gap: gap + 'px', row: Math.max(gap, 24) + 'px', w: num(g + 'Width', 1120) + 'px', ar: String(p[g + 'Shape'] || SHAPES[g]).replace(':', '/'), a: side(swap), b: side(!swap) };
  }
  for (const g of ['hero', 'closing']) out[g] = { w: num(g + 'Width', 1200) + 'px', ar: String(p[g + 'Shape'] || '16:9').replace(':', '/') };
  return out;
 }
 // turn the box, slide the drawer, and light each piece by the way it faces
 pose() {
  const box = this.box, el = box && box.el; if (!el) return;
  // half the slide is taken back so the open box stays centred
  const half = (box.o/2).toFixed(2);
  // the longer, opened box is drawn a little smaller and higher so it clears the buttons
  const far = box.o/OPEN;
  el.style.transform = 'translateY(' + (-24*far).toFixed(2) + 'px) scale3d(' + [1,1,1].map(() => (1 - 0.15*far).toFixed(4)).join(',') + ') rotateX(' + box.x.toFixed(2) + 'deg) rotateY(' + box.y.toFixed(2) + 'deg) translateX(' + half + 'px)';
  const drawer = el.querySelector('[data-drawer]'); if (drawer) drawer.style.transform = 'translateX(' + (-box.o).toFixed(2) + 'px)';
  const rx = box.x*Math.PI/180, ry = box.y*Math.PI/180;
  for (const f of el.querySelectorAll('[data-n]')) { const n = f.getAttribute('data-n').split(',').map(Number);
   const x = n[0]*Math.cos(ry) + n[2]*Math.sin(ry), z = -n[0]*Math.sin(ry) + n[2]*Math.cos(ry), y = n[1]*Math.cos(rx) - z*Math.sin(rx), z2 = n[1]*Math.sin(rx) + z*Math.cos(rx);
   const lit = Math.max(0, -0.35*x - 0.8*y + 0.49*z2), k = Number(f.getAttribute('data-k')) || 1;
   f.style.filter = 'brightness(' + (k*(0.88 + 0.20*lit + 0.04*Math.max(0, z2))).toFixed(3) + ')';
  }
 }
 target() { const b = this.box; return b.open ? OPEN : b.hover ? PEEK : 0; }
 // without animation, the drawer moves straight to where it belongs
 settle() {
  this.still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!this.still) return;
  const b = this.box; b.o = this.target(); if (b.goal) { b.x = b.goal[0]; b.y = b.goal[1]; b.goal = null; } this.pose();
 }
 spin() {
  const b = this.box; if (!b || !b.el) return;
  let moved = false;
  const t = this.target();
  if (Math.abs(t - b.o) > 0.2) { b.o += (t - b.o)*0.06; moved = true; } else if (b.o !== t) { b.o = t; moved = true; }
  if (!b.held) {
   if (b.goal) { b.x += (b.goal[0] - b.x)*0.07; b.y += (b.goal[1] - b.y)*0.07; if (Math.abs(b.goal[0] - b.x) + Math.abs(b.goal[1] - b.y) < 0.3) b.goal = null; moved = true; }
   else if (Math.abs(b.vx) + Math.abs(b.vy) > 0.15) { b.y += b.vy; b.x = Math.max(-90, Math.min(90, b.x + b.vx)); b.vx *= 0.93; b.vy *= 0.93; moved = true; }
   else if (Date.now() > b.rest) { b.y += 0.16; b.x += ((b.open ? -50 : HOME[0]) - b.x)*0.008; moved = true; }
  }
  if (moved) this.pose();
 }
 // paint the stone and the contour lines to the page's current size
 build() {
  if (!this.texEl || !this.lineEl) return;
  const root = this.texEl.parentElement, night = root && root.querySelector ? root.querySelector('#night') : null;
  const h = Math.round((root && root.offsetHeight) || 0), d = Math.round((night && night.offsetTop) || 0);
  if (h > 600) H = h; if (d > 600 && d < H) D = d;
  W = Math.max(360, Math.ceil(((root && root.offsetWidth) || 1280)/8)*8);
  this.size = H + ':' + D + ':' + W;
  this.tex = makeTexture(this.texEl); this.lines = makeLines(this.lineEl); this.lines.draw(0, null, 0, H);
  this.start();
  if (!this.watch && typeof setInterval === 'function') this.watch = setInterval(() => this.check(), 350);
 }
 // repaint once a layout change has settled
 check() {
  if (!this.texEl) return;
  const root = this.texEl.parentElement, night = root && root.querySelector ? root.querySelector('#night') : null;
  if (!root || !night || !root.offsetHeight) return;
  const now = Math.round(root.offsetHeight) + ':' + Math.round(night.offsetTop) + ':' + Math.max(360, Math.ceil(root.offsetWidth/8)*8);
  if (now === this.size) { this.pending = null; return; }
  if (now === this.pending) { this.pending = null; this.build(); } else this.pending = now;
 }
 componentDidMount() { this.check(); }
 componentDidUpdate() { this.pose(); }
 // only the part of the page on screen is redrawn
 view() {
  const cv = this.lines.cv, r = cv.getBoundingClientRect(), vh = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
  if (!r.height || !vh) return [0, H];
  const k = H/r.height; return [Math.max(0, Math.floor(-r.top*k) - 160), Math.min(H, Math.ceil((vh - r.top)*k) + 160)];
 }
 start() {
  this.still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (this.raf || this.still) return;
  let n = 0;
  const tick = () => {
   n++; this.spin(); if (this.tex && this.tex.live > 0) this.tex.step();
   if (this.lines && n % 2 === 0) { const v = this.view(); if (v[1] > v[0]) this.lines.draw(Date.now()/1000 % 10000, this.tex, v[0], v[1]); }
   this.raf = requestAnimationFrame(tick);
  };
  this.raf = requestAnimationFrame(tick);
 }
 componentWillUnmount() { cancelAnimationFrame(this.raf); this.raf = null; clearInterval(this.watch); this.watch = null; }
}
