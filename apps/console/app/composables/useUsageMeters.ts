import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, MeterEditInput, MeterInput, UsageMeter } from '~/console.types';

const meterPath = (key: string) => `${ADMIN_API.usageMeters}/${encodeURIComponent(key)}`;

// The usage meters (libs/domains/usage, usage-admin.controller.ts): read by every role; owners
// and admins declare one, describe it, deactivate it or take it back. A meter is never deleted
// and its key and unit never change.
export function useUsageMeters() {
  const meters = useState<UsageMeter[] | undefined>('usage-meters', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<{ items: UsageMeter[] }>('GET', ADMIN_API.usageMeters);
    if (answer.ok) {
      meters.value = answer.data.items;
    }
  }

  function keep(meter: UsageMeter) {
    const list = meters.value ?? [];
    meters.value = list.some((one) => one.key === meter.key)
      ? list.map((one) => (one.key === meter.key ? meter : one))
      : [...list, meter];
  }

  async function create(input: MeterInput): Promise<ApiOutcome<UsageMeter>> {
    const answer = await call<UsageMeter>('POST', ADMIN_API.usageMeters, input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  async function update(key: string, input: MeterEditInput): Promise<ApiOutcome<UsageMeter>> {
    const answer = await call<UsageMeter>('PATCH', meterPath(key), input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  return { meters, refresh, create, update };
}
