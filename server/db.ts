/**
 * PostgreSQL pool setup, lightweight .env loader, and idempotent SQL migration runner.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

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

export function createPgPool(connectionString = process.env['DATABASE_URL']): Pool {
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to start the PostgreSQL session server.');
  }
  const useSsl =
    process.env['DATABASE_SSL'] === 'true' ||
    connectionString.includes('sslmode=require') ||
    connectionString.includes('sslmode=verify-full');

  return new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: Number(process.env['PG_POOL_MAX'] ?? 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

export async function ensureSchema(pool: Pool): Promise<void> {
  const migrations = [
    '001_player_sessions.sql',
    '002_multiplayer_and_pools.sql',
    '003_authoritative_economy.sql',
    '004_account_admin.sql',
    '005_location_chat_event_indexes.sql',
    '006_remove_legacy_spots.sql',
    '007_activity_monitor.sql',
    '008_player_updates.sql',
  ];
  for (const filename of migrations) {
    const localPath = join(__dirname, 'migrations', filename);
    const fallbackPath = join(process.cwd(), 'server', 'migrations', filename);
    const migrationPath = existsSync(localPath) ? localPath : fallbackPath;
    const sql = readFileSync(migrationPath, 'utf8');
    await pool.query(sql);
  }
}
