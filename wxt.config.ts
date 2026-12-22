import path from 'node:path';
import { defineConfig, type WxtViteConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import checkPrefixSync from './vite-plugins/check-prefix-sync';
import inlineSurfaceCss, { SURFACE_CSS_DIR } from './vite-plugins/inline-surface-css';
import isolateModalEvents from './vite-plugins/isolate-modal-events';
import toUtf8 from './vite-plugins/to-utf8';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () =>
    ({
      // to-utf8 keeps emitted chunks pure-ASCII so Chrome never rejects a
      // script as non-UTF-8 once the bundle contains CJK/emoji (wxt#353).
      // check-prefix-sync warns (dev) / fails (build) if global.css drifts from
      // PROJECT_PREFIX — the one prefix mirror CSS can't import.
      // isolate-modal-events keeps `modals.*` from reaching a host page that also
      // uses @mantine/modals (and the other way round).
      plugins: [tailwindcss(), isolateModalEvents(), inlineSurfaceCss(), toUtf8(), checkPrefixSync()],
      css: {
        preprocessorOptions: {
          scss: {
            api: 'modern-compiler',
            // Expose Mantine breakpoint/scheme mixins to every .scss module as `mantine.*`
            additionalData: `@use "${path
              .join(process.cwd(), 'src/react-app/styles/_mantine')
              .replace(/\\/g, '/')}" as mantine;`,
          },
        },
      },
    }) as WxtViteConfig,
  imports: {
    // Generate the auto-import globals file in ESLint 9 (flat-config) format —
    // consumed by eslint.config.mjs so lint knows WXT's auto-imported names.
    eslintrc: {
      enabled: 9,
    },
  },
  zip: {
    // Audit-only copies of the CSS embedded in surface content scripts
    // (inline-surface-css); nothing loads them, so keep them out of the package.
    exclude: [`${SURFACE_CSS_DIR}/**`],
  },
  dev: {
    server: {
      // WXT falls back to an available port when busy. Use pnpm dev --port 3013 to pick one.
      port: 3012,
    },
  },
  webExt: {
    // NOTE: do NOT add --remote-debugging-port here — web-ext-run drives Chrome
    // over its own CDP pipe and an explicit port breaks Extensions.loadUnpacked.
    chromiumArgs: ['--user-data-dir=./.wxt/chrome-data'],
  },
  // Function-form manifest so it can read env vars and target browser: `.env` is
  // not loaded yet when this config module is first evaluated (https://wxt.dev/guide/essentials/config/environment-variables).
  manifest: ({ browser }) => ({
    name: 'AIE Surface Template',
    permissions: ['storage'],
    // Stable Chromium extension ID via the `key` field (Chromium-only; omitted on
    // Firefox builds). Set WXT_EXTENSION_KEY in `.env` (see .env.example) — never hardcode it.
    ...(browser !== 'firefox' && import.meta.env.WXT_EXTENSION_KEY ? { key: import.meta.env.WXT_EXTENSION_KEY } : {}),
    // For AMO (Firefox) submissions, uncomment and configure gecko settings:
    // ...(browser === 'firefox'
    //   ? {
    //       browser_specific_settings: {
    //         gecko: {
    //           id: 'your-extension@example.com',
    //           data_collection_permissions: { required: ['none'] },
    //         },
    //       },
    //     }
    //   : {}),
  }),
});
