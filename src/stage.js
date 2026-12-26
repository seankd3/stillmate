// The physical world: the table, the board, the pieces, the props and the room light.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export const SQUARE = 0.05795;
export const TABLE_Y = 1.004;
export const BOARD_Y = TABLE_Y + 0.0171;

const asset = (id) => `/assets/${id}/model.gltf`;
/** Rooms are real photographed spaces. `yaw` turns the room, `balance` is the camera's white balance. */
export const ROOMS = {
  sunset: { label: 'Sunset deck', hdr: 'aft_lounge', yaw: 1.57, exposure: 1.55, balance: [1, 1, 1] },
  parlour: { label: 'Green parlour', hdr: 'anniversary_lounge', yaw: 0, exposure: 1.4, balance: [0.97, 1, 1.08] },
  lounge: { label: 'Country lounge', hdr: 'lythwood_lounge', yaw: 1.57, exposure: 1.2, balance: [1, 0.96, 1.12] },
  candles: { label: 'Candlelight', hdr: 'fireplace', yaw: 0, exposure: 3, balance: [0.95, 1, 1.35], env: 0.07, candles: true },
};

export function squarePosition(square, out = new THREE.Vector3()) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return out.set((file - 3.5) * SQUARE, BOARD_Y, (3.5 - rank) * SQUARE);
}

export function squareAt(point) {
  const file = Math.floor(point.x / SQUARE + 4);
  const rank = Math.floor(4 - point.z / SQUARE);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return String.fromCharCode(97 + file) + (rank + 1);
}

function physical(source) {
  const m = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(m, source);
  m.name = source.name;
  return m;
}

const smallImages = new Map();
/** A copy of a material with textures no larger than 1024 pixels. The tracer owns the sharp ones. */
async function lite(material) {
  const copy = material.clone();
  for (const key of Object.keys(copy)) {
    const map = copy[key];
    if (!map?.isTexture || map.image.width <= 1024) continue;
    const { source } = map;
    if (!smallImages.has(source)) {
      smallImages.set(source, createImageBitmap(map.image, { resizeWidth: 1024, resizeHeight: 1024, resizeQuality: 'high' }).then((b) => new THREE.TextureSource(b)));
    }
    copy[key] = map.clone();
    copy[key].source = await smallImages.get(source);
    copy[key].needsUpdate = true;
  }
  return copy;
}

/** White marble lets light in: it scatters about a millimetre deep, so thin edges glow. Only the path tracer can show it. */
function translucent(source) {
  const m = source.clone();
  m.transmission = 0.6;
  m.thickness = 0.02;
  m.scatterStrength = 1;
  m.multiscatterColor = new THREE.Color('#f7f3ea');
  m.attenuationColor = new THREE.Color('#807c76');
  m.attenuationDistance = 0.0015;
  return m;
}

/**
 * Splits a room photo into soft light and one sun. The rasterizer cannot cast shadows from an image, so the brightest
 * light is taken out of the image and becomes a real directional light. The path tracer uses the untouched image.
 */
function splitLight(texture) {
  const { data, width } = texture.image;
  const W = 1024, H = 512, step = width / W;
  const half = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) half[i] = THREE.DataUtils.fromHalfFloat(i);
  const out = new Float32Array(W * H * 4);
  let mean = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
      const k = ((y * step + j) * width + x * step + i) * 4;
      out[o] += half[data[k]]; out[o + 1] += half[data[k + 1]]; out[o + 2] += half[data[k + 2]];
    }
    for (let c = 0; c < 3; c++) out[o + c] /= step * step;
    out[o + 3] = 1;
    mean += (out[o] + out[o + 1] + out[o + 2]) / 3 / (W * H);
  }
  const limit = mean * 12;
  const direction = new THREE.Vector3(), color = new THREE.Color(0, 0, 0);
  for (let y = 0; y < H; y++) {
    const theta = (0.5 - (y + 0.5) / H) * Math.PI;
    const solid = (2 * Math.PI / W) * (Math.PI / H) * Math.cos(theta);
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const peak = Math.max(out[o], out[o + 1], out[o + 2]);
      if (peak <= limit || theta < 0.05) continue;
      const cut = 1 - limit / peak;
      const phi = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
      const weight = peak * cut * solid;
      direction.x += Math.cos(phi) * Math.cos(theta) * weight;
      direction.y += Math.sin(theta) * weight;
      direction.z += Math.sin(phi) * Math.cos(theta) * weight;
      color.r += out[o] * cut * solid; color.g += out[o + 1] * cut * solid; color.b += out[o + 2] * cut * solid;
      for (let c = 0; c < 3; c++) out[o + c] *= 1 - cut;
    }
  }
  const soft = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.FloatType);
  soft.mapping = THREE.EquirectangularReflectionMapping;
  soft.colorSpace = THREE.LinearSRGBColorSpace;
  soft.flipY = texture.flipY;
  soft.minFilter = soft.magFilter = THREE.LinearFilter;
  soft.needsUpdate = true;
  return { soft, direction: direction.normalize(), color };
}

/** Every second pixel of a room photo. */
function halved(texture) {
  const { data, width, height } = texture.image, W = width / 2, H = height / 2;
  const from = new Uint32Array(data.buffer.slice(0)); // four half floats are two words
  const to = new Uint32Array(W * H * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = (y * W + x) * 2, b = (y * 2 * width + x * 2) * 2;
    to[a] = from[b]; to[a + 1] = from[b + 1];
  }
  texture.image = { data: new Uint16Array(to.buffer), width: W, height: H };
  return texture;
}

export class Stage {
  /** @param {{ compact?: boolean }} options `compact` traces with small textures, for a graphics card that is nearly full */
  constructor({ compact = false } = {}) {
    this.compact = compact;
    /** What the rasterizer draws. */
    this.scene = new THREE.Scene();
    /** The same objects with full-physics materials, for the path tracer. */
    this.traceScene = new THREE.Scene();
    this.pairs = [];
    /** One small light in each flame, for the path tracer. */
    this.candlelight = new THREE.Group();
    for (const x of [-0.106, 0, 0.106]) {
      const light = new THREE.PointLight('#ffb768', 0.3);
      light.position.set(x, x ? 0.374 : 0.394, 0);
      this.candlelight.add(light);
    }
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 0);
    sun.castShadow = true;
    sun.shadow.autoUpdate = false;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -0.75, right: 0.75, top: 0.75, bottom: -0.75, near: 0.1, far: 6 });
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.0006;
    sun.shadow.radius = 5;
    sun.target.position.set(0, TABLE_Y, 0);
    this.scene.add(sun, sun.target);
    this.loader = new GLTFLoader();
    this.hdr = new HDRLoader();
    this.environments = new Map();
    this.prototypes = {};
    /** Rasterizer material to path tracer material. */
    this.sharp = new Map();
  }

  async load(onProgress = () => {}) {
    const ids = ['chess_set', 'round_wooden_table_01', 'dining_chair_02', 'brass_candleholders', 'tea_set_01', 'book_encyclopedia_set_01', 'vintage_pocket_watch'];
    let done = 0;
    const models = Object.fromEntries(await Promise.all(ids.map(async (id) => {
      const { scene } = await this.loader.loadAsync(asset(id));
      onProgress(++done / (ids.length + 1));
      return [id, scene];
    })));
    await this.#lighten(Object.values(models));
    this.#furnish(models);
    this.mirror();
  }

  async #lighten(roots) {
    const done = new Map();
    const meshes = [];
    for (const root of roots) root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const mesh of meshes) {
      const { material } = mesh;
      if (!done.has(material)) {
        const full = material.name === 'chess_set_pieces_white' ? physical(material) : material;
        const small = await lite(full);
        const source = this.compact ? small.clone() : full;
        this.sharp.set(small, material.name === 'chess_set_pieces_white' ? translucent(source) : source);
        if (!this.compact) for (const map of Object.values(source)) if (map?.isTexture) map.generateMipmaps = false;
        done.set(material, small);
      }
      mesh.material = done.get(material);
    }
  }

  /** The tracer packs its own copies, so the originals can leave the graphics card. */
  freeSharpTextures() {
    if (this.compact) return; // shared with the rasterizer
    for (const material of this.sharp.values()) for (const map of Object.values(material)) if (map?.isTexture) map.dispose();
  }

  /** Rebuilds the path tracer's copy of the scene. Needed only when objects are added. */
  mirror() {
    this.scene.updateMatrixWorld(true);
    this.traceScene.clear();
    this.pairs.length = 0;
    this.scene.traverse((source) => {
      if (!source.isMesh) return;
      source.castShadow = source.receiveShadow = true;
      const copy = new THREE.Mesh(source.geometry, this.sharp.get(source.material));
      copy.matrixAutoUpdate = false;
      copy.visibleToShadowRays = source !== this.flames; // light leaves through its own flame
      this.traceScene.add(copy);
      this.pairs.push([source, copy]);
    });
    this.traceScene.add(this.candlelight);
    this.syncTrace();
  }

  syncTrace() {
    this.scene.updateMatrixWorld(true);
    for (const [source, copy] of this.pairs) copy.matrix.copy(source.matrixWorld);
  }

  #furnish(m) {
    const { scene } = this;
    const place = (object, x, y, z, yaw = 0) => {
      object.position.set(x, y, z);
      object.rotation.set(0, yaw, 0);
      scene.add(object);
      return object;
    };

    for (const node of [...m.chess_set.children]) {
      if (node.name === 'board') { this.board = node; continue; }
      const [, type, color] = node.name.split('_');
      const key = color[0] + (type === 'knight' ? 'n' : type[0]);
      if (this.prototypes[key]) continue;
      // the bishop arrives as two primitives: body and mitre
      const parts = node.isMesh ? [node] : node.children;
      this.prototypes[key] = { geometry: parts.length > 1 ? mergeGeometries(parts.map((p) => p.geometry)) : parts[0].geometry, material: parts[0].material };
    }
    place(this.board, 0, TABLE_Y, 0);
    place(m.round_wooden_table_01, 0, 0, 0);
    place(m.dining_chair_02, 0, 0.12, -1.05, 0);

    const candle = m.brass_candleholders.getObjectByName('brass_candleholder_02');
    place(candle, -0.3, TABLE_Y, -0.46, 0.5);
    this.candle = candle;
    candle.traverse((o) => { if (o.material?.name === 'brass_candleholders_flame') this.flames = o; });
    const flame = this.sharp.get(this.flames.material);
    for (const m of [flame, this.flames.material]) {
      m.emissive = new THREE.Color('#ffb768');
      m.emissiveMap = m.map;
      m.emissiveIntensity = 60;
    }

    const tea = (n) => m.tea_set_01.getObjectByName('tea_set_01_' + n);
    place(tea('saucer_circular_03'), 0.5, TABLE_Y, -0.24);
    place(tea('cup_small_01'), 0.5, TABLE_Y + 0.004, -0.24, 2.2);

    const book = (n) => m.book_encyclopedia_set_01.getObjectByName('book_encyclopedia_set_01_book' + n);
    const lay = (n, x, y, z, yaw, thick) => {
      const pivot = new THREE.Group();
      const b = book(n);
      b.position.set(0, 0, 0);
      b.rotation.set(0, 0, Math.PI / 2);
      b.position.set(0.118, thick, 0.08);
      pivot.add(b);
      place(pivot, x, y, z, yaw);
    };
    lay('01', 0.3, TABLE_Y, -0.45, 0.35, 0.019);
    lay('13', 0.3, TABLE_Y + 0.038, -0.45, 0.2, 0.018);

    const watch = m.vintage_pocket_watch;
    watch.rotation.set(-Math.PI / 2, 0, 0);
    const wp = new THREE.Group();
    wp.add(watch);
    place(wp, -0.47, TABLE_Y + 0.0075, 0.22, 0.7);
  }

  createPiece(color, type) {
    const { geometry, material } = this.prototypes[color + type];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.y = color === 'w' ? Math.PI : 0;
    this.scene.add(mesh);
    return mesh;
  }

  async setRoom(id) {
    const room = ROOMS[id];
    if (!this.environments.has(id)) {
      const texture = await this.hdr.loadAsync(`/assets/hdri/${room.hdr}.hdr`);
      texture.mapping = THREE.EquirectangularReflectionMapping;
      const light = splitLight(texture);
      this.environments.set(id, { texture: this.compact ? halved(texture) : texture, ...light });
    }
    const { texture, soft, direction, color } = this.environments.get(id);
    for (const scene of [this.scene, this.traceScene]) {
      scene.environment = scene.background = scene === this.scene ? soft : texture;
      scene.environmentIntensity = scene.backgroundIntensity = room.env ?? 1;
      scene.environmentRotation.set(0, room.yaw, 0);
      scene.backgroundRotation.set(0, room.yaw, 0);
    }
    // unlit flames wait far under the floor, so the tracer's list of objects never changes
    this.flames.position.y = room.candles ? 0 : -40;
    this.candlelight.visible = Boolean(room.candles);
    this.candlelight.position.copy(this.candle.position);
    this.candlelight.rotation.copy(this.candle.rotation);
    const { sun } = this;
    sun.position.copy(direction).applyAxisAngle(THREE.Object3D.DEFAULT_UP, room.yaw).multiplyScalar(3).add(sun.target.position);
    const strength = Math.max(color.r, color.g, color.b);
    sun.intensity = strength;
    if (strength > 0) sun.color.copy(color).multiplyScalar(1 / strength);
    if (room.candles) {
      // the rasterizer has one light with shadows, and here the flames are it
      this.flames.updateWorldMatrix(true, false);
      sun.position.copy(this.flames.getWorldPosition(new THREE.Vector3())).setY(TABLE_Y + 0.37).sub(sun.target.position).setLength(3).add(sun.target.position);
      sun.color.set('#ffb768');
      sun.intensity = 1.1;
    }
    this.room = room;
    return room;
  }
}
