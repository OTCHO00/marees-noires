// Fidèles et navires, d'après la planche « Personnages » retenue :
// chaque classe a sa propre forme, sa taille et sa matière ; la couleur du
// culte n'est portée que par la lumière.
//   Acolyte    — tête-méduse          Guetteur — vigie sur échasses
//   Harponneur — masque de baleine    Gardien  — masse aux mille yeux
//   Mortier    — gueule-canon         Barque   — esquif de roseaux
//   Navire noir — vaisseau-squelette  Nef abyssale — navire après sa seconde mue
//   Tentacule  — bras du Kraken
// Les unités regardent vers +z (vers la caméra) ; les navires avancent vers +x.
import * as THREE from 'three';
import {
  C, WATER_LEVEL, mat, glowMat, jitter, mesh, tube, lantern, hull, hoodedFigure, baseRing, tatteredSail, rng, mix,
} from './models.js';

// Palette des fidèles. Le style de chaque culte (skins.js) la remplace le
// temps de construire un modèle.
export const K = {
  bone: '#d8cfb6',
  boneDark: '#b8ae94',
  flesh: '#1e2a28',
  fleshDark: '#121a19',
  robe: '#1a2321',
  coat: '#26302e', // manteau du guetteur
  hide: '#2c3a2e', // corps du harponneur
  sail: '#6b5a4a', // voiles de peau
  sailDark: '#4e3f36',
  accent: '#6e3329', // écharpe
};

function light(color, intensity, distance, x, y, z) {
  const l = new THREE.PointLight(color, intensity, distance, 1.8);
  l.position.set(x, y, z);
  return l;
}

// Marque une partie comme animée ; `animateParts` la fera bouger.
function anim(obj, params) {
  obj.userData.anim = params;
  return obj;
}

// Matériau lumineux et translucide (cloche de méduse).
function jellyMat(color) {
  return mat(color, {
    emissive: color, emissiveIntensity: 0.9, transparent: true, opacity: 0.7, roughness: 0.25, side: THREE.DoubleSide,
  });
}

// ---------- Acolyte : tête-méduse ----------

function acolyte(color, glow) {
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.ConeGeometry(0.1, 0.32, 8, 3), 0.008, 3), mat(K.robe), 0, 0.16, 0));
  g.add(mesh(new THREE.SphereGeometry(0.075, 8, 6), mat(K.robe), 0, 0.29, 0));
  g.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), mat('#2a3532'), -0.025, 0.19, 0.075));
  g.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), mat('#222c2a'), 0.025, 0.19, 0.078));
  // Cloche de méduse à la place de la tête.
  // La cloche palpite comme une méduse qui nage.
  const head = anim(new THREE.Group(), { kind: 'breathe', speed: 2.2, amp: 0.07 });
  head.position.y = 0.34;
  const bell = new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  head.add(mesh(bell, jellyMat(color)));
  head.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), glowMat(glow, 2.6), 0, 0.03, 0));
  for (const dx of [-0.035, 0.035]) head.add(mesh(new THREE.SphereGeometry(0.012, 6, 4), mat('#050909'), dx, 0.04, 0.105));
  g.add(head);
  // Filaments qui retombent sur la robe et ondulent.
  const filaments = anim(new THREE.Group(), { kind: 'sway', speed: 1.6, amp: 0.1 });
  filaments.position.y = 0.35;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 0.105;
    const z = Math.sin(a) * 0.105;
    const f = tube([[x, 0, z], [x * 1.1, -0.07, z * 1.1], [x * 0.95, -0.15, z * 0.95], [x * 1.15, -0.25, z * 1.15]], 0.005, color, 8);
    f.material = glowMat(color, 1.1);
    filaments.add(f);
  }
  g.add(filaments);
  g.add(light(color, 1.7, 2.2, 0, 0.38, 0.05));
  return g;
}

// ---------- Guetteur : vigie sur échasses ----------

function guetteur(color, glow) {
  // Il oscille en permanence sur ses échasses, et davantage en marchant.
  const g = anim(new THREE.Group(), { kind: 'teeter', speed: 1.2, amp: 0.025 });
  for (const sx of [-1, 1]) {
    const stilt = mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.46, 5), mat(sx < 0 ? '#3a2a1c' : C.wood), sx * 0.045, 0.23, 0);
    stilt.rotation.z = sx * 0.05;
    g.add(stilt);
    g.add(mesh(new THREE.BoxGeometry(0.05, 0.015, 0.06), mat(C.woodDark), sx * 0.05, 0.008, 0.01));
    g.add(mesh(new THREE.BoxGeometry(0.035, 0.12, 0.035), mat(K.robe), sx * 0.035, 0.44, 0));
  }
  g.add(mesh(new THREE.BoxGeometry(0.11, 0.015, 0.015), mat(C.woodDark), 0, 0.22, 0));
  // Manteau court et écharpe qui flotte.
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.065, 0.09, 0.22, 7, 2), 0.006, 5), mat(K.coat), 0, 0.6, 0));
  const scarf = anim(new THREE.Group(), { kind: 'flutter', speed: 3.2, amp: 0.35 });
  scarf.position.set(0, 0.7, -0.03);
  scarf.add(tube([[0, 0, 0], [-0.08, 0, -0.07], [-0.16, -0.06, -0.09], [-0.22, -0.1, -0.05]], 0.014, K.accent, 10));
  g.add(scarf);
  g.add(tube([[0.06, 0.68, 0], [0.12, 0.6, 0.06], [0.13, 0.52, 0.1]], 0.016, K.robe, 6));
  g.add(tube([[-0.06, 0.68, 0], [-0.1, 0.6, 0.04]], 0.016, K.coat, 4));
  const spyglass = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.1, 6), mat('#8f9a94', { metalness: 0.5, roughness: 0.4 }), 0.14, 0.52, 0.14);
  spyglass.rotation.x = Math.PI / 2.4;
  g.add(spyglass);
  // Tête enfermée dans une cage-lanterne.
  g.add(mesh(new THREE.BoxGeometry(0.075, 0.09, 0.075), glowMat(glow, 4), 0, 0.78, 0));
  for (const [x, z] of [[-0.045, -0.045], [0.045, -0.045], [-0.045, 0.045], [0.045, 0.045]]) {
    g.add(mesh(new THREE.BoxGeometry(0.012, 0.11, 0.012), mat(C.iron), x, 0.78, z));
  }
  for (const y of [0.73, 0.83]) g.add(mesh(new THREE.BoxGeometry(0.1, 0.01, 0.1), mat(C.iron), 0, y, 0));
  const roof = new THREE.ConeGeometry(0.075, 0.06, 4);
  roof.rotateY(Math.PI / 4);
  g.add(mesh(roof, mat(C.iron), 0, 0.865, 0));
  for (const dx of [-0.016, 0.018]) g.add(mesh(new THREE.BoxGeometry(0.014, 0.014, 0.005), mat('#050909'), dx, 0.79, 0.039));
  g.add(light(color, 2, 2.6, 0, 0.8, 0.05));
  return g;
}

// ---------- Harponneur : masque de baleine ----------

function harponneur(color, glow) {
  // Lente respiration d'un corps massif.
  const g = anim(new THREE.Group(), { kind: 'teeter', speed: 0.9, amp: 0.012 });
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.095, 0.13, 0.3, 7, 2), 0.008, 7), mat(K.hide), 0, 0.15, 0));
  g.add(mesh(new THREE.BoxGeometry(0.24, 0.035, 0.13), mat('#6b5a3a'), 0, 0.3, 0));
  const chain = mesh(new THREE.TorusGeometry(0.045, 0.01, 4, 12), mat('#8f9a94', { metalness: 0.5, roughness: 0.45 }), -0.12, 0.16, 0.02);
  chain.rotation.y = Math.PI / 2;
  g.add(chain);
  // Crâne de baleine en guise de masque.
  const skull = new THREE.SphereGeometry(0.075, 10, 8);
  skull.scale(1, 1, 1.25);
  g.add(mesh(skull, mat(K.bone), 0, 0.37, 0.01));
  const snout = new THREE.ConeGeometry(0.045, 0.16, 6);
  snout.rotateX(Math.PI / 2);
  g.add(mesh(snout, mat(K.boneDark), 0, 0.34, 0.15));
  for (const dx of [-0.04, 0.04]) g.add(mesh(new THREE.SphereGeometry(0.016, 6, 4), glowMat(glow, 2), dx, 0.38, 0.075));
  for (let i = 0; i < 4; i++) {
    const tooth = new THREE.ConeGeometry(0.006, 0.02, 3);
    tooth.rotateX(Math.PI);
    g.add(mesh(tooth, mat(K.bone), -0.024 + i * 0.016, 0.31, 0.12 + i * 0.01));
  }
  // Harpon géant en travers.
  const shaft = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.78, 5), mat('#3a2a1c'), 0.04, 0.38, 0.06);
  shaft.rotation.z = -0.6;
  g.add(shaft);
  const head = new THREE.Group();
  head.add(mesh(new THREE.ConeGeometry(0.03, 0.1, 4), mat('#8f9a94', { metalness: 0.6, roughness: 0.35 }), 0, 0.05, 0));
  for (const sx of [-1, 1]) {
    const barb = mesh(new THREE.ConeGeometry(0.012, 0.05, 3), mat('#8f9a94', { metalness: 0.6, roughness: 0.35 }), sx * 0.025, 0.0, 0);
    barb.rotation.z = Math.PI + sx * 0.5;
    head.add(barb);
  }
  head.position.set(0.04 + Math.sin(0.6) * 0.39, 0.38 + Math.cos(0.6) * 0.39, 0.06);
  head.rotation.z = -0.6;
  g.add(head);
  g.add(light(color, 1, 1.5, 0, 0.4, 0.15));
  return g;
}

// ---------- Gardien : masse aux mille yeux ----------

function gardien(color, glow, seed) {
  const r = rng(seed * 7 + 1);
  const g = new THREE.Group();
  const center = new THREE.Vector3(0, 0.15, 0);
  const radii = new THREE.Vector3(0.24, 0.17, 0.2);
  const body = jitter(new THREE.SphereGeometry(1, 14, 10), 0.12, seed);
  body.scale(radii.x, radii.y, radii.z);
  g.add(anim(mesh(body, mat(K.flesh), center.x, center.y, center.z), { kind: 'breathe', speed: 1.1, amp: 0.05 }));
  for (const [x, y, z, s] of [[-0.18, 0.08, 0.06, 0.1], [0.17, 0.07, -0.04, 0.11], [0.06, 0.27, -0.08, 0.1], [-0.1, 0.24, 0.02, 0.08]]) {
    g.add(mesh(jitter(new THREE.SphereGeometry(s, 9, 7), s * 0.2, seed + x * 10), mat(r() > 0.5 ? K.flesh : K.fleshDark), x, y, z));
  }
  // Pseudopodes et débris pris dans la masse.
  for (const [at, pts, rad, col] of [
    [[-0.2, 0.18, 0.02], [[0, 0, 0], [-0.12, 0.08, 0.02], [-0.16, 0.18, -0.02], [-0.13, 0.24, -0.06]], 0.022, K.flesh],
    [[0.18, 0.2, -0.05], [[0, 0, 0], [0.1, 0.1, -0.05], [0.12, 0.18, -0.13]], 0.02, K.fleshDark],
  ]) {
    const pod = anim(new THREE.Group(), { kind: 'sway', speed: 0.9 + r(), amp: 0.2 });
    pod.position.set(...at);
    pod.add(tube(pts, rad, col, 10));
    g.add(pod);
  }
  const mast = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.3, 5), mat(C.woodDark), -0.06, 0.34, -0.1);
  mast.rotation.set(-0.4, 0, 0.5);
  g.add(mast);
  g.add(tube([[0.12, 0.05, 0.16], [0.17, 0.06, 0.22], [0.2, 0.02, 0.26]], 0.012, K.bone, 5));
  // Les yeux, posés à la surface, surtout vers l'avant.
  const pupil = mat('#050909');
  for (let i = 0; i < 14; i++) {
    const dir = new THREE.Vector3(r() * 2 - 1, r() * 1.4 - 0.2, r() * 1.2 - 0.1).normalize();
    const p = center.clone().add(dir.clone().multiply(radii).multiplyScalar(0.98));
    const size = 0.012 + r() * 0.028;
    const pale = r() > 0.75;
    // Chaque œil cligne à son propre rythme.
    const eye = anim(new THREE.Group(), { kind: 'blink', speed: 0.12 + r() * 0.22, phase: r() * 10 });
    eye.position.copy(p);
    eye.add(mesh(new THREE.SphereGeometry(size, 8, 6), glowMat(pale ? '#7FD1B9' : color, pale ? 1.4 : 1.8)));
    const q = dir.clone().multiplyScalar(size * 0.75);
    eye.add(mesh(new THREE.SphereGeometry(size * 0.45, 6, 4), pupil, q.x, q.y, q.z));
    g.add(eye);
  }
  g.add(light(color, 1.4, 1.8, 0, 0.3, 0.3));
  return g;
}

// ---------- Mortier : gueule-canon ----------

function mortier(color, glow) {
  const g = new THREE.Group();
  // Traîneau.
  g.add(mesh(new THREE.BoxGeometry(0.28, 0.035, 0.5), mat('#2a1d14'), 0, 0.05, 0));
  for (const sx of [-1, 1]) g.add(tube([[sx * 0.13, 0.02, -0.26], [sx * 0.13, 0.015, 0.2], [sx * 0.13, 0.05, 0.3]], 0.012, C.woodDark, 6));
  // Bête des grands fonds, gueule béante vers l'avant.
  const head = jitter(new THREE.SphereGeometry(1, 14, 10), 0.08, 9);
  head.scale(0.17, 0.15, 0.22);
  g.add(mesh(head, mat(K.flesh), 0, 0.22, -0.02));
  // Mâchoire inférieure qui s'ouvre et se referme lentement.
  const jaw = anim(new THREE.Group(), { kind: 'jaw', speed: 0.8, amp: 0.2 });
  jaw.position.set(0, 0.15, -0.12);
  const jawGeo = jitter(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0.05, 10);
  jawGeo.scale(0.16, 0.08, 0.2);
  jaw.add(mesh(jawGeo, mat(K.fleshDark), 0, -0.02, 0.16));
  g.add(jaw);
  const maw = new THREE.SphereGeometry(1, 12, 8);
  maw.scale(0.11, 0.07, 0.04);
  g.add(mesh(maw, mat('#050909'), 0, 0.17, 0.19));
  for (let i = 0; i < 7; i++) {
    const a = -0.9 + (i / 6) * 1.8;
    const up = new THREE.ConeGeometry(0.008, 0.04, 3);
    jaw.add(mesh(up, mat(K.bone), Math.sin(a) * 0.1, -0.02, 0.29 + Math.cos(a) * 0.03));
    const down = new THREE.ConeGeometry(0.009, 0.045, 3);
    down.rotateX(Math.PI);
    g.add(mesh(down, mat(K.bone), Math.sin(a) * 0.1, 0.21, 0.18 + Math.cos(a) * 0.03));
  }
  for (const sx of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.018, 6, 4), glowMat(glow, 3), sx * 0.12, 0.26, 0.09));
  // Leurre lumineux au bout d'une tige.
  const lure = anim(new THREE.Group(), { kind: 'sway', speed: 1.3, amp: 0.12 });
  lure.position.set(0, 0.34, -0.06);
  lure.add(tube([[0, 0, 0], [0, 0.14, 0.06], [0, 0.16, 0.2], [0, 0.1, 0.3]], 0.01, K.flesh, 10));
  lure.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), glowMat(glow, 5), 0, 0.08, 0.31));
  g.add(lure);
  // Chaînes et dompteur.
  for (const sx of [-1, 1]) g.add(tube([[sx * 0.14, 0.06, -0.2], [sx * 0.16, 0.2, -0.08], [sx * 0.12, 0.3, 0.02]], 0.007, '#8f9a94', 6));
  const handler = hoodedFigure(color, { height: 0.26, width: 0.075 });
  handler.position.set(-0.24, 0, -0.2);
  handler.rotation.y = 0.5;
  g.add(handler);
  g.add(tube([[-0.2, 0.15, -0.16], [-0.12, 0.25, -0.02], [-0.08, 0.3, 0.06]], 0.006, C.wood, 4));
  g.add(light(color, 1.8, 2.2, 0, 0.45, 0.28));
  return g;
}

// ---------- Barque : esquif de roseaux ----------

function barque(color, glow) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.3, 0.16, 0), new THREE.Vector3(-0.2, 0.06, 0), new THREE.Vector3(0, 0.04, 0),
    new THREE.Vector3(0.2, 0.06, 0), new THREE.Vector3(0.3, 0.17, 0),
  ]);
  const reeds = new THREE.TubeGeometry(curve, 20, 0.07, 8, false);
  reeds.scale(1, 0.75, 1);
  g.add(mesh(reeds, mat('#8a7a4a')));
  for (const z of [-0.04, 0.04]) {
    const bundle = new THREE.TubeGeometry(curve, 20, 0.03, 6, false);
    bundle.translate(0, 0.03, z);
    g.add(mesh(bundle, mat('#6e6038')));
  }
  for (const x of [-0.18, -0.06, 0.06, 0.18]) {
    const tie = mesh(new THREE.TorusGeometry(0.068, 0.008, 4, 10), mat('#3a3220'), x, 0.05 + Math.abs(x) * 0.25, 0);
    tie.rotation.y = Math.PI / 2;
    tie.scale.set(1, 0.75, 1);
    g.add(tie);
  }
  // Figure de proue en crâne de poisson et lanterne.
  const skull = new THREE.ConeGeometry(0.035, 0.1, 5);
  skull.rotateZ(-Math.PI / 2);
  g.add(mesh(skull, mat(K.bone), 0.35, 0.18, 0));
  g.add(mesh(new THREE.SphereGeometry(0.008, 4, 3), mat('#050909'), 0.33, 0.195, 0.024));
  const l = lantern(glow, 1.6);
  l.position.set(0.36, 0.09, 0);
  g.add(l);
  // Passeur à la perche.
  const punter = hoodedFigure(color, { height: 0.24, width: 0.07 });
  punter.position.set(-0.15, 0.06, 0);
  g.add(punter);
  const push = anim(new THREE.Group(), { kind: 'sway', speed: 1.2, amp: 0.15 });
  push.position.set(-0.17, 0.2, 0.02);
  const pole = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.62, 4), mat(C.wood), -0.07, -0.08, 0.03);
  pole.rotation.set(0.25, 0, 0.4);
  push.add(pole);
  g.add(push);
  return g;
}

// ---------- Navire noir : vaisseau-squelette ----------

function navire(color, glow, seed) {
  const g = new THREE.Group();
  const dark = hull(0.74, 0.22, 0.1);
  dark.material = mat('#141010');
  g.add(dark);
  // Côtes de baleine en guise de coque.
  for (let i = 0; i < 7; i++) {
    const x = -0.3 + i * 0.1;
    const rib = new THREE.TorusGeometry(0.15, 0.011, 4, 10, Math.PI);
    rib.rotateX(Math.PI);
    rib.rotateY(Math.PI / 2);
    g.add(mesh(rib, mat(K.bone), x, 0.2, 0));
  }
  for (const z of [-0.15, 0.15]) {
    g.add(tube([[-0.36, 0.22, z * 0.9], [0, 0.21, z], [0.34, 0.22, z * 0.9]], 0.013, K.boneDark, 10));
  }
  // Mâchoire en proue.
  const jaw = new THREE.ConeGeometry(0.06, 0.24, 5);
  jaw.rotateZ(-Math.PI / 2);
  g.add(mesh(jaw, mat(K.bone), 0.48, 0.18, 0));
  const lower = new THREE.ConeGeometry(0.04, 0.18, 5);
  lower.rotateZ(-Math.PI / 2 + 0.25);
  g.add(mesh(lower, mat(K.boneDark), 0.44, 0.1, 0));
  // Mâts d'os et voiles de peau.
  for (const [x, h] of [[-0.1, 0.72], [0.16, 0.58]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.011, 0.015, h, 5), mat(K.boneDark), x, 0.14 + h / 2, 0));
    const sail = tatteredSail(0.24, h * 0.5, seed + x * 7);
    sail.material = mat(K.sail, { side: THREE.DoubleSide });
    sail.rotation.y = Math.PI / 2;
    sail.position.set(x + 0.02, 0.16 + h * 0.55, 0);
    g.add(anim(sail, { kind: 'flutter', speed: 1.4, amp: 0.08 }));
  }
  // Lanternes dans la cage thoracique.
  for (const x of [-0.22, 0, 0.22]) g.add(mesh(new THREE.BoxGeometry(0.035, 0.04, 0.035), glowMat(glow, 4), x, 0.1, 0));
  g.add(light(color, 2.2, 2.6, 0, 0.15, 0));
  g.add(light(color, 1.2, 1.8, 0.4, 0.2, 0));
  return g;
}

// ---------- Nef abyssale : le navire noir après sa seconde mue ----------

function nef(color, glow, seed) {
  const g = new THREE.Group();
  // Une coque plus longue, noire, cerclée de fer.
  const dark = hull(0.92, 0.26, 0.13);
  dark.material = mat('#0e0c0c');
  g.add(dark);
  for (const z of [-0.14, 0.14]) g.add(tube([[-0.44, 0.15, z], [0, 0.14, z * 1.1], [0.42, 0.16, z]], 0.012, '#3a3f42', 10));
  // Une échine de piques d'os sur toute la longueur.
  for (let i = 0; i < 9; i++) {
    const x = -0.38 + i * 0.095;
    const spike = new THREE.ConeGeometry(0.018, 0.12 + (i % 3) * 0.04, 4);
    for (const z of [-0.13, 0.13]) {
      const m = mesh(spike, mat(K.bone), x, 0.22, z);
      m.rotation.x = z > 0 ? 0.5 : -0.5;
      g.add(m);
    }
  }
  // Figure de proue : un crâne de léviathan à l'œil unique, luisant.
  const skull = new THREE.SphereGeometry(0.09, 10, 8);
  skull.scale(1.5, 0.8, 0.9);
  g.add(mesh(skull, mat(K.bone), 0.52, 0.2, 0));
  const fang = new THREE.ConeGeometry(0.05, 0.22, 5);
  fang.rotateZ(-Math.PI / 2 + 0.2);
  g.add(mesh(fang, mat(K.boneDark), 0.62, 0.12, 0));
  g.add(anim(mesh(new THREE.SphereGeometry(0.034, 10, 8), glowMat(glow, 5), 0.6, 0.24, 0), { kind: 'breathe', speed: 2, amp: 0.15 }));
  // Trois mâts et des voiles de peau.
  for (const [x, h] of [[-0.26, 0.66], [0.0, 0.86], [0.24, 0.6]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.017, h, 5), mat(K.boneDark), x, 0.16 + h / 2, 0));
    const sail = tatteredSail(0.28, h * 0.5, seed + x * 11);
    sail.material = mat(K.sailDark, { side: THREE.DoubleSide });
    sail.rotation.y = Math.PI / 2;
    sail.position.set(x + 0.02, 0.18 + h * 0.55, 0);
    g.add(anim(sail, { kind: 'flutter', speed: 1.2, amp: 0.1 }));
  }
  // Lanternes le long du bastingage.
  for (const x of [-0.32, -0.1, 0.12, 0.32]) {
    for (const z of [-0.15, 0.15]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.035, 0.03), glowMat(glow, 4), x, 0.19, z));
  }
  g.add(light(color, 2.6, 3, 0, 0.25, 0));
  g.add(light(glow, 1.6, 2, 0.55, 0.25, 0));
  return g;
}

// ---------- Tentacule du Kraken ----------

function tentacule(seed) {
  const r = rng(seed * 3 + 2);
  const g = new THREE.Group();
  const skin = '#3f5653';
  const belly = '#a99a86';
  // Un anneau d'écume à la base (le rendu pose le modèle à fleur d'eau).
  const foam = new THREE.TorusGeometry(0.2, 0.035, 5, 18);
  foam.rotateX(Math.PI / 2);
  g.add(mesh(foam, mat('#9fb7b2', { roughness: 0.5 }), 0, 0.01, 0));
  // Le bras : une courbe qui se dresse puis s'enroule, et ondule.
  const arm = anim(new THREE.Group(), { kind: 'sway', speed: 0.9 + r() * 0.4, amp: 0.16 });
  const pts = [[0, 0, 0], [0.05, 0.25, 0.02], [0.02, 0.5, 0.06], [-0.08, 0.7, 0.04], [-0.16, 0.78, -0.04], [-0.2, 0.72, -0.1], [-0.16, 0.64, -0.12]];
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  // Un tube qui s'effile vers la pointe.
  const segs = 40;
  const geo = new THREE.TubeGeometry(curve, segs, 0.07, 8, false);
  const pos = geo.attributes.position;
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / 9);
    const t = ring / segs;
    curve.getPointAt(Math.min(1, t), center);
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).sub(center).multiplyScalar(1 - t * 0.82);
    pos.setXYZ(i, center.x + v.x, center.y + v.y, center.z + v.z);
  }
  geo.computeVertexNormals();
  arm.add(mesh(geo, mat(skin, { roughness: 0.45 })));
  // Ventouses pâles le long de la face intérieure.
  for (let i = 1; i < 12; i++) {
    const t = i / 13;
    const p = curve.getPointAt(t);
    const s = 0.024 * (1 - t * 0.7);
    arm.add(mesh(new THREE.SphereGeometry(s, 6, 4), mat(belly), p.x + 0.05 * (1 - t), p.y, p.z + 0.04 * (1 - t)));
  }
  g.add(arm);
  return g;
}

// ---------- Porte-Fanal (Ordre de la Lanterne) ----------

function porteflamme(color, glow, seed) {
  const g = new THREE.Group();
  const body = hoodedFigure(color, { height: 0.36, width: 0.1 });
  g.add(body);
  // Une longue perche recourbée et sa grosse lanterne qui se balance.
  g.add(tube([[0.09, 0.05, 0.02], [0.11, 0.4, 0.02], [0.1, 0.66, 0.04], [0.02, 0.74, 0.08]], 0.011, C.wood, 10));
  const swing = anim(new THREE.Group(), { kind: 'sway', speed: 1.6, amp: 0.12 });
  swing.position.set(0.02, 0.72, 0.08);
  swing.add(tube([[0, 0, 0], [0, -0.06, 0]], 0.003, C.iron, 2));
  const cage = lantern(glow, 2.4);
  cage.scale.setScalar(1.6);
  cage.position.y = -0.1;
  swing.add(cage);
  g.add(swing);
  g.add(light(color, 2.2, 3, 0.02, 0.62, 0.08));
  return g;
}

// ---------- Plongeur (Enfants du Récif) ----------

function plongeur(color, glow) {
  const g = new THREE.Group();
  // Combinaison de toile cirée, lestée de plomb.
  g.add(mesh(jitter(new THREE.CylinderGeometry(0.08, 0.1, 0.26, 8, 2), 0.006, 3), mat(K.coat), 0, 0.15, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 8), mat('#6b5a3a', { metalness: 0.5, roughness: 0.45 }), 0, 0.29, 0));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.02, 0.09), mat('#3a3f42'), sx * 0.045, 0.01, 0.02));
  // Casque de scaphandre : bulle de verre et lueur à l'intérieur.
  g.add(mesh(new THREE.SphereGeometry(0.1, 14, 10), mat('#9fc3c9', { transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2 }), 0, 0.39, 0));
  g.add(anim(mesh(new THREE.SphereGeometry(0.035, 10, 8), glowMat(glow, 3), 0, 0.39, 0), { kind: 'breathe', speed: 2, amp: 0.2 }));
  g.add(mesh(new THREE.TorusGeometry(0.1, 0.012, 5, 16), mat('#8f7a4a', { metalness: 0.6, roughness: 0.35 }), 0, 0.31, 0).rotateX(Math.PI / 2));
  // Tuyau d'air dans le dos.
  g.add(tube([[0, 0.42, -0.08], [0, 0.5, -0.16], [0.05, 0.3, -0.18], [0.04, 0.08, -0.14]], 0.012, '#2c3a2e', 10));
  g.add(light(color, 1.6, 2.2, 0, 0.4, 0.05));
  return g;
}

// ---------- Voilé (Veilleurs Pâles) ----------

function voile(color, glow, seed) {
  const r = rng(seed * 5 + 1);
  const g = new THREE.Group();
  // Une silhouette longue sous un voile pâle qui flotte, sans pieds visibles.
  const drift = anim(new THREE.Group(), { kind: 'sway', speed: 0.8, amp: 0.05 });
  drift.position.y = 0.04;
  drift.add(mesh(jitter(new THREE.ConeGeometry(0.11, 0.5, 9, 4, true), 0.012, seed), mat('#d4ccbb', { side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), 0, 0.27, 0));
  drift.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), mat('#d4ccbb', { transparent: true, opacity: 0.85 }), 0, 0.5, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r();
    drift.add(tube([[Math.cos(a) * 0.08, 0.2, Math.sin(a) * 0.08], [Math.cos(a) * 0.12, 0.08, Math.sin(a) * 0.12], [Math.cos(a) * 0.1, 0.0, Math.sin(a) * 0.1]], 0.008, '#c9c3b6', 6));
  }
  // Un seul œil, au travers du voile.
  drift.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), glowMat(glow, 4), 0, 0.5, 0.055));
  g.add(drift);
  g.add(light(color, 1.1, 1.8, 0, 0.5, 0.1));
  return g;
}

// ---------- Avatar du culte ----------

function avatar(color, glow, seed) {
  const r = rng(seed * 11 + 7);
  const g = new THREE.Group();
  // Une masse colossale aux mille yeux, deux fois plus grande qu'un Gardien.
  const mass = gardien(color, glow, seed);
  mass.scale.setScalar(1.7);
  g.add(mass);
  // Une couronne de tentacules qui se dressent et ondulent.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.3;
    const t = anim(new THREE.Group(), { kind: 'sway', speed: 0.7 + r() * 0.5, amp: 0.15 });
    t.position.set(Math.cos(a) * 0.28, 0.32, Math.sin(a) * 0.24);
    const h = 0.3 + r() * 0.25;
    t.add(tube([[0, 0, 0], [Math.cos(a) * 0.08, h * 0.5, Math.sin(a) * 0.08], [Math.cos(a) * 0.04, h, Math.sin(a) * 0.04], [Math.cos(a) * -0.04, h * 1.1, Math.sin(a) * -0.04]], 0.025, K.flesh, 12));
    t.add(mesh(new THREE.SphereGeometry(0.02, 6, 4), glowMat(glow, 3), Math.cos(a) * -0.04, h * 1.1, Math.sin(a) * -0.04));
    g.add(t);
  }
  g.add(light(color, 3, 3.5, 0, 0.6, 0.2));
  return g;
}

const LAND = { acolyte, guetteur, harponneur, gardien, mortier, porteflamme, plongeur, voile, avatar };

export function unit(type, color, seed = 1) {
  if (type === 'tentacule') return tentacule(seed);
  const glow = mix(color, '#ffffff', 0.3);
  const g = new THREE.Group();
  g.add(baseRing(color));
  g.add((LAND[type] ?? acolyte)(color, glow, seed));
  return g;
}

export function vessel(kind, color, seed = 1) {
  const glow = mix(color, '#ffffff', 0.3);
  const g = new THREE.Group();
  g.add(kind === 'nef' ? nef(color, glow, seed) : kind === 'navire' ? navire(color, glow, seed) : barque(color, glow));
  g.position.y = WATER_LEVEL - 0.02;
  g.userData.bob = seed;
  return g;
}

// Anime les parties marquées d'un modèle (après fusion par `bake`).
// `moving` accentue certains mouvements pendant un déplacement.
export function animateParts(group, t, moving = false) {
  for (const a of group.userData.anims ?? []) {
    const { obj, base } = a;
    const w = t * a.speed + a.phase;
    if (a.kind === 'breathe') {
      const k = Math.sin(w) * a.amp;
      obj.scale.set(base.s.x * (1 - k * 0.5), base.s.y * (1 + k), base.s.z * (1 - k * 0.5));
    } else if (a.kind === 'sway') {
      obj.rotation.x = base.r.x + Math.sin(w) * a.amp;
      obj.rotation.z = base.r.z + Math.cos(w * 0.8) * a.amp;
    } else if (a.kind === 'blink') {
      obj.scale.y = base.s.y * ((w % 1) < 0.05 ? 0.12 : 1);
    } else if (a.kind === 'teeter') {
      const amp = moving ? a.amp * 4 : a.amp;
      obj.rotation.z = base.r.z + Math.sin(t * a.speed * (moving ? 5 : 1) + a.phase) * amp;
    } else if (a.kind === 'flutter') {
      obj.rotation.y = base.r.y + Math.sin(w) * a.amp;
    } else if (a.kind === 'spin') {
      obj.rotation.y = base.r.y + t * a.speed;
    } else if (a.kind === 'jaw') {
      obj.rotation.x = base.r.x - (0.5 + 0.5 * Math.sin(w)) * a.amp;
    }
  }
}
