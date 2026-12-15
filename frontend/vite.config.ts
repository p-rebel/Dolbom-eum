import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['DOLBOMEUM_', 'VITE_']);
  const site = env.VITE_SITE_URL?.trim();
  const url = site ? new URL(site) : null;
  if (url && (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)) {
    throw new Error('VITE_SITE_URL에는 공개 누리집의 http 또는 https 주소를 입력하세요.');
  }

  return {
    plugins: [react(), {
      name: 'dolbom-share-preview',
      transformIndexHtml() {
        // Local builds without a public origin must not link to another installation.
        if (!url) return [];
        return Object.entries({
          'og:url': url.origin + '/',
          'og:image': url.origin + '/images/home-hero.jpg',
          'og:image:width': '1942',
          'og:image:height': '809',
        }).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } }));
      },
    }],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': env.DOLBOMEUM_API_PROXY_TARGET || 'http://127.0.0.1:8000',
      },
    },
  };
});
