import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  OrganizationSettings,
  OrganizationSettingsInput,
  ProjectSettings,
  ProjectSettingsInput,
} from '~/console.types';

// The instance's organization and project settings (libs/domains/organizations and projects,
// *-admin.controller.ts): read by every role, changed by owners and admins. Undefined until read.
export function useOrganizationSettings() {
  const organization = useState<OrganizationSettings | undefined>(
    'organization-settings',
    () => undefined,
  );
  const project = useState<ProjectSettings | undefined>('project-settings', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [readOrganization, readProject] = await Promise.all([
      call<OrganizationSettings>('GET', ADMIN_API.organizationSettings),
      call<ProjectSettings>('GET', ADMIN_API.projectSettings),
    ]);
    if (readOrganization.ok) {
      organization.value = readOrganization.data;
    }
    if (readProject.ok) {
      project.value = readProject.data;
    }
  }

  // Both are sent; each one kept is shown, whatever the other answered.
  async function save(input: {
    organization: OrganizationSettingsInput;
    project: ProjectSettingsInput;
  }): Promise<ApiOutcome<unknown>[]> {
    const answers = await Promise.all([
      call<OrganizationSettings>('PUT', ADMIN_API.organizationSettings, input.organization),
      call<ProjectSettings>('PUT', ADMIN_API.projectSettings, input.project),
    ]);
    const [savedOrganization, savedProject] = answers;
    if (savedOrganization.ok) {
      organization.value = savedOrganization.data;
    }
    if (savedProject.ok) {
      project.value = savedProject.data;
    }
    return answers;
  }

  return { organization, project, refresh, save };
}
