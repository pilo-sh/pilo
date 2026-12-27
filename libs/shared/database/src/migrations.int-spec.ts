import { Pool } from 'pg';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { runMigrations } from './migrations.js';

// Migration test on a fresh database (docs/TESTING.md → Migration tests).
describe('runMigrations', () => {
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const url = new URL(testDatabaseUrl());
  url.pathname = '/migrations_test';

  afterAll(async () => {
    await admin.query('drop database if exists migrations_test with (force)');
    await admin.end();
  });

  // Like production, where the migration user is neither superuser nor BYPASSRLS (#373): the test
  // container's own user is superuser, and some statements only fail without that.
  it('migrates a database whose owner is not superuser', async () => {
    await admin.query(
      `create role migrations_owner login nosuperuser nobypassrls password 'migrations-owner'`,
    );
    try {
      await admin.query('create database migrations_owned owner migrations_owner');
      const owned = new URL(url);
      owned.pathname = '/migrations_owned';
      owned.username = 'migrations_owner';
      owned.password = 'migrations-owner';
      await runMigrations({ url: owned.toString(), poolMax: 1 });
      await runMigrations({ url: owned.toString(), poolMax: 1 });
      // The schema of the cloud functions (#325) is created, then dropped with them (#381): the
      // operator API replaced them (ADR-022 § 5).
      const pool = new Pool({ connectionString: owned.toString(), max: 1 });
      try {
        const { rows } = await pool.query(
          `select nspname from pg_namespace where nspname = 'cloud'`,
        );
        expect(rows).toEqual([]);
      } finally {
        await closePool(pool);
      }
    } finally {
      await admin.query('drop database if exists migrations_owned with (force)');
      await admin.query('drop role if exists migrations_owner');
    }
  });

  it('creates the schema on an empty database and can run again', async () => {
    await admin.query('create database migrations_test');
    await runMigrations({ url: url.toString(), poolMax: 1 });
    await runMigrations({ url: url.toString(), poolMax: 1 });

    const pool = new Pool({ connectionString: url.toString(), max: 1 });
    const { rows } = await pool
      .query<{ tablename: string }>(
        `select tablename from pg_tables where schemaname = 'public' order by tablename`,
      )
      .finally(() => closePool(pool));
    expect(rows.map((row) => row.tablename)).toEqual([
      'account_avatars',
      'admin_api_keys',
      'admin_memberships',
      'admin_sessions',
      'admin_setup_tokens',
      'admin_sign_in_tokens',
      'admins',
      'api_keys',
      'app_collections',
      'app_record_keys',
      'app_records',
      'application_group_applications',
      'application_group_memberships',
      'application_groups',
      'applications',
      'auth_accounts',
      'auth_sessions',
      'auth_two_factor_challenges',
      'auth_two_factors',
      'auth_users',
      'auth_verifications',
      'authentication_attempts',
      'auto_created_organizations',
      'billing_checkout_links',
      'billing_checkouts',
      'billing_coupon_mappings',
      'billing_customers',
      'billing_discounts',
      'billing_imported_products',
      'billing_price_mappings',
      'billing_product_tax_codes',
      'billing_promotion_codes',
      'billing_provider_configurations',
      'billing_provider_products',
      'billing_purchases',
      'billing_redemptions',
      'billing_retired_price_mappings',
      'billing_revenue_entries',
      'billing_scheduled_actions',
      'billing_settings',
      'billing_subscriptions',
      'billing_webhook_events',
      'catalog_allocations',
      'catalog_markets',
      'catalog_prices',
      'catalog_product_groups',
      'catalog_product_revisions',
      'catalog_product_translations',
      'catalog_products',
      'catalog_settings',
      'contact_messages',
      'contact_settings',
      'contact_topics',
      'credit_grants',
      'credit_ledger',
      'credit_reservations',
      'early_access_profiles',
      'early_access_requests',
      'early_access_settings',
      'email_settings',
      'email_templates',
      'identity_settings',
      'instance_identity',
      'instance_mode',
      'oauth_providers',
      'operator_notification_cursors',
      'operator_notification_preferences',
      'organization_access_requests',
      'organization_activity',
      'organization_invitations',
      'organization_logos',
      'organization_memberships',
      'organization_settings',
      'organizations',
      'project_access_requests',
      'project_invitations',
      'project_members',
      'project_pins',
      'project_settings',
      'projects',
      'purchases',
      'rate_limit_counters',
      'roles',
      'security_audit_events',
      'subscriptions',
      'usage_accounts',
      'usage_daily_aggregates',
      'usage_events',
      'usage_meters',
      'usage_pricing_versions',
      'usage_settings',
      'usage_source_credentials',
      'usage_sources',
      'webhook_deliveries',
      'webhook_delivery_attempts',
      'webhook_endpoints',
      'webhook_events',
      'webhook_settings',
    ]);
  });
});
