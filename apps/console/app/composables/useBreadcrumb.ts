import type { Crumb } from '~/console.types';

// The top bar's breadcrumb after the application's name: each page sets its own steps.
export function useBreadcrumb(crumbs?: MaybeRefOrGetter<Crumb[]>) {
  const state = useState<Crumb[]>('breadcrumb', () => []);
  if (crumbs !== undefined) {
    watchEffect(() => {
      state.value = toValue(crumbs);
    });
  }
  return state;
}
