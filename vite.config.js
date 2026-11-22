import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFile } from 'node:child_process';
import { relative } from 'node:path';

function rebuildContentOnEdit() {
  return {
    name: 'rebuild-content-on-edit',
    configureServer(server) {
      let pending = false;
      server.watcher.on('change', changed => {
        const path = relative(server.config.root, changed).replaceAll('\\', '/');
        if (!/^public\/content\/(?:manifest\.json|observations\.json|sources\.json|claims\.json|comparison-cells\.json|article-metadata\.json|timeline-event-ids\.json|timeline-review-status\.json|(?:gold|after|bitcoin)\/[^/]+\.md)$/.test(path) || pending) return;
        pending = true;
        execFile(process.execPath, ['scripts/build-content.mjs'], { cwd: server.config.root }, error => {
          pending = false;
          if (error) server.config.logger.error(`Content index rebuild failed: ${error.message}`);
          else server.ws.send({ type: 'full-reload' });
        });
      });
    }
  };
}

// Preload the body-text font so first paint does not wait on CSS discovery.
function preloadBodyFont() {
  return {
    name: 'preload-body-font',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const asset = Object.keys(ctx.bundle || {}).find(name => /newsreader-latin-wght-normal-[^/]*\.woff2$/.test(name));
        if (!asset) return html;
        return html.replace('</head>', `<link rel="preload" href="/${asset}" as="font" type="font/woff2" crossorigin>\n</head>`);
      },
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), rebuildContentOnEdit(), preloadBodyFont(), command === 'serve' && mode === 'local-canvas' && {
    name: 'local-research-canvas',
    config() { return { server: { cors: false } }; },
    async configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw new Error('Run npm run dev:canvas without overriding its loopback host.');
      const runtime = new URL('./scripts/canvas-runtime/local.mjs', import.meta.url).href;
      const { canvasMiddleware } = await import(runtime);
      server.middlewares.use(canvasMiddleware(server.config.root));
    },
  }],
  build: { outDir: 'dist', assetsDir: 'assets' },
}));
