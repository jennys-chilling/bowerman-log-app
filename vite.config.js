import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * Local dev middleware so `/api/*` Vercel serverless functions run directly under `npm run dev`.
 */
function localVercelApiPlugin() {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        if (!pathname.startsWith('/api/') || pathname.includes('/_')) {
          return next();
        }

        const relativeRoute = pathname.replace(/^\/+/, '');
        const handlerPath = path.resolve(__dirname, `${relativeRoute}.js`);
        if (!fs.existsSync(handlerPath)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: `API route not found: ${pathname}` }));
          return undefined;
        }

        try {
          const moduleUrl = `${pathToFileURL(handlerPath).href}?t=${Date.now()}`;
          const mod = await import(/* @vite-ignore */ moduleUrl);
          if (typeof mod.default !== 'function') {
            throw new Error(`API route ${pathname} has no default export`);
          }
          await mod.default(req, res);
        } catch (error) {
          console.error(`[local-vercel-api] ${pathname}`, error);
          if (!res.writableEnded) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: error.message || 'Internal server error' }));
          }
        }
        return undefined;
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  Object.entries(env).forEach(([key, value]) => {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  });

  return {
    logLevel: 'error',
    plugins: [react(), localVercelApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  };
});
