import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './src/manifest.json' with { type: 'json' };

/** When this was built, such as "1225.0840", so that two builds of one version can be told apart. */
const now = new Date();
const two = (n: number) => String(n).padStart(2, '0');
const build = `${two(now.getMonth() + 1)}${two(now.getDate())}.${two(now.getHours())}${two(now.getMinutes())}`;

export default defineConfig({
  plugins: [
    crx({ manifest: { ...manifest, version_name: `${manifest.version} (build ${build})` } }),
  ],
  build: {
    modulePreload: false,
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    minify: 'oxc',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules') && (id.includes('quill') || id.includes('marked') || id.includes('dompurify'))) {
            return 'vendor';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: {
      port: 5173,
    },
  },
});
