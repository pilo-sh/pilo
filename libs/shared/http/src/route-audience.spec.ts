import 'reflect-metadata';
import { Controller, Delete, Get, Post, Put } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ADMIN_AREAS, ROUTE_SCOPE_METADATA, ROUTE_AUDIENCE_METADATA } from './http.constants.js';
import { AdminRoute, AdminScope, DataRoute } from './route-audience.js';

@AdminRoute(ADMIN_AREAS.billing)
@Controller('admin/billing')
class BillingAdmin {
  @Get('settings')
  settings(): void {}

  @Put('settings')
  putSettings(): void {}

  @Post('things')
  create(): void {}

  @Delete('things/:id')
  remove(): void {}

  @Get('webhook-events')
  @AdminScope(ADMIN_AREAS.subscriptions.read)
  events(): void {}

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
