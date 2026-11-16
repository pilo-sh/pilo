import type { ActResult } from '~/components/trame/context';
import { BlockContextKey, type BlockHost } from '~/components/trame/context';
import {
  CONSOLE_ACTIONS,
  CONSOLE_ROUTES,
  ERROR_MESSAGES,
  ROLE_DENIED_ACTIONS,
} from '~/console.constants';
import type { ApiOutcome, ConsoleLocale } from '~/console.types';

// A text field of a block's form.
const text = (payload: Record<string, unknown>, field: string) =>
  typeof payload[field] === 'string' ? payload[field] : '';

// The host Trame blocks ask for links, words, the current page and their mutations
// (components/trame/context.ts). A block's link is one of the console's routes, its mutation one
// of CONSOLE_ACTIONS; words come from the console's own messages, and a block keeps its built-in
// words for any key the console does not translate. An action the admin's role may not run is
// hidden: a read-only admin sees the screens without their actions.
export default defineNuxtPlugin((nuxtApp) => {
  const i18n = nuxtApp.$i18n;
  const route = useRoute();
  const admin = useAdminSession();
  const setupToken = useSetupToken();

  const outcome = (answer: ApiOutcome<unknown>): ActResult => {
    if (answer.ok) {
      return { ok: true };
    }
    const key = (answer.code && ERROR_MESSAGES[answer.code]) || 'errors.failed';
    return {
      ok: false,
      error: answer.code ?? 'failed',
      message: i18n.t(key),
      fields: answer.fields,
    };
  };

  const actions: Record<string, (payload: Record<string, unknown>) => Promise<ActResult>> = {
    [CONSOLE_ACTIONS.signIn]: async (payload) => {
      const answer = await admin.signIn(text(payload, 'email'), text(payload, 'password'));
      if (answer.ok) {
        await navigateTo(CONSOLE_ROUTES.overview);
      }
      return outcome(answer);
    },
    [CONSOLE_ACTIONS.setup]: async (payload) => {
      const answer = await admin.completeSetup({
        token: setupToken.value,
        email: text(payload, 'email'),
        name: text(payload, 'name'),
        password: text(payload, 'password'),
      });
      if (answer.ok) {
        setupToken.value = '';
        await navigateTo(CONSOLE_ROUTES.overview);
      }
      return outcome(answer);
    },
    [CONSOLE_ACTIONS.signOut]: async () => {
      await admin.signOut();
      return { ok: true };
    },
  };
  const allowed = (action: string) => {
    const role = admin.session.value?.admin.role;
    return role === undefined || !ROLE_DENIED_ACTIONS[role].includes(action);
  };

  const host: BlockHost = {
    href: (action) => (allowed(action) ? (CONSOLE_ROUTES[action] ?? null) : null),
    label: (key, params) => (i18n.te(key) ? i18n.t(key, params ?? {}) : undefined),
    money: (cents, currency = 'EUR') =>
      new Intl.NumberFormat(i18n.locale.value, { style: 'currency', currency }).format(cents / 100),
    language: i18n.locale.value as ConsoleLocale,
    currentPath: computed(() => route.path),
    navigate: (to) => void navigateTo(to),
    act: async (action, payload = {}) => {
      const run = actions[action];
      return run && allowed(action) ? run(payload) : { ok: false, error: 'unknown-action' };
    },
    can: (action) => allowed(action) && (action in actions || action in CONSOLE_ROUTES),
  };
  nuxtApp.vueApp.provide(BlockContextKey, host);
});
