/**
 * Standalone Node.js HTTP server entrypoint for Alekseevskaya Fishing
 * (sessions, multiplayer presence/SSE, chat, network log, shared waterbody pools, /admin).
 */
import { createServer } from 'node:http';
import { join } from 'node:path';
import { hashPassword, validatePassword, validateUsername } from './authCrypto';
import { createPgPool, ensureSchema, loadDotEnv } from './db';
import { MultiplayerHub } from './multiplayerHub';
import { PostgresMultiplayerStore } from './postgresMultiplayerStore';
import { PostgresSessionStore } from './postgresStore';
import { createAppHandler } from './router';

async function main(): Promise<void> {
  loadDotEnv();
  const port = Number(process.env['PORT'] ?? 3001);
  const host = process.env['HOST'] ?? '0.0.0.0';
  const pool = createPgPool();

  await ensureSchema(pool);
  const store = new PostgresSessionStore(pool);
  const mpStore = new PostgresMultiplayerStore(pool);
  await mpStore.ensureWaterbodyPools();
  const adminUsername = process.env['ADMIN_USERNAME']?.trim();
  const adminPassword = process.env['ADMIN_PASSWORD'];
  if (adminUsername && adminPassword) {
    const u = validateUsername(adminUsername);
    const p = validatePassword(adminPassword);
    if (u.ok && p.ok) {
      const seededAdmin = await mpStore.ensureAdminAccount({
        username: u.username,
        usernameLower: u.lower,
        passwordHash: hashPassword(p.password),
      });
      console.log(
        `[alekseevskaya-server] admin account ready: ${seededAdmin.username} (${seededAdmin.created ? 'created' : 'existing'})`,
      );
    } else {
      console.warn('[alekseevskaya-server] ADMIN_USERNAME / ADMIN_PASSWORD invalid; skipping admin seed.');
    }
  }
  const hub = new MultiplayerHub();

  const adminPath = process.env['ADMIN_PATH'];
  const handler = createAppHandler(store, {
    corsOrigin: process.env['CORS_ORIGIN'] ?? '*',
    adminToken: process.env['ADMIN_TOKEN'],
    adminPath,
    staticDir: join(process.cwd(), 'dist'),
    multiplayerStore: mpStore,
    hub,
  });

  // Gentle periodic ecosystem regeneration across shared waterbodies
  const ecoTimer = setInterval(() => {
    void mpStore.advanceAllPools(0.05).then((updated) => {
      for (const p of updated) {
        hub.broadcast('pool_update', {
          waterbodyId: p.waterbodyId,
          name: p.name,
          simDay: p.simDay,
          cohorts: p.cohorts,
          trackedFish: p.trackedFish,
          totalCaughtCount: p.totalCaughtCount,
          totalCaughtKg: p.totalCaughtKg,
          totalReleasedCount: p.totalReleasedCount,
          updatedAt: p.updatedAt,
        });
      }
    }).catch((err) => {
      console.error('[alekseevskaya-server] ecosystem tick error:', err);
    });
  }, 10 * 60 * 1000);
  ecoTimer.unref?.();

  const server = createServer((req, res) => {
    void handler(req, res);
  });

  server.listen(port, host, () => {
    console.log(`[alekseevskaya-server] listening on http://${host}:${port}`);
    const normalizedPath = (adminPath ?? '/admin').trim();
    if (!normalizedPath || normalizedPath === 'disabled' || normalizedPath === 'none' || normalizedPath === 'false') {
      console.log('[alekseevskaya-server] admin dashboard: disabled');
    } else if (normalizedPath === '/admin') {
      console.log(`[alekseevskaya-server] admin dashboard: http://${host}:${port}/admin`);
    } else {
      console.log('[alekseevskaya-server] admin dashboard: enabled (custom hidden path)');
    }
  });

  const shutdown = async () => {
    clearInterval(ecoTimer);
    hub.stopTimers();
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
