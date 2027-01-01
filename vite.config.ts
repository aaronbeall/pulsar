import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { appendFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';
import license from 'rollup-plugin-license';

// Set only in PR preview builds (see .github/workflows/cloudflare.yml).
const previewPr = process.env.VITE_PREVIEW_PR;
// "staging" only in staging builds (same workflow).
const isStaging = process.env.VITE_STAGE === 'staging';

const base = process.env.BASE || '/';
// The site has two pages: the marketing homepage at <base> (index.html) and the app at
// <base>app/ (app/index.html). Static assets are shared at <base>.
const appBase = `${base}app/`;
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Client-side routes live under <base>app/, so deep links like <base>app/workout must load
 * the app's page in the dev and preview servers, the way the Worker's fallback does in production.
 */
function appRouteFallback(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    const path = (req.url || '').split(/[?#]/)[0];
    if (path.startsWith(appBase) && !/\.[a-z0-9]+$/i.test(path)) {
      req.url = `${appBase}index.html${(req.url || '').slice(path.length)}`;
    }
    next();
  };
  return {
    name: 'app-route-fallback',
    configureServer: (server) => { server.middlewares.use(rewrite); },
    configurePreviewServer: (server) => { server.middlewares.use(rewrite); },
  };
}

/**
 * Writes <outDir>/third-party-licenses.txt: every open-source package bundled into the built
 * pages, with its license text, as MIT/ISC/Apache require when the code is redistributed. The
 * About page's Credits tab links to it. Build-only; the Worker's own dependencies (hono,
 * better-auth) run on the server and aren't shipped to browsers.
 */
// A few packages ship a license field but no LICENSE file; the MIT terms still require the
// notice, so write the standard text out with their author's name.
function fallbackLicenseText(spdx: string | null, holder = 'the authors', year = ''): string {
  if (spdx !== 'MIT') return `Licensed under ${spdx ?? 'an unknown license'}.`;
  return `MIT License

Copyright (c) ${year ? `${year} ` : ''}${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
}

/**
 * Staging and PR preview builds tell search engines to stay away, with an X-Robots-Tag header on
 * every page (Cloudflare reads dist/_headers). Production builds are left alone.
 */
function noindexOutsideProduction(): Plugin {
  return {
    name: 'noindex-outside-production',
    apply: 'build',
    writeBundle(options) {
      if (!previewPr && !isStaging) return;
      const file = resolve(options.dir ?? 'dist', '_headers');
      appendFileSync(file, '\n# Staging and PR previews only: keep them out of search results.\n/*\n  X-Robots-Tag: noindex\n');
    },
  };
}

/**
 * Cloudflare Web Analytics: a cookie-free visit counter on the marketing pages only (the
 * homepage, Privacy and Terms). The app at <base>app/ is never counted. Only the production
 * deploy turns it on (PULSAR_WEB_ANALYTICS=1 in .github/workflows/cloudflare.yml), so local
 * builds, e2e runs, staging and PR previews add nothing. The token is public: it ships in the
 * page, identifies the site in Cloudflare and grants no access. The site is set to "Enable
 * with JS Snippet installation" in Cloudflare (not automatic injection), so this tag is the
 * only thing that counts visits. See home/README.md.
 */
const WEB_ANALYTICS_TOKEN = '157c99232a214404b845947c3e0d52e3';
function webAnalytics(): Plugin {
  const enabled =
    process.env.PULSAR_WEB_ANALYTICS === '1' && !previewPr && !isStaging && WEB_ANALYTICS_TOKEN !== '';
  return {
    name: 'web-analytics',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!enabled || /(^|\/)app\/index\.html$/.test(ctx.path)) return html;
        return [{
          tag: 'script',
          attrs: {
            type: 'module',
            src: 'https://static.cloudflareinsights.com/beacon.min.js',
            'data-cf-beacon': JSON.stringify({ token: WEB_ANALYTICS_TOKEN }),
          },
          injectTo: 'body',
        }];
      },
    },
  };
}

function thirdPartyLicenses(): Plugin {
  return {
    ...license({
      thirdParty: {
        output: {
          file: resolve(__dirname, 'dist', 'third-party-licenses.txt'),
          template: (deps) => [
            'Pulsar Workouts: open-source software notices',
            '',
            'Pulsar Workouts includes the following open-source packages. Each is used under the',
            'license shown, and its copyright and license notice is reproduced below.',
            '',
            ...[...deps]
              .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
              .map((d) => [
                '='.repeat(80),
                `${d.name}@${d.version} (${d.license ?? 'unknown license'})`,
                d.homepage || (typeof d.repository === 'string' ? d.repository : d.repository?.url) || '',
                '-'.repeat(80),
                (d.licenseText ?? fallbackLicenseText(d.license, d.author?.name)).trim(),
                ...(d.noticeText ? ['', d.noticeText.trim()] : []),
                '',
              ].join('\n')),
            '='.repeat(80),
            'Not npm packages, so listed by hand:',
            '',
            'Font Awesome Free icons (via react-icons), by Fonticons, Inc. https://fontawesome.com',
            'Icons licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/',
            '',
            'Workbox service worker runtime, Copyright 2018 Google LLC. https://github.com/GoogleChrome/workbox',
            `Licensed under MIT:\n\n${fallbackLicenseText('MIT', 'Google LLC', '2018')}`,
            '',
          ].join('\n'),
        },
      },
    }),
    apply: 'build',
  } as Plugin;
}

export default defineConfig({
  base,
  plugins: [
    react(),
    appRouteFallback(),
    thirdPartyLicenses(),
    noindexOutsideProduction(),
    webAnalytics(),
    VitePWA({
      registerType: 'autoUpdate',
      // The service worker is served from <base>sw.js but only controls the app.
      scope: appBase,
      devOptions: {
        enabled: true,
        type: 'module',
      },
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ico,json}'],
        // Offline, any app route opens the app's page. The worker's scope is <base>app/, so
        // the homepage and PR previews (<base>pr-<n>/) are never answered by it.
        navigateFallback: 'app/index.html',
        navigateFallbackAllowlist: [new RegExp(`^${escapeRegExp(appBase)}`)],
        // The homepage and its images aren't needed offline, so keep them out of the precache.
        globIgnores: ['index.html', '404.html', 'assets/landing-*'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/commons\.wikimedia\.org\/w\/api\.php/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'wikimedia-search-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Exercise cover/icon images come from arbitrary Wikimedia upload hosts, so
            // match by request destination instead of a single URL pattern. CacheFirst
            // since these images rarely change once fetched. (Fixes stale/broken images
            // across deploys — previously these weren't covered by any runtime caching
            // rule at all.)
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-image-cache',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 90, // 90 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      manifest: {
        id: 'app/',
        name: previewPr ? `Pulsar Workouts (PR #${previewPr})` : isStaging ? 'Pulsar Staging' : 'Pulsar Workouts',
        short_name: previewPr ? `Pulsar #${previewPr}` : isStaging ? 'Pulsar Staging' : 'Pulsar',
        description: 'A modern, installable workout and routine tracker.',
        // Relative to the manifest (served at <base>), so they work at any base path: the
        // installed app opens at <base>app/ and stays inside it.
        start_url: 'app/',
        scope: 'app/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#06b6d4',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  server: {
    host: true,
    port: 9092,
    // `PULSAR_API=http://localhost:8787 npm run dev` sends /api to a running `wrangler dev`, so
    // sign-in works with hot reload. Without it there's no API and sign-in is hidden.
    proxy: process.env.PULSAR_API ? { '/api': { target: process.env.PULSAR_API, changeOrigin: false } } : undefined,
  },
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      // The marketing homepage (index.html, at <base>), the app (app/index.html, at
      // <base>app/), and the privacy policy and terms (<base>privacy/, <base>terms/).
      // See home/README.md.
      input: {
        landing: resolve(__dirname, 'index.html'),
        app: resolve(__dirname, 'app/index.html'),
        privacy: resolve(__dirname, 'privacy/index.html'),
        terms: resolve(__dirname, 'terms/index.html'),
      },
    },
  }
});
