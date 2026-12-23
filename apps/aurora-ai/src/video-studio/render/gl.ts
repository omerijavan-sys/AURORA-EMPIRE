/**
 * The studio's WebGL 2 compositor. The preview and the export both draw every frame through it, so what plays is what
 * gets saved. Each item is drawn into its own layer (crop, colour, filter, chroma key, mask, RGB split, glitch), then
 * blended onto the frame with its blend mode. Transitions mix two layers. Positions are in pixels, y down.
 */
import type { Adjust, BlendMode, Chroma, Crop, Mask, TransitionId } from "../types";

const VS_ITEM = `#version 300 es
in vec2 aPos;
uniform vec2 uRes; uniform vec2 uCenter; uniform vec2 uSize; uniform float uRot; uniform vec2 uFlip;
out vec2 vUv;
void main() {
  vec2 local = (aPos - 0.5) * uSize;
  float c = cos(uRot), s = sin(uRot);
  vec2 p = uCenter + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vUv = vec2(uFlip.x > 0.5 ? 1.0 - aPos.x : aPos.x, uFlip.y > 0.5 ? 1.0 - aPos.y : aPos.y);
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;
const VS_FULL = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos; gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

const COMMON = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

const FS_ITEM = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec4 uCrop; uniform vec2 uTexel; uniform float uFlipSrc; uniform vec2 uOut;
uniform float uOpacity; uniform float uColorOps; uniform float uTime;
uniform mat4 uMat; uniform vec4 uMatOff; uniform float uMatAmt;
uniform float uBright, uContrast, uSat, uExposure, uHigh, uShadow, uTemp, uTint, uSharp, uVig, uGrain, uBlur;
uniform float uChroma; uniform vec3 uKey; uniform float uTol, uSoft, uSpill;
uniform float uMask; uniform vec4 uMaskRect; uniform float uMaskAngle, uMaskFeather, uMaskInvert;
uniform float uRgb, uGlitch;
${COMMON}
vec4 src(vec2 uv) {
  vec2 q = uCrop.xy + clamp(uv, 0.0, 1.0) * uCrop.zw;
  if (uFlipSrc > 0.5) q.y = 1.0 - q.y;
  return texture(uTex, q);
}
vec4 sampleFx(vec2 uv) {
  if (uGlitch > 0.0) {
    float slice = floor(uTime * 12.0);
    float row = floor(uv.y * 24.0);
    float r = hash(vec2(row, slice));
    if (r < uGlitch * 0.45) uv.x += (hash(vec2(row * 3.1, slice)) - 0.5) * 0.12 * uGlitch;
  }
  vec4 c = src(uv);
  float split = uRgb * 0.012 + uGlitch * 0.006 * step(0.7, hash(vec2(floor(uTime * 12.0), 9.0)));
  if (split > 0.0) { c.r = src(uv + vec2(split, 0.0)).r; c.b = src(uv - vec2(split, 0.0)).b; }
  if (uBlur > 0.0) {
    vec4 acc = c; float n = 1.0; float rad = uBlur * 24.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996; float d = sqrt(float(i) + 0.5) / 4.0;
      vec2 off = vec2(cos(a), sin(a)) * d * rad * uTexel / uCrop.zw;
      acc += src(uv + off); n += 1.0;
    }
    c = acc / n;
  }
  if (uSharp > 0.0) {
    vec2 t = uTexel / uCrop.zw;
    vec4 blur = (src(uv + vec2(t.x, 0.0)) + src(uv - vec2(t.x, 0.0)) + src(uv + vec2(0.0, t.y)) + src(uv - vec2(0.0, t.y))) * 0.25;
    c.rgb = c.rgb + (c.rgb - blur.rgb) * uSharp * 2.0;
  }
  return c;
}
void main() {
  vec4 c = sampleFx(vUv);
  vec3 col = c.rgb; float a = c.a;
  if (uColorOps > 0.5) {
    col *= pow(2.0, uExposure * 2.0);
    col += uBright * 0.3;
    col = (col - 0.5) * (1.0 + uContrast) + 0.5;
    float l = luma(col);
    col += uHigh * 0.35 * smoothstep(0.5, 1.0, l);
    col += uShadow * 0.35 * (1.0 - smoothstep(0.0, 0.5, l));
    col = mix(vec3(luma(col)), col, 1.0 + uSat);
    col.r += uTemp * 0.12; col.b -= uTemp * 0.12; col.g -= uTint * 0.1;
    vec3 f = (uMat * vec4(col, 1.0)).rgb + uMatOff.rgb;
    col = mix(col, f, uMatAmt);
    float d = distance(vUv, vec2(0.5)) * 1.4142;
    col *= 1.0 - uVig * smoothstep(0.35, 1.0, d);
    col += (hash(vUv * uOut + fract(uTime * 13.37)) - 0.5) * uGrain * 0.25;
    col = clamp(col, 0.0, 1.0);
  }
  if (uChroma > 0.5) {
    float cb = -0.169 * c.r - 0.331 * c.g + 0.5 * c.b, cr = 0.5 * c.r - 0.419 * c.g - 0.081 * c.b;
    float kb = -0.169 * uKey.r - 0.331 * uKey.g + 0.5 * uKey.b, kr = 0.5 * uKey.r - 0.419 * uKey.g - 0.081 * uKey.b;
    float dist = distance(vec2(cb, cr), vec2(kb, kr)) * 2.0;
    float keyA = smoothstep(uTol, uTol + max(uSoft, 0.001), dist);
    a *= keyA;
    float spill = max(0.0, col.g - max(col.r, col.b));
    col.g -= spill * uSpill * (1.0 - keyA * 0.5);
  }
  if (uMask > 0.5) {
    vec2 p = vUv - uMaskRect.xy;
    float ca = cos(-uMaskAngle), sa = sin(-uMaskAngle);
    p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
    float m = 1.0; float fe = max(uMaskFeather, 0.0005);
    if (uMask < 1.5) { vec2 q = abs(p) - uMaskRect.zw * 0.5; float dd = max(q.x, q.y); m = 1.0 - smoothstep(-fe, fe, dd); }
    else if (uMask < 2.5) { float dd = length(p / max(uMaskRect.zw * 0.5, vec2(0.001))) - 1.0; m = 1.0 - smoothstep(-fe * 4.0, fe * 4.0, dd); }
    else { m = 1.0 - smoothstep(-fe, fe, p.y); }
    if (uMaskInvert > 0.5) m = 1.0 - m;
    a *= m;
  }
  a *= uOpacity;
  o = vec4(col * a, a);
}`;

const FS_BLEND = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uDst, uSrc; uniform int uMode; uniform float uOpacity;
vec3 blendOf(vec3 b, vec3 s) {
  if (uMode == 1) return b * s;
  if (uMode == 2) return b + s - b * s;
  if (uMode == 3) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
  if (uMode == 4) return min(b, s);
  if (uMode == 5) return max(b, s);
  if (uMode == 6) return min(b + s, 1.0);
  if (uMode == 7) return abs(b - s);
  if (uMode == 8) return mix(b - (1.0 - 2.0 * s) * b * (1.0 - b), b + (2.0 * s - 1.0) * (sqrt(b) - b), step(0.5, s));
  if (uMode == 9) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, s));
  if (uMode == 10) return min(vec3(1.0), b / max(1.0 - s, 0.001));
  if (uMode == 11) return 1.0 - min(vec3(1.0), (1.0 - b) / max(s, 0.001));
  return s;
}
void main() {
  vec4 d = texture(uDst, vUv); vec4 s = texture(uSrc, vUv) * uOpacity;
  vec3 cb = d.a > 0.0 ? d.rgb / d.a : vec3(0.0);
  vec3 cs = s.a > 0.0 ? s.rgb / s.a : vec3(0.0);
  vec3 co = s.a * (1.0 - d.a) * cs + s.a * d.a * blendOf(cb, cs) + (1.0 - s.a) * d.rgb;
  o = vec4(co, s.a + d.a * (1.0 - s.a));
}`;

const FS_TRANS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uA, uB; uniform int uType; uniform float uP; uniform vec2 uTexel;
${COMMON}
vec4 A(vec2 uv) { return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0.0) : texture(uA, uv); }
vec4 B(vec2 uv) { return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? vec4(0.0) : texture(uB, uv); }
vec4 blurOf(sampler2D t, vec2 uv, float r) {
  vec4 acc = texture(t, uv); float n = 1.0;
  for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996; float d = sqrt(float(i) + 0.5) / 4.0; acc += texture(t, uv + vec2(cos(a), sin(a)) * d * r * uTexel); n += 1.0; }
  return acc / n;
}
vec2 rot(vec2 uv, float ang, float sc) { vec2 p = (uv - 0.5) / sc; float c = cos(ang), s = sin(ang); return vec2(p.x * c - p.y * s, p.x * s + p.y * c) + 0.5; }
void main() {
  float p = clamp(uP, 0.0, 1.0); vec2 uv = vUv; float e = p * p * (3.0 - 2.0 * p);
  if (uType == 0) { o = p < 0.5 ? A(uv) * (1.0 - p * 2.0) : B(uv) * ((p - 0.5) * 2.0); return; }               // fade through black
  if (uType == 1) { float n = hash(floor(uv * 400.0)); o = mix(A(uv), B(uv), smoothstep(n - 0.15, n + 0.15, p * 1.3 - 0.15)); return; } // dissolve
  if (uType == 2) { o = uv.x < 1.0 - e ? A(uv + vec2(e, 0.0)) : B(uv - vec2(1.0 - e, 0.0)); return; }          // slide left
  if (uType == 3) { o = uv.x > e ? A(uv - vec2(e, 0.0)) : B(uv + vec2(1.0 - e, 0.0)); return; }                // slide right
  if (uType == 4) { o = uv.y > e ? A(uv - vec2(0.0, e)) : B(uv + vec2(0.0, 1.0 - e)); return; }                // slide up (y up in layers)
  if (uType == 5) { o = uv.y < 1.0 - e ? A(uv + vec2(0.0, e)) : B(uv - vec2(0.0, 1.0 - e)); return; }          // slide down
  if (uType == 6) { o = mix(A(rot(uv, 0.0, 1.0 + e * 1.5)), B(rot(uv, 0.0, 0.6 + 0.4 * e)), e); return; }      // zoom in
  if (uType == 7) { o = mix(A(rot(uv, 0.0, 1.0 - 0.5 * e)), B(rot(uv, 0.0, 2.0 - e)), e); return; }            // zoom out
  if (uType == 8) { float ang = e * 6.2832; o = mix(A(rot(uv, ang, 1.0 - 0.6 * sin(p * 3.1416))), B(rot(uv, ang - 6.2832, 1.0 - 0.6 * sin(p * 3.1416))), e); return; } // spin
  if (uType == 9) {                                                                                             // glitch
    float k = sin(p * 3.1416); float slice = floor(p * 30.0); float row = floor(uv.y * 30.0);
    vec2 q = uv; if (hash(vec2(row, slice)) < k * 0.6) q.x += (hash(vec2(row * 2.0, slice)) - 0.5) * 0.2 * k;
    vec4 a = A(q), b = B(q); vec4 c = p < 0.5 ? a : b;
    c.r = (p < 0.5 ? A(q + vec2(0.02 * k, 0.0)) : B(q + vec2(0.02 * k, 0.0))).r; o = c; return;
  }
  if (uType == 10) { float r = sin(p * 3.1416) * 40.0; o = mix(blurOf(uA, uv, r), blurOf(uB, uv, r), e); return; } // blur
  float edge; float soft = 0.04;
  if (uType == 11) edge = uv.x - (1.0 - p * (1.0 + soft) );
  else if (uType == 12) edge = (p * (1.0 + soft)) - uv.x;
  else if (uType == 13) edge = (p * (1.0 + soft)) - uv.y;
  else edge = uv.y - (1.0 - p * (1.0 + soft));
  o = mix(A(uv), B(uv), smoothstep(0.0, soft, edge));                                                           // wipes
}`;

const FS_COPY = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec3 uBg; uniform float uOver;
void main() { vec4 c = texture(uTex, vUv); o = uOver > 0.5 ? vec4(c.rgb + uBg * (1.0 - c.a), 1.0) : c; }`;

export const TRANS_INDEX: Record<TransitionId, number> = { fade: 0, dissolve: 1, slideLeft: 2, slideRight: 3, slideUp: 4, slideDown: 5, zoomIn: 6, zoomOut: 7, spin: 8, glitch: 9, blur: 10, wipeLeft: 11, wipeRight: 12, wipeUp: 13, wipeDown: 14 };
export const BLEND_INDEX: Record<BlendMode, number> = { normal: 0, multiply: 1, screen: 2, overlay: 3, darken: 4, lighten: 5, add: 6, difference: 7, softLight: 8, hardLight: 9, colorDodge: 10, colorBurn: 11 };

export interface LayerOpts {
  cx: number; cy: number; w: number; h: number; rotation: number; flipH: boolean; flipV: boolean; opacity: number;
  crop?: Crop; adjust?: Adjust | null; matrix?: number[] | null; matrixAmount?: number; chroma?: Chroma | null; mask?: Mask | null;
  rgb?: number; glitch?: number; time?: number; flipSrc?: boolean;
}
type Prog = { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> };
type Target = { fb: WebGLFramebuffer; tex: WebGLTexture };

const hexRgb = (h: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h || "");
  const n = m ? parseInt(m[1], 16) : 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export class Compositor {
  gl: WebGL2RenderingContext;
  w = 0; h = 0;
  private item: Prog; private blend: Prog; private trans: Prog; private copy: Prog;
  private quad: WebGLBuffer; private vao: WebGLVertexArrayObject;
  private main: Target[] = []; private cur = 0; private layers: Target[] = [];
  private srcTex = new Map<string, WebGLTexture>();
  lost = false;

  constructor(public canvas: HTMLCanvasElement | OffscreenCanvas, w: number, h: number) {
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: false, preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("This device can't run the editor (no WebGL 2).");
    this.gl = gl;
    (canvas as HTMLCanvasElement).addEventListener?.("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    this.item = this.prog(VS_ITEM, FS_ITEM); this.blend = this.prog(VS_FULL, FS_BLEND); this.trans = this.prog(VS_FULL, FS_TRANS); this.copy = this.prog(VS_FULL, FS_COPY);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    for (const pr of [this.item, this.blend, this.trans, this.copy]) {
      const loc = gl.getAttribLocation(pr.p, "aPos");
      if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    this.resize(w, h);
  }

  private prog(vs: string, fs: string): Prog {
    const gl = this.gl;
    const sh = (type: number, s: string) => {
      const x = gl.createShader(type)!; gl.shaderSource(x, s); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(x)}`);
      return x;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
    return { p, u: new Map() };
  }
  private loc(pr: Prog, name: string) {
    if (!pr.u.has(name)) pr.u.set(name, this.gl.getUniformLocation(pr.p, name));
    return pr.u.get(name)!;
  }
  private target(): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.texParams();
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex };
  }
  private texParams() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    for (const t of [...this.main, ...this.layers]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this.main = [this.target(), this.target()];
    this.layers = [this.target(), this.target(), this.target()];
  }
  /** Uploads a picture (a video frame, an image, a text or sticker drawing) under a key, reusing its texture. */
  upload(key: string, img: TexImageSource): WebGLTexture {
    const gl = this.gl;
    let t = this.srcTex.get(key);
    if (!t) { t = gl.createTexture()!; this.srcTex.set(key, t); gl.bindTexture(gl.TEXTURE_2D, t); this.texParams(); }
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    return t;
  }
  forget(prefix: string) {
    for (const [k, t] of this.srcTex) if (k.startsWith(prefix)) { this.gl.deleteTexture(t); this.srcTex.delete(k); }
  }

  /** Starts a frame on a clear, transparent frame (the background colour goes in at the end). */
  begin() {
    const gl = this.gl;
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.BLEND);
    for (const t of this.main) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.cur = 0;
  }

  /** Draws a picture into layer n (cleared first). */
  private toLayer(n: number, tex: WebGLTexture, srcW: number, srcH: number, o: LayerOpts) {
    const gl = this.gl, pr = this.item, L = (s: string) => this.loc(pr, s);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layers[n].fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pr.p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L("uTex"), 0);
    gl.uniform2f(L("uRes"), this.w, this.h);
    gl.uniform2f(L("uCenter"), o.cx, o.cy); gl.uniform2f(L("uSize"), o.w, o.h);
    gl.uniform1f(L("uRot"), (o.rotation * Math.PI) / 180);
    gl.uniform2f(L("uFlip"), o.flipH ? 1 : 0, o.flipV ? 1 : 0);
    const c = o.crop ?? { l: 0, t: 0, r: 0, b: 0 };
    gl.uniform4f(L("uCrop"), c.l, c.t, Math.max(0.01, 1 - c.l - c.r), Math.max(0.01, 1 - c.t - c.b));
    gl.uniform2f(L("uTexel"), 1 / Math.max(1, srcW), 1 / Math.max(1, srcH));
    gl.uniform2f(L("uOut"), this.w, this.h);
    gl.uniform1f(L("uFlipSrc"), o.flipSrc ? 1 : 0);
    gl.uniform1f(L("uOpacity"), Math.max(0, Math.min(1, o.opacity)));
    gl.uniform1f(L("uTime"), o.time ?? 0);
    const a = o.adjust;
    gl.uniform1f(L("uColorOps"), a || o.matrix ? 1 : 0);
    const z = a ?? ({} as Adjust);
    gl.uniform1f(L("uBright"), z.brightness ?? 0); gl.uniform1f(L("uContrast"), z.contrast ?? 0); gl.uniform1f(L("uSat"), z.saturation ?? 0);
    gl.uniform1f(L("uExposure"), z.exposure ?? 0); gl.uniform1f(L("uHigh"), z.highlights ?? 0); gl.uniform1f(L("uShadow"), z.shadows ?? 0);
    gl.uniform1f(L("uTemp"), z.temperature ?? 0); gl.uniform1f(L("uTint"), z.tint ?? 0); gl.uniform1f(L("uSharp"), Math.max(0, z.sharpness ?? 0));
    gl.uniform1f(L("uVig"), Math.max(0, z.vignette ?? 0)); gl.uniform1f(L("uGrain"), Math.max(0, z.grain ?? 0)); gl.uniform1f(L("uBlur"), Math.max(0, z.blur ?? 0));
    const m = o.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    // column-major mat4 from a 3x4 row matrix [r: a b c off, g: …, b: …]
    gl.uniformMatrix4fv(L("uMat"), false, new Float32Array([m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]));
    gl.uniform4f(L("uMatOff"), m[3], m[7], m[11], 0);
    gl.uniform1f(L("uMatAmt"), o.matrix ? (o.matrixAmount ?? 1) : 0);
    const ch = o.chroma;
    gl.uniform1f(L("uChroma"), ch?.on ? 1 : 0);
    if (ch?.on) { gl.uniform3f(L("uKey"), ...hexRgb(ch.color)); gl.uniform1f(L("uTol"), ch.tolerance); gl.uniform1f(L("uSoft"), ch.softness); gl.uniform1f(L("uSpill"), ch.spill); }
    const mk = o.mask;
    gl.uniform1f(L("uMask"), !mk || mk.shape === "none" ? 0 : mk.shape === "rect" ? 1 : mk.shape === "circle" ? 2 : 3);
    if (mk && mk.shape !== "none") {
      gl.uniform4f(L("uMaskRect"), mk.x, mk.y, mk.w, mk.h); gl.uniform1f(L("uMaskAngle"), (mk.angle * Math.PI) / 180);
      gl.uniform1f(L("uMaskFeather"), mk.feather); gl.uniform1f(L("uMaskInvert"), mk.invert ? 1 : 0);
    }
    gl.uniform1f(L("uRgb"), o.rgb ?? 0); gl.uniform1f(L("uGlitch"), o.glitch ?? 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Blends layer n onto the frame. */
  private composite(n: number, mode: BlendMode, opacity = 1) {
    const gl = this.gl, pr = this.blend, L = (s: string) => this.loc(pr, s);
    const dst = this.main[this.cur], out = this.main[1 - this.cur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(pr.p); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dst.tex); gl.uniform1i(L("uDst"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.layers[n].tex); gl.uniform1i(L("uSrc"), 1);
    gl.uniform1i(L("uMode"), BLEND_INDEX[mode] ?? 0); gl.uniform1f(L("uOpacity"), opacity);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.cur = 1 - this.cur;
  }

  /** One item: drawn into a layer, then blended. */
  draw(key: string, img: TexImageSource, srcW: number, srcH: number, o: LayerOpts, mode: BlendMode = "normal") {
    const tex = this.upload(key, img);
    this.toLayer(0, tex, srcW, srcH, o);
    this.composite(0, mode);
  }
  /** Two clips mixed by a transition (each already placed in the frame), then blended. */
  transition(a: { key: string; img: TexImageSource; w: number; h: number; o: LayerOpts }, b: { key: string; img: TexImageSource; w: number; h: number; o: LayerOpts },
    id: TransitionId, p: number, mode: BlendMode = "normal") {
    const gl = this.gl;
    this.toLayer(1, this.upload(a.key, a.img), a.w, a.h, a.o);
    this.toLayer(2, this.upload(b.key, b.img), b.w, b.h, b.o);
    const pr = this.trans, L = (s: string) => this.loc(pr, s);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layers[0].fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(pr.p); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.layers[1].tex); gl.uniform1i(L("uA"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.layers[2].tex); gl.uniform1i(L("uB"), 1);
    gl.uniform1i(L("uType"), TRANS_INDEX[id] ?? 1); gl.uniform1f(L("uP"), p); gl.uniform2f(L("uTexel"), 1 / this.w, 1 / this.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.composite(0, mode);
  }
  /** An effect on everything drawn so far (shake, zoom, glitch, RGB split): the frame is redrawn through the item pass. */
  frameEffect(o: Omit<LayerOpts, "w" | "h" | "cx" | "cy" | "flipSrc"> & { scale: number; dx: number; dy: number }) {
    const gl = this.gl;
    const src = this.main[this.cur];
    this.toLayer(0, src.tex, this.w, this.h, { ...o, cx: this.w / 2 + o.dx * this.w, cy: this.h / 2 + o.dy * this.h, w: this.w * o.scale, h: this.h * o.scale, flipSrc: true });
    const out = this.main[1 - this.cur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    this.cur = 1 - this.cur;
    this.composite(0, "normal");
  }
  /** Shows the frame on the canvas, over the background colour. */
  end(bg = "#000000") {
    const gl = this.gl, pr = this.copy, L = (s: string) => this.loc(pr, s);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(pr.p); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.main[this.cur].tex); gl.uniform1i(L("uTex"), 0);
    gl.uniform3f(L("uBg"), ...hexRgb(bg)); gl.uniform1f(L("uOver"), 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.flush();
  }
  destroy() {
    const gl = this.gl;
    for (const t of [...this.main, ...this.layers]) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    for (const t of this.srcTex.values()) gl.deleteTexture(t);
    this.srcTex.clear();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
