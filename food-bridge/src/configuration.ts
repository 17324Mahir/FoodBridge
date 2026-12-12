import { readPort } from './database/database-options.js';

export function validateEnvironment(env: Record<string, string | undefined>) {
  if (!env.JWT_SECRET || Buffer.byteLength(env.JWT_SECRET) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }
  if (
    !env.JWT_EXPIRY ||
    !/^\d+(?:\.\d+)?\s*(?:seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)$/i.test(
      env.JWT_EXPIRY,
    ) ||
    Number.parseFloat(env.JWT_EXPIRY) <= 0
  ) {
    throw new Error(
      'JWT_EXPIRY must be a positive duration with units, such as 2h.',
    );
  }
  if (env.DB_SYNC !== undefined && !['true', 'false'].includes(env.DB_SYNC)) {
    throw new Error('DB_SYNC must be true or false.');
  }
  readPort(env.PORT, 3000);
  return env;
}
