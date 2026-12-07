
const T = {"stops": [[0, "#F7F9F9"], [90, "#F2F5F5"], [300, "#BAC6C8"], [470, "#547277"], [640, "#1C444C"], [800, "#0E2C34"], [1500, "#0A222A"], [2100, "#143A42"], [2480, "#07181D"]], "blobs": [[260, 640, 260, 230, "#0A3A40", 0.7], [1120, 420, 300, 260, "#5C9AA4", 0.45], [640, 1130, 420, 300, "#2E5E68", 0.55], [300, 1780, 420, 330, "#4F848C", 0.55], [1000, 2250, 450, 240, "#6E98A0", 0.5]], "form": "#8CCBD0", "heroDot": "#17343B", "dot": "#CFE6E9"};
const BG_DARK = (() => { try { return (new URLSearchParams(location.search).get('bg') || 'dark') !== 'light'; } catch (e) { return true; } })();
if (BG_DARK) { T.stops = [[0, "#0B1C21"], [90, "#0C2026"], [300, "#0D262D"], [470, "#0E2A31"], [640, "#0E2C34"], [800, "#0D2A31"], [1500, "#0A222A"], [2100, "#10323A"], [2480, "#07181D"]]; T.blobs = T.blobs.map((b) => b[1] < 700 ? [b[0], b[1], b[2], b[3], b[4], b[5]*0.4] : b); try { document.documentElement.classList.add('bg-dark'); } catch (e) {} }
const NARROW = window.innerWidth < 760;
let W = NARROW ? 640 : 1280; const H = 2480, C = 8;
const rgb = (h) => [1,3,5].map((i) => parseInt(h.slice(i, i+2), 16));
// background, layer 1: the teal gradient, colour pools and fine grain, baked once
function makeTexture(cv) {
 cv.width = W; cv.height = H;
 const ctx = cv.getContext('2d');
 // on phones the light top is shorter, so the headline always sits on deep teal
 const early = [0, 40, 110, 190, 270, 350];
 const stops = T.stops.map((s, i) => [NARROW && i < early.length ? early[i] : s[0], rgb(s[1])]);
 const blobs = T.blobs.filter((b) => !NARROW || b[1] > 700).map((b) => ({ x: b[0]*W/1280, y: b[1], rx: b[2]*W/1280, ry: b[3], c: rgb(b[4]), a: b[5] }));
 const img = ctx.createImageData(W, H), px = img.data; let seed = 7;
 for (let y = 0; y < H; y++) {
  let n = 1; while (n < stops.length-1 && y > stops[n][0]) n++;
  const A = stops[n-1], B = stops[n]; let k = Math.min(1, Math.max(0, (y-A[0])/(B[0]-A[0]))); k = k*k*(3-2*k);
  const row = [0,1,2].map((i) => A[1][i] + (B[1][i]-A[1][i])*k), near = blobs.filter((b) => Math.abs(y-b.y) < b.ry*2.4);
  for (let x = 0; x < W; x++) {
   let r = row[0], g = row[1], b = row[2];
   for (let j = 0; j < near.length; j++) { const o = near[j], u = (x-o.x)/o.rx, v = (y-o.y)/o.ry, d = u*u + v*v; if (d < 5) { const al = o.a*Math.exp(-d*1.4); r += (o.c[0]-r)*al; g += (o.c[1]-g)*al; b += (o.c[2]-b)*al; } }
   seed = (seed*16807) % 2147483647; const grain = (seed % 5) - 2, i = (y*W + x)*4, m = 1;
   px[i] = r*m + grain; px[i+1] = g*m + grain; px[i+2] = b*m + grain; px[i+3] = 255;
  }
 }
 ctx.putImageData(img, 0, 0);
 return { cv };
}
// background: transparent reeded glass with aurora light behind it, drawn on the graphics card at screen resolution.
// The gradient, colour pools and light are computed in page coordinates, so it lines up with the page as you scroll.
// where the core light currently leans (eased toward the cursor); shared by the background and the hologram's lighting
const CORE = { dx: 0, tx: 0, boost: 0, tb: 0, moved: 0 };
// shared shader code: page colours, the light core, and what is seen through the wide glass slabs at a screen point
const GL_COMMON = `precision highp float;
uniform vec2 uRes, uView; uniform float uScale, uScroll, uTime; uniform vec2 uPage;
uniform float uSY[9]; uniform vec3 uSC[9]; uniform vec4 uB[5]; uniform vec4 uBC[5]; uniform sampler2D uFl; uniform float uFlW; uniform sampler2D uMk; uniform float uDark, uCoreX, uCoreDX, uBoost;
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453); }
vec3 base(vec2 p) {
 vec3 c = uSC[0];
 for (int i = 1; i < 9; i++) { float k = clamp((p.y - uSY[i-1])/max(1.0, uSY[i] - uSY[i-1]), 0.0, 1.0); k = k*k*(3.0 - 2.0*k); c = mix(c, uSC[i], k); }
 for (int i = 0; i < 5; i++) { vec2 d = (p - uB[i].xy)/uB[i].zw; c = mix(c, uBC[i].rgb, uBC[i].a*exp(-dot(d, d)*1.4)); }
 return c;
}
float h11(float x) { return fract(sin(x*127.1)*43758.5453); }
float streak(float x) { float i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f); return mix(h11(i), h11(i + 1.0), f); }
float coreX(float t) { return uCoreX*uPage.x + 26.0*sin(t*0.07) + 10.0*sin(t*0.19) + uCoreDX; }
// the luminous core: teal at its edges, amber to reddish at its heart, softly motion-blurred, breathing slowly
vec3 core(vec2 p, float t) {
 float dx = p.x - coreX(t);
 float y0 = uDark > 0.5 ? -220.0 : 330.0, env = smoothstep(y0, y0 + 420.0, p.y)*(1.0 - smoothstep(880.0, 1500.0, p.y));
 float s = 0.8 + 0.2*streak(p.x/6.0 + 1.0) + 0.12*streak(p.x/21.0 + 3.0), br = (0.86 + 0.14*sin(t*0.33))*(1.0 + uBoost);
 float wide = exp(-dx*dx/(2.0*270.0*270.0)), mid = exp(-dx*dx/(2.0*120.0*120.0)), hot = exp(-dx*dx/(2.0*44.0*44.0));
 float warm = clamp((p.y - y0)/900.0, 0.0, 1.0); warm = warm*warm*(3.0 - 2.0*warm);
 vec3 teal = vec3(0.22, 0.66, 0.70), amber = vec3(1.0, 0.42, 0.12), red = vec3(0.92, 0.22, 0.08);
 vec3 c = teal*wide*0.4 + mix(teal, amber, 0.25 + 0.6*warm)*mid*0.5 + mix(amber, red, 0.4*warm)*hot*(0.2 + 0.5*warm);
 return c*env*s*br*(0.5 + 0.5*warm);
}
vec3 glows(vec2 p, float t) {
 float W = uPage.x; vec2 a = p - vec2(W*0.82 + 30.0*sin(t*0.05), 1250.0), b = p - vec2(W*0.15, 2050.0 + 40.0*sin(t*0.04));
 return vec3(0.22, 0.6, 0.64)*exp(-dot(a, a)/(2.0*300.0*300.0))*0.22 + vec3(0.9, 0.48, 0.2)*exp(-dot(b, b)/(2.0*260.0*260.0))*0.12;
}
vec3 scene(vec2 p, float t, float dim) {
 vec3 c = base(p), L = (core(p, t) + glows(p, t))*(1.0 - dim);
 float lum = dot(c, vec3(0.299, 0.587, 0.114));
 return c + L*(1.0 - 0.8*lum);
}
// what the page shows at a screen point (css px): the scene seen through the wide glass slabs
vec3 bgAt(vec2 fc) {
 fc = clamp(fc, vec2(0.0), uView - 1.0);
 vec2 p = vec2(fc.x, fc.y + uScroll);
 vec4 fl = texture2D(uFl, vec2((fc.x + 0.5)/uFlW, 0.5)); float t = fl.r, w = fl.g*240.0 + 2.0, tt = t - 0.5;
 float xc = p.x - tt*w, k = 0.9 + 0.2*h11(fl.b*91.0);
 vec2 q = vec2(xc + (p.x - xc)*k + (fl.b - 0.5)*44.0, p.y);
 float dim = texture2D(uMk, clamp(q/uPage, 0.0, 1.0)).a;
 vec3 L = core(q, uTime), c = scene(q, uTime, dim);
 float e = abs(tt)*2.0, edge = smoothstep(1.0 - 2.0/w, 1.0, e);
 c *= 1.0 - 0.05*pow(e, 5.0);
 return c + dot(L, vec3(0.33))*0.14*edge*(1.0 - dim);
}
// the light as glass sees it: the same core and glows without the fine motion-blur streaks (they would read as dashes in a thin rod)
vec3 coreSoft(vec2 p, float t) {
 float dx = p.x - coreX(t), y0 = uDark > 0.5 ? -220.0 : 330.0, env = smoothstep(y0, y0 + 420.0, p.y)*(1.0 - smoothstep(880.0, 1500.0, p.y)), br = (0.86 + 0.14*sin(t*0.33))*(1.0 + uBoost);
 float wide = exp(-dx*dx/(2.0*270.0*270.0)), mid = exp(-dx*dx/(2.0*120.0*120.0)), hot = exp(-dx*dx/(2.0*44.0*44.0)), warm = clamp((p.y - y0)/900.0, 0.0, 1.0); warm = warm*warm*(3.0 - 2.0*warm);
 vec3 teal = vec3(0.22, 0.66, 0.70), amber = vec3(1.0, 0.42, 0.12), red = vec3(0.92, 0.22, 0.08);
 return (teal*wide*0.4 + mix(teal, amber, 0.25 + 0.6*warm)*mid*0.5 + mix(amber, red, 0.4*warm)*hot*(0.2 + 0.5*warm))*env*0.88*br*(0.5 + 0.5*warm);
}
vec3 coreSoftL(vec2 p) { return coreSoft(vec2(p.x, max(p.y, 0.0) + 380.0), uTime)*1.2; }
vec3 bgSoft(vec2 fc) { fc = clamp(fc, vec2(0.0), uView - 1.0); vec2 p = vec2(fc.x, fc.y + uScroll); float dim = texture2D(uMk, clamp(p/uPage, 0.0, 1.0)).a;
 vec3 c = base(p); float lum = dot(c, vec3(0.299, 0.587, 0.114)); return c + (coreSoft(p, uTime) + glows(p, uTime))*(1.0 - dim)*(1.0 - 0.8*lum); }
`;
// background with the hologram's liquid glass composited over it. The glass is a height field (drawn by the tube pass):
// where strands meet, their fields add up and melt into smooth joints. Normals come from the field's slope.
const GL_BG = GL_COMMON + `uniform sampler2D uField; uniform vec2 uFieldPx; uniform float uHasField;
float Hf(vec2 uv) { return 1.0 - exp(-texture2D(uField, uv).r*1.7); }
void main() {
 vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y)/uScale, uv = gl_FragCoord.xy/uRes;
 vec3 bg = bgAt(fc), c = bg;
 float h = uHasField > 0.5 ? Hf(uv) : 0.0;
 if (h > 0.06) {
  float hx = Hf(uv + vec2(uFieldPx.x, 0.0)) - Hf(uv - vec2(uFieldPx.x, 0.0)), hy = Hf(uv + vec2(0.0, uFieldPx.y)) - Hf(uv - vec2(0.0, uFieldPx.y));
  vec3 n = normalize(vec3(-hx*3.6, hy*3.6, 1.0));            // screen space: x right, y down
  float mask = smoothstep(0.15, 0.22, h), th = clamp((h - 0.15)/0.75, 0.0, 1.0);
  vec2 off = n.xy*(9.0 + 30.0*th);
  vec3 refr = vec3(bgAt(fc + off).r, bgAt(fc + off*1.07).g, bgAt(fc + off*1.14).b); // bent light, with a hint of dispersion
  refr *= mix(vec3(0.97), vec3(0.74, 0.84, 0.87), th);       // thicker glass absorbs: darker, cooler interior         // thicker glass absorbs a little, cool tint
  vec2 p = vec2(fc.x, fc.y + uScroll);
  vec3 Lc = core(vec2(p.x, max(p.y, 0.0) + 380.0), uTime)*1.3; float lc = dot(Lc, vec3(0.333));
  float toCore = clamp((coreX(uTime) - fc.x)/260.0, -1.0, 1.0);
  vec3 rv = reflect(vec3(0.0, 0.0, -1.0), n);
  vec3 env = vec3(0.55, 0.64, 0.66)*smoothstep(0.15, -0.9, rv.y) + vec3(0.18, 0.24, 0.25)*smoothstep(-0.1, 0.9, abs(rv.x))  // a soft studio light overhead
           + Lc*1.9*exp(-pow((rv.x - toCore*0.8)/0.32, 2.0))       // the core, mirrored on the side that faces it
           + vec3(0.02, 0.035, 0.04);
  float fr = 0.04 + 0.96*pow(1.0 - n.z, 3.0);
  vec3 L1 = normalize(vec3(toCore, -0.45, 0.55)), L2 = normalize(vec3(-0.35, -0.85, 0.45));
  float s1 = pow(max(0.0, dot(n, normalize(L1 + vec3(0.0, 0.0, 1.0)))), 110.0), s2 = pow(max(0.0, dot(n, normalize(L2 + vec3(0.0, 0.0, 1.0)))), 70.0);
  vec3 glass = mix(refr, env, fr) + (Lc*3.0 + vec3(lc)*0.9)*s1 + vec3(0.85, 0.93, 0.95)*s2*1.25;
  glass += vec3(0.16, 0.21, 0.22)*smoothstep(0.24, 0.15, h);  // a fine bright lip at the very edge
  c = mix(bg, glass, mask);
 }
 c += (h21(gl_FragCoord.xy + fract(uTime)) - 0.5)/160.0;
 gl_FragColor = vec4(c, 1.0);
}`;
// the hologram's lines as optically clear glass rods: each pixel works out a cylinder cross-section and shows
// the background refracted through it (with dispersion), dark total-internal-reflection bands inside the edges,
// a cool tint where the glass is thickest, and crisp elongated highlights from long studio strip lights
const GL_TUBE_V = `attribute vec2 aPos, aPerp; attribute vec3 aSWA; attribute vec4 aAlong; uniform vec2 uView;
varying vec2 vFc, vPerp; varying float vS, vW, vA; varying vec4 vAl;
void main() { vFc = aPos; vPerp = aPerp; vS = aSWA.x; vW = aSWA.y; vA = aSWA.z; vAl = aAlong; gl_Position = vec4(aPos.x/uView.x*2.0 - 1.0, 1.0 - aPos.y/uView.y*2.0, 0.0, 1.0); }`;
const GL_TUBE_F = GL_COMMON + `varying vec2 vFc, vPerp; varying float vS, vW, vA; varying vec4 vAl;
vec3 spectrum(float x) { return clamp(vec3(1.6 - abs(4.0*x - 0.6), 1.6 - abs(4.0*x - 2.0), 1.6 - abs(4.0*x - 3.4)), 0.0, 1.0); }
float PXW = 0.1;
float strip(float s, float c, float w) { float ww = max(w, PXW); return exp(-pow((s - c)/ww, 2.0))*min(1.0, w/ww*1.6); } // never thinner than a pixel, so it can't alias into dashes
void main() {
 float px = 1.2/(vW*uScale*0.5), as = abs(vS), cov = 1.0 - smoothstep(1.0 - px, 1.0 + px*0.6, as); PXW = 1.3/(vW*uScale*0.5);
 if (cov <= 0.001) discard;
 float s = clamp(vS, -1.0, 1.0), nz = sqrt(max(0.0, 1.0 - s*s));
 vec2 nxy = vPerp*s, dir = vec2(vPerp.y, -vPerp.x);
 // refraction through a glass cylinder (IOR ~1.52), each colour bent slightly differently
 float k = vW*2.4*(1.0 - nz*0.35);
 vec3 inside = vec3(bgSoft(vFc - nxy*k).r, bgSoft(vFc - nxy*k*1.045).g, bgSoft(vFc - nxy*k*1.09).b);
 inside *= mix(vec3(1.0), vec3(0.78, 0.85, 0.92), nz*0.85);                       // thick glass: faint cool blue-grey
 float tir = smoothstep(0.58 - PXW, 0.76 + PXW*0.5, as)*(1.0 - smoothstep(0.84 - PXW*0.5, 0.95 + PXW, as))*min(1.0, 0.3/PXW);
 inside *= 1.0 - 0.88*tir;                                                         // inky bands from total internal reflection
 // reflections: a bright lip where the surface turns away (fresnel)
 float fr = 0.04 + 0.96*pow(1.0 - nz, 5.0);
 vec3 col = mix(inside, vec3(0.16, 0.2, 0.21) + bgSoft(vFc + nxy*vW*4.0)*0.75, fr);
 // long strip softboxes: one above, one to the left, and the warm core to the side; reflected highlights are crisp,
 // the ones bent through the glass are softer and sit on the opposite side
 vec2 p = vec2(vFc.x, vFc.y + uScroll);
 vec3 Lc = coreSoft(vec2(p.x, max(p.y, 0.0) + 380.0), uTime)*1.2; float lc = dot(Lc, vec3(0.333));
 float side = sign(coreX(uTime) - vFc.x);
 float aTop = pow(abs(dir.x), 7.0), aLeft = pow(abs(dir.y), 9.0), dep = 0.35 + 0.65*vA;
 float cTop = clamp(dot(vPerp, vec2(0.0, -1.0)), -1.0, 1.0)*0.55, cLeft = clamp(dot(vPerp, vec2(-1.0, 0.0)), -1.0, 1.0)*0.55, cCore = clamp(dot(vPerp, vec2(side, -0.2)), -1.0, 1.0)*0.6;
 vec3 hl = vec3(1.0)*(strip(s, cTop, 0.07)*1.15*aTop + strip(s, cLeft, 0.06)*0.75*aLeft)
         + vec3(0.92, 0.96, 1.0)*(strip(s, -cTop*0.7, 0.13)*0.32*aTop + strip(s, -cLeft*0.7, 0.12)*0.22*aLeft)
         + (Lc*2.2 + vec3(lc)*0.6)*strip(s, cCore, 0.09) + Lc*0.8*strip(s, -cCore*0.65, 0.14);
 col += hl*dep;
 // chromatic dispersion: thin red-orange-blue fringes along the edges, strongest where the light is
 float edge = smoothstep(0.8 - PXW, 0.93, as)*(1.0 - smoothstep(0.97 - PXW, 1.0, as))*min(1.0, 0.25/PXW);
 col += spectrum((as - 0.8)/0.2)*edge*(0.1 + 0.9*lc + 0.5*max(strip(s, cTop, 0.3)*aTop, strip(s, cLeft, 0.3)*aLeft))*dep;
 // light from the glowing joints travels into the rod and fades along it, brightest in the glass core
 float fall = 6.0 + vW*2.2, gin = vAl.z*exp(-max(vAl.x, 0.0)/fall) + vAl.w*exp(-max(vAl.y - vAl.x, 0.0)/fall);
 vec3 gcol = mix(vec3(0.84, 0.95, 0.98), vec3(1.0, 0.82, 0.62), clamp(lc*1.6, 0.0, 1.0));
 col += gcol*gin*(0.15 + 0.85*nz*nz)*0.85;
 gl_FragColor = vec4(col, cov*vA);
}`;
const GL_DOT_V = `attribute vec2 aPos, aUV; attribute float aI; uniform vec2 uView; varying vec2 vUV; varying float vI; varying vec2 vFc;
void main() { vUV = aUV; vI = aI; vFc = aPos; gl_Position = vec4(aPos.x/uView.x*2.0 - 1.0, 1.0 - aPos.y/uView.y*2.0, 0.0, 1.0); }`;
const GL_DOT_F = GL_COMMON + `varying vec2 vUV; varying float vI; varying vec2 vFc;
void main() {
 float r2 = dot(vUV, vUV); if (r2 > 1.0) discard;
 vec2 p = vec2(vFc.x, vFc.y + uScroll); float lc = dot(coreSoftL(p), vec3(0.333));
 vec3 c = mix(vec3(0.86, 0.96, 1.0), vec3(1.0, 0.84, 0.64), clamp(lc*1.6, 0.0, 1.0));
 float core = exp(-r2*70.0), halo = exp(-r2*8.0)*0.30 + exp(-r2*3.0)*0.08;   // a bright point that melts into a soft halo
 gl_FragColor = vec4(c*(core*0.95 + halo)*vI*(1.0 - r2), 1.0);
}`;
function makeGL(cv, host) {
 const gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }); if (!gl) return null;
 const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(o)); return null; } return o; };
 const link = (v, f) => { const a = sh(gl.VERTEX_SHADER, v), b = sh(gl.FRAGMENT_SHADER, f); if (!a || !b) return null; const p = gl.createProgram(); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; } p.u = {}; return p; };
 const bgP = link('attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }', GL_BG); if (!bgP) return null;
 const tubeP = BG_DARK ? link(GL_TUBE_V, GL_TUBE_F) : null, dotP = BG_DARK ? link(GL_DOT_V, GL_DOT_F) : null;
 const progs = [bgP].concat(tubeP ? [tubeP] : [], dotP ? [dotP] : []);
 // the glass height field: half resolution is plenty (it is smooth), half-float where supported for clean normals
 let fieldTex = null, fieldFB = null, fw = 0, fh = 0, fieldType = gl.UNSIGNED_BYTE;
 if (tubeP) { const hf = gl.getExtension('OES_texture_half_float'), hfl = gl.getExtension('OES_texture_half_float_linear'); if (hf && hfl) fieldType = hf.HALF_FLOAT_OES; }
 const makeField = () => {
  return; fw = Math.max(1, Math.round(cv.width/2)); fh = Math.max(1, Math.round(cv.height/2));
  if (!fieldTex) { fieldTex = gl.createTexture(); fieldFB = gl.createFramebuffer(); }
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fieldTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, fieldType, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fieldTex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && fieldType !== gl.UNSIGNED_BYTE) { fieldType = gl.UNSIGNED_BYTE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); makeField(); return; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
 };
 const U = (p, n) => (n in p.u ? p.u[n] : (p.u[n] = gl.getUniformLocation(p, n)));
 const each = (fn) => progs.forEach((p) => { gl.useProgram(p); fn((n) => U(p, n)); });
 const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
 const tubeBuf = gl.createBuffer(), dotBuf = gl.createBuffer(); let tubeData = null, tubeVerts = 0, dotData = null, dotVerts = 0;
 const aQ = gl.getAttribLocation(bgP, 'a'), aPos = tubeP ? gl.getAttribLocation(tubeP, 'aPos') : -1, aPerp = tubeP ? gl.getAttribLocation(tubeP, 'aPerp') : -1, aSWA = tubeP ? gl.getAttribLocation(tubeP, 'aSWA') : -1, aAlong = tubeP ? gl.getAttribLocation(tubeP, 'aAlong') : -1;
 const dPos = dotP ? gl.getAttribLocation(dotP, 'aPos') : -1, dUV = dotP ? gl.getAttribLocation(dotP, 'aUV') : -1, dI = dotP ? gl.getAttribLocation(dotP, 'aI') : -1;
 const off = (...l) => l.forEach((x) => { if (x >= 0) gl.disableVertexAttribArray(x); });
 const tex = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
 const flTex = tex(0), mkTex = tex(1);
 each((u) => { if (u('uField')) gl.uniform1i(u('uField'), 2); gl.uniform1i(u('uFl'), 0); gl.uniform1i(u('uMk'), 1); gl.uniform1f(u('uDark'), BG_DARK ? 1 : 0); gl.uniform1f(u('uCoreX'), window.innerWidth < 760 ? 0.66 : 0.62); });
 // page colours, as in the static fallback
 const early = [0, 40, 110, 190, 270, 350], narrow = () => window.innerWidth < 760;
 const setColours = () => { const n = narrow(), sy = [], sc = []; T.stops.forEach((s, i) => { sy.push(n && i < early.length ? early[i] : s[0]); rgb(s[1]).forEach((v) => sc.push(v/255)); });
  const pw = host.clientWidth || window.innerWidth, b = [], bc = [];
  T.blobs.forEach((x) => { const off = n && x[1] <= 700; b.push(x[0]*pw/1280, x[1], x[2]*pw/1280, x[3]); rgb(x[4]).forEach((v) => bc.push(v/255)); bc.push(off ? 0 : x[5]); });
  each((u) => { gl.uniform1fv(u('uSY'), sy); gl.uniform3fv(u('uSC'), sc); gl.uniform4fv(u('uB'), b); gl.uniform4fv(u('uBC'), bc); gl.uniform1f(u('uCoreX'), n ? 0.66 : 0.62); }); };
 // wide glass slabs of mixed widths
 const setFlutes = (wcss) => { let seed = 307; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647, n = Math.min(4096, Math.ceil(wcss) + 2), d = new Uint8Array(n*4); let x = 0;
  const ws = wcss < 760 ? 0.55 : 1; while (x < n) { const r = rnd(), w = (r < 0.35 ? 36 + rnd()*40 : r < 0.8 ? 80 + rnd()*70 : 150 + rnd()*90)*ws, ph = rnd(); for (let i = 0; i < Math.ceil(w) && x < n; i++, x++) { d[x*4] = Math.min(255, (i + 0.5)/w*255); d[x*4+1] = Math.min(255, (w - 2)/240*255); d[x*4+2] = ph*255; d[x*4+3] = 255; } }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, flTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); each((u) => gl.uniform1f(u('uFlW'), n)); };
 // stage lighting: light dims behind text, cards and the particle hologram (a soft mask in page coordinates)
 const setMask = () => {
  const r0 = host.getBoundingClientRect(); if (!r0.width) return; const MW = 256, MH = 512, kx = MW/r0.width, ky = MH/r0.height, a = new Float32Array(MW*MH);
  [['#work', 0.82], ['#services > div:last-child', 0.75], ['#areas', 0.6], ['#contact', 0.6], ['.hero-copy > div', 0.3]].forEach(([sel, k]) => document.querySelectorAll(sel).forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width) return;
   const x0 = Math.max(0, Math.floor((r.left - r0.left - 30)*kx)), x1 = Math.min(MW, Math.ceil((r.right - r0.left + 30)*kx)), y0 = Math.max(0, Math.floor((r.top - r0.top - 40)*ky)), y1 = Math.min(MH, Math.ceil((r.bottom - r0.top + 40)*ky));
   for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y*MW + x] = Math.max(a[y*MW + x], k); }));
  const b = new Float32Array(MW*MH); for (let pass = 0; pass < 3; pass++) { for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { let t = 0, c = 0; for (let d = -4; d <= 4; d++) { const xx = x + d; if (xx >= 0 && xx < MW) { t += a[y*MW + xx]; c++; } } b[y*MW + x] = t/c; }
   for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { let t = 0, c = 0; for (let d = -4; d <= 4; d++) { const yy = y + d; if (yy >= 0 && yy < MH) { t += b[yy*MW + x]; c++; } } a[y*MW + x] = t/c; } }
  const px = new Uint8Array(MW*MH*4); for (let i = 0; i < a.length; i++) px[i*4+3] = a[i]*255;
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mkTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MW, MH, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
 };
 { const px = new Uint8Array(4); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mkTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); }
 let scale = 1, vw = 0, vh = 0;
 const fit = () => { scale = Math.min(2, window.devicePixelRatio || 1); vw = window.innerWidth; vh = window.innerHeight; cv.width = Math.round(vw*scale); cv.height = Math.round(vh*scale); gl.viewport(0, 0, cv.width, cv.height); setColours(); setFlutes(vw); makeField(); };
 fit(); let rt; window.addEventListener('resize', () => { fit(); clearTimeout(rt); rt = setTimeout(setMask, 250); }); [300, 1500, 4000].forEach((ms) => setTimeout(setMask, ms));
 let lastT = 0;
 const g = { cv, tubes: !!tubeP };
 // the light core leans gently toward the cursor and brightens a little, then drifts home when the mouse rests
 g.stroke = (cx, cy) => { const base = vw*(vw < 760 ? 0.66 : 0.62), d = cx - base; CORE.tx = Math.max(-220, Math.min(220, d*0.35)); CORE.tb = 0.12*Math.exp(-d*d/(2*420*420)); CORE.moved = performance.now(); };
 // the hologram hands over its tube geometry each frame (screen css px, already depth-sorted back to front)
 g.setTubes = (data, verts, dots, dn) => { tubeData = data; tubeVerts = verts; dotData = dots || null; dotVerts = dn || 0; };
 g.draw = (t) => {
  if (window.innerWidth !== vw || window.innerHeight !== vh) fit(); lastT = t;
  if (performance.now() - CORE.moved > 3000) { CORE.tx = 0; CORE.tb = 0; }
  CORE.dx += (CORE.tx - CORE.dx)*0.035; CORE.boost += (CORE.tb - CORE.boost)*0.035;
  const scroll = -host.getBoundingClientRect().top, pw = host.clientWidth || vw, ph = host.clientHeight || H;
  each((u) => { gl.uniform2f(u('uRes'), cv.width, cv.height); gl.uniform2f(u('uView'), vw, vh); gl.uniform1f(u('uScale'), scale); gl.uniform1f(u('uScroll'), scroll); gl.uniform1f(u('uTime'), t/60);
   gl.uniform2f(u('uPage'), pw, ph); gl.uniform1f(u('uCoreDX'), CORE.dx); gl.uniform1f(u('uBoost'), CORE.boost); });
  gl.useProgram(bgP); gl.disable(gl.BLEND); gl.uniform1f(U(bgP, 'uHasField'), 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); off(aPos, aPerp, aSWA, aAlong, dPos, dUV, dI);
  gl.enableVertexAttribArray(aQ); gl.vertexAttribPointer(aQ, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (tubeP && tubeData && tubeVerts) {
   gl.useProgram(tubeP); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
   gl.bindBuffer(gl.ARRAY_BUFFER, tubeBuf); gl.bufferData(gl.ARRAY_BUFFER, tubeData.subarray(0, tubeVerts*11), gl.DYNAMIC_DRAW);
   off(aQ);
   gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 44, 0);
   gl.enableVertexAttribArray(aPerp); gl.vertexAttribPointer(aPerp, 2, gl.FLOAT, false, 44, 8);
   gl.enableVertexAttribArray(aSWA); gl.vertexAttribPointer(aSWA, 3, gl.FLOAT, false, 44, 16);
   gl.enableVertexAttribArray(aAlong); gl.vertexAttribPointer(aAlong, 4, gl.FLOAT, false, 44, 28);
   gl.drawArrays(gl.TRIANGLES, 0, tubeVerts); off(aPos, aPerp, aSWA, aAlong);
   if (dotP && dotData && dotVerts) { // the joint lights add their glow on top
    gl.useProgram(dotP); gl.blendFunc(gl.ONE, gl.ONE); gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf); gl.bufferData(gl.ARRAY_BUFFER, dotData.subarray(0, dotVerts*5), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(dPos); gl.vertexAttribPointer(dPos, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(dUV); gl.vertexAttribPointer(dUV, 2, gl.FLOAT, false, 20, 8);
    gl.enableVertexAttribArray(dI); gl.vertexAttribPointer(dI, 1, gl.FLOAT, false, 20, 16);
    gl.drawArrays(gl.TRIANGLES, 0, dotVerts); off(dPos, dUV, dI);
   }
   gl.disable(gl.BLEND);
  }
 };
 let sr = 0; window.addEventListener('scroll', () => { if (sr) return; sr = requestAnimationFrame(() => { sr = 0; g.draw(lastT); }); }, { passive: true });
 return g;
}
function makeRing(cv) {
 const W2 = 640, H2 = 440, TOP = 690, N = W2*H2; cv.width = W2; cv.height = H2;
 const ctx = cv.getContext('2d'), img = ctx.createImageData(W2, H2), d = img.data, c = rgb(T.form);
 const amp = new Float32Array(N), phase = new Float32Array(N), bin = new Uint8Array(N), light = new Float32Array(256);
 for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) {
  const x = i*2, y = TOP + j*2, p = (x % 7)/7, q = (x % 56)/56, sx = x + (p-0.5)*26 + (q-0.5)*34;
  const fx = (sx-640)*0.8, fy = y-1130, rad = Math.sqrt(fx*fx + fy*fy), e = (rad-270)/75, k = j*W2+i, ang = Math.atan2(fy, fx);
  amp[k] = e*e < 5 ? Math.exp(-e*e)*(1 + 0.12*Math.sin(p*6.2832)) : 0;
  phase[k] = ang*17 + rad/140 + 100; bin[k] = ((ang + 3.14159)/6.28319*255) | 0;
  d[k*4] = c[0]; d[k*4+1] = c[1]; d[k*4+2] = c[2];
 }
 const list = []; for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) { const fx = (i*2-640)*0.8, fy = TOP + j*2 - 1130, e = (Math.sqrt(fx*fx + fy*fy)-270)/75; if (e*e < 7) list.push(j*W2+i); }
 const active = Int32Array.from(list);
 const r = { cv };
 r.draw = (t, sim) => {
  for (let b = 0; b < 256; b++) { const ang = b/255*6.28319 - 3.14159; light[b] = 0.35 + 0.3*Math.sin(ang + 2.4) + 0.07*Math.sin(ang*2 - t*0.012); }
  const move = t*0.0022 + 0.12*Math.sin(t*0.006), wet = sim && sim.live > 0, gw = sim ? sim.gw : 0;
  let busy = null;
  if (wet) { busy = new Uint8Array(gw*sim.gh); for (let y = 84; y < 200; y++) for (let x = 0; x < gw-1; x++) { const n = y*gw+x; if (Math.abs(sim.gx[n]) + Math.abs(sim.gy[n]) > 0.012) { busy[n] = busy[n-1] = busy[n-gw] = busy[n-gw-1] = 1; } } }
  for (let n0 = 0; n0 < active.length; n0++) { const k = active[n0], i = k % W2, j = (k - i)/W2, cy = (TOP + j*2)/8, y0 = cy|0, ty = cy-y0; let at = k, shine = 0;
    if (wet && busy[y0*gw + (i>>2)]) { const cx = i/4, x0 = cx|0, tx = cx-x0, n = y0*gw+x0, gx = sim.gx, gy = sim.gy;
     const a = gx[n]+(gx[n+1]-gx[n])*tx, b = gx[n+gw]+(gx[n+gw+1]-gx[n+gw])*tx, e = gy[n]+(gy[n+1]-gy[n])*tx, f = gy[n+gw]+(gy[n+gw+1]-gy[n+gw])*tx;
     const dx = a+(b-a)*ty, dy = e+(f-e)*ty;
     if (dx > 0.01 || dx < -0.01 || dy > 0.01 || dy < -0.01) { let u = (i + dx*20)|0, v = (j + dy*20)|0; u = u < 0 ? 0 : u >= W2 ? W2-1 : u; v = v < 0 ? 0 : v >= H2 ? H2-1 : v; at = v*W2+u; shine = Math.abs(dx+dy)*0.35; } }
    const m = amp[at]; if (m === 0) { d[k*4+3] = 0; continue; }
    let w = (phase[at] + move) % 1; const w2 = w*w; let blade = w2*w2*w; if (w > 0.93) blade *= (1-w)/0.07;
    d[k*4+3] = m*blade*(light[bin[at]] + shine)*285;
  }
  ctx.putImageData(img, 0, 0);
 };
 return r;
}
function makeDots(cv, kind) {
 const hero = kind === 'hero', w = hero ? 1280 : 700, h = hero ? 430 : 560; cv.width = w; cv.height = h;
 let seed = hero ? 11 : 29; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
 const centres = [[210,150],[500,230],[280,420]], pts = [];
 // hero: a wide, dense constellation (about 70% of the screen at desktop width)
 if (hero) for (let i = 0; i < 260; i++) { const a = rnd()*6.2832, r = Math.pow(rnd(), 0.6); pts.push({ x: w/2 + Math.cos(a)*r*560, y: h/2 + Math.sin(a)*r*163, g: -1 }); }
 else centres.forEach((c, g) => { for (let i = 0; i < 48; i++) { const a = rnd()*6.2832, r = Math.pow(rnd(), 0.7)*125; pts.push({ x: c[0] + Math.cos(a)*r, y: c[1] + Math.sin(a)*r, g }); } });
 pts.forEach((p) => { p.p = rnd()*6.2832; p.s = 0.5 + rnd(); p.r = rnd() > 0.92 ? (hero ? 3.5 : 2.6) : (hero ? 1.7 : 1.1); p.hot = hero && rnd() > 0.9; });
 const ctx = cv.getContext('2d'), ink = rgb(hero ? T.heroDot : T.dot).join(','), LINK = hero ? 2704 : 3600, BUCKETS = 16;
 // pre-rendered sprites: a teal node glow, and a soft light haze that lifts the cluster off the ribbed glass
 let glow = null, haze = null;
 if (hero) {
  glow = document.createElement('canvas'); glow.width = glow.height = 64; const gc = glow.getContext('2d'), gr = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(56,190,196,0.95)'); gr.addColorStop(0.3, 'rgba(56,190,196,0.42)'); gr.addColorStop(1, 'rgba(56,190,196,0)'); gc.fillStyle = gr; gc.fillRect(0, 0, 64, 64);
  haze = document.createElement('canvas'); haze.width = w; haze.height = h; const hc = haze.getContext('2d'); hc.translate(w/2, h/2); hc.scale(1, 0.3);
  const hg = hc.createRadialGradient(0, 0, 0, 0, 0, 600); hg.addColorStop(0, 'rgba(250,253,253,0.34)'); hg.addColorStop(0.6, 'rgba(250,253,253,0.16)'); hg.addColorStop(1, 'rgba(250,253,253,0)'); hc.fillStyle = hg; hc.fillRect(-640, -540, 1280, 1080);
 }
 const segs = Array.from({ length: BUCKETS }, () => []);
 const d = { cv, mouse: null, active: 0 };
 d.draw = (t) => {
  ctx.clearRect(0, 0, w, h); const m = d.mouse;
  const q = pts.map((p) => { let x = p.x + Math.sin(t*0.004*p.s + p.p)*9, y = p.y + Math.cos(t*0.003*p.s + p.p)*9, lit = 0; if (m) { const ex = x-m[0], ey = y-m[1], e = Math.hypot(ex, ey); if (e < 170) { lit = 1 - e/170; x += ex/(e+1)*lit*22; y += ey/(e+1)*lit*22; } } return [x, y, p, lit]; });
  if (hero) {
   ctx.drawImage(haze, 0, 0);
   for (let i = 0; i < q.length; i++) { const v = q[i], p = v[2], pulse = p.hot ? 0.5 + 0.5*Math.sin(t*0.03*p.s + p.p) : 0, s = p.hot ? 15 + pulse*9 : 9 + p.r*2 + v[3]*6;
    ctx.globalAlpha = p.hot ? 0.22 + pulse*0.48 : 0.32 + v[3]*0.4; ctx.drawImage(glow, v[0]-s, v[1]-s, s*2, s*2); }
   ctx.globalAlpha = 1;
  }
  // links are grouped by opacity so each group is one stroke call
  for (let k = 0; k < BUCKETS; k++) segs[k].length = 0;
  for (let i = 0; i < q.length; i++) for (let j = i+1; j < q.length; j++) { const ex = q[i][0]-q[j][0], ey = q[i][1]-q[j][1], e = ex*ex + ey*ey; if (e < LINK) { const on = !hero && q[i][2].g === d.active && q[j][2].g === d.active, al = (1 - e/LINK) * ((hero ? 0.4 : 0.2) + q[i][3]*0.6 + (on ? 0.4 : 0)), k = Math.min(BUCKETS-1, (al*BUCKETS)|0); if (k > 0) segs[k].push(i, j); } }
  ctx.lineWidth = hero ? 1.05 : 0.7;
  for (let k = 1; k < BUCKETS; k++) { const s = segs[k]; if (!s.length) continue; ctx.strokeStyle = 'rgba(' + ink + ',' + ((k + 0.5)/BUCKETS) + ')'; ctx.beginPath(); for (let n = 0; n < s.length; n += 2) { const a = q[s[n]], b = q[s[n+1]]; ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke(); }
  if (!hero) { ctx.setLineDash([2, 6]); ctx.strokeStyle = 'rgba(' + ink + ',0.5)'; ctx.beginPath(); ctx.moveTo(centres[0][0], centres[0][1]); ctx.lineTo(centres[1][0], centres[1][1]); ctx.lineTo(centres[2][0], centres[2][1]); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(centres[d.active][0], centres[d.active][1], 142, 0, 6.2832); ctx.stroke(); }
  q.forEach((v) => { const p = v[2], on = !hero && p.g === d.active; ctx.fillStyle = p.hot ? 'rgba(22,120,128,0.95)' : 'rgba(' + ink + ',' + (hero ? 0.85 + v[3]*0.15 : on ? 0.95 : 0.4) + ')'; ctx.beginPath(); ctx.arc(v[0], v[1], p.r + v[3]*(hero ? 1.9 : 1.4), 0, 6.2832); ctx.fill(); });
 };
 return d;
}
// hero: a crafted 3D mesh — evenly spaced points on a smooth tapered tube, triangulated, lit and depth-weighted,
// assembling on load; drawn at the screen's native resolution so lines stay crisp
function makeMesh(cv) {
 let seed = 31; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
 const sm = (a, b, x) => { const k = Math.max(0, Math.min(1, (x-a)/(b-a))); return k*k*(3-2*k); }, TAU = 6.2832, DESIGN_H = 365;
 const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 // a crumpled ribbon: low on the left, a dip, a steep climb through an open middle, a raised band and an up-turned tip
 const spine = (u) => [-1 + 2*u, -0.1 - 0.07*Math.sin(Math.min(1, u/0.42)*Math.PI) + 0.28*sm(0.4, 0.68, u) + 0.12*sm(0.78, 1, u), 0.2*Math.sin(u*4.4 + 0.3)];
 const width = (u) => 0.24*Math.pow(Math.sin(Math.PI*Math.min(0.999, Math.max(0.001, u))), 0.45)*(1 + 0.32*Math.sin(u*7.5 + 0.3))*(1 - 0.3*Math.exp(-Math.pow((u - 0.53)/0.07, 2)));
 const thick = (u) => 0.06 + 0.035*Math.sin(u*6 + 1);
 const twist = (u, t) => 1.25*Math.sin(u*4.2 + 0.6 + t*0.0012) + 0.5*u;
 // where the dots gather: dense knots beside wide open areas
 const blobs = [[0.15,-0.1,0.06,0.55,1.1],[0.29,0.45,0.05,0.4,0.8],[0.23,-0.65,0.045,0.35,0.7],[0.71,0.15,0.06,0.5,1.1],[0.83,-0.35,0.05,0.4,0.85],[0.93,0.3,0.04,0.45,0.8],[0.4,-0.2,0.04,0.5,0.5]];
 const density = (u, v) => { let d = 0.22; for (const [bu, bv, su, sv, am] of blobs) d += am*Math.exp(-Math.pow((u-bu)/su, 2) - Math.pow((v-bv)/sv, 2)); return d*(1 - 0.55*Math.exp(-Math.pow((u - 0.54)/0.07, 2))); };
 const pts = [];
 while (pts.length < 720) { const u = 0.004 + rnd()*0.992, v = rnd()*2 - 1; if (rnd()*1.3 > density(u, v)) continue; pts.push({ u, v, h: rnd()*2 - 1, d: density(u, v), p: rnd()*TAU, q: rnd()*TAU, k: 0.7 + rnd()*0.6 }); }
 const N = pts.length, place = (p, t, o) => {
  const u = p.u, s = spine(u), w = width(u)*(1 + 0.07*Math.sin(u*7 - t*0.006)), th = twist(u, t), c = Math.cos(th), si = Math.sin(th);
  const lx = p.v*w, ly = p.h*thick(u) + 0.05*Math.sin(p.v*3.4 + u*9 + t*0.002); // a sheet with creases and some depth
  o[0] = s[0] + 0.03*p.v*w*Math.sin(u*5) + 0.008*Math.sin(t*0.005*p.k + p.p);
  o[1] = s[1] + lx*c - ly*si + 0.03*Math.sin(u*9 - t*0.009) + 0.009*Math.sin(t*0.0063*p.k + p.q);
  o[2] = s[2] + lx*si + ly*c + 0.05*Math.sin(u*6 + t*0.007) + 0.009*Math.cos(t*0.0057*p.k + p.p);
  return o;
 };
 const rest = pts.map((p) => place(p, 0, [0, 0, 0])), d3 = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
 // plexus links: every dot joins its near neighbours, with reach scaled to how crowded it is,
 // so clusters build up into dark knots and open areas keep long clean triangles
 const near = rest.map((r, i) => { const l = []; for (let j = 0; j < N; j++) if (j !== i) l.push([d3(r, rest[j]), j]); l.sort((x, y) => x[0] - y[0]); return l; });
 const reach = near.map((l) => l[5][0]);
 const adj = pts.map(() => new Set()), edges = [], L0 = [];
 for (let i = 0; i < N; i++) { let c = 0; for (const [dd, j] of near[i]) { if (c >= 13 || dd > 1.3*Math.max(reach[i], reach[j]) || dd > 0.3) break; c++; if (!adj[i].has(j)) { adj[i].add(j); adj[j].add(i); edges.push(i, j); L0.push(dd); } } }
 const tris = []; for (let n = 0; n < edges.length; n += 2) { const i = Math.min(edges[n], edges[n+1]), j = Math.max(edges[n], edges[n+1]); adj[i].forEach((k) => { if (k > j && adj[j].has(k)) tris.push(i, j, k); }); }
 for (let n = tris.length/3 - 1; n > 0; n--) { const r = Math.floor(rnd()*(n + 1)); for (let c = 0; c < 3; c++) { const tmp = tris[n*3 + c]; tris[n*3 + c] = tris[r*3 + c]; tris[r*3 + c] = tmp; } } tris.length = Math.min(tris.length, 1500*3);
 const dmax = Math.max(...pts.map((p) => p.d)), tint = []; for (let n = 0; n < edges.length; n += 2) tint.push((pts[edges[n]].d + pts[edges[n+1]].d)/2 > dmax*0.55 ? 1 : 0);
 // assembly: each point starts in a soft cloud and spirals in, sweeping left to right
 const intro = pts.map((p) => { const g = rnd()*TAU, h = rnd()*2 - 1, r = 0.5 + rnd()*0.7, q = Math.sqrt(1 - h*h); return { s: [Math.cos(g)*q*r*1.3, h*r*0.6, Math.sin(g)*q*r], delay: 0.2 + p.u*1.0 + rnd()*0.4, dir: rnd() < 0.5 ? -1 : 1 }; });
 const DUR = 2.2, ease = (k) => 1 - Math.pow(1 - k, 4);
 const INK = BG_DARK ? [198,226,230] : [20,40,46], TEAL = BG_DARK ? [118,212,218] : [8,70,78], DEPTHS = 5, ALPHAS = 8, FILLS = 8, LW = BG_DARK ? [0.8, 1.1, 1.45, 1.85, 2.3] : [0.28, 0.42, 0.58, 0.74, 0.92];
 const LIT = 3, lines = Array.from({ length: LIT*DEPTHS*ALPHAS }, () => []), faces = Array.from({ length: FILLS }, () => []);
 // glass tones: cool and faint away from the light, white then warm amber where the core shines through
 const GLASS = BG_DARK ? [[150,200,206],[226,242,244],[255,206,160]] : [[20,40,46],[8,70,78],[8,70,78]];
 const tone = (c, a) => 'rgba(' + GLASS[c].join(',') + ',' + a.toFixed(3) + ')';
 const colour = (c, a) => 'rgba(' + (c ? TEAL : INK).join(',') + ',' + a.toFixed(3) + ')';
 const BL = new Float32Array(pts.length), ctx = cv.getContext('2d'), P = pts.map(() => [0, 0, 0]), R = pts.map(() => [0, 0, 0]), q = pts.map(() => [0, 0, 0, 0, 0, 0, 0]), E = new Float32Array(N);
 const LX = -0.38, LY = 0.62, LZ = 0.69;
 let cw = 0, ch = 0, dpr = 1, born = 0;
 const fit = () => { dpr = Math.min(3, window.devicePixelRatio || 1); cw = cv.clientWidth || 1280; ch = cv.clientHeight || DESIGN_H; const bw = Math.round(cw*dpr), bh = Math.round(ch*dpr); if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; } };
 fit(); window.addEventListener('resize', fit);
 const d = { cv, mouse: null, active: 0 };
 d.draw = (t0) => {
  const t = t0*0.75, now = (typeof performance !== 'undefined' ? performance.now() : Date.now())/1000; if (!born) born = now; const age = still ? 99 : now - born;
  if (cv.clientWidth && (Math.abs(cv.clientWidth - cw) > 1 || Math.abs(cv.clientHeight - ch) > 1)) fit();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const slot = ch > 400 ? ch - 320 : ch, S = Math.min(cw*(cw < 760 ? 0.4 : 0.46), Math.min(DESIGN_H, slot)*1.7), cx = cw/2, cy = ch/2 + Math.min(34, ch*0.05), soft = cw < 760 ? 0.5 : 1, m = d.mouse ? [d.mouse[0]/dpr, d.mouse[1]/dpr] : null;
  const ts = t0/60, coreX = cw*(cw < 760 ? 0.66 : 0.62) + 26*Math.sin(ts*0.07) + 10*Math.sin(ts*0.19) + CORE.dx, host0 = Math.max(0, -(cv.getBoundingClientRect().top - (document.getElementById('top') || cv).getBoundingClientRect().top));
  const yaw = 0.24*Math.sin(t*0.0011), pitch = 0.2 + 0.05*Math.sin(t*0.0007), cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (let i = 0; i < N; i++) {
   const v = place(pts[i], t, P[i]), it = intro[i], k = Math.max(0, Math.min(1, (age - it.delay)/DUR)), e = ease(k); E[i] = e;
   if (e < 1) { const dx = it.s[0]*(1-e), dy = it.s[1]*(1-e), dz = it.s[2]*(1-e), ang = (1-e)*1.5*it.dir, ca = Math.cos(ang), sa = Math.sin(ang); v[0] += dx*ca - dz*sa; v[1] += dy; v[2] += dx*sa + dz*ca; }
   const xr = v[0]*cyw + v[2]*syw, zr = -v[0]*syw + v[2]*cyw, yr = v[1]*cp - zr*sp, zz = v[1]*sp + zr*cp, f = 3.2/(3.2 - zz);
   R[i][0] = xr; R[i][1] = yr; R[i][2] = zz;
   const X0 = cx + xr*S*f, Y0 = cy - yr*S*f; let X = X0, Y = Y0, lit = 0;
   if (m) { const ex = X - m[0], ey = Y - m[1], dd = Math.hypot(ex, ey); if (dd < 170) { lit = 1 - dd/170; X += ex/(dd+1)*lit*22; Y += ey/(dd+1)*lit*22; } }
   const o = q[i]; o[0] = X; o[1] = Y; o[2] = zz; o[3] = lit; o[4] = X0; o[5] = Y0; o[6] = Math.max(0, Math.min(1, (zz + 0.4)/0.8));
   const bx = X - coreX, by = Math.max(0, Math.min(1, (Y + host0)/700)); BL[i] = Math.exp(-bx*bx/(2*190*190))*(0.45 + 0.55*by)*(1 + CORE.boost*2);
  }
  // glass mode: hand the tubes to the graphics card, which draws them as real refracting glass over the background
  if (d.sink) {
   if (!d.cleared) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); d.cleared = true; }
   if (!d.strong) { // each node keeps its three shortest links, so the glass structure stays open, like a chain
    const by = pts.map(() => []); for (let n = 0, e = 0; n < edges.length; n += 2, e++) { by[edges[n]].push([L0[e], e]); by[edges[n+1]].push([L0[e], e]); }
    d.strong = new Uint8Array(L0.length); by.forEach((l) => { l.sort((x, y) => x[0] - y[0]); l.slice(0, 3).forEach(([, e]) => { d.strong[e] = 1; }); });
   }
   if (!d.medReach) { const rs = reach.slice().sort((x, y) => x - y); d.medReach = rs[Math.floor(rs.length/2)] || 1; } // strands thin out where the structure is crowded
   const r = cv.getBoundingClientRect(), list = [];
   for (let n = 0, e = 0; n < edges.length; n += 2, e++) {
    const i = edges[n], j = edges[n+1], a = q[i], b = q[j], join = sm(0.9, 1, Math.min(E[i], E[j])); if (join <= 0) continue;
    const s0 = Math.hypot(a[4]-b[4], a[5]-b[5]) || 1, s1 = Math.hypot(a[0]-b[0], a[1]-b[1]), stretch = (d3(P[i], P[j])/L0[e])*(s1/s0);
    const fade = Math.max(0, Math.min(1, 1 - (stretch - 1.05)*2.4))*join; if (fade <= 0.02 || s1 < 0.5) continue;
    const dp = (a[6] + b[6])/2; list.push([dp, i, j, fade, stretch, e]);
   }
   list.sort((x, y) => x[0] - y[0]);
   const need = list.length*6*11; if (!d.buf || d.buf.length < need) d.buf = new Float32Array(need + 4096);
   // each joint is a small light: brighter in front, a few larger ones, twinkling very slowly
   const NI = d.NI || (d.NI = new Float32Array(N)); NI.fill(0);
   for (const [dp, i, j] of list) { NI[i] = Math.max(NI[i], 1); NI[j] = Math.max(NI[j], 1); }
   for (let i = 0; i < N; i++) if (NI[i]) { const pp = pts[i], tw = 0.72 + 0.28*Math.sin(t*0.02*pp.k + pp.q), big = pp.r > 1.5 ? 1.5 : 1; NI[i] = 0.78*(0.3 + 0.7*q[i][6])*tw*big*Math.min(1, E[i]*1.4)*(cw < 760 ? 0.42 : 1); }
   const B = d.buf, ph = cw < 760 ? 0.5 : 1; let o = 0;
   for (const [dp, i, j, fade, stretch, e] of list) {
    const a = q[i], b = q[j], ax = a[0] + r.left, ay = a[1] + r.top, bx = b[0] + r.left, by = b[1] + r.top, L = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax)/L, dy = (by - ay)/L, nx = -dy, ny = dx;
    w = (2.0 + 2.8*dp)*(stretch < 0.93 ? 1.1 : stretch > 1.1 ? 0.82 : 1)*ph, hw = w*0.5 + 1.0, sE = hw/(w*0.5), ex = dx*w*0.45, ey = dy*w*0.45, al = Math.min(1, (0.5 + 0.5*dp)*fade);
    const elen = Math.hypot(ex, ey), Ltot = L, ia = NI[i]*0.9, ib = NI[j]*0.9;
    const V = (x, y, sv, u) => { B[o++] = x; B[o++] = y; B[o++] = nx; B[o++] = ny; B[o++] = sv; B[o++] = w; B[o++] = al; B[o++] = u; B[o++] = Ltot; B[o++] = ia; B[o++] = ib; };
    const x0 = ax - ex, y0 = ay - ey, x1 = bx + ex, y1 = by + ey;
    const u0 = -elen, u1 = L + elen;
    V(x0 + nx*hw, y0 + ny*hw, sE, u0); V(x0 - nx*hw, y0 - ny*hw, -sE, u0); V(x1 + nx*hw, y1 + ny*hw, sE, u1);
    V(x0 - nx*hw, y0 - ny*hw, -sE, u0); V(x1 - nx*hw, y1 - ny*hw, -sE, u1); V(x1 + nx*hw, y1 + ny*hw, sE, u1);
   }
   // light quads at the joints
   let nd = 0; for (let i = 0; i < N; i++) if (NI[i]) nd++;
   if (!d.dots || d.dots.length < nd*30) d.dots = new Float32Array(nd*30 + 600);
   const D = d.dots; let k = 0;
   for (let i = 0; i < N; i++) { if (!NI[i]) continue; const x = q[i][0] + r.left, y = q[i][1] + r.top, rad = (9 + 13*q[i][6])*(pts[i].r > 1.5 ? 1.35 : 1)*(cw < 760 ? 0.6 : 1), I = NI[i];
    const P = (sx, sy) => { D[k++] = x + sx*rad; D[k++] = y + sy*rad; D[k++] = sx; D[k++] = sy; D[k++] = I; };
    P(-1, -1); P(1, -1); P(-1, 1); P(1, -1); P(1, 1); P(-1, 1); }
   d.sink(B, o/11, D, k/5); return;
  }
  // faint facets: overlapping in the knots, so dense areas deepen like smoke
  for (let g = 0; g < FILLS; g++) faces[g].length = 0;
  for (let n = 0; n < tris.length; n += 3) {
   const i = tris[n], j = tris[n+1], l = tris[n+2], show = sm(0.94, 1, Math.min(E[i], E[j], E[l])); if (show <= 0) continue;
   const A = R[i], B = R[j], C = R[l], ux = B[0]-A[0], uy = B[1]-A[1], uz = B[2]-A[2], vx = C[0]-A[0], vy = C[1]-A[1], vz = C[2]-A[2];
   const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx, nl = Math.hypot(nx, ny, nz) || 1, shade = Math.abs(nx*LX + ny*LY + nz*LZ)/nl, dp = (q[i][6] + q[j][6] + q[l][6])/3;
   const rim = 1 - Math.abs(nz)/nl, bl = (BL[i] + BL[j] + BL[l])/3, al = BG_DARK ? (0.006 + 0.03*rim*rim + 0.07*bl*(0.4 + 0.6*rim))*(0.4 + 0.6*dp)*show*soft : (0.008 + 0.045*shade*shade)*(0.35 + 0.65*dp)*show, g = Math.min(FILLS-1, (al/0.053*FILLS)|0); if (g < 1) continue;
   faces[g].push(q[i], q[j], q[l]);
  }
  for (let g = 1; g < FILLS; g++) { const F = faces[g]; if (!F.length) continue; ctx.fillStyle = BG_DARK ? tone(1, (g + 0.5)/FILLS*0.053) : colour(0, (g + 0.5)/FILLS*0.053); ctx.beginPath(); for (let n = 0; n < F.length; n += 3) { ctx.moveTo(F[n][0], F[n][1]); ctx.lineTo(F[n+1][0], F[n+1][1]); ctx.lineTo(F[n+2][0], F[n+2][1]); ctx.closePath(); } ctx.fill(); }
  // links: weight and darkness follow depth; like strings they thin and fade when stretched
  for (let g = 0; g < lines.length; g++) lines[g].length = 0;
  for (let n = 0, e = 0; n < edges.length; n += 2, e++) {
   const i = edges[n], j = edges[n+1], a = q[i], b = q[j], join = sm(0.9, 1, Math.min(E[i], E[j])); if (join <= 0) continue;
   const s0 = Math.hypot(a[4]-b[4], a[5]-b[5]) || 1, s1 = Math.hypot(a[0]-b[0], a[1]-b[1]), stretch = (d3(P[i], P[j])/L0[e])*(s1/s0);
   const fade = Math.max(0, Math.min(1, 1 - (stretch - 1.05)*2.4))*join; if (fade <= 0.02) continue;
   const dp = (a[6] + b[6])/2; let dl = Math.min(DEPTHS-1, (dp*DEPTHS)|0); if (stretch > 1.1) dl = Math.max(0, dl - 1); else if (stretch < 0.93) dl = Math.min(DEPTHS-1, dl + 1);
   const bl = (BL[i] + BL[j])/2, al = Math.min(1, (BG_DARK ? (0.1 + 0.32*dp + 0.75*bl)*soft : 0.2 + 0.6*dp)*fade), k = Math.min(ALPHAS-1, (al*ALPHAS)|0); if (k < 1) continue;
   const c = BG_DARK ? (bl > 0.55 ? 2 : bl > 0.22 ? 1 : 0) : tint[e];
   lines[(c*DEPTHS + dl)*ALPHAS + k].push(a, b);
  }
  ctx.lineCap = 'round'; if (BG_DARK) ctx.globalCompositeOperation = 'lighter'; // glass edges add light rather than paint over it
  for (let dl = 0; dl < DEPTHS; dl++) for (let c = 0; c < LIT; c++) for (let k = 1; k < ALPHAS; k++) { const L = lines[(c*DEPTHS + dl)*ALPHAS + k]; if (!L.length) continue;
   const al = (k + 0.5)/ALPHAS; ctx.beginPath(); for (let n = 0; n < L.length; n += 2) { ctx.moveTo(L[n][0], L[n][1]); ctx.lineTo(L[n+1][0], L[n+1][1]); }
   if (!BG_DARK) { ctx.lineWidth = LW[dl]; ctx.strokeStyle = colour(c, al); ctx.stroke(); continue; }
   // glass tubes: a soft translucent body, then a thin bright highlight along the side facing the light (upper left)
   const wd = LW[dl]*1.5*(cw < 760 ? 0.7 : 1);
   ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = wd; ctx.strokeStyle = tone(c, al*0.42); ctx.stroke(); // tube walls catch light at their edges
   ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = wd*0.48; ctx.strokeStyle = 'rgba(9,30,36,' + (al*0.4).toFixed(3) + ')'; ctx.stroke(); // the clear, darker middle of the tube
   ctx.globalCompositeOperation = 'lighter'; ctx.save(); ctx.translate(-wd*0.22, -wd*0.22); ctx.lineWidth = Math.max(0.4, wd*0.16); ctx.strokeStyle = tone(Math.min(2, c + (c ? 0 : 1)), Math.min(1, al*0.75)); ctx.stroke(); ctx.restore(); }
  // nodes: crisp small dots, toned by depth, fading in as they arrive
  for (let i = 0; i < N; i++) { const o = q[i], dp = o[6], a = Math.min(1, (0.4 + 0.55*dp)*Math.min(1, E[i]*2.5)); if (a < 0.03) continue; if (!BG_DARK) { ctx.fillStyle = colour(0, a); ctx.beginPath(); ctx.arc(o[0], o[1], 0.6 + 0.9*dp + o[3]*0.8, 0, TAU); ctx.fill(); continue; }
   const rb = (1.1 + 1.5*dp + o[3]*0.8)*(cw < 760 ? 0.7 : 1), ga = Math.min(1, a*(0.45 + 0.8*BL[i])*soft), tc = BL[i] > 0.5 ? 2 : 1;
   ctx.fillStyle = tone(tc, ga*0.3); ctx.beginPath(); ctx.arc(o[0], o[1], rb, 0, TAU); ctx.fill();
   ctx.fillStyle = tone(tc, ga); ctx.beginPath(); ctx.arc(o[0] - rb*0.35, o[1] - rb*0.35, rb*0.35, 0, TAU); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over';
 };
 d.stats = { points: N, edges: edges.length/2, tris: tris.length/3 };
 return d;
}
const holo = (() => {
const W = 1050, H = 930, N = 15000, TAU = 6.2832;
const COL = [[150,222,232],[238,252,255],[255,138,72],[255,206,160],[72,168,186]];
function rng(s) { return () => (s = (s*16807) % 2147483647) / 2147483647; }
const V = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
const len3 = (a, b) => Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
// ---------- 3D building blocks: every one scatters fine grains over a real surface ----------
function kit(seed) {
  const rnd = rng(seed), L = [], jit = (j) => (rnd()-0.5)*j;
  const add = (p, a, c, extra) => { const o = { x: p[0], y: p[1], z: p[2], a, c: c || 0, s: 1 }; if (extra) Object.assign(o, extra); L.push(o); return o; };
  const K = { L, rnd, add };
  K.edge = (pts, a, c, per, extra) => { for (let i = 1; i < pts.length; i++) { const l = len3(pts[i-1], pts[i]), n = Math.max(2, Math.round(l*(per || 90))); for (let k = 0; k < n; k++) { const p = V(pts[i-1], pts[i], (k + rnd()*0.35)/n); add([p[0]+jit(0.004), p[1]+jit(0.004), p[2]+jit(0.004)], a*(0.8+rnd()*0.2), c, extra); } } };
  K.tube = (p0, p1, r, n, a, c) => { const d = [p1[0]-p0[0], p1[1]-p0[1], p1[2]-p0[2]], l = Math.hypot(...d), u = d.map((v) => v/l); let s = Math.abs(u[1]) > 0.9 ? [1,0,0] : [0,1,0]; let e1 = [u[1]*s[2]-u[2]*s[1], u[2]*s[0]-u[0]*s[2], u[0]*s[1]-u[1]*s[0]]; const m = Math.hypot(...e1); e1 = e1.map((v) => v/m); const e2 = [u[1]*e1[2]-u[2]*e1[1], u[2]*e1[0]-u[0]*e1[2], u[0]*e1[1]-u[1]*e1[0]];
    for (let i = 0; i < n; i++) { const t = rnd(), g = rnd()*TAU, nv = [0,1,2].map((k) => e1[k]*Math.cos(g) + e2[k]*Math.sin(g)), p = V(p0, p1, t); add([p[0]+nv[0]*r, p[1]+nv[1]*r, p[2]+nv[2]*r], a, c, { n: nv }); } };
  // surface of revolution from a [radius, height] profile
  K.lathe = (cx, cz, prof, n, a, c, rings, extra) => { const seg = []; let tot = 0; for (let i = 1; i < prof.length; i++) { const A = prof[i-1], B = prof[i], area = (A[0]+B[0]+0.02)*Math.hypot(B[0]-A[0], B[1]-A[1]); seg.push([A, B, area]); tot += area; }
    const put = (A, B, t, g, al) => { const r = A[0]+(B[0]-A[0])*t, y = A[1]+(B[1]-A[1])*t, dr = B[0]-A[0], dy = B[1]-A[1], m = Math.hypot(dr, dy) || 1, nr = dy/m, ny = -dr/m; add([cx+Math.cos(g)*r, y, cz+Math.sin(g)*r], al, c, Object.assign({ n: [Math.cos(g)*nr, ny, Math.sin(g)*nr] }, extra)); };
    seg.forEach(([A, B, area]) => { const q = Math.round(n*area/tot); for (let i = 0; i < q; i++) put(A, B, rnd(), rnd()*TAU, a); });
    (rings || []).forEach((i) => { const A = prof[i], B = prof[Math.min(prof.length-1, i+1)], q = Math.round(A[0]*420)+20; for (let k = 0; k < q; k++) put(A, B, 0, k/q*TAU, Math.min(1, a*1.7)); }); };
  K.ring = (c0, r, n, a, c, extra) => { for (let i = 0; i < n; i++) { const g = i/n*TAU; add([c0[0]+Math.cos(g)*r+jit(0.006), c0[1]+jit(0.003), c0[2]+Math.sin(g)*r+jit(0.006)], a, c, extra); } };
  // a quad face (origin + two sides) filled with grains, optionally outlined
  K.face = (o, u, v, n, a, c, edge, extra) => { let nv = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const m = Math.hypot(...nv) || 1; nv = nv.map((q) => q/m); const P = (s, t) => [o[0]+u[0]*s+v[0]*t, o[1]+u[1]*s+v[1]*t, o[2]+u[2]*s+v[2]*t]; for (let i = 0; i < n; i++) add(P(rnd(), rnd()), a, c, Object.assign({ n: nv }, extra)); if (edge) K.edge([P(0,0),P(1,0),P(1,1),P(0,1),P(0,0)], edge, c, 95, extra); };
  K.box = (x, y, z, w, h, d, n, a, edge, c) => { const x0 = x-w/2, x1 = x+w/2, y0 = y-h/2, y1 = y+h/2, z0 = z-d/2, z1 = z+d/2, q = Math.round(n/5);
    K.face([x0,y0,z1],[w,0,0],[0,h,0],q,a,c,edge); K.face([x1,y0,z0],[-w,0,0],[0,h,0],q,a,c,edge); K.face([x0,y1,z1],[w,0,0],[0,0,-d],q,a,c,edge); K.face([x0,y0,z0],[0,0,d],[0,h,0],q,a,c,edge); K.face([x1,y0,z1],[0,0,-d],[0,h,0],q,a,c,edge); };
  K.curve = (p, k) => { const o = []; for (let i = 0; i <= (k || 40); i++) { const t = i/(k || 40), u = 1-t; o.push([0,1,2].map((j) => u*u*u*p[0][j]+3*u*u*t*p[1][j]+3*u*t*t*p[2][j]+t*t*t*p[3][j])); } return o; };
  // holographic projector disc under a scene
  K.floor = (y, r) => { [1, 1.32, 1.62].forEach((m, i) => K.ring([0,y,0], r*m, Math.round(r*m*(i === 1 ? 110 : 190)), i === 1 ? 0.22 : 0.34, 4)); for (let i = 0; i < 72; i++) { const g = i/72*TAU, l = i%6 ? 0.04 : 0.13; K.edge([[Math.cos(g)*r*1.62, y, Math.sin(g)*r*1.62],[Math.cos(g)*(r*1.62+l), y, Math.sin(g)*(r*1.62+l)]], 0.4, 4, 90); } };
  return K;
}
function finish(K, view, labels, runs, live) {
  let L = K.L; const rnd = K.rnd, extra = live || [], M = N - extra.length;
  if (L.length > M) { const o = []; for (let i = 0; i < M; i++) o.push(L[Math.floor(i*L.length/M)]); L = o; }
  while (L.length < M) L.push({ dust: true, x: rnd()*W, y: rnd()*H, a: 0.06+rnd()*0.2, c: rnd() > 0.85 ? 3 : 0, s: 1, tw: rnd()*TAU });
  return { pts: L.concat(extra), view, labels: labels || [], runs: runs || {}, live: !!live };
}
// ---------- 1. still-life studio ----------
function studio() {
  const K = kit(7), { edge, tube, lathe, box, face, ring, curve, add, rnd } = K;
  ring([0,1.012,0], 0.36, 90, 0.35, 3); ring([0,1.012,0], 0.46, 110, 0.18, 3);
  // seamless sweep and shooting table
  const sweep = (t) => t < 0.5 ? [1.0, 0.55 - t*2*0.85] : (() => { const u = (t-0.5)*2, g = Math.min(1, u/0.42); return u < 0.42 ? [1.0 + 0.34*(1-Math.cos(g*1.5708)), -0.3 - 0.34*Math.sin(g*1.5708)] : [1.34 + (u-0.42)*1.9, -0.64 - (u-0.42)*0.05]; })();
  for (let i = 0; i <= 26; i++) { const s = sweep(i/26); edge([[-1.12,s[0],s[1]],[1.12,s[0],s[1]]], i === 0 || i === 26 ? 0.85 : 0.13, 0, i === 0 || i === 26 ? 100 : 34); }
  [-1.12,1.12].forEach((x) => edge(Array.from({ length: 31 }, (_, i) => { const s = sweep(i/30); return [x, s[0], s[1]]; }), 0.7, 0, 90));
  for (let i = 0; i < 700; i++) { const s = sweep(rnd()); add([(rnd()-0.5)*2.24, s[0], s[1]], 0.16, 0); }
  const top = sweep(1); tube([-1.24,top[0],top[1]],[1.24,top[0],top[1]], 0.022, 260, 0.6);
  [[-1.04,0.46],[1.04,0.46],[-1.04,-0.5],[1.04,-0.5]].forEach(([x,z]) => { tube([x,0.12,z],[x,0.98,z], 0.028, 150, 0.6); lathe(x, z, [[0.02,0.02],[0.065,0.05],[0.065,0.09],[0.02,0.12]], 70, 0.6, 0, [1,2]); });
  [[[-1.04,0.34,-0.5],[1.04,0.34,-0.5]],[[-1.04,0.34,0.46],[-1.04,0.34,-0.5]],[[1.04,0.34,0.46],[1.04,0.34,-0.5]]].forEach((p) => tube(p[0], p[1], 0.016, 110, 0.5));
  // softbox, flash head, boom and C-stand
  const dome = [[0.66,2.16],[0.64,2.23],[0.55,2.37],[0.41,2.49],[0.26,2.57],[0.15,2.61]];
  lathe(0, 0, dome, 1150, 0.4, 0, [0,5]);
  for (let k = 0; k < 8; k++) { const g = k/8*TAU + 0.2; edge(dome.map((p) => [Math.cos(g)*p[0], p[1], Math.sin(g)*p[0]]), 0.75, 0, 95); }
  for (let i = 0; i < 520; i++) { const g = rnd()*TAU, r = Math.sqrt(rnd())*0.62; add([Math.cos(g)*r, 2.155, Math.sin(g)*r], 0.55 + 0.4*rnd(), 3, { tw: rnd()*TAU }); }
  ring([0,2.155,0], 0.65, 220, 1, 3);
  lathe(0, 0, [[0.15,2.61],[0.1,2.64],[0.1,2.88],[0.075,2.91],[0.001,2.91]], 230, 0.65, 0, [1,2]);
  for (let i = 0; i < 900; i++) { const t = rnd(), g = rnd()*TAU, r = Math.sqrt(rnd())*(0.62 + t*0.42); add([Math.cos(g)*r, 2.13 - t*1.1, Math.sin(g)*r], 0.26*(1-t) + 0.03, 3, { fall: 0.22, tw: rnd()*TAU }); }
  tube([-1.9,2.84,0],[-0.1,2.8,0], 0.018, 260, 0.65); tube([-1.62,0.16,0],[-1.62,2.9,0], 0.027, 330, 0.65);
  [0.9,1.7,2.84].forEach((y) => lathe(-1.62, 0, [[0.03,y-0.05],[0.055,y-0.03],[0.055,y+0.03],[0.03,y+0.05]], 70, 0.7, 0, [1,2]));
  [[-2.05,0.28],[-1.2,0.3],[-1.66,-0.48]].forEach(([x,z], i) => tube([-1.62,0.3 - i*0.05,0],[x,0.015,z], 0.017, 90, 0.6));
  box(-1.62,0.2,0.13, 0.28,0.26,0.16, 190, 0.28, 0.6);
  edge(curve([[-0.1,2.82,0],[-0.9,2.2,0.1],[-1.9,1.4,0.1],[-1.64,0.3,0.05]]), 0.3, 0, 60);
  // camera on tripod, seen from behind, looking at the product
  const cx = 1.08, cz = 1.15;
  box(cx,1.42,cz, 0.4,0.27,0.19, 700, 0.22, 0.4); box(cx,1.59,cz, 0.15,0.08,0.15, 120, 0.35, 0.8); box(cx+0.15,1.575,cz+0.02, 0.06,0.03,0.07, 40, 0.4, 0.7);
  for (let k = 0; k < 4; k++) { const z = cz-0.1-k*0.075, r = k === 3 ? 0.12 : 0.095 + (k%2)*0.012; for (let i = 0; i < 80; i++) { const g = i/80*TAU; add([cx-0.03+Math.cos(g)*r, 1.42+Math.sin(g)*r, z], 0.7, 0, { n: [Math.cos(g), Math.sin(g), 0] }); } }
  tube([cx-0.03,1.42,cz-0.1],[cx-0.03,1.42,cz-0.32], 0.095, 150, 0.35);
  // live view screen with a miniature of the shot
  const fz = cz+0.1; face([cx-0.14,1.33,fz],[0.25,0,0],[0,0.17,0], 150, 0.22, 3, 1);
  [[cx+0.14,1.46],[cx+0.165,1.38]].forEach(([x,y]) => ring([x,y,fz], 0.012, 12, 0.9, 2));
  box(cx,1.255,cz, 0.14,0.05,0.12, 90, 0.35, 0.75); tube([cx,0.84,cz],[cx,1.23,cz], 0.024, 150, 0.65);
  [[cx-0.5,cz+0.24],[cx+0.52,cz+0.2],[cx+0.03,cz-0.5]].forEach(([x,z]) => { tube([cx,1.1,cz],[x,0.03,z], 0.022, 230, 0.6); ring([x,0.02,z], 0.04, 24, 0.8, 0); tube([cx,0.84,cz], V([cx,1.1,cz],[x,0.03,z],0.52), 0.009, 40, 0.45); });
  // laptop on a rolling cart
  const lx = 1.82, lz = 0.2;
  [0.34,0.82].forEach((y) => box(lx,y,lz, 0.7,0.035,0.46, 190, 0.18, 0.6));
  [[-0.33,-0.2],[0.33,-0.2],[-0.33,0.2],[0.33,0.2]].forEach(([dx,dz]) => { tube([lx+dx,0.1,lz+dz],[lx+dx,0.82,lz+dz], 0.013, 70, 0.55); ring([lx+dx,0.06,lz+dz], 0.04, 24, 0.7, 0); });
  face([lx-0.27,0.845,lz+0.16],[0.52,0,0],[0,0,-0.32], 160, 0.2, 0, 0.8);
  for (let r = 0; r < 4; r++) edge([[lx-0.2,0.852,lz+0.08-r*0.05],[lx+0.18,0.852,lz+0.08-r*0.05]], 0.4, 0, 60);
  const sy = 0.86, sz = lz-0.17; face([lx-0.27,sy,sz],[0.52,0,0],[0,0.34,-0.07], 220, 0.18, 0, 0.9); face([lx-0.1,sy+0.07,sz-0.012],[0.18,0,0],[0,0.2,-0.04], 90, 0.4, 3, 0.9);
  [0.05,0.1,0.15,0.2,0.25].forEach((q) => edge([[lx-0.24,sy+q,sz-q*0.2+0.006],[lx-0.15,sy+q,sz-q*0.2+0.006]], 0.6, 0, 80));
  // tether cables with light running along them
  [[[cx-0.2,1.34,cz],[cx-0.55,1.0,cz+0.2],[cx-0.55,0.0,cz+0.1],[cx-0.2,0.01,cz+0.6]], [[lx-0.28,0.85,lz],[lx-0.55,0.8,lz+0.2],[lx-0.2,0.0,lz+0.5],[cx+0.75,0.01,cz+0.35]]].forEach((p, i) => { const pts = curve(p, 60); let s = 0; for (let j = 1; j < pts.length; j++) { const l = len3(pts[j-1], pts[j]); for (let k = 0; k < l*150; k++) add(V(pts[j-1], pts[j], k/(l*150)), 0.7, 2, { path: 'c'+i, s: s + l*k/(l*150) }); s += l; } });
  K.floor(0, 1.5);
  return finish(K, { yaw: -0.1, sway: 0.2, pitch: 0.17, yc: 1.38, S: 208, dy: -24, gain: 1.5 },
    [ { at: [-0.22,1.2,0], to: [-190,20], text: 'YOUR PRODUCT' }, { at: [1.3,1.5,1.15], to: [70,-80], text: 'AI CAPTURE' } ], { c0: 2.6, c1: 2.6 },
    [[PN,0],[RN,1],[SN,2],[SN,3]].reduce((o, [n, slot]) => o.concat(Array.from({ length: n }, (_, i) => ({ slot, i, s: 1 }))), []));
}
// ---------- 2. workflow: inputs, one AI core, finished outputs ----------
function flow() {
  const K = kit(13), { edge, box, face, ring, lathe, add, rnd, tube } = K, runs = {};
  // floor grid
  for (let x = -2.4; x <= 2.41; x += 0.3) for (let z = -1.5; z <= 1.51; z += 0.06) add([x, -0.02, z], 0.16*(1-Math.abs(x)/3), 4);
  for (let z = -1.5; z <= 1.51; z += 0.3) for (let x = -2.4; x <= 2.41; x += 0.06) add([x, -0.02, z], 0.16*(1-Math.abs(x)/3), 4);
  // inputs: stacks of documents
  [-0.95,0,0.95].forEach((z) => { for (let k = 0; k < 4; k++) { const y = 0.04 + k*0.085; face([-2.06,y,z+0.24],[0.46,0,0],[0,0,-0.48], k === 3 ? 170 : 60, k === 3 ? 0.28 : 0.14, 0, k === 3 ? 0.95 : 0.45); }
    for (let r = 0; r < 5; r++) edge([[-1.99,0.3,z-0.15+r*0.075],[-1.7 - (r%3)*0.05,0.3,z-0.15+r*0.075]], 0.75, 1, 80); });
  // routes with rounded corners
  const round = (v, R) => { const o = [v[0]]; for (let i = 1; i < v.length-1; i++) { const a = v[i-1], b = v[i], c = v[i+1], l1 = len3(a,b), l2 = len3(b,c), r = Math.min(R, l1/2, l2/2), p = V(b, a, r/l1), q = V(b, c, r/l2); for (let k = 0; k <= 10; k++) o.push(V(V(p,b,k/10), V(b,q,k/10), k/10)); } o.push(v[v.length-1]); return o; };
  const y = 0.05, routes = [
    [[-1.58,y,-0.95],[-1.18,y,-0.95],[-1.18,y,0],[-0.62,y,0]], [[-1.58,y,0],[-0.62,y,0]], [[-1.58,y,0.95],[-1.18,y,0.95],[-1.18,y,0],[-0.62,y,0]],
    [[0.62,y,0],[0.98,y,0],[0.98,y,-0.95],[1.5,y,-0.95]], [[0.62,y,0],[1.5,y,0]], [[0.62,y,0],[0.98,y,0],[0.98,y,0.95],[1.5,y,0.95]],
    [[0,y,-0.62],[0,y,-1.15],[-0.86,y,-1.15],[-0.86,y,0]] ];
  routes.forEach((v, i) => { const pts = round(v, 0.24), id = 'p'+i; let s = 0; for (let j = 1; j < pts.length; j++) { const l = len3(pts[j-1], pts[j]), n = Math.max(1, Math.round(l*190)); for (let k = 0; k < n; k++) { const p = V(pts[j-1], pts[j], k/n); [-0.014,0.014].forEach((o) => add([p[0]+(rnd()-0.5)*0.006, p[1]+o*0.6, p[2]+o], 0.5, 0, { path: id, s: s + l*k/n })); } s += l; } runs[id] = s; });
  // decision gates and nodes
  [[-0.86,0],[0.98,-0.5],[0.98,0.5],[-0.43,-1.15]].forEach(([x,z]) => { const t = [x,0.28,z], b = [x,0.02,z], m = [[x+0.1,0.15,z],[x,0.15,z+0.1],[x-0.1,0.15,z],[x,0.15,z-0.1]]; m.forEach((p, i) => { edge([t,p,b], 0.9, 3, 150); edge([p,m[(i+1)%4]], 0.9, 3, 150); }); });
  [[-1.18,0],[0.98,0]].forEach(([x,z]) => lathe(x, z, [[0.001,0.02],[0.06,0.05],[0.075,0.09],[0.06,0.13],[0.001,0.16]], 130, 0.8, 1));
  // the core: stacked processor plates and a glowing sphere
  [[1.2,0.06],[0.92,0.24],[0.64,0.42]].forEach(([w,h], i) => box(0,h,0, w,0.07,w, 650 - i*120, 0.2, 0.9 - i*0.05));
  for (let k = -5; k <= 5; k++) { const q = k*0.095; [[[q,0.06,0.6],[q,0.02,0.74]],[[q,0.06,-0.6],[q,0.02,-0.74]],[[0.6,0.06,q],[0.74,0.02,q]],[[-0.6,0.06,q],[-0.74,0.02,q]]].forEach((p) => edge(p, 0.6, 0, 110)); }
  [[-0.24,-0.24],[0.24,-0.24],[-0.24,0.24],[0.24,0.24]].forEach(([x,z]) => edge([[x,0.45,z],[x,0.72,z]], 0.45, 3, 80));
  for (let i = 0; i < 1100; i++) { const u = rnd()*2-1, g = rnd()*TAU, q = Math.sqrt(1-u*u), r = 0.27, n = [q*Math.cos(g), u, q*Math.sin(g)]; add([n[0]*r, 0.86+n[1]*r, n[2]*r], 0.5, i%3 ? 3 : 2, { n, spin: true }); }
  for (let i = 0; i < 300; i++) { const u = rnd()*2-1, g = rnd()*TAU, q = Math.sqrt(1-u*u), r = 0.13*Math.cbrt(rnd()); add([q*Math.cos(g)*r, 0.86+u*r, q*Math.sin(g)*r], 0.85, 1, { spin: true }); }
  [-0.09,0.04,0.17].forEach((d) => ring([0,0.86+d,0], Math.sqrt(0.1225-d*d), 120, 0.35, 3));
  // outputs: three upright panels — chart, checklist, report
  [-0.95,0,0.95].forEach((z, n) => { const x = 1.55, w = 0.66, h = 0.56, b = 0.06;
    face([x,b,z],[w,0,0],[0,h,0], 200, 0.12, 0, 0.9); edge([[x,b+h-0.1,z],[x+w,b+h-0.1,z]], 0.55, 0, 90); [0.05,0.1,0.15].forEach((q) => ring([x+q,b+h-0.05,z], 0.008, 8, 0.9, 3));
    if (n === 0) [0.13,0.2,0.17,0.28,0.35].forEach((v, i) => face([x+0.07+i*0.11,b+0.06,z+0.01],[0.065,0,0],[0,v,0], Math.round(v*260), 0.45, i === 4 ? 3 : 1, 0.8));
    if (n === 1) [0.34,0.23,0.12].forEach((v) => { edge([[x+0.08,b+v,z+0.01],[x+0.11,b+v-0.03,z+0.01],[x+0.17,b+v+0.04,z+0.01]], 1, 3, 240); edge([[x+0.23,b+v,z+0.01],[x+0.56,b+v,z+0.01]], 0.7, 1, 130); });
    if (n === 2) { const g = [[0.07,0.1],[0.17,0.18],[0.27,0.15],[0.37,0.28],[0.47,0.25],[0.58,0.39]].map((p) => [x+p[0],b+p[1],z+0.01]); edge(g, 1, 1, 220); g.forEach((p) => ring(p, 0.014, 14, 1, 3)); for (let i = 0; i < 160; i++) { const j = Math.floor(rnd()*5), p = V(g[j], g[j+1], rnd()); add([p[0], b+0.06+rnd()*(p[1]-b-0.06), p[2]], 0.18, 0); } } });
  return finish(K, { yaw: -0.14, sway: 0.2, pitch: 0.6, yc: 0.22, S: 192, dy: 0, gain: 1.3 },
    [ { at: [-1.85,0.34,-0.95], to: [14,-96], text: 'YOUR CHALLENGE' }, { at: [0,1.14,0], to: [60,-92], text: 'OBS’s TRANSFORMATION' }, { at: [1.9,0.66,-0.95], to: [-20,-70], text: 'REAL RESULTS' } ], runs);
}
// ---------- 3. black hole (same shape as before, finer sand) ----------
function hole() {
  const rnd = rng(23), L = [], add = (o) => L.push(Object.assign({ x: 0, y: 0, s: 1, a: 0.5, c: 0 }, o));
  const g2 = () => (rnd() + rnd() + rnd() - 1.5)/1.5;
  for (let i = 0; i < 5600; i++) { const core = i < 3900, q = core ? 1 + g2()*0.13 : 1.03 + Math.pow(rnd(), 2)*0.6; add({ c: rnd() > 0.6 ? 3 : 2, s: rnd() > 0.965 ? 2 : 1, ring: { q, at: rnd()*TAU, v: (0.0032 + rnd()*0.0022)/q } }); }
  for (let i = 0; i < 1500; i++) { const side = i%2 ? 1 : -1, t = rnd(); add({ c: rnd() > 0.5 ? 2 : 3, a: 0.7*(1-t), tail: { side, t, j: g2()*(7+t*52), v: 0.001+rnd()*0.0011 } }); }
  for (let i = 0; i < 7000; i++) { const lane = ((i%32)/31)*2 - 1; add({ stream: { lane: lane + g2()*0.05, u: rnd(), v: 0.0008 + rnd()*0.0007, big: rnd() > 0.94 } }); }
  while (L.length < N) add({ dust: true, x: rnd()*W, y: rnd()*H, a: 0.08+rnd()*0.35, c: 0, tw: rnd()*TAU });
  return { pts: L, view: null, labels: [], runs: {} };
}
function camera(v, t, tilt) { const yaw = v.yaw + Math.sin(t*0.0045)*v.sway + (tilt ? tilt[0]*0.3 : 0), pitch = v.pitch + (tilt ? tilt[1]*0.12 : 0); return { cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), v }; }
function project(C, x, y, z) { const xr = x*C.cy + z*C.sy, zr = -x*C.sy + z*C.cy, Y = y - C.v.yc, yy = Y*C.cp - zr*C.sp, zz = Y*C.sp + zr*C.cp, k = 7.5/(7.5 - zz); return [W/2 + xr*C.v.S*k, H/2 - yy*C.v.S*k + C.v.dy, k, zz]; }
// returns [screen x, screen y, size, alpha, colour]
function place(p, t, C, runs) {
  if (p.dust) return [p.x + Math.sin(t*0.006 + p.tw)*14, p.y + Math.cos(t*0.004 + p.tw*2)*10, 1, p.a*(0.55 + 0.45*Math.sin(t*0.025 + p.tw*3)), p.c];
  if (p.ring) { const g = p.ring, a = g.at + t*g.v, ex = Math.cos(a)*74*g.q, ey = Math.sin(a)*104*g.q, c = Math.cos(0.42), s = Math.sin(0.42), side = 0.5 - 0.5*Math.cos(a - 0.35), near = g.q < 1.14 && g.q > 0.88;
    return [(208 + ex*c - ey*s)*1.5, (300 + ex*s + ey*c)*1.5, p.s + (side > 0.86 && near && g.at*7 % 1 > 0.7 ? 1 : 0), Math.max(0.07, (near ? 0.2 : 0.07) + side*side*(near ? 0.8 : 0.4)), side > 0.93 && g.at*13 % 1 > 0.8 ? 1 : p.c]; }
  if (p.tail) { const g = p.tail, u = (g.t + t*g.v) % 1, x = g.side < 0 ? 150 - u*145 : 235 + u*135, y = g.side < 0 ? 366 + u*u*20 + u*95 : 215 - u*165 - u*u*20; return [(x + g.j*0.6)*1.5, (y + g.j)*1.5, p.s, 0.65*(1-u), p.c]; }
  if (p.stream) { const g = p.stream, u = ((g.u - t*g.v) % 1 + 1) % 1, k = Math.pow(u, 1.75);
    return [(268 + u*438)*1.5, (306 + g.lane*(10 + 330*k) - Math.sin(u*Math.PI)*22 + Math.sin(u*9 + g.lane*5)*3*u)*1.5, g.big ? (u > 0.6 ? 3 : 2) : u > 0.72 ? 2 : 1, Math.min(1, u*6)*(u > 0.9 ? (1-u)*10 : 1)*(0.3 + 0.55*Math.abs(Math.sin(u*40 + g.lane*23))), u < 0.14 ? 2 : u < 0.3 ? 3 : g.big ? 1 : 0]; }
  let src = p;
  if (p.slot !== undefined) { src = grain(C.mix, p.slot, p.i, t);
    if (p.slot > 1) { const cam = p.slot === 2, k = cam ? 0.17 : 0.23, dy = (src.y - 1.02)*k;
      src = cam ? { x: 1.065 + src.x*k, y: 1.35 + dy, z: 1.257 + 0.004, a: 0.95, c: 1 } : { x: 1.81 + src.x*k, y: 0.93 + dy, z: 0.2 - 0.17 - (0.07 + dy)*0.2 + 0.01, a: 0.9, c: 1 }; } }
  let x = src.x, y = src.y, z = src.z, a = src.a, c = src.c, s = 1, n = src.n;
  if (p.fall) y -= ((t*0.0014 + p.tw) % p.fall);
  if (p.spin) { const q = t*0.012, cs = Math.cos(q), sn = Math.sin(q); const ox = x; x = ox*cs - z*sn; z = ox*sn + z*cs; if (n) n = [n[0]*cs - n[2]*sn, n[1], n[0]*sn + n[2]*cs]; }
  const q = project(C, x, y, z);
  if (n) { const nz0 = -n[0]*C.sy + n[2]*C.cy, nz = n[1]*C.sp + nz0*C.cp, rim = 1 - Math.abs(nz); a = a*(0.3 + 1.35*rim*rim + Math.max(0, n[1]*0.75 - n[0]*0.25)*0.55)*(nz < 0 ? 0.45 : 1); }
  a *= Math.max(0.45, Math.min(1.25, 1 + q[3]*0.2))*C.v.gain;
  if (p.tw !== undefined && !p.fall) a *= 0.8 + 0.2*Math.sin(t*0.03 + p.tw);
  if (q[2] > 1.16) s = 2;
  if (p.path) { const run = runs[p.path], gap = run + 1.1, back = (t*0.011 + p.path.charCodeAt(1)*0.53) % gap - p.s; if (back >= 0 && back < 0.5) { const lit = 1 - back/0.5; a = a*0.8 + lit; if (lit > 0.55) { s = 2; c = p.c === 2 ? 3 : 3; } if (lit > 0.9) { c = 1; s = 3; } } }
  return [q[0], q[1], s, Math.min(1, a), c];
}
// ---------- the product on the table changes as it spins, with a fresh set of props each time ----------
const PN = 3600, RN = 2400, SN = 230, CYCLE = 330, MORPH = 120;
function bag(seed, n, build) { const K = kit(seed); build(K); let L = K.L; const o = []; for (let i = 0; i < n; i++) o.push(L[Math.floor(i*L.length/n) % L.length]); return o; }
function torus(K, c, R, r, n, a, col, axis, from, to) {
  for (let i = 0; i < n; i++) { const u = (from || 0) + K.rnd()*((to === undefined ? TAU : to) - (from || 0)), v = K.rnd()*TAU, cu = Math.cos(u), su = Math.sin(u), q = R + r*Math.cos(v), w = r*Math.sin(v), nr = Math.cos(v), nw = Math.sin(v);
    if (axis === 'y') K.add([c[0]+cu*q, c[1]+w, c[2]+su*q], a, col, { n: [cu*nr, nw, su*nr] });
    else if (axis === 'x') K.add([c[0]+w, c[1]+su*q, c[2]+cu*q], a, col, { n: [nw, su*nr, cu*nr] });
    else K.add([c[0]+cu*q, c[1]+su*q, c[2]+w], a, col, { n: [cu*nr, su*nr, nw] }); }
}
function ball(K, c, r, n, a, col, rough) { for (let i = 0; i < n; i++) { const u = K.rnd()*2-1, g = K.rnd()*TAU, q = Math.sqrt(1-u*u), v = [q*Math.cos(g), u, q*Math.sin(g)], k = r*(1 + (rough ? Math.sin(v[0]*7)*Math.sin(v[1]*6)*Math.sin(v[2]*8)*rough : 0)); K.add([c[0]+v[0]*k, c[1]+v[1]*k, c[2]+v[2]*k], a, col, { n: v }); } }
const PRODUCTS = [
  // perfume bottle
  (K) => { K.box(0,1.25,0, 0.44,0.44,0.22, 2300, 0.5, 1, 1); K.box(0,1.23,0.114, 0.22,0.16,0.004, 300, 0.7, 1, 3); K.lathe(0,0,[[0.07,1.47],[0.07,1.55]], 300, 0.8, 1, [0,1]); K.box(0,1.64,0, 0.2,0.17,0.15, 800, 0.6, 1, 3); },
  // sneaker, built from cross sections along its length
  (K) => { const prof = [[-0.44,0.1,0.06],[-0.4,0.3,0.12],[-0.3,0.36,0.14],[-0.18,0.28,0.145],[-0.06,0.33,0.15],[0.08,0.26,0.16],[0.22,0.18,0.165],[0.34,0.15,0.15],[0.43,0.11,0.1],[0.46,0.04,0.03]];
    const at = (x) => { let i = 1; while (i < prof.length-1 && prof[i][0] < x) i++; const a = prof[i-1], b = prof[i], t = Math.max(0, Math.min(1, (x-a[0])/(b[0]-a[0]))); return [a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; };
    for (let i = 0; i < 2300; i++) { const x = -0.44 + K.rnd()*0.9, [h, w] = at(x), g = K.rnd()*Math.PI; K.add([x, 1.13 + Math.sin(g)*h, Math.cos(g)*w], 0.5, 1, { n: [0, Math.sin(g), Math.cos(g)] }); }
    for (let i = 0; i < 900; i++) { const x = -0.45 + K.rnd()*0.92, w = at(x)[1]*1.08, g = K.rnd()*TAU; K.add([x, 1.075 + Math.sin(g)*0.05, Math.cos(g)*w], 0.75, 3, { n: [0, Math.sin(g), Math.cos(g)] }); }
    [1.03,1.12].forEach((y) => [1,-1].forEach((s) => K.edge(prof.map((p) => [p[0], y, s*p[2]*1.08]), 1, 1, 200))); K.edge(prof.map((p) => [p[0], 1.13+p[1], 0]), 1, 1, 220);
    for (let k = 0; k < 5; k++) { const x = -0.04 + k*0.065, [h] = at(x), [h2] = at(x+0.06); K.edge([[x,1.135+h,-0.06],[x+0.06,1.135+h2,0.06]], 1, 3, 260); K.edge([[x,1.135+h,0.06],[x+0.06,1.135+h2,-0.06]], 1, 3, 260); } },
  // handbag
  (K) => { const y0 = 1.03, y1 = 1.43, b = 0.34, t = 0.26, d = 0.12;
    [1,-1].forEach((s) => { for (let i = 0; i < 1100; i++) { const v = K.rnd(), w = b + (t-b)*v; K.add([(K.rnd()*2-1)*w, y0+(y1-y0)*v, s*d*(1-v*0.35)], 0.42, 1, { n: [0,0.2,s] }); }
      K.edge([[-b,y0,s*d],[b,y0,s*d],[t,y1,s*d*0.65],[-t,y1,s*d*0.65],[-b,y0,s*d]], 1, 1, 220); K.edge(K.curve([[-t,y1,s*d*0.7],[-0.14,1.2,s*(d+0.03)],[0.14,1.2,s*(d+0.03)],[t,y1,s*d*0.7]]), 1, 3, 240);
      const h = K.curve([[-0.15,y1,s*0.07],[-0.17,1.76,s*0.07],[0.17,1.76,s*0.07],[0.15,y1,s*0.07]], 30); for (let i = 1; i < h.length; i++) K.tube(h[i-1], h[i], 0.016, 16, 0.75, 3); });
    torus(K, [0,1.28,d+0.03], 0.035, 0.01, 200, 1, 3); [1,-1].forEach((s) => K.edge([[s*b,y0,d],[s*b,y0,-d]], 0.9, 1, 200)); },
  // wristwatch
  (K) => { const c = [0,1.37,0]; torus(K, c, 0.22, 0.035, 1200, 0.65, 1); torus(K, [0,1.37,0.02], 0.18, 0.006, 250, 0.8, 3);
    for (let i = 0; i < 12; i++) { const g = i/12*TAU; K.edge([[Math.cos(g)*0.135,1.37+Math.sin(g)*0.135,0.035],[Math.cos(g)*0.168,1.37+Math.sin(g)*0.168,0.035]], 1, 1, 320); }
    K.edge([[0,1.37,0.045],[0.08,1.43,0.045]], 1, 3, 400); K.edge([[0,1.37,0.045],[-0.03,1.51,0.045]], 1, 1, 400); K.lathe(0,0,[[0.001,0],[0.001,0]], 1, 0, 0);
    K.tube([0.25,1.37,0],[0.3,1.37,0], 0.035, 160, 0.8, 3);
    [1,-1].forEach((s) => { const p = K.curve([[0,c[1]+s*0.25,0],[0,c[1]+s*0.42,0],[0,c[1]+s*0.4,-0.16],[0,c[1]+s*0.12,-0.2]], 40); for (let i = 0; i < 750; i++) { const j = Math.floor(K.rnd()*40), q = V(p[j], p[j+1], K.rnd()); K.add([(K.rnd()-0.5)*0.2, q[1], q[2]], 0.45, 0, { n: [0,0,1] }); } [-0.1,0.1].forEach((x) => K.edge(p.map((q) => [x,q[1],q[2]]), 0.9, 1, 230)); }); },
  // jewellery ring with a cut stone
  (K) => { torus(K, [0,1.3,0], 0.24, 0.036, 2200, 0.62, 3);
    const top = 1.74, mid = 1.66, tip = 1.54, ringAt = (r, y, off) => Array.from({ length: 9 }, (_, i) => [Math.cos(i/8*TAU + off)*r, y, Math.sin(i/8*TAU + off)*r]);
    const T = ringAt(0.08, top, 0.39), M = ringAt(0.15, mid, 0); K.edge(T, 1, 1, 320); K.edge(M, 1, 1, 320);
    for (let i = 0; i < 8; i++) { K.edge([T[i], M[i], [0,tip,0]], 1, 1, 300); K.edge([T[i], M[i+1]], 1, 1, 300); for (let k = 0; k < 90; k++) { let s = K.rnd(), t = K.rnd(); if (s+t > 1) { s = 1-s; t = 1-t; } const A = M[i], B = M[i+1], C = k%2 ? [0,tip,0] : T[i]; K.add([0,1,2].map((j) => A[j]+(B[j]-A[j])*s+(C[j]-A[j])*t), 0.3+K.rnd()*0.6, 1); } }
    [0.8,2.35,3.9,5.5].forEach((g) => K.edge([[Math.cos(g)*0.04,1.52,Math.sin(g)*0.04],[Math.cos(g)*0.13,1.67,Math.sin(g)*0.13]], 1, 3, 300)); },
  // headphones
  (K) => { torus(K, [0,1.36,0], 0.31, 0.028, 1300, 0.65, 1, 'z', 0, Math.PI); torus(K, [0,1.36,0], 0.27, 0.008, 250, 0.8, 3, 'z', 0.5, Math.PI-0.5);
    [1,-1].forEach((s) => { K.tube([s*0.31,1.36,0],[s*0.31,1.27,0], 0.022, 140, 0.7, 1); torus(K, [s*0.28,1.22,0], 0.12, 0.05, 750, 0.55, 1, 'x'); torus(K, [s*0.22,1.22,0], 0.1, 0.035, 300, 0.7, 3, 'x'); for (let i = 0; i < 260; i++) { const r = Math.sqrt(K.rnd())*0.12, g = K.rnd()*TAU; K.add([s*0.335, 1.22+Math.sin(g)*r, Math.cos(g)*r], 0.5, 0, { n: [s,0,0] }); } torus(K, [s*0.34,1.22,0], 0.06, 0.005, 120, 1, 3, 'x'); }); },
  // drink or skincare bottle
  (K) => { K.lathe(0,0,[[0.001,1.02],[0.15,1.02],[0.17,1.06],[0.17,1.45],[0.15,1.51],[0.07,1.58],[0.065,1.66]], 2800, 0.55, 1, [1,3,4,6]); K.lathe(0,0,[[0.085,1.66],[0.085,1.76],[0.001,1.76]], 500, 0.75, 3, [0,1]); [1.16,1.36].forEach((y) => K.ring([0,y,0], 0.173, 200, 1, 3)); for (let i = 0; i < 400; i++) { const g = K.rnd()*TAU; K.add([Math.cos(g)*0.172, 1.16+K.rnd()*0.2, Math.sin(g)*0.172], 0.4, 3, { n: [Math.cos(g),0,Math.sin(g)] }); } }
];
const PROPS = [
  // gallery arch, spheres and steps
  (K) => { for (let k = 0; k < 3; k++) { const z = -0.5 - k*0.03, r = 0.5 + k*0.045; torus(K, [0,1.55,z], r, 0.006, 260, 0.55, k ? 4 : 0, 'z', 0, Math.PI); [1,-1].forEach((s) => K.edge([[s*r,1.0,z],[s*r,1.55,z]], 0.55, k ? 4 : 0, 120)); } ball(K, [-0.7,1.17,-0.15], 0.17, 520, 0.35, 0); ball(K, [-0.52,1.07,0.2], 0.07, 160, 0.5, 3); K.box(0.72,1.09,-0.3, 0.34,0.18,0.3, 330, 0.18, 0.6, 0); K.box(0.8,1.27,-0.34, 0.2,0.18,0.22, 220, 0.18, 0.6, 4); },
  // floating rocks
  (K) => { [[-0.72,1.62,-0.2,0.17],[0.62,1.78,-0.35,0.12],[0.82,1.22,-0.15,0.15],[-0.55,1.1,0.15,0.08],[-0.25,1.92,-0.45,0.07],[0.35,2.0,-0.2,0.045],[-0.9,2.02,-0.1,0.05]].forEach(([x,y,z,r], i) => ball(K, [x,y,z], r, Math.round(r*3000), 0.42, i%3 ? 0 : 3, 0.45)); },
  // palm leaves
  (K) => { [[-0.55,-0.4,-0.45,1.75],[-0.62,-0.35,-0.95,1.35],[0.6,-0.45,0.42,1.85],[0.7,-0.3,1.02,1.4]].forEach(([x,z,tx,ty]) => { const p = K.curve([[x,1.0,z],[x,1.45,z],[(x+tx)/2,ty+0.25,z],[tx,ty,z+0.1]], 26); K.edge(p, 0.8, 4, 150); for (let i = 3; i < 26; i++) { const l = 0.26*Math.sin(i/27*Math.PI), dx = p[i][0]-p[i-1][0], dy = p[i][1]-p[i-1][1], m = Math.hypot(dx,dy) || 1; [1,-1].forEach((s) => K.edge([p[i], [p[i][0] + (dx/m*0.5 - s*dy/m)*l, p[i][1] + (dy/m*0.5 + s*dx/m)*l, p[i][2]+0.03*s]], 0.5, i%5 ? 0 : 4, 95)); } }); ball(K, [-0.6,1.07,0.15], 0.07, 160, 0.4, 3, 0.2); },
  // crescent moon, clouds and bubbles
  (K) => { for (let i = 0; i < 900; i++) { const g = 0.9 + K.rnd()*4.5, t = K.rnd(), k = Math.sin((g-0.9)/4.5*Math.PI), r = 0.46 - t*0.17*k; K.add([-0.28+Math.cos(g)*r, 1.68+Math.sin(g)*r, -0.55], 0.25+0.5*(1-t), 3); }
    [[0.62,1.12,-0.25,0.16],[0.82,1.1,-0.2,0.11],[0.45,1.07,-0.3,0.09],[-0.74,1.08,0,0.11],[-0.58,1.06,0.05,0.08]].forEach(([x,y,z,r]) => ball(K, [x,y,z], r, Math.round(r*1700), 0.22, 0, 0.12)); [[0.6,1.65,-0.2,0.08],[0.82,1.95,-0.3,0.045],[0.4,1.9,0,0.03],[-0.82,1.4,0.1,0.05]].forEach(([x,y,z,r]) => { ball(K, [x,y,z], r, Math.round(r*1500), 0.3, 1); torus(K, [x,y,z], r, 0.002, 60, 0.7, 1); }); },
  // liquid ripples and a ribbon spiralling round the product
  (K) => { [0.38,0.52,0.68,0.86].forEach((r, i) => { for (let k = 0; k < 260; k++) { const g = k/260*TAU; K.add([Math.cos(g)*r, 1.02+0.025*Math.sin(g*6+i), Math.sin(g)*r*0.7], 0.6-i*0.1, i%2 ? 4 : 0); } });
    for (let i = 0; i < 1300; i++) { const t = K.rnd(), g = t*TAU*2.1, r = 0.55 + 0.12*Math.sin(t*9), w = (K.rnd()-0.5)*0.11*Math.sin(t*Math.PI); K.add([Math.cos(g)*r, 1.05+t*1.0+w, Math.sin(g)*r*0.55-0.1], 0.5, t > 0.5 ? 3 : 0); } },
  // blocks, columns and rings
  (K) => { [[-0.72,0.62,-0.35],[-0.5,0.34,-0.45],[0.68,0.46,-0.4]].forEach(([x,h,z]) => { K.lathe(x,z,[[0.1,1.0],[0.1,1.0+h],[0.001,1.0+h]], 420, 0.28, 0, [0,1]); for (let k = 0; k < 10; k++) { const g = k/10*TAU; K.edge([[x+Math.cos(g)*0.1,1.0,z+Math.sin(g)*0.1],[x+Math.cos(g)*0.1,1.0+h,z+Math.sin(g)*0.1]], 0.4, 4, 80); } }); ball(K, [-0.72,1.73,-0.35], 0.1, 260, 0.45, 3); torus(K, [0.7,1.78,-0.3], 0.18, 0.018, 380, 0.5, 0); torus(K, [0.7,1.78,-0.3], 0.27, 0.004, 180, 0.6, 3, 'x'); K.box(0.7,1.55,-0.4, 0.12,0.12,0.12, 160, 0.2, 0.7, 0); }
];
let PB = null, RB = null;
function stock() { if (!PB) { PB = PRODUCTS.map((f, i) => bag(101+i, PN, f).map((p) => Object.assign(p, { x: p.x*1.16, y: 1.02 + (p.y - 1.02)*1.16, z: p.z*1.16 }))); RB = PROPS.map((f, i) => bag(201+i, RN, f).map((p) => Object.assign(p, { a: Math.min(1, p.a*1.3) }))); } }
// which product and prop set are on stage, and how far into the change we are
function mixAt(age) { stock(); const k = Math.floor(age/CYCLE), ph = age - k*CYCLE, u = Math.max(0, (ph - (CYCLE-MORPH))/MORPH), set = (q) => (q*5)%PROPS.length, flip = (q) => Math.floor(q/2)%2 ? -1 : 1;
  return { u, a: PB[k%PB.length], b: PB[(k+1)%PB.length], ra: RB[set(k)], rb: RB[set(k+1)], fa: flip(k), fb: flip(k+1) }; }
function grain(m, slot, i, t) {
  if (slot > 1) i = (i*15) % PN;
  const prop = slot === 1, A = (prop ? m.ra : m.a)[i], B = (prop ? m.rb : m.b)[i];
  const d = (i*0.618034 % 1)*0.35, v = Math.max(0, Math.min(1, (m.u - d)/0.65)), e = v*v*(3-2*v), sw = Math.sin(Math.PI*v), cur = e < 0.5 ? A : B;
  const ax = A.x*(prop ? m.fa : 1), bx = B.x*(prop ? m.fb : 1);
  let x = ax + (bx-ax)*e, y = A.y + (B.y-A.y)*e, z = A.z + (B.z-A.z)*e, n = cur.n;
  if (n && prop && (e < 0.5 ? m.fa : m.fb) < 0) n = [-n[0], n[1], n[2]];
  if (slot < 2) { x += Math.sin(i*12.9)*0.3*sw; y += (Math.cos(i*7.7)*0.18 + 0.08)*sw; z += Math.sin(i*3.3)*0.3*sw; }
  if (slot !== 1) { const q = t*0.016, c = Math.cos(q), s = Math.sin(q), ox = x; x = ox*c - z*s; z = ox*s + z*c; if (n) n = [n[0]*c - n[2]*s, n[1], n[0]*s + n[2]*c]; }
  else y += Math.sin(t*0.02 + x*5)*0.015*(y > 1.2 ? 1 : 0);
  return { x, y, z, n, a: cur.a, c: cur.c };
}
// grains are written straight into the pixel buffer, then a soft bloom is laid over them
function plot(d, x, y, s, a, c) {
  x |= 0; y |= 0; if (x < 1 || y < 1 || x >= W-3 || y >= H-3) return; const col = COL[c];
  const put = (i, al) => { if (al > d[i+3]*0.6) { d[i] = col[0]; d[i+1] = col[1]; d[i+2] = col[2]; } d[i+3] += al; };
  const i = (y*W + x)*4, v = a*255;
  put(i, v); if (s >= 2) { put(i+4, v); put(i+W*4, v); put(i+W*4+4, v*0.85); } else { put(i+4, v*0.28); put(i+W*4, v*0.28); }
  if (s >= 3) { put(i-4, v*0.5); put(i+8, v*0.5); put(i-W*4, v*0.5); put(i+W*8, v*0.5); }
}
function makeMorph(cv) {
  cv.width = W; cv.height = H;
  const rnd = rng(41), scenes = [studio(), flow(), hole()];
  scenes.forEach((s) => { const C = s.view && camera(s.view, 0); if (s.live) C.mix = mixAt(0); s.pts.forEach((p) => { const q = place(p, 0, C, s.runs); p.key = Math.atan2(q[1]-H/2, q[0]-W/2) + rnd()*0.7; }); s.pts.sort((a, b) => a.key - b.key); });
  const grains = Array.from({ length: N }, (_, i) => ({ x: rnd()*W, y: rnd()*H, ox: rnd()*W, oy: rnd()*H, ph: rnd()*TAU, k: 0.03 + rnd()*0.075, a: 0, s: 1, c: rnd() > 0.88 ? 3 : 0 }));
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), small = document.createElement('canvas'); small.width = 210; small.height = 186; const sx = small.getContext('2d');
  const d = { cv, mouse: null, active: -1, grains, form: 0, age: 0, tilt: [0,0] };
  d.draw = (t, still) => {
    const px = img.data; px.fill(0); d.age++;
    const n = d.active, scene = n >= 0 ? scenes[n] : null, m = d.mouse;
    d.tilt[0] += ((m ? m[0]/W - 0.5 : 0) - d.tilt[0])*0.05; d.tilt[1] += ((m ? m[1]/H - 0.5 : 0) - d.tilt[1])*0.05;
    const C = scene && scene.view ? camera(scene.view, still ? 0 : t, d.tilt) : null;
    if (scene && scene.live) C.mix = mixAt(still ? 0 : d.age);
    d.form = still ? (scene ? 1 : 0) : d.form + ((scene ? 1 : 0) - d.form)*0.03;
    const scan = (t*2.2) % (H + 420) - 210;
    for (let i = 0; i < N; i++) {
      const g = grains[i]; let tx, ty, ts, ta, tc;
      if (scene) { const v = place(scene.pts[i], t, C, scene.runs); tx = v[0]; ty = v[1]; ts = v[2]; ta = v[3]; tc = v[4]; }
      else { tx = g.ox + Math.sin(t*0.0035 + g.ph)*60 + Math.sin(t*0.011 + g.ph*3)*8; ty = g.oy + Math.cos(t*0.0028 + g.ph*2)*55; ts = 1; ta = i % 4 ? 0.1 : 0.42; tc = i % 11 ? 0 : 3; }
      // glide into place, then lock on so rotation and flow stay crisp; wrapped particles jump
      const ex = tx - g.x, ey = ty - g.y, far = Math.abs(ex) + Math.abs(ey);
      if (still || (g.lock && scene)) { g.x = tx; g.y = ty; } else { g.x += ex*g.k; g.y += ey*g.k; if (scene && (far < 7 || d.age > 100 + i%70)) g.lock = true; }
      g.a += (ta - g.a)*(still ? 1 : g.lock ? 0.5 : 0.1); g.s = ts; if (still || far < 220) g.c = tc;
      let x = g.x, y = g.y, a = g.a, s = g.s;
      if (m) { const mx = x - m[0], my = y - m[1], e2 = mx*mx + my*my; if (e2 < 8100) { const e = Math.sqrt(e2), lit = 1 - e/90; x += mx/(e+1)*lit*lit*22; y += my/(e+1)*lit*lit*22; a += lit*0.35; } }
      if (scene) { const sd = Math.abs(y - scan); if (sd < 30) a += (1 - sd/30)*0.3*d.form; }
      if (a > 0.025) plot(px, x, y, s, Math.min(1, a), g.c);
    }
    ctx.putImageData(img, 0, 0);
    sx.clearRect(0, 0, 210, 186); sx.drawImage(cv, 0, 0, 210, 186);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.75; ctx.drawImage(small, 0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    if (C && d.form > 0.5 && !(cv.clientWidth > 0 && cv.clientWidth < 520)) { const o = (d.form - 0.5)*2; ctx.font = "500 19px 'Chakra Petch', sans-serif"; if ('letterSpacing' in ctx) ctx.letterSpacing = '2px'; ctx.lineWidth = 1;
      scene.labels.forEach((l) => { const q = project(C, l.at[0], l.at[1], l.at[2]), ex = q[0] + l.to[0]*0.62, ey = q[1] + l.to[1]*0.62, right = l.to[0] >= 0, w = (ctx.measureText(l.text) || {}).width || l.text.length*13;
        ctx.strokeStyle = 'rgba(191,232,238,' + 0.5*o + ')'; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(ex, ey); ctx.lineTo(ex + (right ? w : -w), ey); ctx.stroke();
        ctx.fillStyle = 'rgba(255,206,160,' + o + ')'; ctx.fillRect(q[0]-3, q[1]-3, 6, 6); ctx.fillStyle = 'rgba(226,246,248,' + 0.9*o + ')'; ctx.textAlign = right ? 'left' : 'right'; ctx.fillText(l.text, ex, ey - 8); }); }
  };
  return d;
}

return makeMorph; })();
class Component extends DCLogic {
 renderVals() {
  if (!this.api) {
   this.dots = {};
   const at = (el, e) => { const r = el.getBoundingClientRect(), fit = getComputedStyle(el).objectFit;
    if (fit === 'fill') return [(e.clientX - r.left)*el.width/(r.width || 1), (e.clientY - r.top)*el.height/(r.height || 1)];
    const k = (fit === 'contain' ? Math.min : Math.max)(r.width/el.width, r.height/el.height) || 1; return [(e.clientX - r.left - (r.width - el.width*k)/2)/k, (e.clientY - r.top - (r.height - el.height*k)/2)/k]; };
   const reg = (kind) => (el) => { if (el && (!this.dots[kind] || this.dots[kind].cv !== el)) { this.dots[kind] = makeDots(el, kind); this.dots[kind].draw(0); this.start(); } };
   this.api = {
    texRef: (el) => { if (el && (!this.tex || this.tex.cv !== el)) { this.tex = makeTexture(el); } },
    glRef: (el) => { if (el && (!this.gl || this.gl.cv !== el)) { this.gl = makeGL(el, document.getElementById('top')); if (!this.gl) { el.style.display = 'none'; return; } this.api.linkGlass(); this.gl.draw(0); this.start(); } },
    linkGlass: () => { const h = this.dots && this.dots.hero; if (this.gl && this.gl.tubes && h && !h.sink) { h.sink = (b, n, dd, dn) => this.gl.setTubes(b, n, dd, dn); } },
    heroRef: (el) => { if (el && (!this.dots.hero || this.dots.hero.cv !== el)) { this.dots.hero = makeMesh(el); if (this.api && this.api.linkGlass) this.api.linkGlass(); this.dots.hero.draw(0); this.start(); } },
    ringRef: (el) => { if (el && !NARROW && (!this.ring || this.ring.cv !== el)) { this.ring = makeRing(el); this.ring.draw(0, null); this.start(); } },
    move: (e) => {
     if (this.still) return;
     if (this.gl) this.gl.stroke(e.clientX, e.clientY);
     Object.keys(this.dots).forEach((k) => { this.dots[k].mouse = at(this.dots[k].cv, e); });
    }
   };
   const pick = (n) => { const m = this.holo; if (!m) return; if (m.active !== n) { m.active = n; m.grains.forEach((p) => { p.lock = false; }); m.form = 0; m.age = 0; } if (this.still) m.draw(0, true); this.setState({ on: n }); };
   [0,1,2].forEach((n) => { this.api['pick' + n] = () => pick(n); });
   this.api.holoRef = (el) => { if (!el || (this.holo && this.holo.cv === el)) return; this.holo = holo(el); this.seen = true; if (typeof IntersectionObserver === 'function') new IntersectionObserver((list) => { const e = list[list.length-1]; this.seen = e.isIntersecting; if (e.intersectionRatio >= 0.34) { if (this.holo.active < 0) pick(0); } else if (!e.isIntersecting && this.holo.active >= 0) pick(-1); }, { threshold: [0, 0.35] }).observe(el); else setTimeout(() => pick(0), 0); this.start(); this.holo.draw(0, this.still); };
   this.api.holoMove = (e) => { const m = this.holo; if (!m || this.still) return; const r = m.cv.getBoundingClientRect(); m.mouse = [(e.clientX - r.left)*m.cv.width/(r.width || 1), (e.clientY - r.top)*m.cv.height/(r.height || 1)]; if (m.active < 0) pick(0); };
   this.api.holoOut = () => { if (this.holo) this.holo.mouse = null; };
   this.api.holoLeave = () => { if (this.holo) this.holo.mouse = null; };
  }
  const on = this.state && this.state.on !== undefined ? this.state.on : -1, out = Object.assign({}, this.api);
  out.logoW = this.props.logoSize ?? 150; out.pace = this.props.breathSeconds ?? 10; out.depth = this.props.breathStrength ?? 0.5; out.tagAlign = this.props.taglineAlign ?? 'center'; out.tagFlex = { left: 'flex-start', right: 'flex-end' }[out.tagAlign] || 'center'; out.tagX = this.props.taglineX ?? 0; out.tagY = this.props.taglineY ?? 0;
  [0,1,2].forEach((n) => { out['op' + n] = n === on ? 1 : on < 0 ? 0.85 : 0.5; out['sel' + n] = n === on; out['pad' + n] = n === 2 ? '12px' : '16px'; });
  return out;
 }
 start() {
  this.still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (this.raf || this.still) return;
  this.t = 0;
  const tick = () => { this.t++; if (this.gl && this.t % 2 === 1) { const h = this.dots.hero; if (h && h.sink) h.draw(this.t); this.gl.draw(this.t); } if (this.ring && this.t % 3 === 1) this.ring.draw(this.t, null); if (this.t % 2 === 0) Object.keys(this.dots).forEach((k) => { if (!this.dots[k].sink) this.dots[k].draw(this.t); }); if (this.holo && this.seen) this.holo.draw(this.t); this.raf = requestAnimationFrame(tick); };
  this.raf = requestAnimationFrame(tick);
 }
 componentWillUnmount() { cancelAnimationFrame(this.raf); this.raf = null; }
}
