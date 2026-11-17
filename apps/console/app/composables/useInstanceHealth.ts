import { API_BASE_URL, HEALTH_ROUTES } from '~/console.constants';
import type { CheckState, InstanceHealth } from '~/console.types';

// The instance's health as its own API reports it: liveness for the API, readiness for the
// database (the API answers 503 when PostgreSQL is unreachable). Nothing is assumed: a check that
// has not answered yet is unknown, and the database is unknown while the API is down.
export function useInstanceHealth() {
  const health = ref<InstanceHealth>({ api: 'unknown', database: 'unknown', checkedAt: null });

  async function check(): Promise<void> {
    const api = await answers(HEALTH_ROUTES.live);
    const database: CheckState =
      api === 'operational' ? await answers(HEALTH_ROUTES.ready) : 'unknown';
    health.value = { api, database, checkedAt: new Date() };
  }

  onMounted(check);
  return { health, check };
}

async function answers(path: string): Promise<CheckState> {
  try {
    await $fetch(path, { baseURL: API_BASE_URL, retry: 0 });
    return 'operational';
  } catch {
    return 'down';
  }
}
