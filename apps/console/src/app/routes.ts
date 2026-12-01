import { ROUTES } from './routes.constants';
import type { RouteName } from './routes.types';

// A page's address, its `:name` segments filled (and encoded) from params.
export function routePath(
  name: RouteName,
  params: Readonly<Record<string, string | number>> = {},
): string {
  return ROUTES[name].replace(/:(\w+)/g, (match, key: string) =>
    key in params ? encodeURIComponent(String(params[key])) : match,
  );
}
