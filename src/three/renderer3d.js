// Rendu 3D isométrique du jeu. Même interface que l'ancien rendu 2D :
// highlight, visible(), busy(), centerOn(), pick(), panBy(), zoomAt().
// La scène est synchronisée avec l'état du jeu à chaque image ; les
// événements du moteur déclenchent les animations.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createStage } from './stage.js';
import * as M from './models.js';
import { createWater } from './water.js';
import { createFog } from './fog.js';
import * as B from './buildings.js';
import * as U from './units.js';
import { attackFx, krakenStrikeFx } from './attacks.js';
import { withSkin } from './skins.js';
import { THEMES, applyTheme, themeProp, themeSeaProp, themeMangrove } from './themes.js';
import { VESSELS } from '../core/data.js';

const STEP_MS = 170;
const LIGHT_POOL = 14; // nombre fixe de lumières : évite de recompiler les shaders
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ELEV = (35.264 * Math.PI) / 180;

// Modèle d’une case (terre, décor, ressource, port), avant fusion. Sert au
// plateau et aux vignettes de l’interface ; `null` pour l’eau vide.
// `spent` : un jardin ou une mine qui repousse.
export function tileModel(t, seed, { spent = false, links = [] } = {}) {
  const root = new THREE.Group();
  if (t.terrain === 'land') {
    root.add(M.landBlock(seed, { sink: t.sink || 0 }));
    const top = -0.14 * (t.sink || 0);
    const deco = new THREE.Group();
    deco.position.y = top;
    if (t.city == null && t.feature === 'mangrove') deco.add(themeMangrove(seed, M.mangrove));
    if (t.city == null && t.feature === 'falaise') deco.add(M.falaise(seed));
    if (t.resource === 'relique') deco.add(M.relique());
    if (t.resource === 'epave') deco.add(M.epave(seed));
    if (t.resource === 'basalte') deco.add(M.basalte(seed));
    if (t.resource === 'ferme') deco.add(M.ferme(seed, { spent }));
    if (t.resource === 'mine') deco.add(M.mine(seed, { spent }));
    if (t.road) deco.add(B.road(links, seed));
    if (t.ruin) deco.add(B.ruinSite(seed));
    if (t.building === 'fumoir') deco.add(B.fumoirBuilding('#F5C26B', seed));
    if (t.building === 'fonderie') deco.add(B.fonderieBuilding('#F5C26B', seed));
    if (!t.feature && !t.resource && !t.ruin && !t.building && !t.road && t.city == null && !t.sink) {
      const prop = themeProp(seed);
      if (prop) deco.add(prop);
    }
    root.add(deco);
  } else if (t.resource || t.building || t.ruin) {
    if (t.ruin) root.add(B.ruinSite(seed, { water: true }));
    if (t.resource === 'nacre') root.add(M.nacre(seed));
    if (t.resource === 'banc') root.add(M.banc(seed));
    if (t.building === 'port') root.add(B.port('#F5C26B', seed));
  } else {
    // Eau libre : parfois un décor propre à la carte (bouée, glace, épave…).
    const prop = themeSeaProp(seed, t);
    if (!prop) return null;
    root.add(prop);
  }
  return root;
}

export class Renderer3D {
  constructor(canvas, game, viewerId, { water } = {}) {
    this.canvas = canvas;
    this.game = game;
    this.viewerId = viewerId;
    this.stage = createStage(canvas);
    this.scene = this.stage.scene;
    this.camera = this.stage.camera;
    this.highlight = { selected: null, moves: new Map(), attacks: [], hover: null, selectedCity: null };

    this.tileObjs = new Map(); // index de case -> { key, group }
    this.cityObjs = new Map(); // id -> { key, group, label }
    this.unitObjs = new Map(); // id -> { key, group, plate, facing }
    this.anims = new Map();
    this.shakes = new Map();
    this.ghosts = [];
    this.fx = []; // effets d'attaque en cours (voir attacks.js)
    this.poses = new Map(); // id d'unité -> élan d'attaque
    this.plateHold = new Map(); // id d'unité -> PV affichés figés jusqu'à l'impact
    this.deathAt = new Map(); // id d'unité -> instant où elle tombe
    this.impactAt = 0; // instant où le dernier coup porte
    this.floats = [];
    this.hints = new Map(); // id de cité -> rappel « allumer le feu » au-dessus de la case
    this.onCapture = null; // clic sur un rappel (branché par l'interface)
    this.exploredSize = -1;
    this.dirty = { tiles: true, cities: true, borders: true, fog: true };
    this.glide = null;
    this.raycaster = new THREE.Raycaster();

    // Le thème de la carte : matière, ciel, brume et mer.
    this.theme = THEMES[game.mapType] ?? THEMES.archipel;
    applyTheme(this.theme);
    this.scene.background.set(this.theme.sky);
    this.scene.fog.color.set(this.theme.fog);
    this.animated = new Set(); // décors fusionnés qui ont des parties animées

    this.waterStyle = water;
    this.buildSea();
    this.buildLightPool();
    this.buildOverlay();
    this.hlGroup = new THREE.Group();
    this.borderGroup = new THREE.Group();
    this.fog = createFog(game.size, { palette: this.theme.mist });
    this.buildCenterpiece();
    this.scene.add(this.hlGroup, this.borderGroup, this.fog);
    this.selectionRing = this.ring(0.37, 0.45, '#E8A33D', 0.9);
    this.hoverRing = this.ring(0.42, 0.45, '#CFE3DC', 0.35);
    this.scene.add(this.selectionRing, this.hoverRing);

    game.on((e) => this.onEvent(e));
    this.stage.onFrame((t, dt) => this.update(t, dt));
  }

  get w() {
    return this.canvas.clientWidth;
  }

  get h() {
    return this.canvas.clientHeight;
  }

  get accent() {
    return this.game.faction(this.viewerId)?.color ?? '#E8A33D';
  }

  // ---------- Requêtes ----------

  visible(x, y) {
    const f = this.game.faction(this.viewerId);
    return !f || !f.alive || this.game.isExplored(this.viewerId, x, y);
  }

  // Change le point de vue (spectateurs, rejeux) : la brume d'un culte, ou
  // toute la carte avec `null`.
  setViewer(fid) {
    this.viewerId = fid;
    this.exploredSize = -1; // update() reconstruit tout au prochain passage
    this.dirty = { tiles: true, cities: true, borders: true, fog: true };
    this.recolorSea();
  }

  // Hauteur du sol réellement dessiné sur une case.
  groundTop(t) {
    if (!t || t.terrain !== 'land' || !this.visible(t.x, t.y)) return M.WATER_LEVEL;
    if (t.sink >= 3) return M.WATER_LEVEL;
    return M.LAND_TOP - 0.14 * (t.sink || 0);
  }

  busy() {
    const now = performance.now();
    for (const a of this.anims.values()) if (now - a.start < (a.path.length - 1) * STEP_MS) return true;
    return this.fx.length > 0 || this.poses.size > 0 || now < this.impactAt;
  }

  // ---------- Caméra ----------

  centerOn(x, y, instant = false) {
    if (instant) {
      this.glide = null;
      this.stage.setView(x, y);
    } else {
      this.glide = new THREE.Vector3(x, 0, y);
    }
  }

  setZoom(z) {
    this.stage.view.zoom = z;
    this.stage.zoomBy(1);
  }

  panBy(dxPx, dyPx) {
    this.glide = null;
    const k = (2 * this.stage.view.zoom) / this.h;
    const dx = dxPx * k;
    const dy = (dyPx * k) / Math.sin(ELEV);
    this.stage.pan((-dx - dy) / Math.SQRT2, (dx - dy) / Math.SQRT2);
  }

  groundPoint(sx, sy, height = 0) {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), p) ? p : null;
  }

  zoomAt(factor, sx, sy) {
    const before = this.groundPoint(sx, sy);
    this.stage.zoomBy(factor);
    this.stage.camera.updateMatrixWorld();
    const after = this.groundPoint(sx, sy);
    if (before && after) this.stage.pan(before.x - after.x, before.z - after.z);
    this.glide = null;
  }

  // Case sous le pointeur : on teste les hauteurs de sol de haut en bas.
  pick(sx, sy) {
    for (const hgt of [M.LAND_TOP, M.LAND_TOP - 0.14, M.LAND_TOP - 0.28, M.WATER_LEVEL]) {
      const p = this.groundPoint(sx, sy, hgt);
      if (!p) continue;
      const x = Math.round(p.x);
      const y = Math.round(p.z);
      const t = this.game.tile(x, y);
      if (t && Math.abs(this.groundTop(t) - hgt) < 0.01) return { x, y };
    }
    const p = this.groundPoint(sx, sy, M.WATER_LEVEL);
    const x = Math.round(p?.x ?? -1);
    const y = Math.round(p?.z ?? -1);
    return this.game.tile(x, y) ? { x, y } : null;
  }

  // ---------- Construction ----------

  buildSea() {
    this.sea = createWater(this.game.size, { style: this.waterStyle });
    this.sea.userData.setPalette(this.theme.sea);
    this.scene.add(this.sea);
    this.recolorSea();
  }

  // La pièce maîtresse d'une carte (le Dormeur du Cratère), au centre ; elle
  // n'apparaît qu'une fois le centre découvert.
  buildCenterpiece() {
    if (!this.theme.centerpiece) return;
    const c = (this.game.size - 1) / 2;
    const piece = M.bake(this.theme.centerpiece());
    for (const e of piece.userData.emitters) {
      const l = new THREE.PointLight(e.color, e.intensity, e.distance, 1.6);
      l.position.copy(e.local);
      piece.add(l);
    }
    piece.userData.emitters = [];
    piece.position.set(c, 0, c);
    // Le Dormeur tient dans le cœur interdit de la carte (voir map.js).
    piece.scale.setScalar((this.game.size / 20) * 0.7);
    piece.visible = false;
    this.centerpiece = piece;
    this.scene.add(piece);
    this.animated.add(piece);
  }

  recolorSea() {
    this.sea.userData.recolor((x, y) => {
      const t = this.game.tile(x, y);
      if (!this.visible(x, y) || t.terrain === 'deep') return 'deep';
      if (t.terrain === 'land') return (t.sink || 0) < 3 ? 'land' : 'shallow';
      return t.drowned ? 'sunken' : 'shallow';
    });
  }

  buildLightPool() {
    this.emitters = new Set();
    this.pool = Array.from({ length: LIGHT_POOL }, () => {
      const l = new THREE.PointLight('#ffffff', 0, 2, 1.8);
      this.scene.add(l);
      return l;
    });
  }

  buildOverlay() {
    this.overlay = document.createElement('div');
    this.overlay.className = 'overlay';
    this.canvas.after(this.overlay);
  }

  // Les repères de jeu (sélection, survol, cibles, cases atteignables) se
  // dessinent par-dessus tout : un bâtiment ou un arbre ne les cache jamais.
  ring(inner, outer, color, opacity) {
    const geo = new THREE.RingGeometry(inner, outer, 4, 1, Math.PI / 4);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false, fog: false }));
    m.renderOrder = 20;
    m.visible = false;
    return m;
  }

  // Vide un groupe d'objets à usage unique (géométries et matériaux propres).
  clear(group) {
    for (const o of [...group.children]) {
      o.geometry?.dispose();
      o.material?.dispose();
      o.removeFromParent();
    }
  }

  // Ajoute un modèle à la scène et enregistre ses lumières.
  adopt(group, { dim = 1 } = {}) {
    for (const e of group.userData.emitters ?? []) {
      e.obj = group;
      e.intensity *= dim;
      e.seed = Math.random() * 10;
      this.emitters.add(e);
    }
    this.scene.add(group);
    return group;
  }

  drop(group) {
    this.animated.delete(group);
    for (const e of group.userData.emitters ?? []) this.emitters.delete(e);
    M.disposeGroup(group);
  }

  tileKey(t) {
    if (!this.visible(t.x, t.y)) return 'fog';
    return `${t.terrain}|${t.feature}|${t.resource}|${t.building}|${t.regrowAt > this.game.turn}|${t.city != null}|${t.ruin}|${t.road ? this.roadLinks(t).join(';') : ''}`;
  }

  // Voisins reliés par la route (autres routes et phares).
  roadLinks(t) {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = (dx || dy) && this.game.tile(t.x + dx, t.y + dy);
        if (n && n.terrain === 'land' && (n.road || n.city != null)) out.push([dx, dy]);
      }
    }
    return out;
  }

  buildTile(t, i) {
    const root = tileModel(t, i * 7 + 3, { spent: t.regrowAt > this.game.turn, links: t.road ? this.roadLinks(t) : [] });
    if (!root) return null;
    const baked = M.bake(root);
    baked.position.set(t.x, 0, t.y);
    if (baked.userData.anims.length) this.animated.add(baked);
    return baked;
  }

  syncTiles() {
    this.game.tiles.forEach((t, i) => {
      const key = this.tileKey(t);
      const rec = this.tileObjs.get(i);
      if (rec?.key === key) return;
      if (rec?.group) this.drop(rec.group);
      const group = key === 'fog' ? null : this.buildTile(t, i);
      if (group) this.adopt(group);
      this.tileObjs.set(i, { key, group });
    });
  }

  syncCities() {
    for (const city of this.game.cities) {
      const vis = this.visible(city.x, city.y);
      const key = `${vis}|${city.owner}|${city.level}|${city.capital}|${city.fanal}|${city.wall}|${city.monuments}|${city.embassies.join(',')}`;
      let rec = this.cityObjs.get(city.id);
      if (rec?.key === key) continue;
      if (rec?.group) this.drop(rec.group);
      if (!rec) {
        rec = { label: document.createElement('div') };
        rec.label.className = 'clabel';
        this.overlay.appendChild(rec.label);
        this.cityObjs.set(city.id, rec);
      }
      rec.key = key;
      rec.group = null;
      rec.label.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const f = city.owner != null ? this.game.faction(city.owner) : null;
      // Chaque culte bâtit dans son propre style ; les ruines neutres n'en ont pas.
      const opts = { color: f?.color, seed: city.id };
      const model = city.fanal
        ? withSkin(f?.id, 'fanal', () => B.fanal({ color: f?.color ?? '#56645f', light: f?.light ?? '#3a4643', seed: city.id }), opts)
        : f ? withSkin(f.id, 'city', () => B.city({ level: city.level, capital: city.capital, color: f.color, light: f.light, seed: city.id }), opts) : M.sanctuary();
      // Un ornement propre à la carte autour des cités qui ont grandi.
      if (f && !city.fanal && city.level >= 2 && this.theme.cityDecor) model.add(this.theme.cityDecor(city.id * 3 + 1));
      if (f && (city.wall || city.monuments || city.embassies.length)) {
        model.add(B.cityExtras({
          wall: city.wall, monuments: city.monuments, seed: city.id,
          embassies: city.embassies.map((id) => this.game.faction(id)?.color ?? '#e7e2d6'),
        }));
      }
      rec.group = this.adopt(M.bake(model));
      if (rec.group.userData.anims.length) this.animated.add(rec.group);
      rec.group.position.set(city.x, 0, city.y);
      const pips = f ? Array.from({ length: city.level + 1 }, (_, i) => `<i class="${i < city.pop ? 'on' : ''}"></i>`).join('') : '';
      rec.label.style.setProperty('--c', f ? f.color : '#2C4A44');
      rec.label.innerHTML = city.fanal
        ? `<span class="cname"><span class="nm${f ? '' : ' neutral'}">Fanal</span></span>`
        : f
          ? `<span class="cname"><span class="lv">${city.level}</span><span class="nm">${city.name}</span></span><span class="pips">${pips}</span>`
          : '<span class="cname"><span class="nm neutral">Sanctuaire</span></span>';
      rec.popKey = `${city.pop}`;
    }
  }

  unitKey(u) {
    const spent = this.game.current.id === u.owner && u.moved && u.attacked;
    return `${u.type}|${u.vessel}|${u.owner}|${!!u.veteran}|${spent}`;
  }

  buildUnit(u, spent) {
    const f = this.game.faction(u.owner);
    const color = spent ? M.mix(f.color, '#0B1416', 0.6) : f.color;
    const model = withSkin(u.owner, u.vessel ? 'vessel' : 'unit',
      () => (u.vessel ? U.vessel(u.vessel, color, u.id) : U.unit(u.type, color, u.id)), { color, seed: u.id, type: u.type });
    model.position.set(0, 0, 0);
    const group = this.adopt(M.bake(model), { dim: spent ? 0.2 : 1 });
    group.rotation.order = 'YXZ'; // la bascule d'attaque suit l'orientation de l'unité
    return group;
  }

  // Point où l'unité se tient : sur une cité, devant les bâtiments, côté caméra.
  spotOf(u, pt = u) {
    const onCity = !u.vessel && this.game.tile(pt.x, pt.y)?.city != null;
    return { x: pt.x + (onCity ? 0.27 : 0), y: pt.y + (onCity ? 0.27 : 0) };
  }

  syncUnits(now, t) {
    const alive = new Set();
    for (const u of this.game.units) {
      alive.add(u.id);
      const key = this.unitKey(u);
      let rec = this.unitObjs.get(u.id);
      if (!rec) {
        rec = { facing: Math.PI / 4, plate: document.createElement('div') };
        rec.plate.className = 'plate';
        this.overlay.appendChild(rec.plate);
        this.unitObjs.set(u.id, rec);
      }
      if (rec.key !== key) {
        if (rec.group) this.drop(rec.group);
        rec.group = this.buildUnit(u, key.endsWith('true'));
        rec.key = key;
      }
      // Position (animée le long du chemin). Sur une cité, l'unité se tient
      // devant les bâtiments, côté caméra.
      const spot = (pt) => this.spotOf(u, pt);
      let { x: gx, y: gy } = spot(u);
      let hop = 0;
      const anim = this.anims.get(u.id);
      if (anim) {
        // Un déplacement peut attendre son tour (avancer sur la case d'un ennemi abattu).
        const p = Math.max(0, (now - anim.start) / STEP_MS);
        if (p >= anim.path.length - 1) {
          this.anims.delete(u.id);
        } else {
          const i = Math.max(0, Math.floor(p));
          const k = p - i;
          const a = spot(anim.path[i]);
          const b = spot(anim.path[i + 1]);
          gx = a.x + (b.x - a.x) * k;
          gy = a.y + (b.y - a.y) * k;
          hop = Math.sin(k * Math.PI) * 0.08;
          if (b.x !== a.x || b.y !== a.y) rec.facing = u.vessel ? Math.atan2(-(b.y - a.y), b.x - a.x) : Math.atan2(b.x - a.x, b.y - a.y);
        }
      }
      const tile = this.game.tile(Math.round(gx), Math.round(gy));
      const g = rec.group;
      let y = u.vessel ? M.WATER_LEVEL - 0.02 + Math.sin(t * 1.4 + u.id) * 0.02 : this.groundTop(tile) + hop;
      if (!u.vessel && tile.terrain !== 'land') y = M.WATER_LEVEL + hop;
      let sx = 0;
      const shake = this.shakes.get(u.id);
      if (shake) {
        const k = (now - shake) / 320;
        if (k > 1) this.shakes.delete(u.id);
        else if (k >= 0) sx = Math.sin(k * 30) * 0.05 * (1 - k);
      }
      // Élan d'attaque : avancée vers la cible, saut, écrasement, bascule.
      let pose = {};
      const attack = this.poses.get(u.id);
      if (attack) {
        const k = (now - attack.start) / attack.dur;
        if (k >= 1) this.poses.delete(u.id);
        else if (k >= 0) pose = attack.fn(k);
      }
      const fwd = pose.fwd ?? 0;
      // Un tentacule regarde toujours dans sa direction (vers les 3 cases qu'il frappe).
      if (u.dir && !attack) rec.facing = Math.atan2(u.dir.x, u.dir.y);
      g.position.set(gx + sx + (attack ? attack.dir.x * fwd : 0), y + (pose.up ?? 0), gy - sx + (attack ? attack.dir.z * fwd : 0));
      g.rotation.y = rec.facing;
      g.rotation.x = (pose.tilt ?? 0) + (pose.roll ?? 0);
      g.rotation.z = u.vessel ? Math.sin(t * 1.1 + u.id) * 0.04 : 0;
      g.scale.set(pose.sxz ?? 1, pose.sy ?? 1, pose.sxz ?? 1);
      U.animateParts(g, t, !!anim);
      // Une unité invisible (Voilé, Lanternes sourdes) ne se montre qu'à qui la voit.
      const vis = this.visible(u.x, u.y) && (this.viewerId == null || this.game.unitVisibleTo(this.viewerId, u));
      g.visible = vis;
      // Plaque de PV.
      const maxHp = this.game.stats(u).maxHp;
      const f = this.game.faction(u.owner);
      const plateKey = `${u.hp}|${key}`;
      if (rec.plateKey !== plateKey && !(this.plateHold.get(u.id) > now)) {
        rec.plate.textContent = u.hp;
        rec.plate.style.setProperty('--c', f.color);
        rec.plate.classList.toggle('low', u.hp / maxHp <= 0.35);
        rec.plate.classList.toggle('spent', key.endsWith('true'));
        rec.plate.classList.toggle('vet', !!u.veteran);
        rec.plateKey = plateKey;
      }
      const plateY = u.vessel ? 0.95 : u.type === 'tentacule' ? 0.98 : u.type === 'gardien' ? 0.62 : 0.58;
      this.place(rec.plate, vis, gx, y + plateY, gy);
    }
    for (const [id, rec] of this.unitObjs) {
      if (alive.has(id)) continue;
      if (rec.group) this.ghosts.push({ group: rec.group, start: this.deathAt.get(id) ?? now });
      this.deathAt.delete(id);
      rec.plate.remove();
      this.unitObjs.delete(id);
    }
  }

  // Bordures de territoire : tirets lumineux le long des frontières.
  syncBorders() {
    this.clear(this.borderGroup);
    const byFaction = new Map();
    for (const t of this.game.tiles) {
      if (t.owner == null || !this.visible(t.x, t.y)) continue;
      const y = this.groundTop(t) + 0.012;
      DIRS.forEach(([dx, dy]) => {
        const n = this.game.tile(t.x + dx, t.y + dy);
        if (n && n.owner === t.owner) return;
        const list = byFaction.get(t.owner) ?? [];
        for (let k = 0; k < 4; k++) {
          const along = -0.5 + 0.035 + k * 0.25 + 0.09;
          const g = new THREE.PlaneGeometry(dx ? 0.03 : 0.16, dx ? 0.16 : 0.03);
          g.rotateX(-Math.PI / 2);
          g.translate(t.x + dx * 0.47 + (dx ? 0 : along), y, t.y + dy * 0.47 + (dy ? 0 : along));
          list.push(g);
        }
        byFaction.set(t.owner, list);
      });
    }
    for (const [fid, geos] of byFaction) {
      const merged = mergeGeometries(geos);
      geos.forEach((g) => g.dispose());
      const color = this.game.faction(fid).color;
      const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }));
      mesh.renderOrder = 1;
      this.borderGroup.add(mesh);
    }
  }

  // Brume : un voile animé recouvre les cases inexplorées et se retire en
  // douceur quand elles sont découvertes.
  syncFog() {
    this.fog.userData.setVisibility((x, y) => this.visible(x, y));
  }

  syncHighlights() {
    const h = this.highlight;
    if (this._moves !== h.moves || this._attacks !== h.attacks) {
      this._moves = h.moves;
      this._attacks = h.attacks;
      this.clear(this.hlGroup);
      const accent = this.accent;
      for (const step of h.moves.values()) {
        const t = this.game.tile(step.x, step.y);
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, fog: false }));
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(step.x, this.groundTop(t) + 0.02, step.y);
        dot.renderOrder = 21;
        this.hlGroup.add(dot);
      }
      for (const u of h.attacks) {
        const r = this.ring(0.34, 0.45, '#D9604F', 0.9);
        r.visible = true;
        r.position.set(u.x, this.groundTop(this.game.tile(u.x, u.y)) + 0.02, u.y);
        this.hlGroup.add(r);
      }
    }
    const sel = h.selected;
    this.selectionRing.visible = !!sel;
    if (sel) {
      const rec = sel.type && this.anims.has(sel.id) ? this.unitObjs.get(sel.id) : null;
      const pos = rec?.group?.position;
      const x = pos ? pos.x : sel.x;
      const z = pos ? pos.z : sel.y;
      this.selectionRing.material.color.set(this.accent);
      this.selectionRing.position.set(x, this.groundTop(this.game.tile(Math.round(x), Math.round(z))) + 0.022, z);
    }
    this.hoverRing.visible = !!h.hover;
    if (h.hover) this.hoverRing.position.set(h.hover.x, this.groundTop(this.game.tile(h.hover.x, h.hover.y)) + 0.021, h.hover.y);
  }

  // ---------- Événements → animations ----------

  onEvent(e) {
    const now = performance.now();
    if (e.type === 'move') {
      // Après un coup fatal, l'attaquant n'avance qu'une fois le coup porté.
      this.anims.set(e.unit.id, { path: e.path, start: Math.max(now, this.impactAt + 60) });
    } else if (e.type === 'attack' || e.type === 'retaliate') {
      const { attacker: a, defender: d } = e;
      // La riposte attend que le premier coup ait porté.
      const begin = e.type === 'retaliate' ? Math.max(now, this.impactAt + 140) : now;
      this.impactAt = begin + this.playAttack(a, d, begin);
      this.shakes.set(d.id, this.impactAt);
      this.plateHold.set(d.id, this.impactAt);
      this.addFloat(d.x, d.y, `−${e.damage}`, '#e58c7a', this.impactAt - now);
    } else if (e.type === 'death') {
      this.deathAt.set(e.unit.id, Math.max(now, this.impactAt));
    } else if (e.type === 'splash') {
      this.shakes.set(e.defender.id, this.impactAt);
      this.plateHold.set(e.defender.id, this.impactAt);
      this.addFloat(e.defender.x, e.defender.y, `−${e.damage}`, '#e58c7a', Math.max(0, this.impactAt - now) + 80);
    } else if (e.type === 'promote') {
      this.addFloat(e.unit.x, e.unit.y, 'Vétéran', '#e7e2d6');
    } else if (e.type === 'ruin') {
      const label = { huile: '+10 huile', savoir: 'Savoir oublié', fidele: 'Un fidèle', carte: 'Carte révélée', lumiere: '+3 lumière' }[e.reward];
      this.addFloat(e.x, e.y, label, '#e7e2d6');
      this.dirty.tiles = true;
    } else if (e.type === 'reward') {
      this.addFloat(e.city.x, e.city.y, { atelier: 'Atelier', eclaireur: 'Éclaireur', rempart: 'Remparts', tresor: '+5 huile', rayonnement: 'Rayonnement', ferveur: 'Ferveur', monument: 'Monument', avatar: 'Avatar' }[e.choice], '#e7e2d6');
      this.dirty.cities = this.dirty.borders = true;
    } else if (e.type === 'embassy') {
      this.addFloat(e.city.x, e.city.y, 'Ambassade', e.faction.color);
      this.dirty.cities = true;
    } else if (e.type === 'peace' || e.type === 'war') {
      this.dirty.borders = true;
    } else if (e.type === 'heal') {
      this.addFloat(e.unit.x, e.unit.y, `+${e.amount}`, '#8fc9a0');
    } else if (e.type === 'harvest') {
      this.addFloat(e.x, e.y, `+${e.amount} lumière`, '#e7e2d6');
      this.dirty.tiles = true;
    } else if (e.type === 'build') {
      const label = { port: 'Port bâti', fanal: 'Fanal allumé', route: 'Route', fumoir: `Fumoir +${e.amount}`, fonderie: `Fonderie +${e.amount}` }[e.kind];
      this.addFloat(e.x, e.y, label ?? 'Bâti', '#e7e2d6');
      this.dirty.tiles = this.dirty.cities = this.dirty.borders = true;
    } else if (e.type === 'meet') {
      this.dirty.cities = true;
    } else if (e.type === 'turnStart') {
      this.dirty.tiles = true; // jardins et mines qui ont repoussé
    } else if (e.type === 'krakenWarn') {
      this.showKrakenWarning(e.zone);
    } else if (e.type === 'krakenStrike') {
      this.showKrakenWarning(null);
      if (e.zone.tiles.some((t) => this.visible(t.x, t.y))) this.playKrakenStrike(e.zone, now);
      for (const u of e.hit) {
        this.shakes.set(u.id, this.impactAt);
        this.plateHold.set(u.id, this.impactAt);
        this.addFloat(u.x, u.y, `−${e.damage}`, '#e58c7a', this.impactAt - now);
      }
    } else if (e.type === 'krakenRise') {
      this.addFloat(e.unit.x, e.unit.y, 'Tentacule', '#9fc3c9', Math.max(0, this.impactAt - now));
    } else if (e.type === 'krakenReward') {
      this.addFloat(e.unit.x, e.unit.y, `+${e.amount} huile`, '#8fc9a0', Math.max(0, this.impactAt - now) + 300);
    } else if (e.type === 'levelup') {
      this.addFloat(e.city.x, e.city.y, `Niveau ${e.city.level}`, '#e7e2d6');
      this.dirty.cities = this.dirty.borders = true;
    } else if (e.type === 'capture') {
      this.addFloat(e.city.x, e.city.y, 'Le feu est allumé', '#e7e2d6');
      this.dirty.cities = this.dirty.borders = true;
    } else if (e.type === 'train') {
      this.addFloat(e.city.x, e.city.y, 'Nouveau fidèle', '#e7e2d6');
    } else if (e.type === 'upgrade') {
      this.addFloat(e.unit.x, e.unit.y, VESSELS[e.unit.vessel].name, '#e7e2d6');
    } else if (e.type === 'eliminated') {
      this.dirty.cities = this.dirty.borders = true;
    }
  }

  // Joue l'attaque propre à la troupe et renvoie le délai avant l'impact.
  playAttack(a, d, begin) {
    const at = (u) => {
      const p = this.spotOf(u);
      const tile = this.game.tile(u.x, u.y);
      const y = u.vessel || tile.terrain !== 'land' ? M.WATER_LEVEL : this.groundTop(tile);
      return new THREE.Vector3(p.x, y, p.y);
    };
    const from = at(a);
    const to = at(d);
    const atk = attackFx(a.vessel ?? a.type, { from, to, color: this.game.faction(a.owner).color });
    if (!this.visible(a.x, a.y) && !this.visible(d.x, d.y)) return atk.impact;
    const dir = to.clone().sub(from).setY(0).normalize();
    // L'attaquant se tourne vers sa cible (les navires avancent vers +x).
    const rec = this.unitObjs.get(a.id);
    if (rec) rec.facing = a.vessel ? Math.atan2(-dir.z, dir.x) : Math.atan2(dir.x, dir.z);
    this.poses.set(a.id, { start: begin, dur: atk.pose.dur, fn: atk.pose.fn, dir });
    for (const f of atk.fx) this.addFx(f, begin);
    return atk.impact;
  }

  // Les 3 cases que fouette chaque tentacule, teintées de rouge : on sait où
  // ne pas s'arrêter.
  syncKrakenFront() {
    const tentacles = this.game.unitsOf(-1).filter((t) => this.visible(t.x, t.y));
    const key = tentacles.map((t) => `${t.id}:${t.x},${t.y},${t.dir?.x},${t.dir?.y}`).join('|');
    if (key === this.krakenFrontKey) return;
    this.krakenFrontKey = key;
    if (!this.krakenFront) {
      this.krakenFront = new THREE.Group();
      this.scene.add(this.krakenFront);
    }
    this.clear(this.krakenFront);
    for (const t of tentacles) {
      for (const n of this.game.tentacleFront(t)) {
        if (!this.visible(n.x, n.y)) continue;
        const geo = new THREE.CircleGeometry(0.46, 4, Math.PI / 4);
        geo.rotateX(-Math.PI / 2);
        const tile = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#e58c7a', transparent: true, opacity: 0.22, depthWrite: false, depthTest: false, fog: false }));
        tile.position.set(n.x, this.groundTop(n) + 0.025, n.y);
        tile.renderOrder = 19;
        this.krakenFront.add(tile);
        const edge = new THREE.Mesh(new THREE.RingGeometry(0.43, 0.46, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e58c7a', transparent: true, opacity: 0.6, depthWrite: false, depthTest: false, fog: false }));
        edge.position.copy(tile.position);
        edge.renderOrder = 19;
        this.krakenFront.add(edge);
      }
    }
  }

  // Remous annonciateurs : des cercles d'écume qui palpitent sur la zone,
  // jusqu'à la frappe (`zone` nul pour les effacer).
  showKrakenWarning(zone) {
    if (this.krakenWarn) {
      this.clear(this.krakenWarn);
      this.krakenWarn.removeFromParent();
      this.krakenWarn = null;
    }
    if (!zone) return;
    const g = new THREE.Group();
    for (const t of zone.tiles) {
      if (!this.visible(t.x, t.y)) continue;
      const geo = new THREE.RingGeometry(0.2, 0.26, 24);
      geo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#9fc3c9', transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
      ring.position.set(t.x, this.groundTop(t) + 0.03, t.y);
      ring.userData.phase = Math.random() * Math.PI * 2;
      ring.renderOrder = 3;
      g.add(ring);
    }
    this.krakenWarn = g;
    this.scene.add(g);
  }

  // La frappe : une gerbe d'eau et une onde sur toute la zone.
  playKrakenStrike(zone, begin) {
    const center = this.game.tile(zone.x, zone.y);
    const at = new THREE.Vector3(zone.x, M.WATER_LEVEL, zone.y);
    const fx = krakenStrikeFx(at, zone.tiles.map((t) => new THREE.Vector3(t.x, this.groundTop(t), t.y)), this.groundTop(center));
    this.impactAt = begin + fx.impact;
    for (const f of fx.fx) this.addFx(f, begin);
  }

  addFx(f, begin) {
    f.start += begin;
    f.obj.visible = false;
    this.scene.add(f.obj);
    if (f.light?.intensity > 0) {
      f.emitter = {
        local: new THREE.Vector3(), color: new THREE.Color(f.light.color), intensity: 0,
        base: f.light.intensity, distance: f.light.distance, obj: f.obj, seed: 0,
      };
      this.emitters.add(f.emitter);
    }
    this.fx.push(f);
  }

  dropFx(f) {
    if (f.emitter) this.emitters.delete(f.emitter);
    f.obj.removeFromParent();
    f.obj.traverse((o) => {
      o.geometry?.dispose();
      if (o.material?.userData.fx) o.material.dispose();
    });
  }

  addFloat(x, y, text, color, delay = 0) {
    if (!this.visible(x, y)) return;
    const el = document.createElement('div');
    el.className = 'float';
    el.textContent = text;
    el.style.color = color;
    el.style.display = 'none';
    this.overlay.appendChild(el);
    this.floats.push({ el, x, y, start: performance.now() + delay });
  }

  // ---------- Image par image ----------

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }

  place(el, vis, x, y, z) {
    if (!vis) {
      el.style.display = 'none';
      return;
    }
    const p = this.project(x, y, z);
    el.style.display = '';
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
  }

  update(t, dt) {
    const now = performance.now();
    if (this.glide) {
      const v = this.stage.view.target;
      v.lerp(this.glide, 0.12);
      this.stage.pan(0, 0);
      if (v.distanceTo(this.glide) < 0.01) this.glide = null;
    }
    const f = this.game.faction(this.viewerId);
    const explored = f ? f.explored.size : 0;
    if (explored !== this.exploredSize) {
      this.exploredSize = explored;
      this.dirty = { tiles: true, cities: true, borders: true, fog: true };
      this.recolorSea();
    }
    if (this.dirty.tiles) this.syncTiles();
    if (this.dirty.cities) this.syncCities();
    if (this.dirty.borders) this.syncBorders();
    if (this.dirty.fog) this.syncFog();
    this.dirty = { tiles: false, cities: false, borders: false, fog: false };

    this.sea.userData.update(t);
    this.syncUnits(now, t);
    this.syncHighlights();

    // Unités disparues : elles s'enfoncent et s'effacent (une fois le coup porté).
    this.ghosts = this.ghosts.filter((g) => {
      const k = (now - g.start) / 700;
      if (k < 0) return true;
      if (k >= 1) {
        this.drop(g.group);
        return false;
      }
      g.group.position.y -= 0.004;
      g.group.scale.setScalar(1 - k * 0.6);
      return true;
    });
    this.syncKrakenFront();
    // Décors animés (spores, voiles, bancs, le Dormeur).
    for (const g of this.animated) U.animateParts(g, t);
    if (this.centerpiece && !this.centerpiece.visible) {
      const c = Math.round((this.game.size - 1) / 2);
      this.centerpiece.visible = this.visible(c, c) || this.visible(c - 2, c) || this.visible(c + 2, c) || this.visible(c, c - 2) || this.visible(c, c + 2);
    }
    // Remous du Kraken : les cercles s'élargissent et palpitent.
    for (const ring of this.krakenWarn?.children ?? []) {
      const k = (t * 0.8 + ring.userData.phase) % 1;
      ring.scale.setScalar(0.6 + k * 1.2);
      ring.material.opacity = 0.55 * (1 - k);
    }
    // Effets d'attaque.
    this.fx = this.fx.filter((f) => {
      const k = (now - f.start) / f.dur;
      if (k < 0) return true;
      if (k >= 1) {
        this.dropFx(f);
        return false;
      }
      f.obj.visible = true;
      f.update(k);
      if (f.emitter) f.emitter.intensity = f.emitter.base * (f.level ?? 1);
      return true;
    });
    this.fog.userData.update(t, dt);
    this.assignLights(t);
    this.updateOverlay(now);
  }

  // Les lumières les plus proches du centre de la vue reçoivent une
  // vraie source lumineuse ; les autres ne gardent que leur halo.
  assignLights(t) {
    const target = this.stage.view.target;
    const list = [];
    const p = new THREE.Vector3();
    for (const e of this.emitters) {
      if (!e.obj.parent || !e.obj.visible) continue;
      e.obj.localToWorld(p.copy(e.local));
      const d = (p.x - target.x) ** 2 + (p.z - target.z) ** 2;
      list.push({ e, d, x: p.x, y: p.y, z: p.z });
    }
    list.sort((a, b) => a.d - b.d);
    this.pool.forEach((light, i) => {
      const item = list[i];
      if (!item) {
        light.intensity = 0;
        return;
      }
      const { e } = item;
      light.position.set(item.x, item.y, item.z);
      light.color.copy(e.color);
      light.distance = e.distance;
      light.intensity = e.intensity * (0.88 + Math.sin(t * 9 + e.seed) * 0.06 + Math.sin(t * 23 + e.seed * 2) * 0.05);
    });
    this.sea.userData.setLights(this.pool);
    this.fog.userData.setLights(this.pool);
  }

  // Rappel au-dessus d'un sanctuaire (ou d'un phare ennemi) où se tient une
  // de nos troupes : une petite flamme au centre de la case, éteinte si la
  // troupe vient d'arriver, allumée (et cliquable) quand on peut y allumer le feu.
  updateCaptureHints() {
    const g = this.game;
    const me = this.viewerId;
    const wanted = new Map();
    if (me != null && !g.result) {
      for (const u of g.unitsOf(me)) {
        const city = g.cityAt(u.x, u.y);
        if (!city || city.owner === me || u.vessel || g.atPeace(me, city.owner)) continue;
        const ready = g.current.id === me && g.canCapture(u);
        wanted.set(city.id, { city, unit: u, ready });
      }
    }
    for (const [id, el] of this.hints) {
      if (!wanted.has(id)) {
        el.remove();
        this.hints.delete(id);
      }
    }
    for (const [id, { city, unit, ready }] of wanted) {
      let el = this.hints.get(id);
      if (!el) {
        el = document.createElement('button');
        el.className = 'capture-hint';
        el.onclick = (e) => {
          e.stopPropagation();
          if (el.dataset.ready === 'true') this.onCapture?.(el.unit);
        };
        this.overlay.appendChild(el);
        this.hints.set(id, el);
      }
      el.unit = unit;
      const key = `${ready}|${city.owner}`;
      if (el.dataset.key !== key) {
        el.dataset.key = key;
        el.dataset.ready = String(ready);
        el.classList.toggle('ready', ready);
        el.innerHTML = '<svg viewBox="0 0 12 16" width="11" height="14" aria-hidden="true"><path d="M6 1c3 4 5 6 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z" fill="currentColor"/></svg>';
        const target = city.owner == null ? 'ce sanctuaire' : city.name;
        el.title = ready ? `Allumer le feu de ton culte sur ${target}` : 'Reste ici sans bouger : au prochain tour, tu pourras allumer le feu';
        el.setAttribute('aria-label', el.title);
      }
      // Au centre de la case, au-dessus du sanctuaire.
      this.place(el, this.visible(city.x, city.y), city.x, M.LAND_TOP + 0.62, city.y);
    }
  }

  updateOverlay(now) {
    for (const city of this.game.cities) {
      const rec = this.cityObjs.get(city.id);
      if (!rec) continue;
      const vis = this.visible(city.x, city.y);
      if (vis && rec.popKey !== `${city.pop}`) {
        rec.popKey = `${city.pop}`;
        rec.label.querySelectorAll('.pips i').forEach((el, i) => el.classList.toggle('on', i < city.pop));
      }
      rec.label.classList.toggle('sel', this.highlight.selectedCity === city.id);
      // Les sanctuaires neutres n'ont pas d'étiquette : seuls les phares d'un culte en portent une.
      // Décalée autant en x qu'en z : l'étiquette tombe pile sous le phare à l'écran.
      this.place(rec.label, vis && city.owner != null, city.x + 0.32, M.LAND_TOP, city.y + 0.32);
    }
    this.updateCaptureHints();
    this.floats = this.floats.filter((f) => {
      const k = (now - f.start) / 1400;
      if (k >= 1) {
        f.el.remove();
        return false;
      }
      if (k < 0) return true;
      const tile = this.game.tile(f.x, f.y);
      this.place(f.el, true, f.x, this.groundTop(tile) + 0.75 + k * 0.35, f.y);
      f.el.style.opacity = String(1 - k * k);
      return true;
    });
  }
}
