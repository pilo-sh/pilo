// A route's `:name` segments, filled from the record a link is for; null when one is missing.
export function fillRoute(route: string, record: Record<string, unknown> = {}): string | null {
  let complete = true;
  const path = route.replace(/:(\w+)/g, (_, name: string) => {
    const value = record[name];
    if (typeof value !== 'string' && typeof value !== 'number') {
      complete = false;
      return '';
    }
    return encodeURIComponent(String(value));
  });
  return complete ? path : null;
}
