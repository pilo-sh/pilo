import type { ProjectMember } from '../domain/project-member.js';
import type {
  AccountDirectory,
  OrganizationDirectory,
  ProjectMemberView,
} from './projects.types.js';

// Describes project members with their role, profile and organization membership.
export class ProjectMemberViews {
  constructor(
    private readonly organizations: OrganizationDirectory,
    private readonly accounts: AccountDirectory,
  ) {}

  async describe(organizationId: string, members: ProjectMember[]): Promise<ProjectMemberView[]> {
    const [roles, profiles, memberships] = await Promise.all([
      this.organizations.projectRoles(),
      this.accounts.profiles(members.map((member) => member.accountId)),
      Promise.all(
        members.map((member) => this.organizations.membership(organizationId, member.accountId)),
      ),
    ]);
    return members.flatMap((member, index) => {
      const role = roles.find((candidate) => candidate.id === member.roleId);
      if (!role) {
        return [];
      }
      return [
        {
          member,
          role,
          profile: profiles.find((profile) => profile.accountId === member.accountId) ?? null,
          organizationMember: Boolean(memberships[index]?.role),
        },
      ];
    });
  }

  async describeOne(organizationId: string, member: ProjectMember): Promise<ProjectMemberView> {
    const [view] = await this.describe(organizationId, [member]);
    if (!view) {
      throw new Error(`Project member ${member.id} has an unknown role`);
    }
    return view;
  }
}
