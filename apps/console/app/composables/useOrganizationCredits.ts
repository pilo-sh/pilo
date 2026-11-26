import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, CreditGrantInput, OrganizationCredits } from '~/console.types';

// An organization's credits (libs/domains/usage, credits-admin.controller.ts): read by every role;
// owners and admins offer credits by hand, which repay any debt first.
export function useOrganizationCredits(organizationId: MaybeRefOrGetter<string>) {
  const credits = ref<OrganizationCredits>();
  const failure = ref<{ status: number; code: string | undefined }>();
  const { call } = useAdminSession();
  const base = () => `${ADMIN_API.organizations}/${encodeURIComponent(toValue(organizationId))}`;

  async function refresh(): Promise<void> {
    const answer = await call<OrganizationCredits>('GET', `${base()}/credits`);
    if (answer.ok) {
      credits.value = answer.data;
      failure.value = undefined;
    } else {
      failure.value = { status: answer.status, code: answer.code };
    }
  }

  async function grant(input: CreditGrantInput): Promise<ApiOutcome<OrganizationCredits>> {
    const answer = await call<OrganizationCredits>('POST', `${base()}/credit-grants`, input);
    if (answer.ok) {
      credits.value = answer.data;
    }
    return answer;
  }

  return { credits, failure, refresh, grant };
}
