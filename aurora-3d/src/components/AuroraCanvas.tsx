import { Component, useEffect, useMemo, useRef, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LAST_STEP, sceneForStep } from '../data/auroraChapters';
import type { ScenePreset } from '../data/auroraChapters';
import { buildFormation, makeSeeds } from '../lib/formations';
import type { FormationId } from '../lib/formations';
import { blendPaletteInto, blendScene } from '../lib/blend';
import { clamp, damp, smoothstep } from '../lib/math';
import { canUseWebGL, particleBudget } from '../lib/webgl';
import { stage, useStage } from '../state/stage';

/* ------------------------------------------------------------------ *
 *  Shared, damped scene parameters. The Director eases these toward   *
 *  the preset of the active step; every 3D object just reads them.    *
 * ------------------------------------------------------------------ */

interface LiveScene {
  coreScale: number;
  coreAmp: number;
  coreFreq: number;
  knot: number;
  rings: number;
  ringTilt: number;
  hue: number;
  pulse: number;
  a: THREE.Color;
  b: THREE.Color;
  c: THREE.Color;
}

function createLive(preset: ScenePreset): LiveScene {
  return {
    coreScale: preset.coreScale,
    coreAmp: preset.coreAmp,
    coreFreq: preset.coreFreq,
    knot: preset.knot,
    rings: preset.rings,
    ringTilt: preset.ringTilt,
    hue: preset.hue,
    pulse: 0,
    a: new THREE.Color(preset.palette[0]),
    b: new THREE.Color(preset.palette[1]),
    c: new THREE.Color(preset.palette[2]),
  };
}

const live: LiveScene = createLive(sceneForStep(0));
const WHITE = new THREE.Color('#ffffff');

function Director() {
  const rgbScratch = useMemo(() => new Float32Array(9), []);
  const target = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    // continuous blend between neighbouring cards (driven by the damped, fractional step)
    const p = blendScene(stage.current);
    blendPaletteInto(stage.current, rgbScratch);
    const k = stage.motion ? 5 : 30;

    live.coreScale = damp(live.coreScale, p.coreScale, k, dt);
    live.coreAmp = damp(live.coreAmp, p.coreAmp, k, dt);
    live.coreFreq = damp(live.coreFreq, p.coreFreq, k, dt);
    live.knot = damp(live.knot, p.knot, k, dt);
    live.rings = damp(live.rings, p.rings, k, dt);
    live.ringTilt = damp(live.ringTilt, p.ringTilt, k, dt);
    live.hue = damp(live.hue, p.hue, k, dt);
    live.pulse = damp(live.pulse, 0, 2.2, dt);

    const f = 1 - Math.exp(-k * dt);
    live.a.lerp(target.setRGB(rgbScratch[0], rgbScratch[1], rgbScratch[2], THREE.SRGBColorSpace), f);
    live.b.lerp(target.setRGB(rgbScratch[3], rgbScratch[4], rgbScratch[5], THREE.SRGBColorSpace), f);
    live.c.lerp(target.setRGB(rgbScratch[6], rgbScratch[7], rgbScratch[8], THREE.SRGBColorSpace), f);
  });

  return null;
}

/* ------------------------------------------------------------------ *
 *  Particle nebula that morphs between a formation per step           *
 * ------------------------------------------------------------------ */

const PARTICLE_VERT = /* glsl */ `
attribute vec3 aA;
attribute vec3 aB;
attribute float aSeed;
uniform float uRaw;
uniform float uTime;
uniform float uSize;
uniform float uPixel;
varying float vSeed;

void main() {
  float m = smoothstep(aSeed * 0.45, aSeed * 0.45 + 0.55, uRaw);
  vec3 p = mix(aA, aB, m);
  float burst = sin(3.14159265 * m) * (0.8 + aSeed * 1.2);
  p += normalize(p + vec3(0.0001)) * burst;

  float t = uTime * 0.25 + aSeed * 6.2831853;
  p += 0.09 * vec3(sin(t * 1.3 + p.y * 1.7), cos(t * 1.1 + p.z * 1.5), sin(t * 0.9 + p.x * 1.6));

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * uPixel * (0.45 + aSeed * 1.1) * (10.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
  vSeed = aSeed;
}
`;

const PARTICLE_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform float uAlpha;
uniform float uTime;
varying float vSeed;

void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = pow(1.0 - d * 2.0, 2.0);
  float k = fract(vSeed * 3.7 + uTime * 0.02);
  vec3 col = mix(uA, uB, smoothstep(0.0, 0.6, k));
  col = mix(col, uC, smoothstep(0.72, 1.0, k) * 0.9);
  gl_FragColor = vec4(col * 1.25, a * uAlpha);
}
`;

const FORMATIONS: FormationId[] = ['galaxy', 'ribbons', 'terrain', 'shell', 'helix', 'torus', 'knot'];

function ParticleField({ count }: { count: number }) {
  const { gl } = useThree();
  const group = useRef<THREE.Group>(null);

  const field = useMemo(() => {
    const seeds = makeSeeds(count);
    const cache = new Map<FormationId, Float32Array>();
    FORMATIONS.forEach((id) => cache.set(id, buildFormation(id, seeds, count)));

    const start = cache.get('galaxy')!;
    const aA = new Float32Array(start); // where the morph starts
    const aB = new Float32Array(start); // where the morph ends
    const aSeed = new Float32Array(count);
    for (let i = 0; i < count; i++) aSeed[i] = seeds[i * 4 + 3];

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(start), 3));
    const attrA = new THREE.BufferAttribute(aA, 3);
    const attrB = new THREE.BufferAttribute(aB, 3);
    attrA.setUsage(THREE.DynamicDrawUsage);
    attrB.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aA', attrA);
    geometry.setAttribute('aB', attrB);
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uRaw: { value: 1 },
        uTime: { value: 0 },
        uSize: { value: 3.4 },
        uPixel: { value: 1 },
        uAlpha: { value: 1 },
        uA: { value: live.a },
        uB: { value: live.b },
        uC: { value: live.c },
      },
    });

    return { cache, aA, aB, aSeed, attrA, attrB, geometry, material, raw: 1, tilt: 0.95, formation: 'galaxy' as FormationId };
  }, [count]);

  useEffect(
    () => () => {
      field.geometry.dispose();
      field.material.dispose();
    },
    [field],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const wanted = sceneForStep(Math.round(stage.target)).formation;
    const { aA, aB, aSeed, cache } = field;

    if (wanted !== field.formation) {
      // Bake wherever each particle currently is into "A", then aim "B" at the new formation.
      // This mirrors the vertex shader exactly so an interrupted morph never pops.
      const raw = field.raw;
      for (let i = 0; i < count; i++) {
        const s = aSeed[i];
        const m = smoothstep(s * 0.45, s * 0.45 + 0.55, raw);
        const burst = Math.sin(Math.PI * m) * (0.8 + s * 1.2);
        const x = aA[i * 3] + (aB[i * 3] - aA[i * 3]) * m;
        const y = aA[i * 3 + 1] + (aB[i * 3 + 1] - aA[i * 3 + 1]) * m;
        const z = aA[i * 3 + 2] + (aB[i * 3 + 2] - aA[i * 3 + 2]) * m;
        const len = Math.hypot(x + 0.0001, y + 0.0001, z + 0.0001) || 1;
        aA[i * 3] = x + ((x + 0.0001) / len) * burst;
        aA[i * 3 + 1] = y + ((y + 0.0001) / len) * burst;
        aA[i * 3 + 2] = z + ((z + 0.0001) / len) * burst;
      }
      aB.set(cache.get(wanted)!);
      field.attrA.needsUpdate = true;
      field.attrB.needsUpdate = true;
      field.formation = wanted;
      field.raw = stage.motion ? 0 : 1;
    }

    field.raw = stage.motion ? Math.min(1, field.raw + dt / 1.9) : 1;

    const u = field.material.uniforms;
    u.uRaw.value = field.raw;
    u.uTime.value = stage.time;
    u.uPixel.value = gl.getPixelRatio();

    // tip the galaxy disc toward the camera so it reads as a spiral, not an edge-on line
    field.tilt = damp(field.tilt, wanted === 'galaxy' ? 0.95 : 0.22, stage.motion ? 2 : 30, dt);
    if (group.current) {
      group.current.rotation.y = stage.time * 0.035 + stage.sx * 0.25;
      group.current.rotation.x = field.tilt - stage.sy * 0.15;
    }
  });

  return (
    <group ref={group}>
      <points geometry={field.geometry} material={field.material} frustumCulled={false} />
    </group>
  );
}

/* ------------------------------------------------------------------ *
 *  Hero emblem: an iridescent, noise-displaced orb                    *
 * ------------------------------------------------------------------ */

const CORE_VERT = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform float uFreq;
uniform vec2 uPointer;
varying vec3 vN;
varying vec3 vView;
varying float vDisp;

float field(vec3 p) {
  float t = uTime * 0.35;
  return sin(p.x * uFreq + t) * sin(p.y * uFreq * 1.1 - t * 0.8) * sin(p.z * uFreq * 0.9 + t * 0.6)
       + 0.5 * sin(dot(p, vec3(1.3, 0.7, -0.9)) * uFreq * 1.7 + t * 1.3);
}

void main() {
  vec3 q = position + vec3(uPointer * 0.5, 0.0);
  float d = field(q);
  vec3 p = position + normal * d * uAmp;

  float e = 0.02;
  vec3 g = vec3(
    field(q + vec3(e, 0.0, 0.0)) - field(q - vec3(e, 0.0, 0.0)),
    field(q + vec3(0.0, e, 0.0)) - field(q - vec3(0.0, e, 0.0)),
    field(q + vec3(0.0, 0.0, e)) - field(q - vec3(0.0, 0.0, e))
  ) / (2.0 * e);
  vec3 n = normalize(normal - uAmp * (g - dot(g, normal) * normal));

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * n);
  vView = normalize(-mv.xyz);
  vDisp = d;
  gl_Position = projectionMatrix * mv;
}
`;

const CORE_FRAG = /* glsl */ `
precision highp float;
uniform float uHue;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
varying vec3 vN;
varying vec3 vView;
varying float vDisp;

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(vView);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 2.2);

  vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + fr * 1.3 + vDisp * 0.35 + uHue));
  vec3 tint = mix(uA, uB, fr);
  tint = mix(tint, uC, smoothstep(0.55, 1.0, vDisp * 0.5 + 0.5));

  vec3 col = mix(tint * 0.5 + film * 0.16, film * tint * 1.8 + film * 0.25, fr * 0.9 + 0.1);
  col += uC * pow(fr, 4.0) * 1.4;
  gl_FragColor = vec4(col, 0.58 + 0.42 * fr);
}
`;

function Core() {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: CORE_VERT,
        fragmentShader: CORE_FRAG,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uAmp: { value: 0.3 },
          uFreq: { value: 1.2 },
          uHue: { value: 0 },
          uPointer: { value: new THREE.Vector2() },
          uA: { value: live.a },
          uB: { value: live.b },
          uC: { value: live.c },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  useFrame(() => {
    const u = material.uniforms;
    u.uTime.value = stage.time;
    u.uAmp.value = live.coreAmp * (1 + live.pulse * 1.4);
    u.uFreq.value = live.coreFreq;
    u.uHue.value = live.hue + stage.time * 0.02;
    (u.uPointer.value as THREE.Vector2).set(stage.sx, stage.sy);

    if (group.current) {
      const s = live.coreScale * (1 + live.pulse * 0.12);
      group.current.scale.setScalar(s);
      group.current.rotation.y = stage.time * 0.12 + stage.sx * 0.7;
      group.current.rotation.x = -stage.sy * 0.45 + Math.sin(stage.time * 0.2) * 0.1;
      group.current.position.y = Math.sin(stage.time * 0.6) * 0.12;
    }
  });

  return (
    <group ref={group}>
      <mesh
        ref={mesh}
        material={material}
        onClick={() => {
          live.pulse = 1;
        }}
        onPointerOver={() => (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <icosahedronGeometry args={[1, 32]} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ *
 *  Sculptural torus-knot + orbit rings                                *
 * ------------------------------------------------------------------ */

function Sculpture() {
  const knot = useRef<THREE.Mesh>(null);
  const rings = useRef<THREE.Group>(null);

  const knotMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        metalness: 0.92,
        roughness: 0.16,
        iridescence: 1,
        iridescenceIOR: 1.8,
        iridescenceThicknessRange: [200, 800],
        clearcoat: 1,
        transparent: true,
        emissiveIntensity: 0.18,
      }),
    [],
  );
  const ringMaterials = useMemo(
    () =>
      [0, 1, 2].map(
        () =>
          new THREE.MeshBasicMaterial({
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
      ),
    [],
  );
  useEffect(
    () => () => {
      knotMaterial.dispose();
      ringMaterials.forEach((m) => m.dispose());
    },
    [knotMaterial, ringMaterials],
  );

  useFrame(() => {
    if (knot.current) {
      const k = live.knot;
      knot.current.visible = k > 0.01;
      knot.current.scale.setScalar(0.001 + k * 1.05);
      knot.current.rotation.x = stage.time * 0.22 + stage.sy * 0.4;
      knot.current.rotation.y = stage.time * 0.31 + stage.sx * 0.6;
      knotMaterial.opacity = clamp(k * 1.2, 0, 1);
      knotMaterial.color.copy(live.b).lerp(WHITE, 0.35);
      knotMaterial.emissive.copy(live.a);
    }
    if (rings.current) {
      rings.current.rotation.x = live.ringTilt + stage.time * 0.05;
      rings.current.rotation.z = stage.time * 0.08 + stage.sx * 0.3;
      rings.current.scale.setScalar(0.85 + live.coreScale * 0.25);
      ringMaterials.forEach((m, i) => {
        m.opacity = live.rings * (0.55 - i * 0.12);
        m.color.copy(i === 1 ? live.b : i === 2 ? live.c : live.a);
      });
      rings.current.children.forEach((child, i) => {
        child.rotation.x = stage.time * (0.12 + i * 0.05) * (i % 2 ? -1 : 1);
        child.rotation.y = i * 0.9;
      });
    }
  });

  return (
    <>
      <mesh ref={knot} material={knotMaterial} visible={false}>
        <torusKnotGeometry args={[1.25, 0.34, 260, 32, 2, 3]} />
      </mesh>
      <group ref={rings}>
        {[2.4, 3.05, 3.7].map((r, i) => (
          <mesh key={r} material={ringMaterials[i]}>
            <torusGeometry args={[r, 0.007 + i * 0.002, 8, 220]} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ *
 *  Camera rig, environment light                                      *
 * ------------------------------------------------------------------ */

function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const wanted = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const lookWanted = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = stage.current;
    // The camera spirals around the scene while sinking steadily: a circular orbit that
    // flows downward, matching the card wheel.
    const progress = clamp(t / LAST_STEP, 0, 1);
    const theta = t * 0.27;
    const radius = t < 1 ? 10.8 - t * 1.6 : 9.2;
    const lift = 2.6 - progress * 5.2;

    wanted.set(
      Math.sin(theta) * radius + stage.sx * 0.9,
      lift + stage.sy * 0.55,
      Math.cos(theta) * radius,
    );
    const f = 1 - Math.exp(-(stage.motion ? 6 : 40) * dt);
    camera.position.lerp(wanted, f);

    lookWanted.set(stage.sx * 0.25, 0.1 + stage.sy * 0.15, 0);
    look.lerp(lookWanted, f);
    camera.lookAt(look);

    const fov = 50 - Math.min(t, 1) * 4;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}

function Environment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Lights() {
  const a = useRef<THREE.PointLight>(null);
  const b = useRef<THREE.PointLight>(null);
  useFrame(() => {
    a.current?.color.copy(live.a);
    b.current?.color.copy(live.b);
  });
  return (
    <>
      <ambientLight intensity={0.25} />
      <pointLight ref={a} position={[5, 4, 5]} intensity={90} distance={30} />
      <pointLight ref={b} position={[-6, -3, 3]} intensity={70} distance={30} />
    </>
  );
}

function Scene({ count }: { count: number }) {
  return (
    <>
      <fog attach="fog" args={['#050508', 16, 38]} />
      <Environment />
      <Lights />
      <Director />
      <CameraRig />
      <ParticleField count={count} />
      <Core />
      <Sculpture />
    </>
  );
}

/* ------------------------------------------------------------------ *
 *  Public component with graceful WebGL fallback                      *
 * ------------------------------------------------------------------ */

class WebGLBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[AuroraCanvas] WebGL scene failed, using CSS fallback.', error, info.componentStack);
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function CssFallback() {
  return (
    <div className="webgl-fallback" aria-hidden="true">
      <div className="fallback-orb" />
      <div className="fallback-ring" />
    </div>
  );
}

export default function AuroraCanvas() {
  const [supported, setSupported] = useState<boolean>(() => canUseWebGL());
  const [lost, setLost] = useState(false);
  const count = useMemo(() => particleBudget(), []);
  const layerRef = useRef<HTMLDivElement>(null);
  const lightboxOpen = useStage((s) => s.lightbox >= 0);
  const [hidden, setHidden] = useState(() => document.hidden);
  const [offscreen, setOffscreen] = useState(false);

  // stop rendering while the tab is in the background or the canvas is not on screen
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    const el = layerRef.current;
    let io: IntersectionObserver | undefined;
    if (el && "IntersectionObserver" in window) {
      io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
      io.observe(el);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, [supported]);

  useEffect(() => {
    document.documentElement.dataset.webgl = supported && !lost ? 'on' : 'off';
  }, [supported, lost]);

  if (!supported) return <CssFallback />;

  return (
    <div className="canvas-layer" ref={layerRef}>
      <WebGLBoundary onFail={() => setSupported(false)}>
        <Canvas
          dpr={[1, Math.min(window.devicePixelRatio || 1, 1.25)]}
          frameloop={hidden || offscreen || lightboxOpen ? "never" : "always"}
          camera={{ fov: 50, near: 0.1, far: 60, position: [0, 0, 10.8] }}
          gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.setClearColor(0x000000, 0);
            const el = gl.domElement;
            el.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setLost(true);
            });
            el.addEventListener('webglcontextrestored', () => setLost(false));
          }}
        >
          <Scene count={count} />
        </Canvas>
      </WebGLBoundary>
      {lost && <CssFallback />}
    </div>
  );
}
