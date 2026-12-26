import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'esnext', chunkSizeWarningLimit: 4000 },
  optimizeDeps: { exclude: ['three-gpu-pathtracer', 'three-mesh-bvh'], include: ['three', 'three/webgpu', 'three/tsl'] },
  resolve: { dedupe: ['three', 'three-mesh-bvh'] },
});
