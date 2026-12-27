// Turns the stage into pictures.
//
// Still scenes are path traced: real light transport, denoised, refining for as long as nothing moves. While something
// moves there is no time to trace, so the last traced picture is carried along. Every surface point is looked up where it
// was in that picture and its light is corrected by how much the rasterized light changed there. Surfaces the picture
// never saw use the rasterized light directly.
//
// After a move most of the board looks as it did. Where nothing changed, the finished picture stays on screen and only the
// rest starts over, until the new picture is as finished as the old one and replaces it everywhere.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, clamp, distance, exp, float, max, mix, mrt, normalView, output, positionLocal, renderOutput, smoothstep, texture,
  uniform, uv, vec2, vec3, vec4, fract, sin, dot,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { fsr1 } from 'three/addons/tsl/display/FSR1Node.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { PhysicalCamera } from 'three-gpu-pathtracer';
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker';
import { initUNetFromURL } from 'oidn-webgpu';

// Samples per pixel at which a finished picture is shown, and the denoiser network that suits each
const LADDER = [[8, 'fast'], [32, 'fast'], [128, 'fine'], [512, 'fine']];
const FULL = LADDER.at(-1)[0];
const SETTLE_MS = 90;
const FADE_MS = 420;
const STEADY_FRAMES = 24; // shifted frames averaged while the first traced picture is on its way
const SLOW_MS = 5000; // a first picture slower than this lowers the resolution
const LEAST_PIXELS = 1.2e6;

const halfTarget = () => new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

/** Colour, where each point was in the traced picture, normals and depth. */
function geometryTarget() {
  const target = new THREE.RenderTarget(1, 1, { count: 3, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) });
  ['output', 'was', 'normal'].forEach((name, i) => { target.textures[i].name = name; });
  target.textures[1].type = THREE.FloatType;
  target.textures[1].minFilter = target.textures[1].magFilter = THREE.NearestFilter;
  return target;
}

export class View extends THREE.EventDispatcher {
  /** @param {{ traced?: boolean }} options without `traced` only the rasterizer draws, which needs far less memory */
  constructor(stage, { traced = true } = {}) {
    super();
    this.traced = traced;
    this.stage = stage;
    this.camera = new PhysicalCamera(28, 1, 0.02, 100);
    this.camera.fStop = 9;
    this.focus = new THREE.Vector3(0, 1.02, 0);
    /** What the lens is focused on, when it is not the middle of the view. */
    this.sharp = null;
    this.moved = true;
    this.lastMove = 0;
    this.traceDirty = true;
    this.hasPicture = false;
    this.rung = 0;
    this.fade = 1;
    this.presentDirty = true;
    this.overlay = new THREE.Scene();
    this.samples = 0;
    this.pace = 16;
    this.lastFrame = performance.now();
    /** The most pixels to trace. */
    this.budget = 2.3e6;
  }

  async init(canvas) {
    const { stage } = this;
    // the browser's graphics process can still be starting, so ask more than once
    let adapter = null;
    for (let i = 0; navigator.gpu && !adapter && i < 5; i++) {
      if (i) await new Promise((r) => setTimeout(r, 600));
      adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
    }
    if (!adapter) throw Object.assign(new Error('Stillmate needs a computer with a graphics card and a browser with WebGPU. Try a current Chrome or Edge with hardware acceleration on.'), { unsupported: true });
    const renderer = this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, trackTimestamp: true, powerPreference: 'high-performance' });
    await renderer.init();
    renderer.backend.device.addEventListener('uncapturederror', ({ error }) => {
      if (error instanceof GPUOutOfMemoryError) this.dispatchEvent({ type: 'full' });
    });
    renderer.backend.device.lost.then(({ reason }) => { if (reason !== 'destroyed') this.dispatchEvent({ type: 'full' }); });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#buildRaster();
    this.#buildComposite();
    if (this.traced) this.#buildMerge();
    this.#buildPresent();

    if (!this.traced) return;
    const tracer = this.tracer = new WebGPUPathTracer(renderer);
    tracer.renderToCanvas = false;
    tracer.synchronizeRenderSize = false;
    tracer.dynamicLowRes = false;
    tracer.renderDelay = 0;
    tracer.fadeDuration = 1;
    tracer.maxBounces = 6;
    tracer.targetFrameTime = 26;
    tracer.setBVHWorker(GenerateMeshBVHWorker);
    const denoiser = (file) => {
      const d = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: `./oidn/${file}.tza` });
      d.addEventListener('error', ({ error }) => console.error('Denoiser failed', error));
      return d;
    };
    this.denoisers = { fast: denoiser('rt_hdr_alb_nrm'), fine: denoiser('rt_hdr_calb_cnrm_large') };
    this.#setRung(0);
    tracer.addEventListener('complete', () => this.#develop());
    tracer.addEventListener('progress', (e) => {
      if (e.stage === 'compiling' && !this.freed) { this.freed = true; stage.freeSharpTextures(); } 
      if (e.samples) this.samples = e.samples.avg;
    });
  }

  /** Gives all graphics memory back. */
  destroy() {
    this.renderer.setAnimationLoop(null);
    this.renderer.backend.device.destroy();
  }

  /** Call after objects are added to the stage, and once at the start. */
  async rebuild() {
    this.ready = false;
    this.freed = false;
    this.stage.mirror();
    if (this.traced) await this.tracer.setScene(this.stage.traceScene, this.camera);
    this.ready = true;
    this.touch(true);
  }

  setRoom(room) {
    this.room = room;
    this.setBrightness(1);
    this.hasPicture = false;
    if (this.ready && this.traced) { this.tracer.updateEnvironment(); this.tracer.updateLights(); }
    this.touch(true);
  }

  setBrightness(factor) {
    this.exposure.value.fromArray(this.room.balance).multiplyScalar(this.room.exposure * factor);
    this.presentDirty = true;
  }

  /** Without tracing: the averaged picture is as good as it gets. */
  get settled() { return !this.moved && this.steadyFrames >= STEADY_FRAMES; }

  /** Something moved: carry the last picture until it holds still. */
  touch(piecesMoved = false) {
    if (piecesMoved) this.stage.sun.shadow.needsUpdate = true;
    this.moved = true;
    this.lastMove = performance.now();
    this.traceDirty = true;
  }

  /** Only the drawn-on marks changed, so the traced picture still holds. */
  touchOverlay() { this.overlayDirty = this.presentDirty = true; }

  /**
   * The canvas matches the screen. The picture is made with at most `budget` pixels and upscaled to fit, since tracing
   * a 4K frame takes four times as long as a 1080p one.
   */
  resize(width, height, ratio) {
    const { renderer, camera } = this;
    this.window = [width, height, ratio];
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const screen = renderer.getDrawingBufferSize(new THREE.Vector2());
    const scale = Math.min(1, Math.sqrt(this.budget / (screen.x * screen.y)));
    const w = Math.round(screen.x * scale), h = Math.round(screen.y * scale);
    for (const t of [this.now, this.then, this.lit.now, this.lit.then, this.picture, this.composed, this.held, this.heldNext, this.marks, this.print, ...(this.traced ? [this.fresh, this.kept] : [])]) t.setSize(w, h);
    this.tracer?.setSize(w, h);
    this.occlusion.resolutionScale = scale / 2;
    this.glare.setResolutionScale(scale / 2);
    if (w !== this.size?.[0] || h !== this.size[1]) this.hasPicture = false;
    this.size = [w, h];
    this.overlayDirty = true;
    this.touch();
  }

  #buildRaster() {
    this.now = geometryTarget();
    this.then = geometryTarget();
    this.lit = { now: halfTarget(), then: halfTarget() };
    const was = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }, self) => self.value.copy(object.userData.was ?? object.matrixWorld));
    this.gbuffer = mrt({ output, was: vec4(was.mul(vec4(positionLocal, 1)).xyz, 1), normal: vec4(normalView, 1) });
    const color = texture(this.now.textures[0]), depth = texture(this.now.depthTexture), normal = texture(this.now.textures[2]);
    // texture nodes that follow the two frames as they swap
    this.bindings = [
      [color, () => this.now.textures[0]], [depth, () => this.now.depthTexture], [normal, () => this.now.textures[2]],
    ];
    const occlusion = this.occlusion = ao(depth, normal, this.camera);
    occlusion.radius.value = 0.06;
    occlusion.thickness.value = 0.05;
    // four-tap blur hides the sampling pattern
    const texel = uniform(new THREE.Vector2());
    this.texel = texel;
    const shade = Fn(() => {
      const map = occlusion.getTextureNode();
      const at = uv();
      const t = texel.mul(1.5);
      return map.sample(at.add(t)).r.add(map.sample(at.sub(t)).r, map.sample(at.add(vec2(t.x, t.y.negate()))).r, map.sample(at.add(vec2(t.x.negate(), t.y))).r).mul(0.25);
    });
    this.light = new THREE.QuadMesh(new THREE.NodeMaterial());
    this.light.material.fragmentNode = Fn(() => vec4(color.rgb.mul(depth.r.lessThan(1).select(shade(), float(1))), 1))();
  }

  #drawRaster(which) {
    const { renderer, stage, camera } = this;
    const target = which === 'then' ? this.then : this.now;
    // the lighting pass always reads `now`, so draw there and swap for the reference picture
    if (which === 'then') { this.#swap(); }
    this.texel.value.set(1 / target.width, 1 / target.height);
    renderer.setMRT(this.gbuffer);
    renderer.setRenderTarget(this.now);
    renderer.render(stage.scene, this.steady ?? camera);
    renderer.setMRT(null);
    renderer.setRenderTarget(this.lit.now);
    this.light.render(renderer);
    renderer.setRenderTarget(null);
    if (which === 'then') { this.#swap(); }
  }

  #swap() {
    [this.now, this.then] = [this.then, this.now];
    [this.lit.now, this.lit.then] = [this.lit.then, this.lit.now];
    this.#bind();
  }

  #bind() {
    for (const [node, get] of this.bindings) node.value = get();
  }

  #buildComposite() {
    this.picture = halfTarget();
    this.composed = halfTarget();
    this.held = halfTarget();
    this.heldNext = halfTarget();
    const lit = texture(this.lit.now.texture), litThen = texture(this.lit.then.texture);
    const was = texture(this.now.textures[1]), wasThen = texture(this.then.textures[1]);
    const depth = texture(this.now.depthTexture), depthThen = texture(this.then.depthTexture);
    this.bindings.push(
      [lit, () => this.lit.now.texture], [litThen, () => this.lit.then.texture],
      [was, () => this.now.textures[1]], [wasThen, () => this.then.textures[1]],
      [depth, () => this.now.depthTexture], [depthThen, () => this.then.depthTexture],
    );
    const picture = texture(this.picture.texture);
    const u = this.reproject = {
      inverse: uniform(new THREE.Matrix4()), then: uniform(new THREE.Matrix4()), eye: uniform(new THREE.Vector3()),
      eyeThen: uniform(new THREE.Vector3()), has: uniform(0), spread: uniform(new THREE.Vector2()), beside: uniform(new THREE.Vector2()), shift: uniform(new THREE.Vector2()), still: uniform(0),
    };
    const quad = this.compose = new THREE.QuadMesh(new THREE.NodeMaterial());
    quad.material.fragmentNode = Fn(() => {
      const at = uv();
      const current = lit.sample(at).rgb;
      const result = current.toVar();
      const samples = float(0).toVar(); // behind each point that looks just as it did in the picture
      const spread = u.spread;
      const isRoom = depth.sample(at).r.greaterThanEqual(1);
      const far = u.inverse.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), 1, 1));
      const ray = far.xyz.div(far.w).sub(u.eye).normalize();
      const point = isRoom.select(u.eyeThen.add(ray.mul(50)), was.sample(at).xyz);
      const clip = u.then.mul(vec4(point, 1));
      const ndc = clip.xy.div(clip.w);
      const from = vec2(ndc.x.mul(0.5).add(0.5), float(0.5).sub(ndc.y.mul(0.5))).sub(u.shift);
      const inside = abs(ndc.x).lessThan(1).and(abs(ndc.y).lessThan(1)).and(clip.w.greaterThan(0)).and(u.has.greaterThan(0));
      If(inside, () => {
        // light around this spot in the old picture, for surfaces the picture never saw
        const seen = vec3(0).toVar(), drawn = vec3(0).toVar();
        for (let i = 0; i < 12; i++) {
          const r = 10 + 14 * i, a = i * 2.39996;
          const tap = from.add(vec2(Math.cos(a) * r, Math.sin(a) * r).mul(spread));
          const near = float(1).sub(smoothstep(0.03, 0.12, distance(point, wasThen.sample(tap).xyz)));
          seen.addAssign(picture.sample(tap).rgb.mul(near));
          drawn.addAssign(litThen.sample(tap).rgb.mul(near));
        }
        const filled = current.mul(clamp(seen.add(0.02).div(drawn.add(0.02)), 0.3, 3));
        const roomThen = depthThen.sample(from).r.greaterThanEqual(1);
        const reach = distance(point, u.eyeThen);
        const room = reach.mul(0.004).add(0.0015);
        const error = distance(point, wasThen.sample(from).xyz).div(room);
        const trust = isRoom.select(roomThen.select(float(1), float(0)), roomThen.select(float(0), float(1).sub(smoothstep(1, 2.5, error)))).toVar();
        // where the view shifted, picture pixels beside an edge hold a mix of both sides, so leave them out
        If(distance(from.div(spread), at.div(spread)).greaterThan(0.3), () => {
          for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const tap = from.add(vec2(x, y).mul(u.beside));
            const same = isRoom.select(depthThen.sample(tap).r.greaterThanEqual(1).select(float(1), float(0)), float(1).sub(smoothstep(0.012, 0.03, distance(point, wasThen.sample(tap).xyz))));
            trust.mulAssign(same);
          }
        }).Else(() => {
          // the view held still but a piece left or arrived here, and its blurred edge spills onto its surroundings
          for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const step = vec2(x, y).mul(u.beside);
            trust.mulAssign(float(1).sub(smoothstep(0.012, 0.03, distance(was.sample(at.add(step)).xyz, wasThen.sample(from.add(step)).xyz))));
          }
        });
        const ratio = clamp(current.add(0.004).div(litThen.sample(from).rgb.add(0.004)), 0.15, 4);
        result.assign(mix(isRoom.select(current, filled), picture.sample(from).rgb.mul(isRoom.select(vec3(1), ratio)), trust));
        const lightChange = isRoom.select(vec3(0), abs(ratio.sub(1)));
        const same = float(1).sub(smoothstep(0.01, 0.05, max(lightChange.r, max(lightChange.g, lightChange.b))));
        const inPlace = distance(from.div(spread), at.div(spread)).lessThan(0.3).select(float(1), float(0));
        samples.assign(picture.sample(at).a.mul(trust, same, inPlace, u.still));
      });
      return vec4(result, samples);
    })();
  }

  /** Joins a new picture with what still holds of the one before it. Alpha counts the samples behind each pixel. */
  #buildMerge() {
    this.fresh = halfTarget();
    this.kept = halfTarget();
    const u = this.merge = { samples: uniform(0), quad: new THREE.QuadMesh(new THREE.NodeMaterial()) };
    const fresh = texture(this.fresh.texture), kept = texture(this.kept.texture);
    u.quad.material.fragmentNode = Fn(() => {
      const at = uv();
      const now = fresh.sample(at).rgb, before = kept.sample(at);
      // Reflections and bounced light change where the rasterizer sees nothing. Those show as a difference between the two
      // pictures over an area, while noise averages out.
      const differs = (radius, low, high) => {
        const a = vec3(0).toVar(), b = vec3(0).toVar();
        for (let i = 0; i < 9; i++) {
          const r = radius * Math.sqrt(i / 8), t = i * 2.39996;
          const tap = at.add(vec2(Math.cos(t) * r, Math.sin(t) * r).mul(this.reproject.spread));
          a.addAssign(fresh.sample(tap).rgb);
          b.addAssign(kept.sample(tap).rgb);
        }
        const change = abs(a.sub(b)).div(max(a, b).add(0.05));
        return smoothstep(low, high, max(change.r, max(change.g, change.b)));
      };
      const agree = float(1).sub(differs(2.5, 0.08, 0.2)).mul(float(1).sub(differs(12, 0.03, 0.08)));
      const old = before.a.mul(agree);
      const share = old.div(old.add(u.samples)).mul(float(1).sub(u.samples.div(FULL)));
      return vec4(mix(now, before.rgb, share), mix(u.samples, before.a, share));
    })();
  }

  /** Everything that decides how the scene lands on the picture, to tell whether the camera held still. */
  #pose() { const { camera } = this; return [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, camera.fStop, camera.focusDistance].join(); }

  #buildPresent() {
    this.exposure = uniform(new THREE.Vector3(1, 1, 1)); // with white balance
    this.fadeNode = uniform(1);
    this.marks = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    this.heldNode = texture(this.held.texture);
    const blended = mix(this.heldNode, texture(this.composed.texture), this.fadeNode);
    this.hold = new THREE.QuadMesh(new THREE.NodeMaterial());
    this.hold.material.fragmentNode = vec4(blended.rgb, 1);

    // The lens: a breath of glare, a little falloff, fine grain
    const glare = this.glare = bloom(vec4(blended.rgb.mul(this.exposure), 1), 0.06, 0.65, 1.2);
    const at = uv();
    const falloff = Fn(() => {
      const d = at.sub(0.5).mul(vec2(1, 0.8));
      return exp(dot(d, d).mul(-0.75));
    })();
    const developed = renderOutput(vec4(blended.rgb.mul(this.exposure).add(glare.rgb).mul(falloff), 1), THREE.AgXToneMapping, THREE.SRGBColorSpace);
    const contrast = developed.rgb.sub(0.5).mul(1.12).add(0.5);
    const mark = texture(this.marks.texture);
    // marks tint the stone and keep its veining
    const luminance = dot(contrast, vec3(0.3, 0.59, 0.11));
    const tinted = mix(contrast, mark.rgb.div(max(mark.a, 0.001)).mul(luminance.mul(0.62).add(0.52)), mark.a);
    this.print = halfTarget();
    this.develop = new THREE.QuadMesh(new THREE.NodeMaterial());
    this.develop.material.fragmentNode = vec4(tinted, 1);

    const grain = fract(sin(dot(at.mul(vec2(1731.7, 1337.3)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(0.012);
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = vec4(fsr1(texture(this.print.texture), 0.9).rgb.add(grain), 1);
    this.occluder = new THREE.MeshBasicNodeMaterial({ colorWrite: false });
  }

  #drawMarks() {
    const { renderer, stage, camera } = this;
    renderer.setRenderTarget(this.marks);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    const { background, environment } = stage.scene;
    stage.scene.background = stage.scene.environment = null;
    stage.scene.overrideMaterial = this.occluder;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.shadowMap.enabled = false;
    renderer.render(stage.scene, camera);
    renderer.render(this.overlay, camera);
    renderer.shadowMap.enabled = true;
    renderer.autoClear = autoClear;
    stage.scene.overrideMaterial = null;
    stage.scene.background = background;
    stage.scene.environment = environment;
    renderer.setRenderTarget(null);
  }

  #setRung(i) {
    this.rung = i;
    const [samples, network] = LADDER[i];
    this.tracer.setDenoiser(this.denoisers[network]);
    this.tracer.maxSamples = samples;
  }

  /** A traced picture finished: fade it in, then keep refining. */
  #develop() {
    if (this.moved || this.traceDirty) return;
    const { renderer, stage, camera, reproject } = this;
    this.#keep(this.fadeNode.value);
    this.tracer.renderTo(this.fresh);
    if (this.rung === 0) {
      // sort out what still holds before the old picture is replaced
      const pose = this.#pose();
      reproject.still.value = this.hasPicture && pose === this.pose ? 1 : 0;
      this.pose = pose;
      this.#drawRaster('now');
      this.#compose(this.kept);
      for (const [source] of stage.pairs) (source.userData.was ??= new THREE.Matrix4()).copy(source.matrixWorld);
      this.#drawRaster('then');
      this.#drawRaster('now');
      reproject.then.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      reproject.eyeThen.value.copy(camera.position);
    }
    this.merge.samples.value = LADDER[this.rung][0];
    renderer.setRenderTarget(this.picture);
    this.merge.quad.render(renderer);
    renderer.setRenderTarget(null);
    reproject.has.value = 1;
    this.hasPicture = true;
    this.#compose();
    this.fade = 0;
    this.lastFrame = performance.now();
    this.developed = LADDER[this.rung][0];
    // the very first picture also waits for shaders to compile, so it says nothing about speed
    if (this.rung === 0 && this.warm) this.slow = performance.now() - this.traceStart > SLOW_MS && this.budget > LEAST_PIXELS;
    this.warm = true;
    if (this.rung < LADDER.length - 1) this.#setRung(this.rung + 1);
    else this.finished = true;
  }

  #compose(target = this.composed) {
    const { renderer, reproject } = this;
    const camera = this.steady ?? this.camera;
    if (!this.hasPicture) reproject.has.value = 0;
    reproject.inverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    reproject.eye.value.copy(camera.position);
    reproject.spread.value.copy(this.texel.value).multiplyScalar(this.now.height / 1080);
    // whole pixels: a step that lands between two of them picks either one, and specks appear along edges
    reproject.beside.value.copy(this.texel.value).multiplyScalar(Math.max(1, Math.round(2.6 * this.now.height / 1080)));
    renderer.setRenderTarget(target);
    this.compose.render(renderer);
    renderer.setRenderTarget(null);
    this.presentDirty = true;
  }

  /**
   * Nothing moves but no traced picture is ready: average frames shifted by parts of a pixel, each with the sun nudged.
   * Edges become smooth and shadows soft.
   */
  #settle() {
    const { camera, stage: { sun }, reproject, now: { width, height } } = this;
    const halton = (i, base) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };
    const n = ++this.steadyFrames;
    const x = halton(n, 2) - 0.5, y = halton(n, 3) - 0.5;
    const home = sun.position.clone();
    const angle = n * 2.39996, radius = 0.075 * Math.sqrt(n / STEADY_FRAMES);
    sun.position.x += Math.cos(angle) * radius;
    sun.position.z += Math.sin(angle) * radius;
    sun.shadow.needsUpdate = true;
    this.steady = camera.clone(false);
    this.steady.setViewOffset(width, height, x, y, width, height);
    this.steady.updateMatrixWorld();
    reproject.shift.value.set(x / width, y / height);
    this.#drawRaster('now');
    this.#compose();
    this.#keep(1 / n);
    this.steady = null;
    reproject.shift.value.set(0, 0);
    sun.position.copy(home);
    sun.shadow.needsUpdate = true;
    this.fade = 0;
  }

  /** Blends the newest picture into the held one. */
  #keep(amount) {
    const { renderer } = this;
    this.fadeNode.value = amount;
    renderer.setRenderTarget(this.heldNext);
    this.hold.render(renderer);
    renderer.setRenderTarget(null);
    [this.held, this.heldNext] = [this.heldNext, this.held];
    this.heldNode.value = this.held.texture;
  }

  frame() {
    const now = performance.now();
    if (this.moved) {
      this.camera.updateMatrixWorld();
      this.stage.scene.updateMatrixWorld();
      this.#drawRaster('now');
      this.#compose();
      this.fade = 1;
      this.steadyFrames = 0;
      this.moved = false;
      this.overlayDirty = true;
    } else if (this.ready && now - this.lastMove > SETTLE_MS) {
      if (this.traceDirty && this.traced) {
        this.traceDirty = false;
        if (this.slow) { this.slow = false; this.budget = Math.max(LEAST_PIXELS, this.budget * 0.7); this.resize(...this.window); return; }
        this.finished = false;
        this.developed = 0;
        this.stage.syncTrace();
        this.camera.focusDistance = this.camera.position.distanceTo(this.sharp ?? this.focus);
        this.tracer.updateCamera();
        this.tracer.updateTransforms();
        this.#setRung(0);
        this.traceStart = now;
      }
      if (!this.developed && this.steadyFrames < STEADY_FRAMES) this.#settle();
      if (this.traced && !this.finished) {
        // when frames come slowly for other reasons, trace more in each one
        this.pace += (Math.min(400, now - this.lastFrame) - this.pace) * 0.15;
        this.tracer.targetFrameTime = Math.min(110, Math.max(26, this.pace * 0.6));
        this.tracer.renderSample();
      }
    }
    if (this.fade < 1 && this.developed) {
      this.fade = Math.min(1, this.fade + Math.min(50, now - this.lastFrame) / FADE_MS);
      this.presentDirty = true;
    }
    this.lastFrame = now;
    if (this.overlayDirty) { this.#drawMarks(); this.overlayDirty = false; }
    if (this.presentDirty) {
      this.fadeNode.value = this.fade * this.fade * (3 - 2 * this.fade);
      this.#present();
      this.presentDirty = false;
    }
  }

  #present() {
    this.renderer.setRenderTarget(this.print);
    this.develop.render(this.renderer);
    this.renderer.setRenderTarget(null);
    this.pipeline.render();
  }

  /** The picture on screen as a PNG blob. */
  photograph() {
    this.#present();
    return new Promise((resolve) => this.renderer.domElement.toBlob(resolve, 'image/png'));
  }
}
