// Un style visuel par culte. Les modèles restent les mêmes ; chaque culte
// remplace la palette de ses fidèles le temps de la construction, puis
// ajoute ses ornements. La pierre et le bois des bâtiments viennent du thème
// de la carte (themes.js) :
//   Ordre de la Lanterne — fer, verre et robes sombres (le style d'origine).
//   Enfants du Récif     — corail, coquillages et anémones luisantes.
//   Veilleurs Pâles      — pierre blanchie, os pâle, étoffes grises et des
//                          yeux qui flottent au-dessus de tout ce qu'ils bâtissent.
import * as THREE from 'three';
import { C, LAND_TOP, mat, glowMat, mesh, tube, rng } from './models.js';
import { K } from './units.js';

const SKINS = {
  0: { unit: {}, build: {} },
  1: {
    unit: {
      bone: '#e2b9a5', boneDark: '#c98f7a', flesh: '#1f3b34', fleshDark: '#142a25', robe: '#1d3631',
      coat: '#2b4a42', hide: '#2f4a3c', sail: '#7a5a52', sailDark: '#5e4640', accent: '#c46a58',
    },
    build: { robe: '#1d3631' },
    ornament: reef,
  },
  2: {
    unit: {
      bone: '#f1ece0', boneDark: '#d4ccbb', flesh: '#3a3648', fleshDark: '#272433', robe: '#6f6c68',
      coat: '#807d78', hide: '#6a6762', sail: '#c9c3b6', sailDark: '#a8a293', accent: '#8f7fc9',
    },
    build: { robe: '#6f6c68' },
    ornament: watchers,
  },
};

// Hauteur de la tête de chaque fidèle (le haut du modèle peut être une
// perche ou un harpon).
const HEAD = { acolyte: 0.46, guetteur: 0.88, harponneur: 0.45, gardien: 0.34, mortier: 0.36, porteflamme: 0.47, plongeur: 0.5, voile: 0.58, avatar: 0.62 };

// Construit un modèle avec la palette du culte `id`, puis lui ajoute ses
// ornements (`kind` : 'unit', 'vessel', 'city', 'fanal' ; `type` : la troupe).
export function withSkin(id, kind, build, { color = '#E8A33D', seed = 1, type } = {}) {
  const skin = SKINS[id];
  if (!skin) return build();
  const savedK = { ...K };
  const savedC = { ...C };
  Object.assign(K, skin.unit);
  Object.assign(C, skin.build);
  try {
    const g = build();
    skin.ornament?.(kind, g, { color, seed, head: HEAD[type] });
    return g;
  } finally {
    Object.assign(K, savedK);
    Object.assign(C, savedC);
  }
}

// Le haut et le centre d'un modèle, pour y poser des ornements.
function bounds(g) {
  g.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(g);
}

// ---------- Enfants du Récif ----------

// Une branche de corail : un tronc qui se divise deux fois.
function coral(color, seed, size = 1) {
  const r = rng(seed);
  const g = new THREE.Group();
  const grow = (from, dir, len, rad, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    g.add(tube([from.toArray(), from.clone().lerp(to, 0.5).add(new THREE.Vector3((r() - 0.5) * 0.01, 0, (r() - 0.5) * 0.01)).toArray(), to.toArray()], rad, color, 4));
    if (depth <= 0) {
      g.add(mesh(new THREE.SphereGeometry(rad * 1.3, 5, 4), mat(color), to.x, to.y, to.z));
      return;
    }
    for (let i = 0; i < 2; i++) {
      const d = dir.clone().add(new THREE.Vector3((r() - 0.5) * 1.2, 0.3, (r() - 0.5) * 1.2)).normalize();
      grow(to, d, len * 0.7, rad * 0.75, depth - 1);
    }
  };
  grow(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0.05 * size, 0.008 * size, 2);
  return g;
}

// Grappe de balanes.
function barnacles(seed, n = 5, spread = 0.05) {
  const r = rng(seed);
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const s = 0.008 + r() * 0.008;
    g.add(mesh(new THREE.ConeGeometry(s, s * 1.4, 6, 1, true), mat('#cfc4b0'), (r() - 0.5) * spread, s * 0.6, (r() - 0.5) * spread));
  }
  return g;
}

// Anémone luisante : un bulbe à la couleur du culte et ses tentacules.
function anemone(color, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.02, 8, 6), glowMat(color, 2.4), 0, 0.02, 0));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.add(tube([[0, 0.02, 0], [Math.cos(a) * 0.02, 0.045, Math.sin(a) * 0.02], [Math.cos(a) * 0.035 + (r() - 0.5) * 0.01, 0.06, Math.sin(a) * 0.035]], 0.004, '#e2b9a5', 4));
  }
  return g;
}

function reef(kind, g, { color, seed, head }) {
  const r = rng(seed * 17 + 3);
  const box = bounds(g);
  const top = head ?? box.max.y;
  const coralColors = ['#d9826e', '#e8b0a0', '#c7655a'];
  if (kind === 'unit') {
    // Couronne de corail sur la tête, anémone à l'épaule, balanes au pied.
    for (let i = 0; i < 4; i++) {
      const c = coral(coralColors[i % 3], seed + i, 1.7);
      c.position.set((i - 1.5) * 0.04, top - 0.04, -0.02 + (i % 2) * 0.03);
      c.rotation.z = (i - 1.5) * 0.45;
      g.add(c);
    }
    const an = anemone(color, seed);
    an.scale.setScalar(1.3);
    an.position.set(0.09, top * 0.62, 0.03);
    g.add(an);
    const b = barnacles(seed, 9, 0.3);
    b.scale.setScalar(1.5);
    b.position.y = 0.01;
    g.add(b);
  } else if (kind === 'vessel') {
    // Coraux et anémones accrochés à la coque.
    for (let i = 0; i < 4; i++) {
      const c = coral(coralColors[i % 3], seed + i, 1.1);
      c.position.set(box.min.x + (box.max.x - box.min.x) * (0.2 + i * 0.2), box.min.y + 0.06, (i % 2 ? 1 : -1) * (box.max.z * 0.7));
      c.rotation.x = (i % 2 ? 1 : -1) * 0.6;
      g.add(c);
    }
    const a = anemone(color, seed);
    a.position.set(box.max.x - 0.05, box.min.y + 0.18, 0);
    g.add(a);
  } else {
    // Cités et fanaux : massifs de corail et anémones sur le pourtour.
    const n = kind === 'fanal' ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5;
      const rad = 0.34 + r() * 0.08;
      const c = coral(coralColors[i % 3], seed + i, 2.8 + r() * 1.2);
      c.position.set(Math.cos(a) * rad, LAND_TOP, Math.sin(a) * rad);
      g.add(c);
      if (i % 2 === 0) {
        const an = anemone(color, seed + i);
        an.scale.setScalar(1.8);
        an.position.set(Math.cos(a + 0.3) * rad * 0.9, LAND_TOP, Math.sin(a + 0.3) * rad * 0.9);
        g.add(an);
      }
    }
  }
}

// ---------- Veilleurs Pâles ----------

// Un œil flottant : globe pâle, iris à la couleur du culte, qui respire.
function floatingEye(color, size = 0.035) {
  const g = new THREE.Group();
  g.userData.anim = { kind: 'breathe', speed: 1.4, amp: 0.12 };
  g.add(mesh(new THREE.SphereGeometry(size, 12, 10), mat('#f1ece0', { emissive: '#f1ece0', emissiveIntensity: 0.25, roughness: 0.4 })));
  g.add(mesh(new THREE.SphereGeometry(size * 0.48, 10, 8), glowMat(color, 2.6), 0, 0, size * 0.62));
  g.add(mesh(new THREE.SphereGeometry(size * 0.22, 6, 5), mat('#050507'), 0, 0, size * 0.92));
  return g;
}

// Un mât pâle et sa bannière d'étoffe, marquée d'un œil.
function eyeBanner(color, seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = 0.5 + r() * 0.14;
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.011, h, 5), mat('#d4ccbb'), 0, h / 2, 0));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.22, 1, 4), mat('#d8d2c4', { side: THREE.DoubleSide }));
  cloth.position.set(0.05, h - 0.1, 0);
  cloth.userData.anim = { kind: 'flutter', speed: 1.6, amp: 0.15 };
  g.add(cloth);
  const iris = mesh(new THREE.CircleGeometry(0.026, 12), glowMat(color, 2.2), 0.05, h - 0.1, 0.002);
  g.add(iris);
  return g;
}

function watchers(kind, g, { color, seed, head }) {
  const r = rng(seed * 13 + 5);
  const box = bounds(g);
  const top = head ?? box.max.y;
  if (kind === 'unit') {
    // Un œil veille au-dessus de chaque fidèle.
    const eye = floatingEye(color, 0.045);
    eye.position.set(0, top + 0.1, 0.02);
    g.add(eye);
  } else if (kind === 'vessel') {
    const eye = floatingEye(color, 0.045);
    eye.position.set(box.max.x - 0.04, box.min.y + 0.3, 0);
    g.add(eye);
  } else {
    // Bannières pâles et yeux qui flottent au-dessus de la cité.
    const n = kind === 'fanal' ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.8;
      const b = eyeBanner(color, seed + i);
      b.position.set(Math.cos(a) * 0.36, LAND_TOP, Math.sin(a) * 0.36);
      g.add(b);
    }
    const eye = floatingEye(color, kind === 'fanal' ? 0.055 : 0.075);
    eye.position.set((r() - 0.5) * 0.1, top + 0.12, (r() - 0.5) * 0.1);
    g.add(eye);
  }
}
