// Thèmes des cartes : chaque type d'archipel a son horreur à lui. Le thème
// donne la matière de la pierre et du bois (palette des modèles), la teinte
// du ciel, de la brume et de la mer, les décors des terres nues et des eaux
// libres, des ornements autour des cités et, pour le Cratère, une pièce
// maîtresse au centre de la mer intérieure.
//   L'Archipel            — Innsmouth : un port de pêche pourri, des idoles à
//                           tête de poisson, des filets qui sèchent.
//   La Terre des Anciens  — Les Montagnes hallucinées : neige, glace, piliers
//                           en étoile et Anciens pris dans la glace.
//   Les Atolls            — Les Jardins de Yuggoth : champignons géants qui
//                           luisent, cocons pâles et spores.
//   Les Mille Récifs      — Le Cimetière des navires : épaves, mâts brisés,
//                           côtes de baleine, rouille et os.
//   Le Cratère            — R'lyeh : pierre verte aux angles faux, monolithes
//                           penchés, et le Dormeur au centre de la mer.
import * as THREE from 'three';
import { C, LAND_TOP, WATER_LEVEL, mat, glowMat, jitter, mesh, tube, hull, tatteredSail, rng } from './models.js';

const anim = (obj, params) => {
  obj.userData.anim = params;
  return obj;
};

// Un décor d'eau ne pousse que sur une case sur `chance`.
const sometimes = (chance, make) => (seed, tile) => (rng(seed * 29 + 11)() < chance ? make(seed, tile) : null);

// ---------- Innsmouth ----------

function fishIdol(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.BoxGeometry(0.16, 0.06, 0.16), 0.01, seed), mat(C.stoneDark), 0.08, LAND_TOP + 0.03, -0.05));
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.045, 0.06, 0.2, 7), 0.008, seed + 1), mat('#3d4a44'), 0.08, LAND_TOP + 0.16, -0.05));
  // Tête de poisson aux yeux ronds et fixes.
  const head = new THREE.SphereGeometry(0.06, 9, 7);
  head.scale(0.9, 1.1, 1.4);
  g.add(mesh(head, mat('#46564e'), 0.08, LAND_TOP + 0.31, -0.04));
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.018, 6, 5), glowMat('#cfe3a0', 2.2), 0.08 + sx * 0.045, LAND_TOP + 0.33, -0.01));
    const fin = new THREE.ConeGeometry(0.025, 0.08, 3);
    fin.rotateZ(sx * 1.2);
    g.add(mesh(fin, mat('#3a4740'), 0.08 + sx * 0.06, LAND_TOP + 0.2, -0.05));
  }
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.012, 0.03), mat('#0b0f0e'), 0.08, LAND_TOP + 0.27, 0.035));
  g.rotation.y = r() * Math.PI * 2;
  return g;
}

function netRack(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const y = LAND_TOP;
  for (const x of [-0.18, 0.18]) g.add(mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.3, 4), mat(C.woodDark), x, y + 0.15, 0.1));
  g.add(tube([[-0.18, y + 0.28, 0.1], [0.18, y + 0.28, 0.1]], 0.006, C.woodDark, 2));
  // Le filet : une nappe de mailles qui pend.
  for (let i = 0; i < 6; i++) {
    const x = -0.15 + i * 0.06;
    g.add(tube([[x, y + 0.28, 0.1], [x + 0.01, y + 0.17, 0.11], [x - 0.005, y + 0.08 + r() * 0.03, 0.1]], 0.003, '#6d6a52', 4));
  }
  for (let j = 0; j < 3; j++) g.add(tube([[-0.16, y + 0.24 - j * 0.06, 0.105], [0, y + 0.22 - j * 0.06, 0.11], [0.16, y + 0.24 - j * 0.06, 0.105]], 0.003, '#6d6a52', 6));
  // Poissons pendus.
  for (let i = 0; i < 3; i++) {
    const fish = new THREE.ConeGeometry(0.014, 0.07, 4);
    fish.rotateX(Math.PI);
    g.add(mesh(fish, mat('#7c8478'), -0.1 + i * 0.09, y + 0.2, 0.13));
  }
  // Barque retournée à côté.
  const dory = hull(0.36, 0.13, 0.06);
  dory.rotation.set(Math.PI, r() * 0.5, 0);
  dory.position.set(0.02, y + 0.06, -0.18);
  g.add(dory);
  return g;
}

function lobsterPots(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const pot = mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.06, 6, 1, true), mat(C.wood, { side: THREE.DoubleSide }), (r() - 0.5) * 0.3, LAND_TOP + 0.03 + (i > 2 ? 0.06 : 0), (r() - 0.5) * 0.3);
    pot.rotation.z = Math.PI / 2;
    pot.rotation.y = r() * 3;
    g.add(pot);
  }
  return g;
}

function bellBuoy(seed) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.08, 8), mat('#5a2a22'), 0, WATER_LEVEL + 0.02, 0));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    g.add(tube([[Math.cos(a) * 0.05, WATER_LEVEL + 0.06, Math.sin(a) * 0.05], [0, WATER_LEVEL + 0.22, 0]], 0.006, C.iron, 2));
  }
  g.add(mesh(new THREE.SphereGeometry(0.03, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), mat('#6b5a3a', { metalness: 0.4, roughness: 0.5 }), 0, WATER_LEVEL + 0.17, 0));
  g.add(mesh(new THREE.BoxGeometry(0.025, 0.03, 0.025), glowMat('#e7d29a', 3), 0, WATER_LEVEL + 0.25, 0));
  g.userData.bob = seed;
  return g;
}

function fishStakes(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const h = 0.18 + r() * 0.12;
    const s = mesh(new THREE.CylinderGeometry(0.008, 0.01, h, 4), mat(C.woodDark), -0.25 + i * 0.12, WATER_LEVEL + h / 2 - 0.04, (r() - 0.5) * 0.1);
    s.rotation.z = (r() - 0.5) * 0.3;
    g.add(s);
  }
  g.add(tube([[-0.25, WATER_LEVEL + 0.1, 0], [0, WATER_LEVEL + 0.08, 0], [0.23, WATER_LEVEL + 0.11, 0]], 0.003, '#6d6a52', 6));
  return g;
}

// ---------- Les Montagnes hallucinées ----------

function starPrism(radius, height, color) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rr = i % 2 ? radius * 0.45 : radius;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return mesh(geo, mat(color));
}

function elderPillar(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = 0.4 + r() * 0.25;
  const p = starPrism(0.09, h, '#5d6670');
  p.position.set(0.05, LAND_TOP, -0.05);
  p.rotation.set((r() - 0.5) * 0.15, r() * 2, (r() - 0.5) * 0.15);
  g.add(p);
  const cap = starPrism(0.1, 0.03, '#dfe7ea');
  cap.position.set(0.05, LAND_TOP + h, -0.05);
  cap.rotation.copy(p.rotation);
  g.add(cap);
  return g;
}

function cyclopean(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  let y = LAND_TOP;
  for (let i = 0; i < 3; i++) {
    const w = 0.34 - i * 0.07;
    const h = 0.1 + r() * 0.05;
    const b = mesh(jitter(new THREE.BoxGeometry(w, h, w * 0.8), 0.015, seed + i), mat(i % 2 ? '#4a525a' : '#565f68'), (r() - 0.5) * 0.06, y + h / 2, (r() - 0.5) * 0.06);
    b.rotation.y = (r() - 0.5) * 0.4;
    g.add(b);
    y += h;
  }
  g.add(mesh(jitter(new THREE.BoxGeometry(0.2, 0.025, 0.16), 0.01, seed + 9), mat('#e4ebee'), 0, y + 0.01, 0));
  return g;
}

function frozenElder(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  // Le corps en tonneau à côtes, couché dans un bloc de glace.
  const body = new THREE.Group();
  body.add(mesh(jitter(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10), 0.006, seed), mat('#3e4a3c'), 0, 0, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    body.add(mesh(new THREE.BoxGeometry(0.012, 0.22, 0.012), mat('#2f382c'), Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05));
    body.add(tube([[Math.cos(a) * 0.03, 0.11, Math.sin(a) * 0.03], [Math.cos(a) * 0.09, 0.15, Math.sin(a) * 0.09], [Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12]], 0.006, '#3e4a3c', 5));
  }
  body.rotation.z = Math.PI / 2.4;
  body.position.set(0, LAND_TOP + 0.12, 0);
  g.add(body);
  g.add(mesh(jitter(new THREE.BoxGeometry(0.34, 0.24, 0.24), 0.02, seed + 2), mat('#a9cdd8', { transparent: true, opacity: 0.38, roughness: 0.1 }), 0, LAND_TOP + 0.12, 0));
  g.rotation.y = r() * Math.PI;
  return g;
}

function iceSpikes(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const h = 0.1 + r() * 0.22;
    const s = mesh(new THREE.ConeGeometry(0.03 + r() * 0.02, h, 5), mat(r() > 0.5 ? '#c7dbe2' : '#9fbfca', { roughness: 0.2 }), (r() - 0.5) * 0.5, LAND_TOP + h / 2, (r() - 0.5) * 0.5);
    s.rotation.set((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4);
    g.add(s);
  }
  return g;
}

function snowDrifts(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const d = new THREE.SphereGeometry(0.08 + r() * 0.06, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    d.scale(1.4, 0.35, 1);
    const a = r() * Math.PI * 2;
    g.add(mesh(d, mat('#dbe4e7'), Math.cos(a) * 0.36, LAND_TOP, Math.sin(a) * 0.36));
  }
  return g;
}

function iceFloe(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
    const f = jitter(new THREE.CylinderGeometry(0.1 + r() * 0.1, 0.12 + r() * 0.1, 0.04, 6), 0.03, seed + i);
    g.add(mesh(f, mat('#d5e2e6'), (r() - 0.5) * 0.5, WATER_LEVEL + 0.01, (r() - 0.5) * 0.5));
  }
  g.userData.bob = seed;
  return g;
}

function iceberg(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const s = 0.2 + r() * 0.12;
  const b = jitter(new THREE.DodecahedronGeometry(s, 0), s * 0.35, seed);
  b.scale(1, 1.5, 1);
  g.add(mesh(b, mat('#cfe0e6', { roughness: 0.25 }), 0, WATER_LEVEL + s * 0.6, 0));
  return g;
}

// ---------- Les Jardins de Yuggoth ----------

function mushrooms(seed, scale = 1) {
  const r = rng(seed);
  const g = new THREE.Group();
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const h = (0.2 + r() * 0.3) * scale;
    const x = (r() - 0.5) * 0.45;
    const z = (r() - 0.5) * 0.45;
    const lean = (r() - 0.5) * 0.08;
    g.add(tube([[x, LAND_TOP, z], [x + lean * 0.5, LAND_TOP + h * 0.6, z], [x + lean, LAND_TOP + h, z]], 0.018 * scale, '#c9c0b0', 6));
    const capR = (0.08 + r() * 0.08) * scale;
    const cap = new THREE.SphereGeometry(capR, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.55, 1);
    g.add(mesh(cap, mat(i % 2 ? '#5b3f6e' : '#3f5a4a'), x + lean, LAND_TOP + h - 0.01, z));
    // Lamelles qui luisent sous le chapeau.
    const gills = new THREE.CircleGeometry(capR * 0.95, 12);
    gills.rotateX(Math.PI / 2);
    g.add(mesh(gills, glowMat(i % 2 ? '#b98cff' : '#8fffc0', 1.8), x + lean, LAND_TOP + h - 0.012, z));
  }
  return g;
}

function fungalPods(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const s = 0.03 + r() * 0.035;
    const pod = anim(mesh(new THREE.SphereGeometry(s, 8, 6), glowMat(r() > 0.5 ? '#9fffb5' : '#c39bff', 1.4), (r() - 0.5) * 0.4, LAND_TOP + s * 0.8, (r() - 0.5) * 0.4), { kind: 'breathe', speed: 1 + r(), amp: 0.2 });
    g.add(pod);
  }
  g.add(mesh(jitter(new THREE.SphereGeometry(0.12, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0.02, seed), mat('#3a2f3e'), 0, LAND_TOP - 0.02, 0));
  return g;
}

function cocoon(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const x = (r() - 0.5) * 0.2;
  g.add(tube([[x, LAND_TOP, 0], [x + 0.03, LAND_TOP + 0.3, 0.02], [x + 0.15, LAND_TOP + 0.45, 0.04]], 0.02, C.dead, 6));
  for (let i = 0; i < 2; i++) {
    const pod = new THREE.SphereGeometry(0.045, 8, 6);
    pod.scale(0.8, 1.6, 0.8);
    const c = anim(new THREE.Group(), { kind: 'sway', speed: 0.7 + r(), amp: 0.08 });
    c.position.set(x + 0.08 + i * 0.06, LAND_TOP + 0.4, 0.03);
    c.add(tube([[0, 0, 0], [0, -0.06, 0]], 0.003, '#a8a090', 2));
    c.add(mesh(pod, mat('#d8cfc0', { emissive: '#d8cfc0', emissiveIntensity: 0.15 }), 0, -0.12, 0));
    g.add(c);
  }
  return g;
}

function sporeRaft(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 9), 0.03, seed), mat('#2f3a28'), 0, WATER_LEVEL + 0.005, 0));
  for (let i = 0; i < 4; i++) {
    g.add(mesh(new THREE.SphereGeometry(0.02 + r() * 0.02, 6, 4), glowMat(r() > 0.5 ? '#9fffb5' : '#c39bff', 1.6), (r() - 0.5) * 0.25, WATER_LEVEL + 0.03, (r() - 0.5) * 0.25));
  }
  g.userData.bob = seed;
  return g;
}

// ---------- Le Cimetière des navires ----------

function whaleRibs(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const bone = '#cfc4ac';
  // L'échine, puis des côtes qui se cambrent au-dessus.
  g.add(tube([[-0.36, LAND_TOP + 0.02, 0], [0, LAND_TOP + 0.05, 0.02], [0.34, LAND_TOP + 0.02, 0]], 0.02, bone, 8));
  for (let i = 0; i < 6; i++) {
    const x = -0.28 + i * 0.11;
    const h = 0.26 - Math.abs(i - 2.5) * 0.04;
    for (const sz of [-1, 1]) g.add(tube([[x, LAND_TOP + 0.04, 0], [x, LAND_TOP + h, sz * 0.12], [x + 0.02, LAND_TOP + h * 0.75, sz * 0.24]], 0.01, bone, 6));
  }
  const skull = new THREE.SphereGeometry(0.08, 8, 6);
  skull.scale(1.8, 0.7, 1);
  g.add(mesh(skull, mat(bone), 0.42, LAND_TOP + 0.04, 0));
  g.rotation.y = r() * Math.PI;
  return g;
}

function buriedBow(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = hull(0.6, 0.2, 0.12);
  h.rotation.set(0, r() * Math.PI, -0.6);
  h.position.set(0, LAND_TOP + 0.08, 0);
  g.add(h);
  const mast = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.42, 5), mat(C.woodDark), 0.05, LAND_TOP + 0.24, 0.02);
  mast.rotation.z = -0.4;
  g.add(mast);
  const sail = tatteredSail(0.16, 0.18, seed);
  sail.material = mat('#5a4a3c', { side: THREE.DoubleSide });
  sail.position.set(0.12, LAND_TOP + 0.32, 0.02);
  sail.rotation.z = -0.4;
  g.add(anim(sail, { kind: 'flutter', speed: 1.3, amp: 0.1 }));
  return g;
}

function barrels(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const b = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.09, 8), mat(i % 2 ? '#4a3424' : '#3a2a1c'), (r() - 0.5) * 0.35, LAND_TOP + 0.045, (r() - 0.5) * 0.35);
    if (r() > 0.6) {
      b.rotation.z = Math.PI / 2;
      b.position.y = LAND_TOP + 0.035;
    }
    g.add(b);
  }
  return g;
}

function sunkenMast(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = 0.5 + r() * 0.25;
  const lean = (r() - 0.5) * 0.5;
  const mast = mesh(new THREE.CylinderGeometry(0.012, 0.018, h, 5), mat(C.woodDark), 0, WATER_LEVEL + h / 2 - 0.05, 0);
  mast.rotation.z = lean;
  g.add(mast);
  // Une vergue brisée, pendue de travers, et sa voile en lambeaux.
  const yard = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), mat(C.woodDark), Math.sin(-lean) * h * 0.6 + 0.05, WATER_LEVEL + h * 0.55, 0);
  yard.rotation.z = 0.9;
  g.add(yard);
  const sail = tatteredSail(0.14, 0.2, seed);
  sail.material = mat('#4e4236', { side: THREE.DoubleSide });
  sail.position.set(Math.sin(-lean) * h * 0.55 + 0.06, WATER_LEVEL + h * 0.42, 0);
  sail.rotation.z = lean;
  g.add(anim(sail, { kind: 'flutter', speed: 1.1, amp: 0.12 }));
  return g;
}

function halfHull(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = hull(0.55, 0.2, 0.1);
  h.rotation.set(0.5, r() * Math.PI, 0.3);
  h.position.y = WATER_LEVEL - 0.03;
  g.add(h);
  for (let i = 0; i < 2; i++) {
    const b = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.08, 8), mat('#3a2a1c'), (r() - 0.5) * 0.5, WATER_LEVEL + 0.01, (r() - 0.5) * 0.5);
    b.rotation.z = Math.PI / 2;
    g.add(b);
  }
  return g;
}

// ---------- R'lyeh ----------

const SLIME = '#1f3a2c';
const GLYPH = '#6dffb0';

function crookedMonolith(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = 0.45 + r() * 0.3;
  const m = new THREE.Group();
  m.add(mesh(jitter(new THREE.BoxGeometry(0.12, h, 0.08, 1, 3, 1), 0.012, seed), mat('#24352c'), 0, h / 2, 0));
  // Glyphes qui luisent sur la face.
  for (let i = 0; i < 3; i++) {
    m.add(mesh(new THREE.BoxGeometry(0.05 - i * 0.01, 0.008, 0.004), glowMat(GLYPH, 2), (r() - 0.5) * 0.03, h * (0.4 + i * 0.15), 0.042));
  }
  m.add(mesh(new THREE.TorusGeometry(0.02, 0.004, 4, 12), glowMat(GLYPH, 2.4), 0, h * 0.82, 0.042));
  // Penché selon un angle qui n'a pas de sens.
  m.rotation.set((r() - 0.5) * 0.5, r() * 3, 0.25 + r() * 0.25);
  m.position.set((r() - 0.5) * 0.2, LAND_TOP - 0.02, (r() - 0.5) * 0.2);
  g.add(m);
  return g;
}

function falseDoor(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const lean = 0.25 + r() * 0.15;
  for (const sx of [-1, 1]) {
    const slab = mesh(jitter(new THREE.BoxGeometry(0.06, 0.42, 0.1), 0.01, seed + sx), mat('#2a3d32'), sx * 0.1, LAND_TOP + 0.2, 0);
    slab.rotation.z = -sx * lean * (sx > 0 ? 1.3 : 0.7);
    g.add(slab);
  }
  // Entre les deux dalles, une lueur verte qui ne devrait pas être là.
  g.add(anim(mesh(new THREE.PlaneGeometry(0.12, 0.3), glowMat(GLYPH, 1.2), 0, LAND_TOP + 0.17, 0), { kind: 'breathe', speed: 0.8, amp: 0.15 }));
  g.rotation.y = r() * Math.PI;
  return g;
}

function eyeSlab(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const slab = mesh(jitter(new THREE.BoxGeometry(0.4, 0.05, 0.32), 0.012, seed), mat('#23362b'), 0, LAND_TOP + 0.02, 0);
  slab.rotation.set(0.12, r() * 3, -0.08);
  g.add(slab);
  const ring = new THREE.TorusGeometry(0.08, 0.008, 4, 20);
  ring.rotateX(Math.PI / 2);
  g.add(mesh(ring, glowMat(GLYPH, 2), 0, LAND_TOP + 0.05, 0));
  g.add(mesh(new THREE.SphereGeometry(0.02, 8, 6), glowMat(GLYPH, 3), 0, LAND_TOP + 0.055, 0));
  return g;
}

function drownedPillars(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const h = 0.4 + r() * 0.4;
    const p = mesh(jitter(new THREE.BoxGeometry(0.1, h, 0.1, 1, 3, 1), 0.015, seed + i), mat('#20322a'), (r() - 0.5) * 0.4, WATER_LEVEL + h / 2 - 0.1, (r() - 0.5) * 0.4);
    p.rotation.set((r() - 0.5) * 0.6, r() * 3, (r() - 0.5) * 0.6);
    g.add(p);
  }
  g.add(mesh(new THREE.SphereGeometry(0.02, 6, 4), glowMat(GLYPH, 2), 0, WATER_LEVEL + 0.02, 0));
  return g;
}

// Le Dormeur : une tête colossale à demi émergée au centre de la mer
// intérieure, l'œil clos qui luit, une barbe de tentacules qui plonge dans
// l'eau, des bras géants qui s'arquent autour et un tourbillon lent.
export function sleeper(seed = 7) {
  const r = rng(seed);
  const g = new THREE.Group();
  const skin = '#1c2e26';
  // Le crâne.
  const dome = jitter(new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), 0.06, seed);
  dome.scale(1.25, 1.1, 1.1);
  g.add(mesh(dome, mat(skin, { roughness: 0.55 }), 0, WATER_LEVEL - 0.25, 0));
  // Arcade sourcilière et œil clos, une fente qui luit.
  const brow = jitter(new THREE.TorusGeometry(0.42, 0.09, 6, 16, Math.PI), 0.03, seed + 1);
  g.add(mesh(brow, mat('#162620'), 0, WATER_LEVEL + 0.45, 0.78));
  const eye = new THREE.SphereGeometry(0.32, 16, 8);
  eye.scale(1, 0.12, 0.4);
  g.add(anim(mesh(eye, glowMat(GLYPH, 2.6), 0, WATER_LEVEL + 0.38, 0.86), { kind: 'breathe', speed: 0.35, amp: 0.25 }));
  // La barbe de tentacules qui retombe dans la mer.
  for (let i = 0; i < 9; i++) {
    const a = -0.9 + (i / 8) * 1.8;
    const x = Math.sin(a) * 0.75;
    const z = Math.cos(a) * 0.75 + 0.15;
    const t = anim(new THREE.Group(), { kind: 'sway', speed: 0.4 + r() * 0.3, amp: 0.06 });
    t.position.set(x, WATER_LEVEL + 0.1, z);
    t.add(tube([[0, 0, 0], [x * 0.25, -0.1, 0.25], [x * 0.2, -0.25, 0.45], [x * 0.35, -0.3, 0.55]], 0.06 - Math.abs(a) * 0.015, skin, 10));
    g.add(t);
  }
  // Des bras colossaux qui s'arquent hors de l'eau autour de la tête.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.4;
    const d = 1.6 + r() * 0.3;
    const h = 0.9 + r() * 0.7;
    const arm = anim(new THREE.Group(), { kind: 'sway', speed: 0.3 + r() * 0.2, amp: 0.05 });
    arm.position.set(Math.cos(a) * d, WATER_LEVEL - 0.05, Math.sin(a) * d);
    arm.rotation.y = -a;
    arm.add(tube([[-0.35, -0.1, 0], [-0.25, h * 0.7, 0], [0.1, h, 0], [0.4, h * 0.6, 0], [0.5, 0.2, 0], [0.45, -0.1, 0]], 0.09, skin, 24));
    for (let k = 0; k < 6; k++) {
      const f = k / 6;
      arm.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), mat('#a99a86'), -0.3 + f * 0.75, Math.sin(f * Math.PI) * h * 0.95 - 0.02, 0.07));
    }
    g.add(arm);
  }
  // Monolithes noyés en couronne.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const d = 1.45 + r() * 0.3;
    const h = 0.6 + r() * 0.6;
    const m = mesh(jitter(new THREE.BoxGeometry(0.16, h, 0.12, 1, 3, 1), 0.02, seed + i), mat('#20322a'), Math.cos(a) * d, WATER_LEVEL + h / 2 - 0.15, Math.sin(a) * d);
    m.rotation.set((r() - 0.5) * 0.5, -a, (r() - 0.5) * 0.5);
    g.add(m);
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.01, 0.004), glowMat(GLYPH, 2), Math.cos(a) * d, WATER_LEVEL + h * 0.5, Math.sin(a) * d + 0.065));
  }
  // Tourbillon : des anneaux d'écume qui tournent lentement.
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.TorusGeometry(1.3 + i * 0.5, 0.015, 3, 48, Math.PI * 1.4);
    ring.rotateX(Math.PI / 2);
    g.add(anim(mesh(ring, mat('#7fb79a', { emissive: '#4f8f6e', emissiveIntensity: 0.4 }), 0, WATER_LEVEL + 0.01, 0), { kind: 'spin', speed: -(0.12 + i * 0.05) }));
  }
  const glow = new THREE.PointLight(GLYPH, 4, 4.5, 1.6);
  glow.position.set(0, WATER_LEVEL + 0.6, 1.2);
  g.add(glow);
  return g;
}

// ---------- Forêts propres à chaque carte (à la place des mangroves) ----------

function mastForest(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const h = 0.4 + r() * 0.35;
    const x = (r() - 0.5) * 0.5;
    const z = (r() - 0.5) * 0.5;
    const lean = (r() - 0.5) * 0.4;
    const m = mesh(new THREE.CylinderGeometry(0.012, 0.018, h, 5), mat(C.woodDark), x, LAND_TOP + h / 2 - 0.03, z);
    m.rotation.z = lean;
    g.add(m);
    const sail = tatteredSail(0.12, 0.16, seed + i);
    sail.material = mat('#4e4236', { side: THREE.DoubleSide });
    sail.position.set(x - Math.sin(lean) * h * 0.4 + 0.06, LAND_TOP + h * 0.65, z);
    sail.rotation.z = lean;
    g.add(anim(sail, { kind: 'flutter', speed: 1 + r(), amp: 0.12 }));
  }
  g.add(tube([[-0.3, LAND_TOP + 0.01, 0.2], [0, LAND_TOP + 0.02, 0.1], [0.3, LAND_TOP + 0.01, 0.25]], 0.008, '#6d6250', 6));
  return g;
}

function groundTentacles(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const x = (r() - 0.5) * 0.45;
    const z = (r() - 0.5) * 0.45;
    const h = 0.25 + r() * 0.25;
    const t = anim(new THREE.Group(), { kind: 'sway', speed: 0.6 + r() * 0.6, amp: 0.12 });
    t.position.set(x, LAND_TOP, z);
    t.add(tube([[0, 0, 0], [0.03, h * 0.5, 0], [-0.02, h * 0.85, 0.02], [-0.07, h, 0.05]], 0.03 - i * 0.004, '#2d4a3c', 10));
    t.add(mesh(new THREE.SphereGeometry(0.012, 5, 4), glowMat(GLYPH, 1.6), -0.07, h, 0.05));
    g.add(t);
  }
  g.add(mesh(jitter(new THREE.SphereGeometry(0.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0.02, seed), mat(SLIME), 0, LAND_TOP - 0.03, 0));
  return g;
}

function bigIce(seed) {
  const g = iceSpikes(seed);
  g.scale.set(1.3, 1.8, 1.3);
  g.position.y = -LAND_TOP * 0.8;
  return g;
}

// ---------- Les thèmes ----------

export const THEMES = {
  archipel: {
    name: 'Innsmouth', sub: 'Le port des Profonds',
    palette: {},
    sky: '#060c0d', fog: '#071113', mist: ['#223437', '#7e9391'],
    sea: ['#081114', '#0f2022', '#132a2a', '#7d9e98', '#284744'],
    props: [fishIdol, netRack, lobsterPots, fishIdol],
    density: 0.36,
    sea_props: [sometimes(0.06, bellBuoy), sometimes(0.06, fishStakes)],
    cityDecor: (seed) => {
      const g = netRack(seed);
      g.scale.setScalar(0.7);
      g.position.set(-0.34, 0, 0.3);
      return g;
    },
  },
  continent: {
    name: 'Les Montagnes hallucinées', sub: 'La glace garde les Anciens',
    palette: {
      basalt: '#353d45', basaltDark: '#262c33', basaltLedge: '#424b55', top: '#b9c6cc', moss: '#e3eaec', pebble: '#7d8a92',
      stone: '#4f5760', stoneDark: '#3a4149', slate: '#d3dde1', plaster: '#7f8890', grass: '#9aa8ae', dead: '#2a3036',
    },
    sky: '#0b1418', fog: '#121f25', mist: ['#30434b', '#b2c4ca'],
    sea: ['#0d191f', '#1a2e37', '#24404a', '#d8e6ea', '#3e5c66'],
    props: [elderPillar, cyclopean, frozenElder, iceSpikes],
    density: 0.42,
    mangrove: bigIce,
    sea_props: [sometimes(0.12, iceFloe), (seed, t) => (t.terrain === 'deep' && rng(seed * 7)() < 0.08 ? iceberg(seed) : null)],
    cityDecor: snowDrifts,
  },
  atolls: {
    name: 'Les Jardins de Yuggoth', sub: 'Ce qui pousse n’est pas d’ici',
    palette: {
      basalt: '#272320', basaltDark: '#1b1816', basaltLedge: '#322c28', top: '#2c3424', moss: '#4f3f5e', pebble: '#4a4238',
      stone: '#3d3833', stoneDark: '#2c2824', slate: '#3b2c46', plaster: '#4f4a40', grass: '#5e4e70', dead: '#1e1a1c',
    },
    sky: '#080a0c', fog: '#0c120f', mist: ['#263428', '#8a9a7c'],
    sea: ['#0c1510', '#17291f', '#20362a', '#a6c79a', '#2e4a38'],
    props: [mushrooms, fungalPods, cocoon, mushrooms],
    density: 0.5,
    mangrove: (seed) => mushrooms(seed, 1.7),
    sea_props: [sometimes(0.14, sporeRaft)],
    cityDecor: (seed) => {
      const g = mushrooms(seed, 0.7);
      g.position.set(0.3, 0, -0.3);
      return g;
    },
  },
  recifs: {
    name: 'Le Cimetière des navires', sub: 'Aucune coque ne quitte ces récifs',
    palette: {
      basalt: '#2a2420', basaltDark: '#1c1815', basaltLedge: '#362e28', top: '#3a332b', moss: '#5a3a26', pebble: '#4a4038',
      stone: '#463e37', stoneDark: '#332c27', slate: '#4e2e22', plaster: '#5a5044', wood: '#3a2618', woodDark: '#24170e', grass: '#5c4e3a',
    },
    sky: '#0b0a09', fog: '#13110e', mist: ['#2f2b25', '#8f8574'],
    sea: ['#10100e', '#211f1b', '#2e2b24', '#b6a688', '#3e392e'],
    props: [whaleRibs, buriedBow, barrels, whaleRibs],
    density: 0.45,
    mangrove: mastForest,
    sea_props: [sometimes(0.14, sunkenMast), sometimes(0.09, halfHull)],
    cityDecor: (seed) => {
      const g = barrels(seed);
      g.position.set(-0.3, 0, -0.28);
      return g;
    },
  },
  cratere: {
    name: 'R’lyeh', sub: 'Au centre, le Dormeur rêve',
    palette: {
      basalt: '#18231d', basaltDark: '#101812', basaltLedge: '#1f2e25', top: '#203026', moss: '#365a3c', pebble: '#2e4034',
      stone: '#26382e', stoneDark: '#1a2a22', slate: SLIME, plaster: '#34463a', grass: '#2f4a30', dead: '#141c17',
    },
    sky: '#040a08', fog: '#06110c', mist: ['#173327', '#6e9f84'],
    sea: ['#071711', '#0f2f24', '#164031', '#8fd1a8', '#1f4a38'],
    props: [crookedMonolith, falseDoor, eyeSlab, crookedMonolith],
    density: 0.45,
    mangrove: groundTentacles,
    sea_props: [(seed, t) => (t.terrain === 'deep' && rng(seed * 5)() < 0.08 ? drownedPillars(seed) : null)],
    cityDecor: (seed) => {
      const g = crookedMonolith(seed);
      g.scale.setScalar(0.6);
      g.position.set(0.34, 0, -0.32);
      return g;
    },
    centerpiece: sleeper,
  },
};

// Applique la matière d'un thème à toute la partie : les modèles construits
// ensuite (terrain, cités, ports, vignettes) prennent sa pierre et son bois.
const ORIGINAL = { ...C };
export let currentTheme = THEMES.archipel;
export function applyTheme(theme) {
  currentTheme = theme ?? THEMES.archipel;
  Object.assign(C, ORIGINAL, currentTheme.palette);
}

// Décor d'une terre nue, ou rien.
export function themeProp(seed, theme = currentTheme) {
  const r = rng(seed * 13 + 5);
  if (r() > (theme.density ?? 0.34)) return null;
  const list = theme.props;
  return list[Math.floor(r() * list.length)](seed);
}

// Décor d'une eau libre, ou rien.
export function themeSeaProp(seed, tile, theme = currentTheme) {
  for (const make of theme.sea_props ?? []) {
    const g = make(seed, tile);
    if (g) return g;
  }
  return null;
}

// La forêt d'une case de mangrove : celle du thème, ou la mangrove morte.
export function themeMangrove(seed, fallback, theme = currentTheme) {
  return theme.mangrove ? theme.mangrove(seed) : fallback(seed);
}
