import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

type MigrationRow = { readonly id: number; readonly name: string };

// Fork builds v0.1.8 to v0.1.11 recorded id 74 and shifted upstream's next two ids by one.
export function reconciledForkHistory(history: ReadonlyArray<MigrationRow>) {
  const fork = history.findIndex((row) => row.id === 74 && row.name === "ScheduledTaskRequestTags");
  if (fork < 1 || history[fork - 1]?.id !== 73 || history.some((row) => row.id > 76))
    return history;
  return history
    .filter((row) => row.id !== 74)
    .map((row) => (row.id > 74 ? { ...row, id: row.id - 1 } : row));
}

export const restoreUpstreamMigrationIds = Effect.fn("restoreUpstreamMigrationIds")(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM effect_sql_migrations WHERE migration_id = 74 AND name = 'ScheduledTaskRequestTags'`;
  // Move the lower entry first to avoid a primary-key collision.
  yield* sql`UPDATE effect_sql_migrations SET migration_id = 74 WHERE migration_id = 75 AND name = 'ExcludeAttachmentPlaceholdersFromSearch'`;
  yield* sql`UPDATE effect_sql_migrations SET migration_id = 75 WHERE migration_id = 76 AND name = 'SubagentDeliveryState'`;
});

export const hasForkSchema = Effect.fn("hasForkSchema")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const columns = yield* sql<{ readonly name: string }>`PRAGMA table_info(scheduled_tasks)`;
  return columns.some((column) => column.name === "request_tags_json");
});

// Fork schema must stay out of Migrations.ts. A fork id moves upstream's ids and conflicts on each
// sync, and a high id does not help because the migrator skips all ids below the highest recorded.
export const ensureForkSchema = Effect.fn("ensureForkSchema")(function* () {
  if (yield* hasForkSchema()) return;
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE scheduled_tasks
    ADD COLUMN request_tags_json TEXT NOT NULL DEFAULT '[]'
  `;
});
