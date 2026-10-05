import {
  EXTERNAL_REFERENCE_MAX_LENGTH,
  METADATA_MAX_BYTES,
  PROJECT_NAME_MAX_LENGTH,
} from './projects.constants.js';
import type {
  ProjectChanges,
  ProjectMetadata,
  ProjectState,
  ProjectVisibility,
} from './projects.types.js';
import { ProjectsInvalidError } from './errors.js';

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > PROJECT_NAME_MAX_LENGTH) {
    throw new ProjectsInvalidError(
      `name must contain between 1 and ${PROJECT_NAME_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
}

function normalizeExternalReference(reference: string | null): string | null {
  const trimmed = reference?.trim() ?? '';
  if (trimmed.length > EXTERNAL_REFERENCE_MAX_LENGTH) {
    throw new ProjectsInvalidError(
      `externalReference must contain at most ${EXTERNAL_REFERENCE_MAX_LENGTH} characters`,
    );
  }
  return trimmed.length > 0 ? trimmed : null;
}

function assertMetadata(metadata: ProjectMetadata): ProjectMetadata {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    throw new ProjectsInvalidError('metadata must be a JSON object');
  }
  if (new TextEncoder().encode(JSON.stringify(metadata)).length > METADATA_MAX_BYTES) {
    throw new ProjectsInvalidError(`metadata must stay under ${METADATA_MAX_BYTES} bytes`);
  }
  return metadata;
}

// A project of an organization. Its content lives in the customer's product, referenced by
// `externalReference`. Deletion is logical.
export class Project {
  private constructor(private state: ProjectState) {}

  static create(input: {
    id: string;
    organizationId: string;
    name: string;
    visibility: ProjectVisibility;
    externalReference?: string | null;
    metadata?: ProjectMetadata;
    createdBy: string;
    now: Date;
  }): Project {
    return new Project({
      id: input.id,
      organizationId: input.organizationId,
      name: normalizeName(input.name),
      visibility: input.visibility,
      externalReference: normalizeExternalReference(input.externalReference ?? null),
      metadata: assertMetadata(input.metadata ?? {}),
      createdBy: input.createdBy,
      createdAt: input.now,
      updatedAt: input.now,
      deletedAt: null,
      deletedBy: null,
    });
  }

  static restore(state: ProjectState): Project {
    return new Project({ ...state });
  }

  change(changes: ProjectChanges, now: Date): void {
    this.state = {
      ...this.state,
      name: changes.name === undefined ? this.state.name : normalizeName(changes.name),
      visibility: changes.visibility ?? this.state.visibility,
      externalReference:
        changes.externalReference === undefined
          ? this.state.externalReference
          : normalizeExternalReference(changes.externalReference),
      metadata:
        changes.metadata === undefined ? this.state.metadata : assertMetadata(changes.metadata),
      updatedAt: now,
    };
  }

  delete(by: string, now: Date): void {
    this.state = { ...this.state, deletedAt: now, deletedBy: by, updatedAt: now };
  }

  get id(): string {
    return this.state.id;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get visibility(): ProjectVisibility {
    return this.state.visibility;
  }

  toState(): ProjectState {
    return { ...this.state };
  }
}
