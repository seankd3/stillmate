import { defineConfig } from 'vite';
export default defineConfig({
  base: './', // it can be served from any folder
  build: { target: 'esnext', chunkSizeWarningLimit: 4000, rolldownOptions: { input: ['index.html', 'learn.html'] } },
  optimizeDeps: { exclude: ['three-gpu-pathtracer', 'three-mesh-bvh'], include: ['three', 'three/webgpu', 'three/tsl'] },
  resolve: { dedupe: ['three', 'three-mesh-bvh'] },
});
