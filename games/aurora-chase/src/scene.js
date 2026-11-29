// Everything drawn in 3D. All shapes and textures are made here in code.
import * as THREE from 'three';
import { ROAD_HALF, random } from './sim.js';

const THEMES = {
  kisii: { sky: [0x6fb7e8, 0xffe2a8], fog: [0xf3dcae, 160, 620], ground: 0x4f8f3a, road: 0x3b3d42, hemi: [0xcfe8ff, 0x4a6b2a, 1.5], sun: [0xffe0a0, 2.0], rail: [0xe9e4d4, 0xc2402f] },
  nairobi: { sky: [0x04050c, 0x2a1c45], fog: [0x171230, 110, 520], ground: 0x14161f, road: 0x23252d, hemi: [0x8a7cd6, 0x1a1420, 1.2], sun: [0xaab8ff, 0.7], rail: [0xfbbf24, 0x32343f] },
  coast: { sky: [0x3b2a6b, 0xff9a5a], fog: [0xe98a62, 150, 640], ground: 0xd9b072, road: 0x40393f, hemi: [0xffc59a, 0x7a4a3a, 1.6], sun: [0xff9a50, 1.7], rail: [0xf6efe2, 0x1f7a8c] },
};

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
const glow = color => new THREE.MeshBasicMaterial({ color });

function ribbon(track, left, right, yLeft, yRight, colorAt, material, every = 1, keep = () => true) {
  const pos = [], col = [], c = new THREE.Color();
  for (let i = 0; i < track.n; i += every) {
    if (!keep(i)) continue;
    const s = i * track.ds, e = s + track.ds * every;
    const a = track.at(s, left), b = track.at(s, right), d = track.at(e, left), f = track.at(e, right);
    pos.push(a.x, yLeft, a.z, b.x, yRight, b.z, d.x, yLeft, d.z, b.x, yRight, b.z, f.x, yRight, f.z, d.x, yLeft, d.z);
    c.set(colorAt(i));
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// Places copies of one shape in a single draw call.
function many(scene, geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y || 0, it.z);
    o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    o.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    if (it.color !== undefined) mesh.setColorAt(i, c.set(it.color));
  });
  scene.add(mesh);
  return mesh;
}

// Random spots beside the road that do not land on any other part of it.
function spots(track, rand, count, near, far, clearance = near) {
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 8; tries++) {
    const s = rand() * track.length, side = rand() < 0.5 ? -1 : 1;
    const d = side * (near + rand() * (far - near)), p = track.at(s, d);
    let ok = true;
    for (let i = 0; i < track.n && ok; i += 2) {
      const dx = track.xs[i] - p.x, dz = track.zs[i] - p.z;
      if (dx * dx + dz * dz < clearance * clearance - 4) ok = false;
    }
    if (ok) out.push({ x: p.x, z: p.z, heading: p.heading, side, s });
  }
  return out;
}

function windowTexture(rand) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#11131f'; g.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 124; y += 8) {
    for (let x = 4; x < 60; x += 8) {
      const r = rand();
      g.fillStyle = r < 0.22 ? '#ffd98a' : r < 0.3 ? '#9fd8ff' : '#1b1f30';
      g.fillRect(x, y, 5, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skyDome(top, low) {
  const g = new THREE.SphereGeometry(900, 24, 12), pos = g.attributes.position, col = [];
  const a = new THREE.Color(low), b = new THREE.Color(top), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(a).lerp(b, Math.min(1, Math.max(0, pos.getY(i) / 380)));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}

export function buildWorld(trackId, track) {
  const theme = THEMES[trackId], rand = random(trackId.length * 977);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(...theme.fog);
  const sky = skyDome(...theme.sky);
  sky.renderOrder = -1;
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(...theme.hemi));
  const sun = new THREE.DirectionalLight(...theme.sun);
  sun.position.set(-0.6, 0.7, 0.35);
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), lambert(theme.ground));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.15;
  scene.add(ground);

  const flat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
  scene.add(ribbon(track, -ROAD_HALF - 0.6, ROAD_HALF + 0.6, 0, 0, i => ((i >> 3) % 2 ? theme.road : new THREE.Color(theme.road).multiplyScalar(1.07)), flat));
  const lineColor = trackId === 'nairobi' ? 0xb9bccb : 0xf1f1e8;
  for (const d of [-4.4, 0, 4.4]) scene.add(ribbon(track, d - 0.09, d + 0.09, 0.02, 0.02, () => lineColor, paint, 1, i => i % 3 === 0));
  for (const d of [-8.7, 8.7]) scene.add(ribbon(track, d - 0.12, d + 0.12, 0.02, 0.02, () => 0xfbbf24, paint));
  const rail = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  for (const d of [-ROAD_HALF - 0.6, ROAD_HALF + 0.6]) scene.add(ribbon(track, d, d, 0.1, 0.95, i => theme.rail[(i >> 1) % 2], rail));

  // Start line and gantry.
  const squares = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 12; col++) {
      const p = track.at(row * 1.4, -ROAD_HALF + 0.75 + col * 1.5);
      squares.push({ x: p.x, y: 0.04, z: p.z, ry: -p.heading, color: (row + col) % 2 ? 0x111111 : 0xffffff });
    }
  }
  many(scene, new THREE.BoxGeometry(1.5, 0.01, 1.4), glow(0xffffff), squares);
  const start = track.at(1, 0), gate = new THREE.Group();
  for (const x of [-10.4, 10.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), lambert(0x20222b));
    post.position.set(x, 3.5, 0);
    gate.add(post);
  }
  const banner = document.createElement('canvas');
  banner.width = 1024; banner.height = 96;
  const g = banner.getContext('2d');
  g.fillStyle = '#0a0b12'; g.fillRect(0, 0, 1024, 96);
  g.fillStyle = '#fbbf24'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('AURORA CHASE', 512, 52);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(21.4, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(banner), side: THREE.FrontSide }));
  sign.material.map.colorSpace = THREE.SRGBColorSpace;
  sign.position.set(0, 6.4, -0.35);
  sign.rotation.y = Math.PI;
  gate.add(sign);
  gate.position.set(start.x, 0, start.z);
  gate.rotation.y = -start.heading;
  scene.add(gate);

  if (trackId === 'kisii') {
    const trees = spots(track, rand, 420, 14, 90).map(p => ({ ...p, s: undefined, sx: 0.8 + rand() * 0.8, sy: 0.8 + rand() * 0.9 }));
    trees.forEach(t => { t.sz = t.sx; });
    many(scene, new THREE.CylinderGeometry(0.25, 0.4, 2.4, 5).translate(0, 1.2, 0), lambert(0x6b4a2f), trees);
    many(scene, new THREE.IcosahedronGeometry(2.2, 0).translate(0, 3.8, 0), lambert(0xffffff), trees.map(t => ({ ...t, color: [0x2f6b2a, 0x3f8a33, 0x5a9a34][Math.floor(rand() * 3)] })));
    const bushes = spots(track, rand, 900, 12, 34).map(p => ({ x: p.x, y: 0.35, z: p.z, ry: -p.heading, sx: 1.4, sy: 0.7, sz: 2.6 }));
    many(scene, new THREE.IcosahedronGeometry(0.9, 0), lambert(0x2c7a35), bushes);
    const huts = spots(track, rand, 40, 20, 60).map(p => ({ x: p.x, z: p.z, ry: rand() * 6 }));
    many(scene, new THREE.CylinderGeometry(2.4, 2.4, 3, 8).translate(0, 1.5, 0), lambert(0xe8d3a8), huts);
    many(scene, new THREE.ConeGeometry(3.4, 2.4, 8).translate(0, 4.1, 0), lambert(0x9a5a2c), huts);
    const hills = Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * Math.PI * 2, r = 700 + rand() * 80;
      return { x: Math.cos(a) * r, y: -20, z: Math.sin(a) * r, sx: 130 + rand() * 90, sy: 60 + rand() * 110, sz: 130 + rand() * 90, color: [0x3d7a45, 0x4a8a50, 0x2f6a46][i % 3] };
    });
    many(scene, new THREE.IcosahedronGeometry(1, 1), lambert(0xffffff), hills);
  }

  if (trackId === 'nairobi') {
    const tex = windowTexture(rand);
    const facade = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff });
    const roof = lambert(0x0c0d16);
    const towers = [...spots(track, rand, 210, 24, 60), ...spots(track, rand, 110, 60, 160)].map(p => {
      const w = 9 + rand() * 9, h = 12 + rand() * rand() * 70;
      return { x: p.x, y: h / 2, z: p.z, ry: -p.heading, sx: w, sy: h, sz: w, color: [0xffffff, 0xd9c8ff, 0xc8e4ff][Math.floor(rand() * 3)] };
    });
    many(scene, new THREE.BoxGeometry(1, 1, 1), [facade, facade, roof, roof, facade, facade], towers);
    const lamps = [];
    for (let s = 0; s < track.length; s += 36) {
      const side = (s / 36) % 2 ? 1 : -1, p = track.at(s, side * 10.6), q = track.at(s, side * 8.8);
      lamps.push({ pole: { x: p.x, z: p.z }, head: { x: q.x, y: 6.8, z: q.z, ry: -p.heading }, pool: { x: q.x, y: 0.05, z: q.z, rx: -Math.PI / 2 } });
    }
    many(scene, new THREE.CylinderGeometry(0.12, 0.18, 7, 5).translate(0, 3.5, 0), lambert(0x3a3d4c), lamps.map(l => l.pole));
    many(scene, new THREE.BoxGeometry(2.4, 0.18, 0.5), glow(0xffe6b0), lamps.map(l => l.head));
    many(scene, new THREE.CircleGeometry(4.2, 16), new THREE.MeshBasicMaterial({ color: 0xffc766, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.map(l => l.pool));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 12), new THREE.MeshBasicMaterial({ color: 0xeef0ff, fog: false }));
    moon.position.set(-400, 300, 500);
    scene.add(moon);
  }

  if (trackId === 'coast') {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 2600), lambert(0x1f8a9c, { emissive: 0x0b2f45 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-1420, -0.05, 0);
    scene.add(sea);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(190, 40), lambert(0x249aa6, { emissive: 0x0c3a4c }));
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = -0.08;
    scene.add(inner);
    const palms = spots(track, rand, 380, 13, 70).map(p => ({ x: p.x, z: p.z, ry: rand() * 6, rz: (rand() - 0.5) * 0.18, sy: 0.8 + rand() * 0.6 }));
    many(scene, new THREE.CylinderGeometry(0.2, 0.38, 7, 6).translate(0, 3.5, 0), lambert(0x8a6242), palms);
    const leaf = new THREE.ConeGeometry(1.25, 5, 4).rotateZ(-Math.PI / 2).translate(2.4, 0, 0).scale(1, 0.16, 1).rotateZ(-0.28);
    const leaves = [];
    for (const p of palms) {
      for (let k = 0; k < 6; k++) {
        const top = new THREE.Vector3(0, 7 * p.sy, 0).applyEuler(new THREE.Euler(0, p.ry, p.rz));
        leaves.push({ x: p.x + top.x, y: top.y, z: p.z + top.z, ry: p.ry + (k * Math.PI) / 3 });
      }
    }
    many(scene, leaf, lambert(0x2e7d4a), leaves);
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(36, 32), new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false }));
    sunDisc.position.set(-820, 90, 120);
    sunDisc.lookAt(0, 90, 0);
    scene.add(sunDisc);
  }
  return { scene, sky };
}

const shared = {};
function parts() {
  if (shared.ready) return shared;
  const side = (points, width) => {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 });
    g.translate(0, 0, -width / 2);
    g.rotateY(-Math.PI / 2); // shape x becomes the car's forward direction
    return g;
  };
  shared.sportBody = side([[-2.1, 0.38], [2.05, 0.38], [2.22, 0.6], [1.75, 0.78], [0.8, 0.9], [-1.5, 0.98], [-2.15, 0.9]], 1.72);
  shared.sportCab = side([[-1.35, 0.92], [0.78, 0.86], [0.05, 1.36], [-0.75, 1.38]], 1.46);
  shared.vanBody = side([[-2.1, 0.42], [2.1, 0.42], [2.15, 0.95], [1.35, 1.08], [-2.1, 1.12]], 1.74);
  shared.vanCab = side([[-1.9, 1.06], [1.15, 1.04], [0.55, 1.68], [-1.8, 1.7]], 1.56);
  shared.wheel = new THREE.CylinderGeometry(0.4, 0.4, 0.34, 14).rotateZ(Math.PI / 2);
  shared.hub = new THREE.CylinderGeometry(0.2, 0.2, 0.36, 8).rotateZ(Math.PI / 2);
  shared.box = new THREE.BoxGeometry(1, 1, 1);
  shared.shadow = new THREE.PlaneGeometry(2.6, 5).rotateX(-Math.PI / 2);
  shared.flame = new THREE.ConeGeometry(0.17, 1.5, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
  shared.ready = true;
  return shared;
}

export function buildCar(color, kind, night) {
  const p = parts(), car = new THREE.Group(), body = new THREE.Group();
  const add = (geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    body.add(m);
    return m;
  };
  const tall = kind === 'van';
  // At night the paint glows a little so cars stay easy to see.
  const paint = new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x666666, emissive: new THREE.Color(color).multiplyScalar(night ? 0.38 : 0.06) });
  add(tall ? p.vanBody : p.sportBody, paint);
  add(tall ? p.vanCab : p.sportCab, new THREE.MeshPhongMaterial({ color: 0x101827, shininess: 140, specular: 0x99aacc }));
  add(p.box, paint, 0, tall ? 1.74 : 1.42, tall ? -0.65 : -0.38, 1.4, 0.07, tall ? 2.1 : 0.72);
  for (const x of [-0.95, 0.95]) {
    for (const z of [-1.4, 1.38]) {
      add(p.wheel, lambert(0x0b0b0d), x, 0.4, z);
      add(p.hub, lambert(0xc9ced8), x * 1.004, 0.4, z);
    }
  }
  for (const x of [-0.58, 0.58]) {
    add(p.box, glow(0xfff4cc), x, tall ? 0.78 : 0.6, 2.22, 0.42, 0.13, 0.08);
    add(p.box, glow(0xff2a2a), x, tall ? 0.9 : 0.78, tall ? -2.2 : -2.25, 0.46, 0.12, 0.08);
  }
  if (kind === 'player') {
    add(p.box, paint, 0, 1.24, -1.92, 1.8, 0.08, 0.42);
    for (const x of [-0.6, 0.6]) add(p.box, lambert(0x111111), x, 1.08, -1.9, 0.08, 0.28, 0.18);
    add(p.box, glow(0xfde68a), 0, 0.99, 0.0, 0.16, 0.01, 0.1);
  }
  if (kind === 'police') {
    for (const x of [-0.945, 0.945]) add(p.box, lambert(0x14367a), x, 0.68, -0.1, 0.03, 0.34, 2.1);
    add(p.box, lambert(0x15151a), 0, 1.5, -0.38, 1.1, 0.08, 0.3);
    car.userData.red = add(p.box, glow(0xff1f35), -0.32, 1.6, -0.38, 0.46, 0.16, 0.26);
    car.userData.blue = add(p.box, glow(0x2a6bff), 0.32, 1.6, -0.38, 0.46, 0.16, 0.26);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(4.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff1f35, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.position.y = 0.07;
    car.add(halo);
    car.userData.halo = halo;
  }
  const shadow = new THREE.Mesh(p.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  shadow.position.y = 0.05;
  car.add(shadow, body);
  if (kind === 'player') {
    car.userData.flames = [-0.5, 0.5].map(x => {
      const f = add(p.flame, new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), x, 0.55, -2.25);
      f.visible = false;
      return f;
    });
  }
  if (night) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 11).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.set(0, 0.06, 7.8);
    car.add(beam);
  }
  car.userData.body = body;
  return car;
}
