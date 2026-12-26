import * as THREE from 'three/webgpu';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { PhysicalCamera } from 'three-gpu-pathtracer';
import { initUNetFromURL } from 'oidn-webgpu';
import { Stage, ROOMS, squarePosition } from './stage.js';
const q = new URLSearchParams(location.search);
const num = (k, d) => q.has(k) ? +q.get(k) : d;
try {
  const renderer = new THREE.WebGPURenderer({ antialias: false, trackTimestamp: true, requiredLimits: {} });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.AgXToneMapping;
  document.body.append(renderer.domElement);
  await renderer.init();
  const stage = new Stage();
  await stage.load();
  const room = await stage.setRoom(q.get('room') || 'lounge');
  const yaw = num('yaw', room.yaw);
  stage.scene.environmentRotation.set(0, yaw, 0); stage.scene.backgroundRotation.set(0, yaw, 0);
  renderer.toneMappingExposure = num('exp', room.exposure);
  const back = 'rnbqkbnr';
  for (let f = 0; f < 8; f++) for (const [c, r, t] of [['w', 1, back[f]], ['w', 2, 'p'], ['b', 8, back[f]], ['b', 7, 'p']])
    squarePosition('abcdefgh'[f] + r, stage.createPiece(c, t).position);
  for (const kv of q.getAll('m')) { const [mat, k, v] = kv.split(':'); const m = stage.materials[mat]; if (m[k]?.isColor || k.endsWith('Color')) m[k] = new THREE.Color('#' + v); else m[k] = +v; }
  const cam = new PhysicalCamera(num('fov', 32), innerWidth / innerHeight, 0.02, 60);
  const v = (k, d) => (q.get(k) || d).split(',').map(Number);
  cam.position.set(...v('pos', '0,1.52,0.72'));
  const target = new THREE.Vector3(...v('at', '0,1.0,-0.03'));
  cam.lookAt(target); cam.fStop = num('f', 4); cam.focusDistance = num('focus', cam.position.distanceTo(target)); cam.updateMatrixWorld();
  const pt = new WebGPUPathTracer(renderer);
  pt.maxSamples = num('spp', 64); pt.maxBounces = num('b', 8); pt.dynamicLowRes = false; pt.renderDelay = 0; pt.transmissiveBackground = 0; pt.targetFrameTime = num('tft', 60);
  pt.clampIndirect = num('clamp', 10);
  const dn = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: '/oidn/' + (q.get('w') || 'rt_hdr_alb_nrm') + '.tza' });
  if (!q.has('raw')) pt.setDenoiser(dn);
  dn.addEventListener('error', (e) => console.error('denoise', e.error));
  const t0 = performance.now();
  await pt.setScene(stage.scene, cam);
  pt.addEventListener('progress', (e) => { window.prog = e; });
  pt.addEventListener('complete', async () => { const c = await pt.getSampleCountsAsync(); window.done = { ms: performance.now() - t0, ...c }; });
  window.grab = () => new Promise((r) => { window.want = r; });
  renderer.setAnimationLoop(() => { pt.renderSample(); if (window.want) { window.want(renderer.domElement.toDataURL('image/png')); window.want = null; } });
} catch (e) { console.error(e.stack); window.done = 'error'; }
