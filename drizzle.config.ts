import { defineConfig } from 'drizzle-kit';

// Each domain owns its Drizzle tables; the single Platform database keeps one versioned
// migration history. `pnpm db:generate` diffs every schema below into a new SQL migration.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['libs/backend/*/src/infrastructure/*.schema.ts', 'libs/shared/*/src/*.schema.ts'],
  out: 'libs/shared/database/migrations',
});
