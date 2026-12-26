import {readFileSync} from 'node:fs';
for(const id of process.argv.slice(2)){const g=JSON.parse(readFileSync(`public/assets/${id}/model.gltf`));console.log('##',id,g.materials.map(m=>m.name+(m.alphaMode||'')+(m.extensions?Object.keys(m.extensions):'')).join(','));
for(const n of g.nodes){if(n.mesh==null)continue;let mn=[9,9,9],mx=[-9,-9,-9],t=0;for(const p of g.meshes[n.mesh].primitives){const a=g.accessors[p.attributes.POSITION];mn=mn.map((v,i)=>Math.min(v,a.min[i]));mx=mx.map((v,i)=>Math.max(v,a.max[i]));t+=g.accessors[p.indices].count/3}
const f=a=>a.map(v=>v.toFixed(3)).join(' ');console.log(n.name,'T',f(n.translation||[0,0,0]),'R',n.rotation?f(n.rotation):'-','S',n.scale?f(n.scale):'-','min',f(mn),'max',f(mx),t)}}
