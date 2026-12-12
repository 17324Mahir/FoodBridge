import { defineConfig } from 'vitest/config';

if (!process.env.DB_NAME) {
  throw new Error(
    'Set DB_NAME explicitly to a dedicated end-to-end test database.',
  );
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
  },
});
