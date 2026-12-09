import { sql } from 'drizzle-orm';
import {
  APPLICATION_COLUMN,
  FOREIGN_KEY_CASCADE,
  IDENTITY_COLUMN,
  POLICY_APPLICATION_CONDITION,
  POLICY_CROSS_TENANT_CONDITION,
  POLICY_EVERY_COMMAND,
  POLICY_KEY_CONDITION,
  PURGE_SETTING_NAMES,
  PURGE_SETTINGS,
  TENANT_SETTINGS,
} from './database.constants.js';
import {
  ApplicationPurgeBlockedError,
  ApplicationPurgeUnsupportedError,
} from './database.errors.js';
import { foreignKeyViolationConstraint, setTenantContext } from './database.js';
import type {
  ApplicationCatalog,
  ApplicationPurgePlan,
  CatalogForeignKey,
  CatalogPolicy,
  CatalogTable,
  DatabaseTransaction,
  PurgedApplicationRows,
  PurgeSetting,
  PurgeTable,
  TableReach,
} from './database.types.js';

// Deletes every row an application owns (#384): the rows of every table carrying
// `application_id`, whatever the domain, found in PostgreSQL's catalog so that a table added
// later is covered. It runs in the caller's transaction, as the instance's own database role and
// under row level security as it is: nothing is bypassed, so it can only ever reach the rows of
// the application it is given (every policy narrows to `app.application_id`).
//
// Under those policies a table shows its rows in one of three ways, read from its policies:
// - all of the application's rows at once: the application policy alone, or a policy that an
//   explicit cross-tenant operation opens (`app.cross_tenant`);
// - one organization, account or project at a time (`app.organization_id`, `app.account_id`,
//   `app.project_id`): the purge first lists those of the application from the rows it sees,
//   until it finds no new one, then deletes under each;
// - through another table only: such a table must be emptied by a cascading foreign key.
// A table of any other shape is refused before anything is deleted.
//
// Tables are emptied from the referencing ones to the referenced ones, in the order of the
// foreign keys between them. Returns the rows deleted from each table.
export async function purgeApplicationRows(
  tx: DatabaseTransaction,
  applicationId: string,
): Promise<PurgedApplicationRows> {
  const plan = planApplicationPurge(await readApplicationCatalog(tx));
  await tx.execute(
    sql`select set_config(${TENANT_SETTINGS.applicationId}, ${applicationId}, true)`,
  );
  const tenants = await listTenants(tx, plan, applicationId);
  const purged: PurgedApplicationRows = {};
  const remove = async (table: PurgeTable): Promise<void> => {
    const deleted = await deleteRows(tx, table, applicationId);
    if (deleted > 0) {
      purged[table.name] = (purged[table.name] ?? 0) + deleted;
    }
  };
  // One statement after the other, on the transaction's single connection.
  /* oxlint-disable no-await-in-loop */
  for (const layer of plan.layers) {
    await setTenantContext(tx, { crossTenant: true });
    for (const table of layer) {
      await remove(table);
    }
    for (const setting of PURGE_SETTING_NAMES) {
      const keyed = layer.filter((table) => table.keys.some((key) => key.setting === setting));
      if (keyed.length === 0) {
        continue;
      }
      for (const value of tenants[setting]) {
        await setTenantContext(tx, { [setting]: value, crossTenant: true });
        for (const table of keyed) {
          await remove(table);
        }
      }
    }
  }
  /* oxlint-enable no-await-in-loop */
  // The rest of the caller's transaction runs without a tenant.
  await setTenantContext(tx, {});
  return purged;
}

// The organizations, accounts and projects of the application: those its visible rows name,
// then those the rows of each of them name, until none is new.
async function listTenants(
  tx: DatabaseTransaction,
  plan: ApplicationPurgePlan,
  applicationId: string,
): Promise<Record<PurgeSetting, Set<string>>> {
  const tenants: Record<PurgeSetting, Set<string>> = {
    organizationId: new Set(),
    accountId: new Set(),
    projectId: new Set(),
  };
  const pending: { setting: PurgeSetting; value: string }[] = [];
  const tables = plan.layers.flat().filter((table) => table.sources.length > 0);
  const read = async (table: PurgeTable): Promise<void> => {
    for (const { column, setting } of table.sources) {
      const name = sql.raw(`"${column}"`);
      // oxlint-disable-next-line no-await-in-loop
      const { rows } = await tx.execute<{ value: string }>(
        sql`select distinct ${name}::text as value from ${sql.raw(table.identifier)} where ${sql.raw(APPLICATION_COLUMN)} = ${applicationId} and ${name} is not null`,
      );
      for (const { value } of rows) {
        if (value !== '' && !tenants[setting].has(value)) {
          tenants[setting].add(value);
          pending.push({ setting, value });
        }
      }
    }
  };
  /* oxlint-disable no-await-in-loop */
  await setTenantContext(tx, { crossTenant: true });
  for (const table of tables) {
    await read(table);
  }
  for (let next = pending.shift(); next; next = pending.shift()) {
    const { setting, value } = next;
    await setTenantContext(tx, { [setting]: value, crossTenant: true });
    for (const table of tables) {
      if (table.keys.some((key) => key.setting === setting)) {
        await read(table);
      }
    }
  }
  /* oxlint-enable no-await-in-loop */
  return tenants;
}

async function deleteRows(
  tx: DatabaseTransaction,
  table: PurgeTable,
  applicationId: string,
): Promise<number> {
  try {
    const deleted = await tx.execute(
      sql`delete from ${sql.raw(table.identifier)} where ${sql.raw(APPLICATION_COLUMN)} = ${applicationId}`,
    );
    return deleted.rowCount ?? 0;
  } catch (error) {
    const constraint = foreignKeyViolationConstraint(error);
    if (constraint !== undefined) {
      throw new ApplicationPurgeBlockedError(table.name, constraint);
    }
    throw error;
  }
}

// The tables carrying `application_id`, their row level security policies and the foreign keys
// between them. Identifiers are quoted by PostgreSQL itself.
async function readApplicationCatalog(tx: DatabaseTransaction): Promise<ApplicationCatalog> {
  const tables = await tx.execute<CatalogTable>(sql`
    select c.oid::int as oid, c.relname::text as name,
           format('%I.%I', n.nspname, c.relname) as identifier,
           c.relrowsecurity as "rowSecurity",
           array(select a.attname::text from pg_attribute a
                 where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                 order by a.attnum) as columns
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and not c.relispartition
      and n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
      and exists (select 1 from pg_attribute a
                  where a.attrelid = c.oid and a.attname = ${APPLICATION_COLUMN}
                    and a.attnum > 0 and not a.attisdropped)
    order by c.relname`);
  const policies = await tx.execute<CatalogPolicy>(sql`
    select p.polrelid::int as table, p.polname::text as name, p.polpermissive as permissive,
           p.polcmd::text as command, pg_get_expr(p.polqual, p.polrelid) as condition
    from pg_policy p
    order by p.polrelid, p.polname`);
  const foreignKeys = await tx.execute<CatalogForeignKey>(sql`
    select c.conname::text as name, c.conrelid::int as child, c.confrelid::int as parent,
           c.confdeltype::text as "deleteAction"
    from pg_constraint c
    where c.contype = 'f'
    order by c.conname`);
  return { tables: tables.rows, policies: policies.rows, foreignKeys: foreignKeys.rows };
}

// What to delete and in which order, from the catalog alone. Throws for a table whose policies
// the purge cannot empty it under.
export function planApplicationPurge(catalog: ApplicationCatalog): ApplicationPurgePlan {
  const owned = new Map(catalog.tables.map((table) => [table.oid, table]));
  const foreignKeys = catalog.foreignKeys.filter(
    (key) => owned.has(key.child) && owned.has(key.parent) && key.child !== key.parent,
  );
  const reach = new Map(
    catalog.tables.map((table) => [
      table.oid,
      reachOf(
        table,
        catalog.policies.filter((policy) => policy.table === table.oid),
        foreignKeys.filter((key) => key.child === table.oid),
      ),
    ]),
  );
  const compared = [...reach.values()].flatMap((one) => one.keys);
  // A column named like one that a policy compares to a tenant setting names such a tenant; a
  // table's own `id` names one only where its own policy compares it.
  const named = compared.filter((key) => key.column !== IDENTITY_COLUMN);
  const planned = new Map(
    catalog.tables.map((table) => {
      const { whole, keys } = reach.get(table.oid)!;
      const sources = [
        ...keys.filter((key) => key.column === IDENTITY_COLUMN),
        ...PURGE_SETTING_NAMES.flatMap((setting) =>
          table.columns
            .filter((column) =>
              named.some((key) => key.setting === setting && key.column === column),
            )
            .map((column) => ({ column, setting })),
        ),
      ];
      return [
        table.oid,
        { name: table.name, identifier: table.identifier, keys: whole ? [] : keys, sources },
      ] as const;
    }),
  );
  return {
    layers: layersOf(catalog.tables, foreignKeys).map((layer) =>
      layer.map((table) => planned.get(table.oid)!),
    ),
  };
}

// How the table's policies show the application's rows: all at once (`whole`), or those whose
// column equals a tenant setting (`keys`).
function reachOf(
  table: CatalogTable,
  policies: CatalogPolicy[],
  references: CatalogForeignKey[],
): TableReach {
  if (!table.rowSecurity) {
    return { whole: true, keys: [] };
  }
  const refuse = (reason: string) => new ApplicationPurgeUnsupportedError(table.name, reason);
  for (const policy of policies.filter((one) => !one.permissive)) {
    if (unwrapped(policy.condition ?? '') !== POLICY_APPLICATION_CONDITION) {
      throw refuse(`its restrictive policy "${policy.name}" is not the application's`);
    }
  }
  const alternatives = policies
    .filter((policy) => policy.permissive && policy.command === POLICY_EVERY_COMMAND)
    .flatMap((policy) => alternativesOf(policy.condition ?? ''));
  const keys = alternatives.flatMap((alternative) => {
    const [, column, name] = POLICY_KEY_CONDITION.exec(alternative) ?? [];
    const setting = (PURGE_SETTINGS as Record<string, PurgeSetting | undefined>)[name ?? ''];
    return column && setting ? [{ column, setting }] : [];
  });
  if (
    alternatives.includes(POLICY_APPLICATION_CONDITION) ||
    alternatives.includes(POLICY_CROSS_TENANT_CONDITION)
  ) {
    return { whole: true, keys };
  }
  if (keys.length > 0) {
    return { whole: false, keys };
  }
  if (alternatives.length === 0) {
    throw refuse('no policy lets its rows be deleted');
  }
  // Its rows are seen through another table only: deleting that table's rows must delete them.
  if (!references.some((key) => key.deleteAction === FOREIGN_KEY_CASCADE)) {
    throw refuse(
      'its policies show its rows neither for the whole application nor by organization, account or project, and no foreign key cascades to it',
    );
  }
  return { whole: false, keys: [] };
}

// The top-level alternatives (`a OR b OR c`) of a policy's condition, without their parentheses.
function alternativesOf(condition: string): string[] {
  const expression = unwrapped(condition);
  const alternatives: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let index = 0; index < expression.length; index += 1) {
    const character = expression[index];
    if (character === "'") {
      quoted = !quoted;
    } else if (!quoted && character === '(') {
      depth += 1;
    } else if (!quoted && character === ')') {
      depth -= 1;
    } else if (!quoted && depth === 0 && expression.startsWith(' OR ', index)) {
      alternatives.push(unwrapped(expression.slice(start, index)));
      start = index + ' OR '.length;
    }
  }
  alternatives.push(unwrapped(expression.slice(start)));
  return alternatives.filter((alternative) => alternative !== '');
}

// An expression without the parentheses that enclose the whole of it.
function unwrapped(expression: string): string {
  let current = expression.trim();
  while (current.startsWith('(') && closingOf(current) === current.length - 1) {
    current = current.slice(1, -1).trim();
  }
  return current;
}

// The index of the parenthesis closing the one the expression starts with.
function closingOf(expression: string): number {
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < expression.length; index += 1) {
    const character = expression[index];
    if (character === "'") {
      quoted = !quoted;
    } else if (!quoted && character === '(') {
      depth += 1;
    } else if (!quoted && character === ')') {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

// Tables in layers, the referencing ones first: a table comes once every table referencing it
// has come. Tables referencing each other in a circle cannot be ordered.
function layersOf(tables: CatalogTable[], foreignKeys: CatalogForeignKey[]): CatalogTable[][] {
  const layers: CatalogTable[][] = [];
  let remaining = tables;
  while (remaining.length > 0) {
    const left = new Set(remaining.map((table) => table.oid));
    const layer = remaining.filter(
      (table) => !foreignKeys.some((key) => key.parent === table.oid && left.has(key.child)),
    );
    if (layer.length === 0) {
      throw new ApplicationPurgeUnsupportedError(
        remaining.map((table) => table.name).join(', '),
        'these tables reference each other in a circle',
      );
    }
    layers.push(layer);
    remaining = remaining.filter((table) => !layer.includes(table));
  }
  return layers;
}
