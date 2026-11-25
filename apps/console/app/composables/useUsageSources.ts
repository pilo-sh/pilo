import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, SourceEditInput, SourceInput, UsageSource } from '~/console.types';

const sourcePath = (key: string) => `${ADMIN_API.usageSources}/${encodeURIComponent(key)}`;
const credentialPath = (key: string, apiKeyId: string) =>
  `${sourcePath(key)}/credentials/${encodeURIComponent(apiKeyId)}`;

// The backends allowed to report usage (libs/domains/usage, usage-admin.controller.ts): read by
// every role; owners and admins register one, rename it, deactivate it, and link or withdraw the
// API keys it reports with. A key reports for one source at most.
export function useUsageSources() {
  const sources = useState<UsageSource[] | undefined>('usage-sources', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<{ items: UsageSource[] }>('GET', ADMIN_API.usageSources);
    if (answer.ok) {
      sources.value = answer.data.items;
    }
  }

  function keep(source: UsageSource) {
    const list = sources.value ?? [];
    sources.value = list.some((one) => one.key === source.key)
      ? list.map((one) => (one.key === source.key ? source : one))
      : [...list, source];
  }

  async function create(input: SourceInput): Promise<ApiOutcome<UsageSource>> {
    const answer = await call<UsageSource>('POST', ADMIN_API.usageSources, input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  async function update(key: string, input: SourceEditInput): Promise<ApiOutcome<UsageSource>> {
    const answer = await call<UsageSource>('PATCH', sourcePath(key), input);
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  async function link(key: string, apiKeyId: string): Promise<ApiOutcome<UsageSource>> {
    const answer = await call<UsageSource>('PUT', credentialPath(key, apiKeyId));
    if (answer.ok) {
      keep(answer.data);
    }
    return answer;
  }

  // The answer carries no source: the sources are read again.
  async function unlink(key: string, apiKeyId: string): Promise<ApiOutcome<undefined>> {
    const answer = await call<undefined>('DELETE', credentialPath(key, apiKeyId));
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  return { sources, refresh, create, update, link, unlink };
}
