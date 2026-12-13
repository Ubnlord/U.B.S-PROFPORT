import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function resolvePostgresPoolConfig(env: Record<string, unknown>): PoolConfig {
  const rawUrl = typeof env.DATABASE_URL === 'string' ? env.DATABASE_URL.trim() : '';
  const sslDisabled = env.DATABASE_SSL === 'disable';

  if (rawUrl) {
    let isLocalHost = false;
    try {
      const parsed = new URL(rawUrl);
      isLocalHost =
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '::1';
    } catch {
      // Let pg parse or throw on malformed connection strings at runtime
    }

    return {
      connectionString: rawUrl,
      ...(sslDisabled || isLocalHost ? {} : { ssl: { rejectUnauthorized: false } }),
      max: 10,
      connectionTimeoutMillis: 15000,
    };
  }

  return {
    host: typeof env.SQL_HOST === 'string' ? env.SQL_HOST : undefined,
    user: typeof env.SQL_USER === 'string' ? env.SQL_USER : undefined,
    password: typeof env.SQL_PASSWORD === 'string' ? env.SQL_PASSWORD : undefined,
    database: typeof env.SQL_DB_NAME === 'string' ? env.SQL_DB_NAME : undefined,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(resolvePostgresPoolConfig(process.env));

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
