import { BlockContextKey, type BlockHost } from '~/components/trame/context';
import { CONSOLE_ROUTES } from '~/console.constants';
import type { ConsoleLocale } from '~/console.types';

// The host Trame blocks ask for links, words and the current page (components/trame/context.ts).
// A block's action is one of the console's routes; words come from the console's own messages,
// and a block keeps its built-in words for any key the console does not translate.
export default defineNuxtPlugin((nuxtApp) => {
  const i18n = nuxtApp.$i18n;
  const route = useRoute();
  const host: BlockHost = {
    href: (action) => CONSOLE_ROUTES[action] ?? null,
    label: (key, params) => (i18n.te(key) ? i18n.t(key, params ?? {}) : undefined),
    money: (cents, currency = 'EUR') =>
      new Intl.NumberFormat(i18n.locale.value, { style: 'currency', currency }).format(cents / 100),
    language: i18n.locale.value as ConsoleLocale,
    currentPath: computed(() => route.path),
    navigate: (to) => void navigateTo(to),
  };
  nuxtApp.vueApp.provide(BlockContextKey, host);
});
