import tailwindcss from '@tailwindcss/vite';

// The admin console: a single-page app, generated to static files that the API serves from the
// same image (docs/ARCHITECTURE.md → Console). Nothing is rendered on a server, and nothing is
// baked in at build time: the console calls the API on its own origin.
export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  ssr: false,
  devtools: { enabled: false },
  telemetry: false,
  modules: ['@nuxtjs/i18n', '@nuxt/fonts'],
  css: ['~/assets/css/main.css'],
  app: {
    // The API serves the console under /console/ (apps/api, CONSOLE_ROUTE).
    baseURL: '/console/',
    head: {
      meta: [{ name: 'robots', content: 'noindex, nofollow' }],
      // The colour scheme is set before the first paint (Trame's theme-light / theme-dark
      // classes): the admin's choice kept in this browser (THEME_STORAGE_KEY, app/console.constants.ts),
      // or the system's.
      script: [
        {
          innerHTML:
            "(function(){var d;try{var p=localStorage.getItem('console_theme');d=p==='dark'||(p!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)}catch(e){d=false}document.documentElement.classList.add(d?'theme-dark':'theme-light')})()",
        },
      ],
    },
  },
  vite: { plugins: [tailwindcss()] },
  // Trame's files import with their .ts extension.
  typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } },
  // Trame components are imported explicitly; only the console's own components are registered.
  components: [{ path: '~/components', ignore: ['trame/**'], pathPrefix: false }],
  // Geist is downloaded at build time and served by the console itself: no font request leaves the
  // instance at runtime.
  fonts: {
    families: [
      { name: 'Geist', provider: 'google', weights: [400, 500, 600], global: true },
      { name: 'Geist Mono', provider: 'google', weights: [400, 500], global: true },
    ],
  },
  i18n: {
    defaultLocale: 'en',
    strategy: 'no_prefix',
    detectBrowserLanguage: { useCookie: true, cookieKey: 'console_locale', fallbackLocale: 'en' },
    locales: [
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
      { code: 'fr', language: 'fr-FR', name: 'Français', file: 'fr.json' },
    ],
  },
  // In development the console runs on its own port and reaches the local API through this proxy,
  // so its calls stay same-origin as in the image.
  nitro: {
    devProxy: {
      '/v1': { target: 'http://localhost:3000/v1', changeOrigin: true },
      '/health': { target: 'http://localhost:3000/health', changeOrigin: true },
    },
  },
});
