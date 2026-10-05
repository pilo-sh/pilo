import type { ProjectMemberState } from './projects.types.js';

// Gives a person a project role on one project: a member of the organization (extra rights,
// or access to a restricted project) or a guest from outside it.
export class ProjectMember {
  private constructor(private state: ProjectMemberState) {}

  static create(input: {
    id: string;
    projectId: string;
    organizationId: string;
    accountId: string;
    roleId: string;
    now: Date;
  }): ProjectMember {
    const { now, ...member } = input;
    return new ProjectMember({ ...member, createdAt: now, updatedAt: now });
  }

  static restore(state: ProjectMemberState): ProjectMember {
    return new ProjectMember({ ...state });
  }

  changeRole(roleId: string, now: Date): void {
    this.state = { ...this.state, roleId, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get projectId(): string {
    return this.state.projectId;
  }

  get accountId(): string {
    return this.state.accountId;
  }

  get roleId(): string {
    return this.state.roleId;
  }

  toState(): ProjectMemberState {
    return { ...this.state };
  }
}
