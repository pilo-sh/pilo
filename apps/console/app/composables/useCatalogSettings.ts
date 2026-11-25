import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, CatalogSettings, CatalogSettingsInput } from '~/console.types';

// The rules of the whole catalog (libs/domains/catalog, catalog-admin.controller.ts): the primary
// offer's group, the languages offers are translated into, and when a change of offer takes
// effect. Read by every role; owners and admins change them.
export function useCatalogSettings() {
  const settings = useState<CatalogSettings | undefined>('catalog-settings', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<CatalogSettings>('GET', ADMIN_API.catalogSettings);
    if (answer.ok) {
      settings.value = answer.data;
    }
  }

  async function save(input: CatalogSettingsInput): Promise<ApiOutcome<CatalogSettings>> {
    const answer = await call<CatalogSettings>('PUT', ADMIN_API.catalogSettings, input);
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  return { settings, refresh, save };
}
