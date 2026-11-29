// Animations d'attaque : chaque fidèle frappe à sa façon.
//   Acolyte     — piqûre de méduse : il se jette en avant, des filaments
//                 électriques crépitent sur la cible.
//   Guetteur    — éclat de lanterne : il bascule sur ses échasses et
//                 aveugle la cible d'un faisceau.
//   Harponneur  — harpon lancé au bout d'une corde, qui reste planté.
//   Gardien     — écrasement : la masse gonfle, bondit et s'abat ; onde
//                 de choc au sol.
//   Mortier     — la gueule-canon crache une boule de bile en cloche, qui
//                 explose.
//   Barque      — le passeur lance une fiole de feu : gerbe de braises.
//   Navire noir — bordée de trois éclats d'os, fumée sur le flanc.
//   Nef abyssale — l'œil de proue s'ouvre et crache un rayon d'abysse.
//   Tentacule   — le bras se dresse et s'abat sur sa proie ; gerbe d'eau.
//
// `attackFx(kind, ctx)` décrit l'attaque sans rien ajouter à la scène :
//   impact : délai (ms) avant que le coup ne porte ;
//   pose   : { dur, fn(k) } déformation de l'attaquant (avance, saut,
//            écrasement, bascule) ;
//   fx     : effets { start, dur, obj, light?, update(k) } que le rendu
//            pose dans la scène, anime puis jette.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const out3 = (k) => 1 - (1 - k) ** 3;
const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
// Progression locale de k entre a et b, bornée à [0, 1].
const seg = (k, a, b) => Math.min(1, Math.max(0, (k - a) / (b - a)));
const rand = (a, b) => a + Math.random() * (b - a);

// ---------- Matériaux et briques ----------

// Lumière pure : additive, hors brouillard et hors tonemapping pour que le
// halo (bloom) la fasse rayonner. `hot` pousse la couleur au-delà du blanc.
function glow(color, opacity = 1, hot = 1.6) {
  const m = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(hot), transparent: true, opacity,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  });
  m.userData.fx = true;
  return m;
}

let dotTexture = null;
function softDot() {
  if (dotTexture) return dotTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  dotTexture = new THREE.CanvasTexture(c);
  return dotTexture;
}

// Gerbe de particules. `vel(i)` donne la vitesse de départ (unités/s),
// `gravity` tire vers le bas (négatif : les braises montent).
function particles(at, color, { start = 0, n = 16, life = 500, size = 6, gravity = 2.4, vel, additive = true, opacity = 1 }) {
  const pos = new Float32Array(n * 3);
  const v = Array.from({ length: n }, (_, i) => vel(i));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const material = new THREE.PointsMaterial({
    color: additive ? new THREE.Color(color).multiplyScalar(1.6) : color, size, map: softDot(), transparent: true, opacity,
    depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false, toneMapped: !additive,
  });
  material.userData.fx = true;
  const obj = new THREE.Points(geo, material);
  obj.frustumCulled = false;
  return {
    start, dur: life, obj,
    update(k) {
      const s = (k * life) / 1000;
      v.forEach((vi, i) => {
        pos[i * 3] = at.x + vi.x * s;
        pos[i * 3 + 1] = at.y + vi.y * s - 0.5 * gravity * s * s;
        pos[i * 3 + 2] = at.z + vi.z * s;
      });
      geo.attributes.position.needsUpdate = true;
      material.opacity = opacity * (1 - k * k);
      material.size = size * (1 - k * 0.5);
    },
  };
}

// Éclats projetés dans toutes les directions, un peu vers le haut.
function burst(at, color, { speed = 1, up = 0.6, ...rest } = {}) {
  return particles(at, color, {
    ...rest,
    vel: () => {
      const a = Math.random() * Math.PI * 2;
      const s = speed * rand(0.4, 1);
      return new THREE.Vector3(Math.cos(a) * s, rand(0.2, 1) * up * speed + 0.2, Math.sin(a) * s);
    },
  });
}

// Éclair de lumière : une sphère qui gonfle et s'éteint, et une vraie lumière.
function flash(at, color, { start = 0, dur = 260, size = 0.2, intensity = 3, distance = 2.5 } = {}) {
  const obj = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), glow(color, 0.5, 1.15));
  obj.position.copy(at);
  return {
    start, dur, obj, light: { color, intensity, distance },
    update(k) {
      obj.scale.setScalar(size * (0.3 + out3(k)));
      obj.material.opacity = 0.5 * (1 - k) ** 2;
      this.level = (1 - k) ** 2;
    },
  };
}

// Onde à plat sur le sol, qui s'élargit en s'effaçant.
function shockwave(at, color, { start = 0, dur = 480, from = 0.1, to = 0.9, width = 0.12, opacity = 0.9 } = {}) {
  const geo = new THREE.RingGeometry(1 - width, 1, 48);
  geo.rotateX(-Math.PI / 2);
  const obj = new THREE.Mesh(geo, glow(color, opacity));
  obj.position.copy(at);
  obj.renderOrder = 3;
  return {
    start, dur, obj,
    update(k) {
      obj.scale.setScalar(from + (to - from) * out3(k));
      obj.material.opacity = opacity * (1 - k);
    },
  };
}

// Projectile en cloche, orienté selon sa trajectoire. `arc` : hauteur de la
// cloche ; `spin` : rotation propre (fiole qui tournoie).
function projectile(obj, from, to, { start = 0, dur = 400, arc = 0.5, spin = 0, light, trail } = {}) {
  const p = new THREE.Vector3();
  const prev = new THREE.Vector3().copy(from);
  const dir = new THREE.Vector3();
  return {
    start, dur, obj, light,
    update(k) {
      p.lerpVectors(from, to, k);
      p.y += Math.sin(k * Math.PI) * arc;
      dir.subVectors(p, prev);
      if (dir.lengthSq() > 1e-8) obj.quaternion.setFromUnitVectors(UP, dir.normalize());
      if (spin) obj.rotateY(spin * k);
      obj.position.copy(p);
      prev.copy(p);
      trail?.(p, k);
    },
  };
}

// Traînée : les dernières positions d'un projectile, en points qui s'éteignent.
function trailOf(color, { n = 22, size = 7, start = 0, dur = 400 } = {}) {
  const pos = new Float32Array(n * 3).fill(-999);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const material = new THREE.PointsMaterial({
    color: new THREE.Color(color).multiplyScalar(1.4), size, map: softDot(), transparent: true, opacity: 0.8,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  });
  material.userData.fx = true;
  const obj = new THREE.Points(geo, material);
  obj.frustumCulled = false;
  const fx = {
    start, dur: dur + 260, obj,
    push(p) {
      pos.copyWithin(3, 0, (n - 1) * 3);
      pos[0] = p.x + rand(-0.02, 0.02);
      pos[1] = p.y + rand(-0.02, 0.02);
      pos[2] = p.z + rand(-0.02, 0.02);
      geo.attributes.position.needsUpdate = true;
    },
    update(k) {
      material.opacity = 0.8 * (1 - seg(k, 0.6, 1));
    },
  };
  return fx;
}

// ---------- Les fidèles ----------

function acolyte({ to, color }) {
  const impact = 230;
  const hit = to.clone().add(new THREE.Vector3(0, 0.28, 0));
  // Filaments électriques : des chapelets de lumière brisés qui crépitent
  // autour de la cible (des points plutôt que des lignes, trop fines).
  const n = 9;
  const per = 14;
  const pts = new Float32Array(n * per * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const stingMat = new THREE.PointsMaterial({
    color: new THREE.Color(color).multiplyScalar(2), size: 5, map: softDot(), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  });
  stingMat.userData.fx = true;
  const sting = new THREE.Points(geo, stingMat);
  sting.frustumCulled = false;
  const dirs = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    return new THREE.Vector3(Math.cos(a), rand(-0.5, 0.9), Math.sin(a)).normalize();
  });
  return {
    impact,
    pose: {
      dur: 520,
      fn: (k) => {
        const f = k < 0.44 ? out3(k / 0.44) : 1 - inOut((k - 0.44) / 0.56);
        return { fwd: f * 0.4, up: Math.sin(f * Math.PI) * 0.05, sy: 1 - f * 0.1, sxz: 1 + f * 0.1, tilt: f * 0.25 };
      },
    },
    fx: [
      {
        start: impact - 30, dur: 420, obj: sting,
        update(k) {
          const len = 0.14 + out3(Math.min(1, k * 2.5)) * 0.3;
          const kink = new THREE.Vector3();
          let o = 0;
          for (const d of dirs) {
            // Chaque filament ondule : un zigzag redessiné à chaque image.
            for (let j = 0; j < per; j++) {
              const f = j / (per - 1);
              kink.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.03 * Math.sin(f * Math.PI));
              pts[o++] = hit.x + d.x * len * f + kink.x;
              pts[o++] = hit.y + d.y * len * f + kink.y;
              pts[o++] = hit.z + d.z * len * f + kink.z;
            }
          }
          geo.attributes.position.needsUpdate = true;
          stingMat.opacity = (1 - k) * (0.6 + Math.random() * 0.4);
        },
      },
      flash(hit, color, { start: impact, dur: 300, size: 0.16, intensity: 3 }),
      burst(hit, color, { start: impact, n: 18, speed: 0.9, life: 480, size: 5 }),
    ],
  };
}

function guetteur({ from, to, color }) {
  const impact = 300;
  const eye = from.clone().add(new THREE.Vector3(0, 0.8, 0));
  const hit = to.clone().add(new THREE.Vector3(0, 0.25, 0));
  const len = eye.distanceTo(hit);
  // Faisceau : un cône ouvert qui part de la cage-lanterne.
  const geo = new THREE.CylinderGeometry(0.02, 0.15, 1, 18, 1, true);
  geo.translate(0, 0.5, 0);
  const beam = new THREE.Mesh(geo, glow(color, 0.45, 1.2));
  beam.position.copy(eye);
  beam.quaternion.setFromUnitVectors(UP, hit.clone().sub(eye).normalize());
  return {
    impact,
    pose: {
      dur: 720,
      // Il se rejette en arrière sur ses échasses, puis bascule vers la cible.
      fn: (k) => {
        const back = Math.sin(seg(k, 0, 0.35) * Math.PI) * -0.18;
        const lean = Math.sin(seg(k, 0.3, 1) * Math.PI) * 0.32;
        return { tilt: back + lean, up: Math.sin(seg(k, 0.3, 0.6) * Math.PI) * 0.06, fwd: lean * 0.25 };
      },
    },
    fx: [
      {
        start: impact - 60, dur: 380, obj: beam,
        update(k) {
          beam.scale.set(1, len * out3(Math.min(1, k * 4)), 1);
          beam.material.opacity = 0.45 * (1 - k * k) * (0.75 + Math.random() * 0.25);
        },
      },
      flash(hit, '#f4efe2', { start: impact, dur: 320, size: 0.24, intensity: 4 }),
      burst(hit, '#e7e2d6', { start: impact, n: 14, speed: 1.2, life: 420, size: 4, up: 0.4 }),
    ],
  };
}

function harpoonMesh(color) {
  const g = new THREE.Group();
  const own = (m) => {
    m.transparent = true;
    m.userData.fx = true;
    return m;
  };
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.44, 5), own(new THREE.MeshStandardMaterial({ color: '#3a2a1c', roughness: 0.9 })));
  shaft.position.y = -0.2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), own(new THREE.MeshStandardMaterial({ color: '#c4ccc8', metalness: 0.7, roughness: 0.3 })));
  head.position.y = 0.05;
  // La pointe luit de la couleur du culte : on suit le harpon dans la nuit.
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), glow(color, 0.8, 1.4));
  tip.position.y = 0.06;
  g.add(shaft, head, tip);
  g.scale.setScalar(1.5);
  return g;
}

function harponneur({ from, to, color }) {
  const throwAt = 160;
  const flight = 360;
  const impact = throwAt + flight;
  const hand = from.clone().add(new THREE.Vector3(0, 0.46, 0));
  const hit = to.clone().add(new THREE.Vector3(0, 0.26, 0));
  const harpoon = harpoonMesh(color);
  // Corde : un chapelet de points de la main du harponneur à la queue du
  // harpon, qui pend un peu (une ligne serait trop fine pour se voir).
  const knots = 26;
  const ropePts = new Float32Array(knots * 3);
  const ropeGeo = new THREE.BufferGeometry();
  ropeGeo.setAttribute('position', new THREE.BufferAttribute(ropePts, 3));
  const ropeMat = new THREE.PointsMaterial({ color: '#d8cfb6', size: 3, map: softDot(), transparent: true, opacity: 0.9, depthWrite: false, fog: false });
  ropeMat.userData.fx = true;
  const rope = new THREE.Points(ropeGeo, ropeMat);
  rope.frustumCulled = false;
  const setRope = (a, b, sag) => {
    for (let i = 0; i < knots; i++) {
      const f = i / (knots - 1);
      ropePts[i * 3] = a.x + (b.x - a.x) * f;
      ropePts[i * 3 + 1] = a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * sag;
      ropePts[i * 3 + 2] = a.z + (b.z - a.z) * f;
    }
    ropeGeo.attributes.position.needsUpdate = true;
  };
  const tail = new THREE.Vector3();
  const fly = projectile(harpoon, hand, hit, { start: throwAt, dur: flight, arc: 0.32 });
  return {
    impact,
    pose: {
      dur: 640,
      fn: (k) => {
        const wind = Math.sin(seg(k, 0, 0.3) * Math.PI * 0.5) * (1 - seg(k, 0.25, 0.35));
        const thrust = Math.sin(seg(k, 0.25, 0.75) * Math.PI);
        return { fwd: -wind * 0.1 + thrust * 0.14, tilt: -wind * 0.15 + thrust * 0.12 };
      },
    },
    fx: [
      // Vol, puis le harpon reste planté et s'efface.
      {
        start: throwAt, dur: flight + 420, obj: harpoon,
        update(k) {
          const fk = (k * (flight + 420)) / flight;
          if (fk < 1) fly.update(fk);
          else {
            harpoon.position.copy(hit);
            const fade = seg(fk, 1.6, (flight + 420) / flight);
            harpoon.traverse((o) => o.material && (o.material.opacity = 1 - fade));
          }
          tail.set(0, -0.42, 0).applyQuaternion(harpoon.quaternion).multiplyScalar(1.5).add(harpoon.position);
          // Tendue pendant le vol, la corde se relâche une fois le harpon planté.
          setRope(hand, tail, fk < 1 ? 0.02 : 0.02 + seg(fk, 1, 1.4) * 0.12);
          ropeMat.opacity = 0.9 * (1 - seg(fk, 1.3, 1.9));
        },
      },
      { start: throwAt, dur: flight + 420, obj: rope, update() {} },
      flash(hit, color, { start: impact, dur: 220, size: 0.12, intensity: 2 }),
      burst(hit, '#d8cfb6', { start: impact, n: 12, speed: 0.8, life: 420, size: 4, additive: false, opacity: 0.9 }),
      burst(hit, color, { start: impact, n: 10, speed: 1.1, life: 380, size: 5 }),
    ],
  };
}

function gardien({ to, color }) {
  const dur = 900;
  const impact = Math.round(dur * 0.6);
  const ground = to.clone().add(new THREE.Vector3(0, 0.02, 0));
  return {
    impact,
    pose: {
      dur,
      fn: (k) => {
        // Gonfle, bondit, s'écrase, revient.
        const swell = seg(k, 0, 0.35);
        const leap = seg(k, 0.35, 0.6);
        const slam = Math.sin(seg(k, 0.58, 0.74) * Math.PI);
        const back = inOut(seg(k, 0.72, 1));
        const fwd = out3(leap) * 0.42 * (1 - back);
        const grow = Math.sin(swell * Math.PI * 0.5) * (1 - leap);
        return {
          fwd,
          up: Math.sin(leap * Math.PI) * 0.28,
          sy: 1 + grow * 0.2 - slam * 0.35,
          sxz: 1 - grow * 0.06 + slam * 0.3,
        };
      },
    },
    fx: [
      shockwave(ground, color, { start: impact, dur: 520, from: 0.15, to: 1, width: 0.1 }),
      shockwave(ground, '#9fc3c9', { start: impact + 90, dur: 560, from: 0.1, to: 0.75, width: 0.06, opacity: 0.6 }),
      flash(ground.clone().add(new THREE.Vector3(0, 0.12, 0)), color, { start: impact, dur: 280, size: 0.22, intensity: 3.5 }),
      // Gravats soulevés par le choc.
      particles(ground, '#6f7d78', {
        start: impact, n: 22, life: 620, size: 6, gravity: 3.2, additive: false, opacity: 0.95,
        vel: () => {
          const a = Math.random() * Math.PI * 2;
          const s = rand(0.4, 1.1);
          return new THREE.Vector3(Math.cos(a) * s, rand(0.9, 1.7), Math.sin(a) * s);
        },
      }),
    ],
  };
}

function mortier({ from, to, color, dir }) {
  const fire = 90;
  const flight = 680;
  const impact = fire + flight;
  const mouth = from.clone().addScaledVector(dir, 0.3).add(new THREE.Vector3(0, 0.2, 0));
  const hit = to.clone().add(new THREE.Vector3(0, 0.18, 0));
  const orb = new THREE.Group();
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), glow(color, 0.9, 1.8)));
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), glow('#ffffff', 1, 1.2)));
  const trail = trailOf(color, { start: fire, dur: flight, size: 8 });
  return {
    impact,
    pose: {
      dur: 700,
      // Recul brutal au tir, la bête se tasse puis se redresse.
      fn: (k) => {
        const kick = seg(k, 0.1, 0.2);
        const rest = inOut(seg(k, 0.2, 1));
        const r = kick * (1 - rest);
        return { fwd: -0.16 * r, sy: 1 - 0.18 * r, sxz: 1 + 0.1 * r, tilt: -0.2 * r };
      },
    },
    fx: [
      flash(mouth, color, { start: fire, dur: 220, size: 0.18, intensity: 3 }),
      particles(mouth, '#4a5552', {
        start: fire, n: 14, life: 900, size: 9, gravity: -0.4, additive: false, opacity: 0.6,
        vel: () => dir.clone().multiplyScalar(rand(0.1, 0.4)).add(new THREE.Vector3(rand(-0.15, 0.15), rand(0.2, 0.5), rand(-0.15, 0.15))),
      }),
      projectile(orb, mouth, hit, { start: fire, dur: flight, arc: 1.3, light: { color, intensity: 2.2, distance: 2.4 }, trail: (p) => trail.push(p) }),
      trail,
      // Explosion.
      flash(hit, color, { start: impact, dur: 460, size: 0.55, intensity: 6, distance: 4 }),
      flash(hit, '#ffffff', { start: impact, dur: 160, size: 0.25, intensity: 0 }),
      shockwave(to.clone().add(new THREE.Vector3(0, 0.02, 0)), color, { start: impact, dur: 500, from: 0.2, to: 1.15, width: 0.08 }),
      burst(hit, color, { start: impact, n: 34, speed: 1.7, life: 650, size: 6, gravity: 3 }),
      particles(hit, '#3a4442', {
        start: impact + 60, n: 16, life: 1100, size: 12, gravity: -0.35, additive: false, opacity: 0.55,
        vel: () => new THREE.Vector3(rand(-0.3, 0.3), rand(0.2, 0.5), rand(-0.3, 0.3)),
      }),
    ],
  };
}

function barque({ from, to, color, dir }) {
  const throwAt = 180;
  const flight = 460;
  const impact = throwAt + flight;
  const hand = from.clone().addScaledVector(dir, -0.05).add(new THREE.Vector3(0, 0.36, 0));
  const hit = to.clone().add(new THREE.Vector3(0, 0.2, 0));
  const flask = new THREE.Group();
  flask.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.07), glow(color, 0.95, 1.6)));
  flask.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 5), glow('#ffffff', 0.8, 1)));
  flask.children[1].position.y = 0.06;
  const trail = trailOf(color, { start: throwAt, dur: flight, n: 14, size: 5 });
  return {
    impact,
    pose: {
      dur: 560,
      // La barque tangue sous l'élan du lancer.
      fn: (k) => ({ roll: Math.sin(seg(k, 0, 1) * Math.PI * 2) * 0.12 * (1 - k), fwd: Math.sin(seg(k, 0.2, 0.6) * Math.PI) * 0.05 }),
    },
    fx: [
      projectile(flask, hand, hit, { start: throwAt, dur: flight, arc: 0.6, spin: 14, light: { color, intensity: 1.6, distance: 1.8 }, trail: (p) => trail.push(p) }),
      trail,
      flash(hit, color, { start: impact, dur: 380, size: 0.3, intensity: 4 }),
      // Le feu prend : des braises montent longtemps.
      particles(hit, color, {
        start: impact, n: 40, life: 1100, size: 7, gravity: -0.8,
        vel: () => new THREE.Vector3(rand(-0.35, 0.35), rand(0.3, 0.9), rand(-0.35, 0.35)),
      }),
      burst(hit, '#f5c26b', { start: impact, n: 12, speed: 1, life: 380, size: 4 }),
    ],
  };
}

function navire({ from, to, color, dir }) {
  const flight = 420;
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const hit = to.clone().add(new THREE.Vector3(0, 0.22, 0));
  const fx = [];
  // Trois éclats d'os, tirés l'un après l'autre depuis le flanc.
  [0, 120, 240].forEach((delay, i) => {
    const port = from.clone().addScaledVector(side, (i - 1) * 0.16).addScaledVector(dir, 0.1).add(new THREE.Vector3(0, 0.22, 0));
    const aim = hit.clone().add(new THREE.Vector3(rand(-0.1, 0.1), rand(-0.05, 0.05), rand(-0.1, 0.1)));
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.18, 5), glow('#e7e2d6', 0.95, 1.5));
    fx.push(
      flash(port, color, { start: delay, dur: 160, size: 0.1, intensity: 1.8 }),
      particles(port, '#56605d', {
        start: delay, n: 8, life: 800, size: 9, gravity: -0.3, additive: false, opacity: 0.55,
        vel: () => side.clone().multiplyScalar(rand(-0.2, 0.2)).add(new THREE.Vector3(rand(-0.1, 0.1), rand(0.15, 0.4), rand(-0.1, 0.1))),
      }),
      projectile(shard, port, aim, { start: delay, dur: flight, arc: 0.25, light: i === 1 ? { color, intensity: 1.2, distance: 1.6 } : undefined }),
      burst(aim, color, { start: delay + flight, n: 10, speed: 1, life: 360, size: 5 }),
    );
  });
  fx.push(flash(hit, color, { start: 240 + flight, dur: 320, size: 0.28, intensity: 3.5 }));
  return {
    impact: flight,
    pose: {
      dur: 760,
      // Chaque tir fait gîter le navire.
      fn: (k) => ({ roll: (Math.sin(k * Math.PI * 3) * 0.08) * (1 - k), fwd: -0.04 * Math.sin(seg(k, 0, 0.5) * Math.PI) }),
    },
    fx,
  };
}

function nef({ from, to, color, dir }) {
  const charge = 260;
  const impact = charge + 120;
  const eye = from.clone().addScaledVector(dir, 0.55).add(new THREE.Vector3(0, 0.24, 0));
  const hit = to.clone().add(new THREE.Vector3(0, 0.24, 0));
  const len = eye.distanceTo(hit);
  const geo = new THREE.CylinderGeometry(0.035, 0.05, 1, 12, 1, true);
  geo.translate(0, 0.5, 0);
  const ray = new THREE.Mesh(geo, glow(color, 0.75, 1.6));
  ray.position.copy(eye);
  ray.quaternion.setFromUnitVectors(UP, hit.clone().sub(eye).normalize());
  return {
    impact,
    pose: {
      dur: 820,
      fn: (k) => ({ roll: Math.sin(seg(k, 0.3, 1) * Math.PI * 2) * 0.06 * (1 - k), fwd: -0.06 * Math.sin(seg(k, 0.3, 0.6) * Math.PI) }),
    },
    fx: [
      // L'œil se charge : une lueur qui gonfle à la proue.
      flash(eye, color, { start: 0, dur: charge + 60, size: 0.1, intensity: 2.5 }),
      particles(eye, color, {
        start: 0, n: 18, life: charge, size: 5, gravity: 0,
        vel: () => new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(-0.4),
      }),
      {
        start: charge, dur: 420, obj: ray, light: { color, intensity: 3, distance: 2.5 },
        update(k) {
          ray.scale.set(1 - k * 0.6, len * out3(Math.min(1, k * 5)), 1 - k * 0.6);
          ray.material.opacity = 0.75 * (1 - k) * (0.8 + Math.random() * 0.2);
          this.level = 1 - k;
        },
      },
      flash(hit, color, { start: impact, dur: 420, size: 0.4, intensity: 5, distance: 3.5 }),
      shockwave(to.clone().add(new THREE.Vector3(0, 0.03, 0)), color, { start: impact, dur: 520, from: 0.15, to: 1, width: 0.08 }),
      burst(hit, color, { start: impact, n: 26, speed: 1.4, life: 560, size: 6 }),
    ],
  };
}

// Gerbe d'eau : des gouttes qui jaillissent haut et retombent.
function splash(at, { start = 0, n = 26, height = 1.6, spread = 0.6, life = 800 } = {}) {
  return particles(at, '#cfe3dc', {
    start, n, life, size: 6, gravity: 4.2, additive: false, opacity: 0.85,
    vel: () => {
      const a = Math.random() * Math.PI * 2;
      const s = rand(0.1, 1) * spread;
      return new THREE.Vector3(Math.cos(a) * s, rand(0.5, 1) * height * 1.6, Math.sin(a) * s);
    },
  });
}

function tentacule({ to }) {
  const impact = 420;
  const ground = to.clone().add(new THREE.Vector3(0, 0.03, 0));
  return {
    impact,
    pose: {
      dur: 760,
      // Le bras se cabre en arrière, s'étire, puis s'abat de tout son long.
      fn: (k) => {
        const rear = Math.sin(seg(k, 0, 0.45) * Math.PI * 0.5) * (1 - seg(k, 0.45, 0.55));
        const slam = Math.sin(seg(k, 0.45, 0.85) * Math.PI);
        return { tilt: -rear * 0.5 + slam * 1.05, sy: 1 + rear * 0.25, fwd: slam * 0.25 };
      },
    },
    fx: [
      splash(ground, { start: impact, n: 22, height: 0.9, spread: 0.7, life: 700 }),
      shockwave(ground, '#9fc3c9', { start: impact, dur: 520, from: 0.15, to: 0.9, width: 0.1, opacity: 0.7 }),
      flash(ground.clone().add(new THREE.Vector3(0, 0.15, 0)), '#9fc3c9', { start: impact, dur: 240, size: 0.16, intensity: 2 }),
    ],
  };
}

const KINDS = { acolyte, guetteur, harponneur, gardien, mortier, barque, navire, nef, tentacule };

// La frappe du Kraken sur une zone : l'eau se soulève au centre, puis une
// gerbe jaillit sur chaque case, et une grande onde balaie la baie.
export function krakenStrikeFx(center, tiles, groundY) {
  const impact = 520;
  const fx = [
    // Le centre se creuse puis explose.
    particles(center, '#0b1416', {
      start: 0, n: 30, life: impact, size: 9, gravity: 0, additive: false, opacity: 0.7,
      vel: () => {
        const a = Math.random() * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5);
      },
    }),
    splash(center.clone().setY(groundY), { start: impact, n: 46, height: 2.2, spread: 0.9, life: 1100 }),
    shockwave(center.clone().setY(groundY + 0.03), '#9fc3c9', { start: impact, dur: 900, from: 0.2, to: 2.2, width: 0.06, opacity: 0.8 }),
    shockwave(center.clone().setY(groundY + 0.03), '#cfe3dc', { start: impact + 120, dur: 900, from: 0.2, to: 1.6, width: 0.04, opacity: 0.5 }),
  ];
  tiles.forEach((p, i) => fx.push(splash(p.clone().add(new THREE.Vector3(0, 0.02, 0)), { start: impact + 60 + i * 35, n: 12, height: 1, spread: 0.4, life: 800 })));
  return { impact, fx };
}

// ctx : { from, to } positions au sol de l'attaquant et de la cible,
// `color` du culte attaquant.
export function attackFx(kind, ctx) {
  const dir = ctx.to.clone().sub(ctx.from).setY(0);
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
  dir.normalize();
  return (KINDS[kind] ?? acolyte)({ ...ctx, dir });
}
