import { RECENT_ORGANIZATIONS_MAX, RECENT_ORGANIZATIONS_STORAGE_KEY } from '~/console.constants';
import type { PrimaryOffer, RecentOrganization } from '~/console.types';

// The organizations this admin opened lately, in this browser only: a convenience, so a storage
// that throws or comes back empty only leaves the list empty.
export function useRecentOrganizations() {
  const { session } = useAdminSession();
  const key = computed(
    () => `${RECENT_ORGANIZATIONS_STORAGE_KEY}:${session.value?.admin.id ?? ''}`,
  );
  const recent = ref<RecentOrganization[]>([]);

  function load(): void {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key.value) ?? '[]');
      recent.value = Array.isArray(stored) ? (stored as RecentOrganization[]) : [];
    } catch {
      recent.value = [];
    }
  }

  function remember(id: string, primaryOffer: PrimaryOffer | null): void {
    load();
    const entry: RecentOrganization = {
      id,
      primaryOffer: primaryOffer && { name: primaryOffer.name, revision: primaryOffer.revision },
      openedAt: new Date().toISOString(),
    };
    recent.value = [entry, ...recent.value.filter((one) => one.id !== id)].slice(
      0,
      RECENT_ORGANIZATIONS_MAX,
    );
    try {
      localStorage.setItem(key.value, JSON.stringify(recent.value));
    } catch {
      // The list stays for this page only.
    }
  }

  return { recent, load, remember };
}
