/**
 * PostgreSQL pool setup, lightweight .env loader, and idempotent SQL migration runner.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool, type PoolClient } from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export function loadDotEnv(cwd = process.cwd()): void {
  const envPath = join(cwd, '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

/**
 * Resolves the effective connection string and TLS config for node-postgres.
 * Note: in pg v8, `?sslmode=require` inside `connectionString` overrides `ssl.rejectUnauthorized=false`
 * with strict CA verification, which fails on managed hosts with self-signed CAs (e.g. Supabase).
 */
export function resolvePgConnectionOptions(
  connectionString: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): { readonly connectionString: string; readonly ssl: { readonly rejectUnauthorized: boolean } | undefined } {
  let host = '';
  let parsed: URL | null = null;
  try {
    parsed = new URL(connectionString);
    host = parsed.hostname.toLowerCase();
  } catch {
    parsed = null;
  }

  const sslMode = parsed?.searchParams.get('sslmode')?.toLowerCase() ?? '';
  const isManagedTlsHost = host.endsWith('.supabase.co') || host.endsWith('.supabase.com');
  const useSsl =
    env['DATABASE_SSL'] === 'true' ||
    isManagedTlsHost ||
    sslMode === 'require' ||
    sslMode === 'verify-full' ||
    sslMode === 'no-verify';

  if (!useSsl) {
    return { connectionString, ssl: undefined };
  }

  const verifyFull = sslMode === 'verify-full' || env['DATABASE_SSL_REJECT_UNAUTHORIZED'] === 'true';
  if (!verifyFull && parsed && parsed.searchParams.has('sslmode')) {
    parsed.searchParams.delete('sslmode');
    return { connectionString: parsed.toString(), ssl: { rejectUnauthorized: false } };
  }

  return { connectionString, ssl: { rejectUnauthorized: verifyFull } };
}

export function createPgPool(connectionString = process.env['DATABASE_URL']): Pool {
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to start the PostgreSQL session server.');
  }
  const { connectionString: normalizedUrl, ssl } = resolvePgConnectionOptions(connectionString);

  return new Pool({
    connectionString: normalizedUrl,
    ssl,
    max: Number(process.env['PG_POOL_MAX'] ?? 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: Number(process.env['PG_STATEMENT_TIMEOUT_MS'] ?? 10_000),
  });
}

/**
 * Checks out a PG client with an attached error listener so unexpected TCP drops
 * during an active transaction never crash Node with `Unhandled 'error' event`.
 */
export async function withPgClient<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let clientErr: Error | undefined;
  const onError = (err: Error): void => {
    clientErr = err;
    console.error('[alekseevskaya-server] checked-out PG client error:', err.message);
  };
  client.on('error', onError);
  try {
    return await fn(client);
  } finally {
    client.off('error', onError);
    client.release(clientErr);
  }
}

export async function safeRollback(client: PoolClient): Promise<void> {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback failures on an already-dropped connection
  }
}

export async function ensureSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  const appliedRes = await pool.query<{ filename: string }>('SELECT filename FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.filename));

  const migrations = [
    '001_player_sessions.sql',
    '002_multiplayer_and_pools.sql',
    '003_authoritative_economy.sql',
    '004_account_admin.sql',
    '005_location_chat_event_indexes.sql',
    '006_remove_legacy_spots.sql',
    '007_activity_monitor.sql',
    '008_player_updates.sql',
    '009_performance_indexes.sql',
    '010_rls_lockdown.sql',
    '011_chat_mutes.sql',
    '012_feedback_board.sql',
  ];
  for (const filename of migrations) {
    if (applied.has(filename)) continue;
    const localPath = join(__dirname, 'migrations', filename);
    const fallbackPath = join(process.cwd(), 'server', 'migrations', filename);
    const migrationPath = existsSync(localPath) ? localPath : fallbackPath;
    const sql = readFileSync(migrationPath, 'utf8');
    await pool.query(sql);
    await pool.query(
      'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
      [filename],
    );
  }
}
