import { DataSource } from 'typeorm';
import dataSource from './data-source.js';
import { InitialSchema1797120000000 } from './migrations/1797120000000-InitialSchema.js';
import { donationWorkflowSchemaChanges } from './migrations/1797120001000-CompleteDonationWorkflow.js';

function normalizeQueries(queries: readonly string[]) {
  return queries.map((query) => query.trim().replace(/\s+/g, ' ')).sort();
}

async function adoptBaseline() {
  const baseline = new DataSource({
    ...dataSource.options,
    migrations: [InitialSchema1797120000000],
  });
  await baseline.initialize();
  try {
    const differences = await baseline.driver.createSchemaBuilder().log();
    const pending = normalizeQueries(
      differences.upQueries.map(({ query }) => query),
    );
    const expected = normalizeQueries(donationWorkflowSchemaChanges);
    if (JSON.stringify(pending) !== JSON.stringify(expected)) {
      throw new Error(
        'This database does not match the previous FoodBridge schema. Check the target and review the schema differences before applying migrations.',
      );
    }
    await baseline.runMigrations({ fake: true });
    console.log(
      'Previous FoodBridge schema recorded. Run pnpm db:migrate to finish the upgrade.',
    );
  } finally {
    await baseline.destroy();
  }
}

try {
  await adoptBaseline();
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : 'Could not record the previous schema.',
  );
  process.exitCode = 1;
}
