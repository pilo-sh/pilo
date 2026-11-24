import { describe, expect, it } from 'vitest';
import { ProjectsInvalidError } from './errors.js';
import { effectiveProjectPermissions } from './project-access.js';
import { Project } from './project.js';

const now = new Date('2026-10-05T10:00:00Z');
const project = (visibility: 'organization' | 'restricted') =>
  Project.create({
    id: 'prj_1',
    organizationId: 'org_1',
    name: 'App',
    visibility,
    createdBy: 'usr_ada',
    now,
  });
const member = {
  id: 'rol_member',
  name: 'Member',
  permissions: ['projects.create', 'project.view', 'project.edit', 'studio:apps.publish'],
};
const viewAll = {
  id: 'rol_admin',
  name: 'Admin',
  permissions: ['projects.view_all', 'project.view', 'project.delete'],
};
const viewer = { id: 'rol_viewer', name: 'Viewer', permissions: ['project.view'] };

describe('Project', () => {
  it('normalizes its fields and validates metadata', () => {
    const created = Project.create({
      id: 'prj_1',
      organizationId: 'org_1',
      name: ' App ',
      visibility: 'organization',
      externalReference: '  ',
      metadata: { color: 'blue' },
      createdBy: 'usr_ada',
      now,
    });
    expect(created.toState()).toMatchObject({
      name: 'App',
      externalReference: null,
      metadata: { color: 'blue' },
    });
    expect(() => created.change({ metadata: [] as never }, now)).toThrow(ProjectsInvalidError);
    expect(() => created.change({ metadata: { big: 'x'.repeat(20_000) } }, now)).toThrow(
      ProjectsInvalidError,
    );
    created.change({ externalReference: 'app_42' }, now);
    expect(created.toState().externalReference).toBe('app_42');
  });
});

describe('effectiveProjectPermissions', () => {
  it('applies the organization role to projects visible to the organization', () => {
    expect(
      effectiveProjectPermissions({
        project: project('organization'),
        organizationRole: member,
        projectRole: null,
      }),
    ).toEqual(['project.edit', 'project.view', 'studio:apps.publish']);
  });

  it('hides restricted projects unless view_all or a project role', () => {
    const restricted = project('restricted');
    expect(
      effectiveProjectPermissions({
        project: restricted,
        organizationRole: member,
        projectRole: null,
      }),
    ).toEqual([]);
    expect(
      effectiveProjectPermissions({
        project: restricted,
        organizationRole: viewAll,
        projectRole: null,
      }),
    ).toEqual(['project.delete', 'project.view']);
    expect(
      effectiveProjectPermissions({
        project: restricted,
        organizationRole: member,
        projectRole: viewer,
      }),
    ).toEqual(['project.edit', 'project.view', 'studio:apps.publish']);
  });

  it('gives guests their project role only, and nothing without project.view', () => {
    expect(
      effectiveProjectPermissions({
        project: project('restricted'),
        organizationRole: null,
        projectRole: viewer,
      }),
    ).toEqual(['project.view']);
    const billing = { id: 'rol_billing', name: 'Billing', permissions: ['billing.manage'] };
    expect(
      effectiveProjectPermissions({
        project: project('organization'),
        organizationRole: billing,
        projectRole: null,
      }),
    ).toEqual([]);
  });
});
