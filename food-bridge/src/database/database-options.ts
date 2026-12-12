export function readPort(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) > 65535 || Number(value) < 1) {
    throw new Error('Port must be an integer from 1 to 65535.');
  }
  return Number(value);
}

export function postgresOptions(get: (key: string) => string | undefined) {
  return {
    type: 'postgres' as const,
    host: get('DB_HOST'),
    port: readPort(get('DB_PORT'), 5432),
    username: get('DB_USER'),
    password: get('DB_PASSWORD'),
    database: get('DB_NAME'),
  };
}
