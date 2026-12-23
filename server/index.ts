/**
 * Standalone Node.js HTTP server entrypoint for Alekseevskaya Fishing sessions & analytics.
 */
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createPgPool, ensureSchema, loadDotEnv } from './db';
import { PostgresSessionStore } from './postgresStore';
import { createAppHandler } from './router';

async function main(): Promise<void> {
  loadDotEnv();
  const port = Number(process.env['PORT'] ?? 3001);
  const pool = createPgPool();

  await ensureSchema(pool);
  const store = new PostgresSessionStore(pool);

  const handler = createAppHandler(store, {
    corsOrigin: process.env['CORS_ORIGIN'] ?? '*',
    adminToken: process.env['ADMIN_TOKEN'],
    staticDir: join(process.cwd(), 'dist'),
  });

  const server = createServer((req, res) => {
    void handler(req, res);
  });

  server.listen(port, () => {
    console.log(`[alekseevskaya-server] listening on http://localhost:${port}`);
    console.log(`[alekseevskaya-server] admin dashboard: http://localhost:${port}/admin`);
  });

  const shutdown = async () => {
    server.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[alekseevskaya-server] fatal startup error:', err);
  process.exit(1);
});
