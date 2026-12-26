// The last frame of the clip, but one can pan it. The light is not computed here: five finished pictures of the city, taken from -20 to 20 degrees,
// are projected onto its bare shape, each only where its own camera could see. Draws only when something moves.
import { MeshoptDecoder as Z } from './brick-pan-decoder.js';
const VIEWS = [-20, -10, 0, 10, 20], LIMIT = 20, W = 810, H = 1170, N = VIEWS.length, DEG = Math.PI / 180;
function camera(yaw) {                                   // round the two of us; the same numbers as brick/pan/shot.py
  const a = yaw * DEG, e = 1.0913 * DEG, f = [-Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e)], eye = [0, -50, 13.2].map((v, i) => v - f[i] * 42.0076);
  const h = Math.hypot(f[0], f[1]), s = [f[1] / h, -f[0] / h, 0], u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]], d = p => -(p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2]);
  const t = 1 / Math.tan(18 * DEG), n = 14, z = 260, k = (z + n) / (z - n), X = [...s, d(s)].map(v => v * t * H / W), Y = [...u, d(u)].map(v => v * t), Q = [...f, d(f)], O = Q.map((v, i) => v * k - (i == 3 ? 2 * z * n / (z - n) : 0));
  return [0, 1, 2, 3].flatMap(i => [X[i], Y[i], O[i], Q[i]]);
}
const HEAD = '#version 300 es\nprecision highp float;precision highp sampler2DArrayShadow;precision mediump sampler2DArray;\n';
const PLACE = HEAD + 'in vec3 p;uniform mat4 M;uniform vec2 j;void main(){gl_Position=M*vec4(p*.005,1.);gl_Position.xy+=j*gl_Position.w;}';
const DRAW = HEAD + `in vec3 p;uniform mat4 M;uniform mat4 V[${N}];out vec4 q[${N}];void main(){vec4 w=vec4(p*.005,1.);gl_Position=M*w;for(int i=0;i<${N};i++)q[i]=V[i]*w;}`;
const PAINT = HEAD + `in vec4 q[${N}];uniform sampler2DArray C;uniform sampler2DArrayShadow D;uniform float w[${N}];out vec4 o;vec4 s;
void add(vec4 c,int i,float k){vec3 n=c.xyz/c.w*.5+.5;float v=all(lessThan(abs(n.xy-.5),vec2(.4995)))?texture(D,vec4(n.xy,float(i),n.z-.0004)):0.;v=v*v*k+1e-5*k;vec4 t=texture(C,vec3(n.x,1.-n.y,float(i)));s+=vec4(t.rgb,1.)*v*max(t.a,.02);}
void main(){s=vec4(0.);${VIEWS.map((_, i) => `if(w[${i}]>.01)add(q[${i}],${i},w[${i}]);`).join('')}if(s.a<.12){${VIEWS.map((_, i) => `add(q[${i}],${i},.05+w[${i}]);`).join('')}}o=vec4(s.rgb/s.a,1.);}`;
export async function pan(canvas, base, go, onframe = () => {}) {           // go: when it may start to use the graphics chip
  if (!window.WebGL2RenderingContext) throw Error('no webgl2');
  const [shape, ...pics] = await Promise.all([fetch(base + 'brick-pan.bin').then(r => r.arrayBuffer()).then(b => new Uint8Array(b, 0, 2)[0] == 31 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b), ...VIEWS.map((v, i) => fetch(`${base}brick-pan-${i}.webp`).then(r => r.blob()).then(b => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))), Z.ready]);
  await go; const g = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' }); if (!g) throw Error('no webgl2');
  const [nv, ni, bv, bi] = new Uint32Array(shape, 0, 4), P = new Uint8Array(nv * 8), I = new Uint8Array(ni * 4);
  Z.decodeVertexBuffer(P, nv, 8, new Uint8Array(shape, 16, bv)); Z.decodeIndexBuffer(I, ni, 4, new Uint8Array(shape, 16 + bv, bi));
  const program = (...s) => { const p = g.createProgram(); s.forEach((t, i) => { const x = g.createShader(i ? g.FRAGMENT_SHADER : g.VERTEX_SHADER); g.shaderSource(x, t); g.compileShader(x); g.attachShader(p, x); }); g.bindAttribLocation(p, 0, 'p'); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p) + s.map((_, i) => g.getShaderInfoLog(g.getAttachedShaders(p)[i]))); return p; };
  const place = program(PLACE, HEAD + 'void main(){}'), paint = program(DRAW, PAINT), at = (p, n) => g.getUniformLocation(p, n);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, P, g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.SHORT, false, 8, 0);
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, I, g.STATIC_DRAW); g.enable(g.DEPTH_TEST);
  const layers = (unit, format, min) => { g.activeTexture(g.TEXTURE0 + unit); const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D_ARRAY, t); g.texStorage3D(g.TEXTURE_2D_ARRAY, 1, format, W, H, N); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, min], [g.TEXTURE_MAG_FILTER, min], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D_ARRAY, k, v); return t; };
  layers(0, g.RGBA8, g.LINEAR); pics.slice(0, N).forEach((b, i) => { g.texSubImage3D(g.TEXTURE_2D_ARRAY, 0, 0, 0, i, W, H, 1, g.RGBA, g.UNSIGNED_BYTE, b); b.close(); });
  const depth = layers(1, g.DEPTH_COMPONENT24, g.LINEAR); g.texParameteri(g.TEXTURE_2D_ARRAY, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE);
  const eyes = VIEWS.map(v => camera(v)), fb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.drawBuffers([g.NONE]); g.viewport(0, 0, W, H); g.useProgram(place); g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(2.5, 2);
  eyes.forEach((m, i) => { g.framebufferTextureLayer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, depth, 0, i); g.clear(g.DEPTH_BUFFER_BIT); g.uniformMatrix4fv(at(place, 'M'), false, m);
    for (const [x, y] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.uniform2f(at(place, 'j'), x * 2.8 / W, y * 2.8 / H); g.drawElements(g.TRIANGLES, ni, g.UNSIGNED_INT, 0); } });          // every edge a little fatter, so that nothing behind it takes its outline
  g.disable(g.POLYGON_OFFSET_FILL); g.bindFramebuffer(g.FRAMEBUFFER, null); g.useProgram(paint); g.uniform1i(at(paint, 'C'), 0); g.uniform1i(at(paint, 'D'), 1); g.uniformMatrix4fv(at(paint, 'V'), false, eyes.flat());
  const uM = at(paint, 'M'), uw = at(paint, 'w'); let yaw = 0, to = 0, held = false, frame = 0, last = 0;
  function draw() {
    const w = Math.min(W, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2))); if (canvas.width != w) { canvas.width = w; canvas.height = Math.round(w * H / W); }
    g.viewport(0, 0, canvas.width, canvas.height); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.uniformMatrix4fv(uM, false, camera(yaw)); g.uniform1fv(uw, VIEWS.map(v => Math.max(0, 1 - Math.abs(yaw - v) / 10))); g.drawElements(g.TRIANGLES, ni, g.UNSIGNED_INT, 0);
  }
  function step(t) {
    const d = Math.min(50, t - last || 16); last = t; const k = 1 - Math.exp(-d / (held ? 45 : 420)); yaw += (to - yaw) * k; draw(); onframe(t);
    if (held || Math.abs(to - yaw) > .01) frame = requestAnimationFrame(step); else { yaw = to; draw(); frame = 0; onframe(0); }
  }
  const wake = () => { if (!frame) { last = 0; frame = requestAnimationFrame(step); } };
  let x; const soft = (v, a, b) => v < a ? a : v > b ? b : v;
  canvas.addEventListener('pointerdown', e => { held = true; x = e.clientX; canvas.setPointerCapture(e.pointerId); to = yaw; wake(); });
  canvas.addEventListener('pointermove', e => { if (!held) return; const k = 34 / canvas.clientWidth; to = soft(to - (e.clientX - x) * k, -LIMIT, LIMIT); x = e.clientX; });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { if (held) { held = false; to = 0; } });
  draw();
  return { look(a) { yaw = to = a; draw(); }, nudge() { to = 7; wake(); setTimeout(() => { if (!held) to = 0; }, 900); }, tris: ni / 3 };
}
