import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { hasAbility, hasRoute, managesInstance, modeOf, routesOf } from './mode';
import type { ConsoleMode } from './mode.types';

const selfHosted: ConsoleMode = { kind: 'self-hosted' };
const cloud: ConsoleMode = { kind: 'cloud', platformUrl: 'https://platform.example.test/v1' };

// A router's paths, a list for the pages under a layout.
const paths = (list: RouteObject[]): unknown[] =>
  list.map((route) => (route.children ? paths(route.children) : route.path));

describe("the console's mode (ADR-022 § 8)", () => {
  it('is cloud with a platform, self-hosted without', () => {
    expect(modeOf({ platformUrl: 'https://platform.example.test/v1' })).toEqual(cloud);
    expect(modeOf({ platformUrl: null })).toEqual(selfHosted);
    expect(modeOf({ platformUrl: '' })).toEqual(selfHosted);
  });

  it('leaves the instance to whoever signs in to a self-hosted one, and to nobody in the cloud', () => {
    expect(managesInstance(selfHosted)).toBe(true);
    expect(managesInstance(cloud)).toBe(false);
  });

  it('has no instance-level page in cloud mode, and every application page in both', () => {
    for (const route of ['setup', 'adminNew', 'admin', 'accountPassword'] as const) {
      expect(hasRoute(selfHosted, route), route).toBe(true);
      expect(hasRoute(cloud, route), route).toBe(false);
    }
    for (const route of ['overview', 'admins', 'apiKeys', 'webhooks', 'signIn'] as const) {
      expect(hasRoute(selfHosted, route), route).toBe(true);
      expect(hasRoute(cloud, route), route).toBe(true);
    }
  });

  it('lets nobody manage admins in cloud mode: the platform decides who has access', () => {
    expect(hasAbility(selfHosted, 'manageAdmins')).toBe(true);
    expect(hasAbility(cloud, 'manageAdmins')).toBe(false);
    expect(hasAbility(selfHosted, 'write')).toBe(true);
    expect(hasAbility(cloud, 'write')).toBe(true);
  });

  it('drops the instance-level routes of a router in cloud mode, at any depth', () => {
    const routes: RouteObject[] = [
      { path: '/sign-in' },
      { path: '/setup' },
      {
        children: [
          { path: '/' },
          { path: '/admins' },
          { path: '/admins/new' },
          { path: '/admins/:id' },
          { path: '/account/password' },
          { path: '*' },
        ],
      },
    ];
    expect(paths(routesOf(selfHosted, routes))).toEqual(paths(routes));
    expect(paths(routesOf(cloud, routes))).toEqual(['/sign-in', ['/', '/admins', '*']]);
  });
});
