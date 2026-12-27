import base from '../../vite.config.js';
export default { ...base, root: new URL('.', import.meta.url).pathname, publicDir: false, build: { ...base.build, outDir: process.env.OUT, emptyOutDir: true, minify: false, rolldownOptions: { input: ['page.html', 'cut.html'].map((f) => new URL(f, import.meta.url).pathname) } } };
