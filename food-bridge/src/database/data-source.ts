import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import { DataSource } from 'typeorm';
import { postgresOptions } from './database-options.js';

if (existsSync('.env')) loadEnvFile('.env');

export default new DataSource({
  ...postgresOptions((key) => process.env[key]),
  entities: [join(import.meta.dirname, '../**/*.entity.js')],
  migrations: [join(import.meta.dirname, 'migrations/*.js')],
  synchronize: false,
  migrationsRun: false,
});
