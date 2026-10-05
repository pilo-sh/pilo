import { ACCESS_REQUEST_MESSAGE_MAX_LENGTH } from './projects.constants.js';
import type { ProjectAccessRequestState } from './projects.types.js';
import { AccessRequestNotPendingError, ProjectsInvalidError } from './errors.js';

// A person asking to see a project (e.g. a member of an agency, for a restricted project);
// people who can share it accept (with a project role) or refuse.
export class ProjectAccessRequest {
  private constructor(private state: ProjectAccessRequestState) {}

  static create(input: {
    id: string;
    projectId: string;
    organizationId: string;
    accountId: string;
    message?: string | null;
    now: Date;
  }): ProjectAccessRequest {
    const message = input.message?.trim() || null;
    if (message !== null && message.length > ACCESS_REQUEST_MESSAGE_MAX_LENGTH) {
      throw new ProjectsInvalidError(
        `message must contain at most ${ACCESS_REQUEST_MESSAGE_MAX_LENGTH} characters`,
      );
    }
    return new ProjectAccessRequest({
      id: input.id,
      projectId: input.projectId,
      organizationId: input.organizationId,
      accountId: input.accountId,
      message,
      status: 'pending',
      roleId: null,
      decidedBy: null,
      decidedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: ProjectAccessRequestState): ProjectAccessRequest {
    return new ProjectAccessRequest({ ...state });
  }

  accept(roleId: string, by: string, now: Date): void {
    this.assertPending();
    this.state = {
      ...this.state,
      status: 'accepted',
      roleId,
      decidedBy: by,
      decidedAt: now,
      updatedAt: now,
    };
  }

  refuse(by: string, now: Date): void {
    this.assertPending();
    this.state = {
      ...this.state,
      status: 'refused',
      decidedBy: by,
      decidedAt: now,
      updatedAt: now,
    };
  }

  cancel(now: Date): void {
    this.assertPending();
    this.state = { ...this.state, status: 'cancelled', updatedAt: now };
  }

  private assertPending(): void {
    if (this.state.status !== 'pending') {
      throw new AccessRequestNotPendingError(this.state.status);
    }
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

  toState(): ProjectAccessRequestState {
    return { ...this.state };
  }
}
