import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { createAiHandler, readAiConfig } from './server/ai-proxy.mjs';

const pages = {
  main: resolve(__dirname, 'index.html'),
  login: resolve(__dirname, 'pages/login.html'),
  auth: resolve(__dirname, 'pages/auth.html'),
  apply: resolve(__dirname, 'pages/apply.html'),
  home: resolve(__dirname, 'app/home.html'),
  journey: resolve(__dirname, 'app/journey.html'),
  feed: resolve(__dirname, 'app/feed.html'),
  profile: resolve(__dirname, 'app/profile.html'),
  crm: resolve(__dirname, 'app/crm.html'),
  calendar: resolve(__dirname, 'app/calendar.html'),
  materials: resolve(__dirname, 'app/materials.html'),
  achievements: resolve(__dirname, 'app/achievements.html'),
  subs: resolve(__dirname, 'app/subs.html'),
  settings: resolve(__dirname, 'app/settings.html'),
  coach: resolve(__dirname, 'app/coach.html'),
  assess: resolve(__dirname, 'app/assess.html'),
  live: resolve(__dirname, 'app/live.html'),
  workbook: resolve(__dirname, 'app/workbook.html'),
  workbookEditor: resolve(__dirname, 'app/workbook-editor.html'),
  practice: resolve(__dirname, 'app/practice.html'),
};

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version?: string };
const appVersion = pkg.version || '0.0.0';
const buildTime = new Date().toISOString();

/**
 * Serves the assistant proxy in dev on the same origin as the pages, so the key
 * stays in `.env.local` and the page only ever talks to `/api/ai`.
 */
function aiProxyPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'cj-ai-proxy',
    configureServer(server) {
      const handler = createAiHandler({ ...process.env, ...env });
      const { key, model } = readAiConfig({ ...process.env, ...env });
      server.config.logger.info(
        key
          ? `  ➜  AI помощник: ${model} через /api/ai`
          : '  ➜  AI помощник: ключ не найден (GROQ_API_KEY в .env.local) — панель скажет об этом',
      );
      server.middlewares.use('/api/ai', handler);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [aiProxyPlugin(loadEnv(mode, __dirname, ''))],
  resolve: {
    alias: { '@': resolve(__dirname, 'src') },
  },
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    'import.meta.env.VITE_BUILD_TIME': JSON.stringify(buildTime),
  },
  build: {
    rollupOptions: { input: pages },
  },
}));
