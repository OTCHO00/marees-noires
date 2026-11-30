// Bâtiments des cités et décors des terres. Chaque cité compose ses
// bâtiments selon son niveau (maisons, halle des veilles, fumoir, hangar à
// barques, puits, réverbères) ; les terres nues reçoivent parfois des ruines,
// des menhirs, une ancre échouée, une cabane abandonnée ou un cairn. Aucun
// signe religieux : les cultes ne vénèrent que la lumière et la mer.
// On trouve aussi ici les constructions du joueur : port et fanal.
import * as THREE from 'three';
import { C, LAND_TOP, WATER_LEVEL, mat, glowMat, jitter, mesh, tube, gableRoof, house, tower, hull, rng } from './models.js';

// ---------- Bâtiments ----------

export function tallHouse(light, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const w = 0.17;
  const d = 0.16;
  g.add(mesh(jitter(new THREE.BoxGeometry(w + 0.02, 0.04, d + 0.02), 0.005, seed), mat(C.stoneDark), 0, 0.02, 0));
  g.add(mesh(new THREE.BoxGeometry(w, 0.16, d), mat(C.stone), 0, 0.12, 0));
  // L'étage déborde, à colombages.
  g.add(mesh(new THREE.BoxGeometry(w + 0.03, 0.13, d + 0.03), mat(C.plaster), 0, 0.265, 0));
  for (const sx of [-1, 0, 1]) g.add(mesh(new THREE.BoxGeometry(0.014, 0.13, 0.014), mat(C.woodDark), (sx * (w + 0.03)) / 2, 0.265, (d + 0.03) / 2));
  const roof = gableRoof(w + 0.03, d + 0.03, 0.17, C.slate);
  roof.position.y = 0.33;
  g.add(roof);
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.1, 0.04), mat(C.stone), -w * 0.25, 0.44, -d * 0.1));
  g.add(mesh(new THREE.BoxGeometry(0.045, 0.06, 0.01), glowMat(light, 2.2), 0.03, 0.27, (d + 0.03) / 2 + 0.005));
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.09, 0.01), mat(C.wood), -0.03, 0.085, d / 2 + 0.004));
  g.rotation.y = (Math.floor(r() * 4) * Math.PI) / 2;
  return g;
}

// Halle des veilles : un long bâtiment de pierre flanqué d'une tour de guet
// coiffée d'une cage à lanterne.
export function hall(light, seed) {
  const g = new THREE.Group();
  const w = 0.2;
  const d = 0.34;
  g.add(mesh(jitter(new THREE.BoxGeometry(w + 0.03, 0.04, d + 0.03), 0.006, seed), mat(C.stoneDark), 0, 0.02, 0));
  g.add(mesh(jitter(new THREE.BoxGeometry(w, 0.2, d, 1, 2, 2), 0.006, seed + 1), mat(C.stone), 0, 0.14, 0));
  const roof = gableRoof(w, d, 0.16, C.slate);
  roof.position.y = 0.24;
  g.add(roof);
  // Contreforts.
  for (const z of [-0.1, 0.04]) {
    for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.14, 0.04), mat(C.stoneDark), (sx * (w + 0.02)) / 2, 0.09, z));
  }
  // Tour de guet en façade, terrasse crénelée et cage à lanterne.
  const tz = d / 2 + 0.02;
  g.add(mesh(new THREE.BoxGeometry(0.11, 0.42, 0.11), mat(C.stone), 0, 0.23, tz));
  g.add(mesh(new THREE.BoxGeometry(0.14, 0.03, 0.14), mat(C.stoneDark), 0, 0.455, tz));
  for (const [x, z] of [[-0.055, -0.055], [0.055, -0.055], [-0.055, 0.055], [0.055, 0.055]]) {
    g.add(mesh(new THREE.BoxGeometry(0.03, 0.04, 0.03), mat(C.stone), x, 0.49, tz + z));
  }
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.07, 0.05), glowMat(light, 3.2), 0, 0.52, tz));
  for (const [x, z] of [[-0.03, -0.03], [0.03, -0.03], [-0.03, 0.03], [0.03, 0.03]]) {
    g.add(mesh(new THREE.BoxGeometry(0.008, 0.08, 0.008), mat(C.iron), x, 0.52, tz + z));
  }
  const cap = new THREE.ConeGeometry(0.045, 0.05, 4);
  cap.rotateY(Math.PI / 4);
  g.add(mesh(cap, mat(C.iron), 0, 0.585, tz));
  // Fenêtres étroites allumées.
  g.add(mesh(new THREE.BoxGeometry(0.03, 0.07, 0.01), glowMat(light, 2.2), 0, 0.28, tz + 0.057));
  for (const z of [-0.09, 0.05]) g.add(mesh(new THREE.BoxGeometry(0.01, 0.07, 0.03), glowMat(light, 2), w / 2 + 0.003, 0.15, z));
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.08, 0.01), mat(C.wood), 0, 0.06, tz + 0.057));
  return g;
}

function smokehouse(light, seed) {
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.BoxGeometry(0.14, 0.12, 0.13), 0.008, seed), mat(C.wood), 0, 0.06, 0));
  const roof = gableRoof(0.14, 0.13, 0.08, C.woodDark);
  roof.position.y = 0.12;
  g.add(roof);
  g.add(mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.1, 6), mat(C.stone), 0.04, 0.2, 0));
  g.add(mesh(new THREE.SphereGeometry(0.012, 5, 4), glowMat('#ff8a3d', 3), 0.04, 0.25, 0));
  // Séchoir à poissons.
  for (const x of [0.12, 0.26]) g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), mat(C.woodDark), x, 0.08, 0.04));
  const bar = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 4), mat(C.woodDark), 0.19, 0.155, 0.04);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const x of [0.15, 0.19, 0.23]) {
    const fish = new THREE.ConeGeometry(0.012, 0.06, 4);
    fish.rotateX(Math.PI);
    g.add(mesh(fish, mat('#5a5f58'), x, 0.12, 0.04));
  }
  g.add(mesh(new THREE.BoxGeometry(0.03, 0.04, 0.01), glowMat(light, 1.8), -0.03, 0.07, 0.07));
  return g;
}

function boathouse(light, seed) {
  const g = new THREE.Group();
  const w = 0.34;
  const d = 0.2;
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(w, 0.12, 0.015), mat(C.wood), 0, 0.06, (sx * d) / 2));
  g.add(mesh(new THREE.BoxGeometry(0.015, 0.12, d), mat(C.wood), -w / 2, 0.06, 0));
  const roof = gableRoof(d, w, 0.08, C.slate);
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 0.12;
  g.add(roof);
  const boat = hull(0.24, 0.1, 0.05);
  boat.position.set(0.02, 0.0, 0);
  g.add(boat);
  g.add(mesh(new THREE.BoxGeometry(0.03, 0.035, 0.01), glowMat(light, 2), -0.08, 0.08, d / 2 + 0.008));
  g.add(mesh(jitter(new THREE.BoxGeometry(0.07, 0.04, 0.09), 0.01, seed), mat(C.woodDark), w / 2 - 0.02, 0.02, -0.12));
  return g;
}

function well(seed) {
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.05, 0.055, 0.06, 8), 0.006, seed), mat(C.stone), 0, 0.03, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.01, 8), mat('#020404'), 0, 0.062, 0));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.012, 0.12, 0.012), mat(C.woodDark), sx * 0.045, 0.1, 0));
  const roof = gableRoof(0.12, 0.08, 0.05, C.woodDark);
  roof.rotation.y = Math.PI / 2;
  roof.position.y = 0.16;
  g.add(roof);
  return g;
}

export function lampPost(light) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.26, 5), mat(C.iron), 0, 0.13, 0));
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.045, 0.035), glowMat(light, 3.5), 0, 0.28, 0));
  g.add(mesh(new THREE.ConeGeometry(0.03, 0.03, 4), mat(C.iron), 0, 0.315, 0));
  return g;
}

// Emplacements (x, z) autour du centre ; les grands bâtiments vont au fond
// (côté opposé à la caméra) pour ne pas masquer le reste.
const BACK = [[-0.27, -0.27], [0.29, -0.25]];
const FRONT = [[-0.29, 0.22], [0.26, 0.26], [0.02, 0.35], [-0.36, -0.02], [0.36, 0.02]];

export function city({ level = 1, capital = false, color = '#E8A33D', light = '#F5C26B', seed = 1 } = {}) {
  const r = rng(seed * 31 + 7);
  const g = new THREE.Group();
  const place = (obj, [x, z], rot = 0, scale = 1) => {
    obj.position.set(x, LAND_TOP, z);
    obj.scale.multiplyScalar(scale);
    obj.rotation.y += rot;
    g.add(obj);
  };
  // Grands bâtiments selon le niveau.
  const big = [];
  if (level >= 3) big.push((s) => hall(light, s));
  if (level >= 4) big.push(r() > 0.5 ? (s) => boathouse(light, s) : (s) => smokehouse(color, s));
  if (level >= 6) big.push((s) => hall(color, s));
  big.slice(0, BACK.length).forEach((make, i) => place(make(seed + i * 5), BACK[i], i === 1 ? Math.PI / 2 : 0, capital ? 0.8 : 0.9));
  // Maisons et petits bâtiments sur les emplacements restants.
  const free = [...BACK.slice(big.length), ...FRONT];
  const count = Math.min(free.length, level + 1);
  for (let i = 0; i < count; i++) {
    const kind = r();
    const s = seed + i * 11;
    const lit = i % 3 === 2 ? light : color;
    let b;
    if (level >= 2 && kind < 0.3) b = tallHouse(lit, s);
    else if (level >= 3 && kind > 0.85) b = smokehouse(lit, s);
    else b = house(lit, s, { w: 0.2 + r() * 0.06, d: 0.18 + r() * 0.04, h: 0.15 + r() * 0.06 });
    place(b, free[i], 0, capital ? 0.82 : 0.92);
  }
  if (level >= 2) place(well(seed), [0.13, 0.12]);
  for (let i = 0; i < Math.min(3, level - 1); i++) place(lampPost(light), [[-0.12, 0.18], [0.18, -0.1], [-0.18, -0.08]][i]);
  if (capital) {
    place(tower(light), [0, -0.02]);
  } else {
    // Fanal sur un mât.
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.5, 5), mat(C.wood), 0.02, LAND_TOP + 0.25, 0));
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.07, 0.06), glowMat(light, 4), 0.02, LAND_TOP + 0.52, 0));
    const lamp = new THREE.PointLight(color, 2, 2.6, 1.8);
    lamp.position.set(0.02, LAND_TOP + 0.55, 0);
    g.add(lamp);
  }
  const plaza = jitter(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 7), 0.01, seed);
  g.add(mesh(plaza, mat(C.stoneDark), 0, LAND_TOP + 0.005, 0));
  return g;
}

// ---------- Décors des terres nues ----------

function ruins(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const walls = [[-0.15, -0.1, 0.3, 0.16, 0], [0.05, 0.12, 0.22, 0.1, Math.PI / 2]];
  for (const [x, z, w, h, rot] of walls) {
    const wall = mesh(jitter(new THREE.BoxGeometry(w, h, 0.05, 3, 2, 1), 0.02, seed + x * 10), mat(C.stone), x, LAND_TOP + h / 2, z);
    wall.rotation.y = rot;
    g.add(wall);
    // Arche brisée.
    const arch = mesh(new THREE.TorusGeometry(0.05, 0.015, 4, 6, Math.PI * 0.7), mat(C.stone), x, LAND_TOP + h, z);
    arch.rotation.y = rot;
    g.add(arch);
  }
  for (let i = 0; i < 5; i++) {
    const s = 0.02 + r() * 0.03;
    g.add(mesh(jitter(new THREE.BoxGeometry(s * 2, s, s * 1.5), s * 0.3, seed + i), mat(C.stoneDark), (r() - 0.5) * 0.6, LAND_TOP + s / 2, (r() - 0.5) * 0.6));
  }
  return g;
}

function menhirs(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const h = 0.22 + r() * 0.2;
    const stone = mesh(jitter(new THREE.BoxGeometry(0.07, h, 0.05, 1, 3, 1), 0.015, seed + i), mat(i % 2 ? C.stone : C.stoneDark), (r() - 0.5) * 0.5, LAND_TOP + h / 2 - 0.02, (r() - 0.5) * 0.5);
    stone.rotation.set((r() - 0.5) * 0.2, r() * Math.PI, (r() - 0.5) * 0.25);
    g.add(stone);
  }
  // Une rune pâle sur la plus grande pierre.
  g.add(mesh(new THREE.BoxGeometry(0.012, 0.04, 0.012), glowMat('#7FD1B9', 1.6), g.children[0].position.x, LAND_TOP + 0.14, g.children[0].position.z + 0.03));
  return g;
}

// Une ancre rouillée échouée dans la lande, une lanterne accrochée au jas.
function anchor(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const a = new THREE.Group();
  const rust = mat('#5b4434', { roughness: 0.8 });
  a.add(mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.3, 6), rust, 0, 0.15, 0));
  a.add(mesh(new THREE.TorusGeometry(0.025, 0.007, 4, 10), rust, 0, 0.32, 0));
  const arms = new THREE.TorusGeometry(0.09, 0.013, 4, 12, Math.PI);
  arms.rotateZ(Math.PI);
  a.add(mesh(arms, rust, 0, 0.05, 0));
  for (const sx of [-1, 1]) {
    const fluke = new THREE.ConeGeometry(0.022, 0.05, 3);
    a.add(mesh(fluke, rust, sx * 0.09, 0.07, 0));
  }
  a.position.set(0.08, LAND_TOP - 0.03, -0.06);
  a.rotation.set(0.35, r() * Math.PI, 0.2);
  g.add(a);
  // Chaîne qui serpente dans l'herbe.
  g.add(tube([[0.08, LAND_TOP + 0.01, -0.06], [-0.05, LAND_TOP + 0.01, 0.04], [-0.12, LAND_TOP + 0.01, -0.06], [-0.22, LAND_TOP + 0.01, 0.02]], 0.007, '#4a3b30', 10));
  g.add(mesh(new THREE.SphereGeometry(0.008, 4, 3), glowMat('#F5C26B', 4), 0.1, LAND_TOP + 0.08, 0.0));
  return g;
}

function shack(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.BoxGeometry(0.16, 0.1, 0.13), 0.012, seed), mat(C.wood), 0, LAND_TOP + 0.05, 0));
  const roof = gableRoof(0.16, 0.13, 0.07, C.woodDark);
  roof.position.y = LAND_TOP + 0.1;
  roof.rotation.z = 0.25; // effondré d'un côté
  g.add(roof);
  for (let i = 0; i < 3; i++) {
    const plank = mesh(new THREE.BoxGeometry(0.12, 0.01, 0.025), mat(C.wood), 0.14 + r() * 0.1, LAND_TOP + 0.01, (r() - 0.5) * 0.3);
    plank.rotation.y = r() * Math.PI;
    g.add(plank);
  }
  g.rotation.y = r() * Math.PI * 2;
  return g;
}

function cairn(seed) {
  const g = new THREE.Group();
  let y = LAND_TOP;
  for (let i = 0; i < 4; i++) {
    const s = 0.06 - i * 0.012;
    g.add(mesh(jitter(new THREE.DodecahedronGeometry(s, 0), s * 0.25, seed + i), mat(i % 2 ? C.stone : C.stoneDark), 0.12 + (i % 2) * 0.01, y + s * 0.7, -0.1));
    y += s * 1.2;
  }
  return g;
}

const PROPS = [ruins, menhirs, anchor, shack, cairn];

// Un décor (ou rien) pour une case de terre nue, de façon stable.
export function landProp(seed) {
  const r = rng(seed * 13 + 5);
  if (r() > 0.32) return null;
  return PROPS[Math.floor(r() * PROPS.length)](seed);
}

// ---------- Constructions du joueur ----------

// Port : un ponton de planches sur pilotis, des bittes d'amarrage, des
// cordages et deux lanternes. Posé sur une case d'eau.
export function port(light, seed = 1) {
  const r = rng(seed * 5 + 3);
  const g = new THREE.Group();
  const deck = WATER_LEVEL + 0.07;
  // Ponton principal (vers la terre, côté -x) et embarcadère en équerre.
  for (const [x, z, w, d] of [[-0.12, 0, 0.62, 0.2], [0.14, 0.16, 0.16, 0.36]]) {
    const planks = Math.round(w / 0.055);
    for (let i = 0; i < planks; i++) {
      const px = x - w / 2 + (i + 0.5) * (w / planks);
      const plank = mesh(new THREE.BoxGeometry(w / planks - 0.006, 0.018, d), mat(i % 3 ? C.wood : C.woodDark), px, deck + (r() - 0.5) * 0.006, z);
      plank.rotation.y = (r() - 0.5) * 0.04;
      g.add(plank);
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.add(mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.22, 5), mat(C.woodDark), x + (sx * w) / 2.2, deck - 0.09, z + (sz * d) / 2.2));
    }
  }
  // Bittes, cordages et caisses.
  for (const [x, z] of [[0.04, -0.08], [0.2, 0.3]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.05, 6), mat(C.iron), x, deck + 0.035, z));
    const coil = mesh(new THREE.TorusGeometry(0.03, 0.008, 4, 10), mat('#8a7a5a'), x - 0.05, deck + 0.015, z);
    coil.rotation.x = Math.PI / 2;
    g.add(coil);
  }
  g.add(mesh(jitter(new THREE.BoxGeometry(0.07, 0.06, 0.07), 0.006, seed), mat(C.woodDark), -0.3, deck + 0.04, 0.05));
  // Deux lanternes sur des perches.
  for (const [x, z] of [[-0.02, 0.09], [0.21, 0.32]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.22, 4), mat(C.woodDark), x, deck + 0.11, z));
    g.add(mesh(new THREE.BoxGeometry(0.032, 0.04, 0.032), glowMat(light, 3.5), x, deck + 0.23, z));
  }
  const lamp = new THREE.PointLight(light, 1.4, 2, 1.8);
  lamp.position.set(0.1, deck + 0.3, 0.2);
  g.add(lamp);
  return g;
}

// Fanal : un petit phare de pierre trapu, sa lanterne à la couleur du culte.
export function fanal({ color = '#E8A33D', light = '#F5C26B', seed = 1 } = {}) {
  const r = rng(seed * 7 + 1);
  const g = new THREE.Group();
  const base = jitter(new THREE.CylinderGeometry(0.15, 0.18, 0.06, 8), 0.01, seed);
  g.add(mesh(base, mat(C.stoneDark), 0, LAND_TOP + 0.03, 0));
  const shaft = jitter(new THREE.CylinderGeometry(0.075, 0.105, 0.42, 8, 3), 0.006, seed + 1);
  g.add(mesh(shaft, mat(C.stone), 0, LAND_TOP + 0.27, 0));
  // Bandes sombres et porte.
  for (const y of [0.17, 0.33]) g.add(mesh(new THREE.CylinderGeometry(0.098 - y * 0.06, 0.1 - y * 0.06, 0.03, 8), mat(C.stoneDark), 0, LAND_TOP + y, 0));
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.08, 0.01), mat(C.wood), 0, LAND_TOP + 0.1, 0.1));
  // Galerie, lanterne et toit.
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 8), mat(C.iron), 0, LAND_TOP + 0.49, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8), glowMat(light, 4), 0, LAND_TOP + 0.54, 0));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    g.add(mesh(new THREE.BoxGeometry(0.008, 0.09, 0.008), mat(C.iron), Math.cos(a) * 0.058, LAND_TOP + 0.54, Math.sin(a) * 0.058));
  }
  g.add(mesh(new THREE.ConeGeometry(0.075, 0.08, 8), mat(C.iron), 0, LAND_TOP + 0.62, 0));
  // Quelques pierres et une caisse au pied.
  for (let i = 0; i < 3; i++) {
    const s = 0.025 + r() * 0.02;
    g.add(mesh(jitter(new THREE.DodecahedronGeometry(s, 0), s * 0.3, seed + i), mat(C.stoneDark), (r() - 0.5) * 0.5, LAND_TOP + s * 0.5, 0.15 + r() * 0.15));
  }
  const lamp = new THREE.PointLight(color, 2.2, 2.8, 1.8);
  lamp.position.set(0, LAND_TOP + 0.56, 0);
  g.add(lamp);
  return g;
}

// ---------- Ruines, routes, fumoir, fonderie ----------

// Une ruine à fouiller : arches brisées et une lueur pâle qui appelle.
export function ruinSite(seed, { water = false } = {}) {
  const r = rng(seed * 3 + 1);
  const g = new THREE.Group();
  const base = water ? WATER_LEVEL - 0.05 : LAND_TOP;
  for (const [x, z, h, rot] of [[-0.12, -0.05, 0.3, 0.2], [0.12, 0.04, 0.22, -0.3], [0.0, 0.16, 0.16, 1.2]]) {
    const pillar = mesh(jitter(new THREE.BoxGeometry(0.07, h, 0.07, 1, 2, 1), 0.01, seed + x * 10), mat(C.stone), x, base + h / 2, z);
    pillar.rotation.set((r() - 0.5) * 0.3, rot, (r() - 0.5) * 0.3);
    g.add(pillar);
  }
  const arch = mesh(new THREE.TorusGeometry(0.12, 0.025, 4, 8, Math.PI), mat(C.stoneDark), 0, base + 0.3, -0.02);
  arch.rotation.z = 0.15;
  g.add(arch);
  // La lueur qui signale qu'on peut fouiller.
  g.add(Object.assign(mesh(new THREE.OctahedronGeometry(0.035, 0), glowMat('#cfe3dc', 3), 0, base + 0.2, 0.02), { userData: { anim: { kind: 'spin', speed: 1.2 } } }));
  const l = new THREE.PointLight('#9fc3c9', 0.8, 1.4, 2);
  l.position.set(0, base + 0.25, 0.05);
  g.add(l);
  return g;
}

// Pavés d'une route : une dalle au centre et un chemin vers chaque voisin
// qui a lui aussi une route (ou un phare). `links` : directions [dx, dy].
export function road(links, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const y = LAND_TOP + 0.012;
  const paving = mat('#5a5a50');
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.15, 0.16, 0.02, 7), 0.01, seed), paving, 0, y, 0));
  for (const [dx, dy] of links) {
    const len = Math.hypot(dx, dy) * 0.5;
    const seg = mesh(jitter(new THREE.BoxGeometry(0.18, 0.018, len, 1, 1, 3), 0.008, seed + dx * 3 + dy), paving, (dx * 0.5) / 2, y, (dy * 0.5) / 2);
    seg.rotation.y = Math.atan2(dx, dy);
    g.add(seg);
    // Quelques pavés plus sombres.
    for (let i = 0; i < 2; i++) {
      const k = 0.2 + r() * 0.6;
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.022, 0.05), mat('#45463e'), dx * 0.5 * k + (r() - 0.5) * 0.06, y + 0.002, dy * 0.5 * k + (r() - 0.5) * 0.06));
    }
  }
  return g;
}

// Fumoir : une cabane de bois noirci, des claies de poissons et de goémon.
export function fumoirBuilding(light, seed) {
  const g = new THREE.Group();
  const shed = smokehouse(light, seed);
  shed.scale.setScalar(1.5);
  shed.position.set(-0.08, LAND_TOP, -0.05);
  g.add(shed);
  for (const x of [0.16, 0.3]) g.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.2, 4), mat(C.woodDark), x, LAND_TOP + 0.1, 0.2));
  const bar = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), mat(C.woodDark), 0.23, LAND_TOP + 0.19, 0.2);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const x of [0.18, 0.23, 0.28]) {
    const kelp = new THREE.ConeGeometry(0.012, 0.09, 4);
    kelp.rotateX(Math.PI);
    g.add(mesh(kelp, mat(x === 0.23 ? '#4f6e45' : '#7c8478'), x, LAND_TOP + 0.14, 0.2));
  }
  // De la fumée qui monte (des boules qui respirent).
  for (let i = 0; i < 3; i++) {
    g.add(Object.assign(mesh(new THREE.SphereGeometry(0.04 + i * 0.015, 7, 5), mat('#5a5f5c', { transparent: true, opacity: 0.45 }), -0.02 + i * 0.03, LAND_TOP + 0.42 + i * 0.09, -0.05), { userData: { anim: { kind: 'breathe', speed: 0.8 + i * 0.3, amp: 0.25 } } }));
  }
  return g;
}

// Fonderie de jais : un four de pierre à la gueule rougeoyante et sa cheminée.
export function fonderieBuilding(light, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8, 2), 0.012, seed), mat(C.stone), 0, LAND_TOP + 0.12, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.34, 6), mat(C.stoneDark), 0.08, LAND_TOP + 0.38, -0.06));
  g.add(mesh(new THREE.BoxGeometry(0.09, 0.08, 0.02), glowMat('#ff7a3d', 3.5), 0, LAND_TOP + 0.08, 0.18));
  g.add(Object.assign(mesh(new THREE.SphereGeometry(0.03, 6, 5), glowMat('#ff9a5d', 2), 0.08, LAND_TOP + 0.58, -0.06), { userData: { anim: { kind: 'breathe', speed: 2.4, amp: 0.3 } } }));
  // Un tas de jais à côté.
  for (let i = 0; i < 5; i++) {
    g.add(mesh(new THREE.OctahedronGeometry(0.025 + r() * 0.015, 0), mat('#0a0a0d', { roughness: 0.25, metalness: 0.4 }), 0.22 + (r() - 0.5) * 0.1, LAND_TOP + 0.02, 0.15 + (r() - 0.5) * 0.1));
  }
  const l = new THREE.PointLight('#ff7a3d', 1.4, 1.6, 2);
  l.position.set(0, LAND_TOP + 0.12, 0.28);
  g.add(l);
  return g;
}

// Ornements d'un phare : remparts, monuments et bannières d'ambassade.
export function cityExtras({ wall = false, monuments = 0, embassies = [], seed = 1 } = {}) {
  const g = new THREE.Group();
  if (wall) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const seg = mesh(jitter(new THREE.BoxGeometry(0.3, 0.1, 0.05), 0.01, seed + i), mat(C.stoneDark), Math.cos(a) * 0.46, LAND_TOP + 0.05, Math.sin(a) * 0.46);
      seg.rotation.y = -a + Math.PI / 2;
      g.add(seg);
    }
  }
  for (let i = 0; i < Math.min(monuments, 3); i++) {
    const x = -0.38 + i * 0.1;
    g.add(mesh(new THREE.ConeGeometry(0.04, 0.42, 4), mat(C.stone), x, LAND_TOP + 0.21, 0.36));
    g.add(mesh(new THREE.SphereGeometry(0.018, 6, 5), glowMat('#e7e2d6', 2.5), x, LAND_TOP + 0.44, 0.36));
  }
  embassies.forEach((color, i) => {
    const x = 0.36 - i * 0.08;
    g.add(mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.34, 4), mat(C.woodDark), x, LAND_TOP + 0.17, -0.36));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.06), mat(color, { side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.4 }));
    flag.position.set(x + 0.04, LAND_TOP + 0.3, -0.36);
    flag.userData.anim = { kind: 'flutter', speed: 2, amp: 0.2 };
    g.add(flag);
  });
  return g;
}
