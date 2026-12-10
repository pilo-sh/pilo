import 'reflect-metadata';
import { Controller, Delete, Get, Post, Put } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_AREAS,
  ROUTE_AUDIENCE_METADATA,
  ROUTE_INSTANCE_LEVEL_METADATA,
  ROUTE_SCOPE_METADATA,
} from './http.constants.js';
import {
  additionalScopesOf,
  AdminAlsoRequires,
  AdminRoute,
  AdminScope,
  DataRoute,
  InstanceLevel,
} from './route-audience.js';

@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/billing')
class BillingAdmin {
  @Get('settings')
  settings(): void {}

  @Put('settings')
  putSettings(): void {}

  @Post('things')
  create(): void {}

  @Put('instance')
  @InstanceLevel()
  putInstance(): void {}

  @Delete('things/:id')
  remove(): void {}

  @Get('webhook-events')
  @AdminScope(ADMIN_AREAS.subscriptions.read)
  events(): void {}

  @Post('import')
  @AdminAlsoRequires(ADMIN_AREAS.catalog.write)
  importCatalog(): void {}

  helper(): void {}
}

// Where @nestjs/swagger keeps a route's security requirements.
const SWAGGER_SECURITY_METADATA = 'swagger/apiSecurity';

const scopeOf = (name: keyof BillingAdmin): unknown =>
  Reflect.getMetadata(ROUTE_SCOPE_METADATA, BillingAdmin.prototype[name]);

describe('AdminRoute (ADR-013 § 4)', () => {
  it('marks the controller as admin', () => {
    expect(Reflect.getMetadata(ROUTE_AUDIENCE_METADATA, BillingAdmin)).toBe('admin');
  });

  it("requires the area's read scope on GET and its write scope otherwise", () => {
    expect(scopeOf('settings')).toBe('admin.billing.read');
    expect(scopeOf('putSettings')).toBe('admin.billing.configure');
    expect(scopeOf('create')).toBe('admin.billing.configure');
    expect(scopeOf('remove')).toBe('admin.billing.configure');
  });

  it('keeps the scope a route declares itself', () => {
    expect(scopeOf('events')).toBe('admin.subscriptions.read');
  });

  it('documents the scope as the route security requirement', () => {
    expect(Reflect.getMetadata(SWAGGER_SECURITY_METADATA, BillingAdmin.prototype.settings)).toEqual(
      [{ 'admin-token': ['admin.billing.read'] }],
    );
  });

  it('leaves methods that are not routes alone', () => {
    expect(scopeOf('helper')).toBeUndefined();
  });

  it('keeps the scope of its area on a route that requires another beside it', () => {
    expect(scopeOf('importCatalog')).toBe('admin.billing.configure');
    expect(additionalScopesOf(BillingAdmin.prototype.importCatalog)).toEqual([
      'admin.catalog.write',
    ]);
    // Both are documented as the route's security requirement: every listed scope is needed.
    expect(
      Reflect.getMetadata(SWAGGER_SECURITY_METADATA, BillingAdmin.prototype.importCatalog),
    ).toEqual([{ 'admin-token': ['admin.billing.configure', 'admin.catalog.write'] }]);
    expect(additionalScopesOf(BillingAdmin.prototype.settings)).toEqual([]);
  });
});

@DataRoute()
@Controller('data/:collection/records')
class Records {
  @Get()
  list(): void {}

  @Post()
  create(): void {}

  @Delete(':id')
  remove(): void {}
}

const recordScopeOf = (name: keyof Records): unknown =>
  Reflect.getMetadata(ROUTE_SCOPE_METADATA, Records.prototype[name]);

const instanceLevel = (name: keyof BillingAdmin): unknown =>
  Reflect.getMetadata(ROUTE_INSTANCE_LEVEL_METADATA, BillingAdmin.prototype[name]);

describe('InstanceLevel (ADR-022 § 8)', () => {
  it('marks the route it is put on, and no other', () => {
    expect(instanceLevel('putInstance')).toBe(true);
    expect(instanceLevel('putSettings')).toBeUndefined();
  });

  it("leaves the route's audience and scope as declared", () => {
    expect(scopeOf('putInstance')).toBe('admin.billing.configure');
  });

  it('documents the answer of an operated instance', () => {
    const responses = Reflect.getMetadata(
      'swagger/apiResponse',
      BillingAdmin.prototype.putInstance,
    ) as Record<string, { description: string }>;
    expect(responses['404']?.description).toContain('NOT_ON_OPERATED_INSTANCE');
  });
});

describe('DataRoute (ADR-014 § 5)', () => {
  it('marks a runtime controller whose scopes are resolved from the collection', () => {
    expect(Reflect.getMetadata(ROUTE_AUDIENCE_METADATA, Records)).toBe('runtime');
    expect(recordScopeOf('list')).toBe('data.{collection}.read');
    expect(recordScopeOf('create')).toBe('data.{collection}.write');
    expect(recordScopeOf('remove')).toBe('data.{collection}.write');
    expect(Reflect.getMetadata(SWAGGER_SECURITY_METADATA, Records.prototype.list)).toEqual([
      { 'api-key': ['data.{collection}.read'] },
    ]);
  });
});
