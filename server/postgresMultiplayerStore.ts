/**
 * PostgreSQL implementation of MultiplayerStore: painless accounts, chat history,
 * network activity log, and authoritative shared waterbody fish pools.
 */
import type { Pool } from 'pg';
import { generateAuthToken, generateUuid, verifyPasswordAsync } from './authCrypto';
import { safeRollback, withPgClient } from './db';
import {
  cloneServerEconomy,
  createInitialServerEconomy,
  hydrateServerEconomy,
  reconcileClientSync,
  stampEconomyOntoStateJson,
} from './economyLogic';
import type {
  AccountProfile,
  AuthResult,
  ChatMessageRecord,
  ChatMuteRecord,
  LeaderboardCatchRow,
  LeaderboardResponse,
  MultiplayerStore,
  NetworkEventKind,
  NetworkEventRecord,
  PoolOutcomeInput,
  SessionDeleteResult,
  SpeciesRecordRow,
  TopAnglerRow,
  WaterbodyAdminReport,
  WaterbodyCatchLogEntry,
  WaterbodyCohort,
  WaterbodyPoolRecord,
  WaterbodyTrackedFish,
} from './multiplayerTypes';
import {
  advancePoolDays,
  applyCatchOutcomeToPool,
  computePoolTotals,
  doesPoolMatchSeedSpecies,
  loadServerCatalogBundle,
  seedAllWaterbodyPools,
  seedSingleWaterbodyPool,
} from './waterbodyPoolLogic';

interface PoolDbRow {
  waterbody_id: string;
  name: string;
  sim_day: number;
  area_ha: number;
  carrying_capacity_kg_ha: number;
  spawning_quality: number;
  npc_fishing_pressure: number;
  initial_biomass_kg: number;
  cohorts_json: WaterbodyCohort[];
  tracked_fish_json: WaterbodyTrackedFish[];
  total_caught_count: number;
  total_caught_kg: number;
  total_released_count: number;
  next_entity_seq: number;
  updated_at: Date | string;
}

function toIso(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapPoolRow(row: PoolDbRow): WaterbodyPoolRecord {
  return {
    waterbodyId: row.waterbody_id,
    name: row.name,
    simDay: Number(row.sim_day) || 1,
    areaHa: Number(row.area_ha) || 5,
    carryingCapacityKgHa: Number(row.carrying_capacity_kg_ha) || 200,
    spawningQuality: Number(row.spawning_quality) || 1,
    npcFishingPressure: Number(row.npc_fishing_pressure) || 0.1,
    initialBiomassKg: Number(row.initial_biomass_kg) || 0,
    cohorts: Array.isArray(row.cohorts_json) ? row.cohorts_json : [],
    trackedFish: Array.isArray(row.tracked_fish_json) ? row.tracked_fish_json : [],
    totalCaughtCount: Number(row.total_caught_count) || 0,
    totalCaughtKg: Number(row.total_caught_kg) || 0,
    totalReleasedCount: Number(row.total_released_count) || 0,
    nextEntitySeq: Number(row.next_entity_seq) || 1,
    updatedAt: toIso(row.updated_at),
  };
}

const AUTH_TOKEN_CACHE_TTL_MS = 30_000;
const AUTH_TOKEN_CACHE_MAX = 2_000;
const UUID_TEXT_RE = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

export class PostgresMultiplayerStore implements MultiplayerStore {
  private readonly authCache = new Map<string, { value: { sessionId: string; account: AccountProfile }; expiresAtMs: number }>();

  constructor(private readonly pool: Pool) {}

  private invalidateAuthToken(token: string): void {
    this.authCache.delete(token);
  }

  private invalidateSessionAuthTokens(sessionId: string): void {
    for (const [k, entry] of this.authCache) {
      if (entry.value.sessionId === sessionId) this.authCache.delete(k);
    }
  }

  async registerAccount(input: Parameters<MultiplayerStore['registerAccount']>[0]): Promise<AuthResult> {
    return withPgClient(this.pool, async (client) => {
      try {
        await client.query('BEGIN');
      const dup = await client.query<{ account_id: string }>(
        'SELECT account_id FROM player_accounts WHERE username_lower = $1',
        [input.usernameLower],
      );
      if (dup.rows[0]) {
        await client.query('ROLLBACK');
        return { ok: false, error: 'USERNAME_TAKEN' };
      }

      const accountId = generateUuid();
      const authToken = generateAuthToken();
      const accRes = await client.query<{
        account_id: string;
        username: string;
        created_at: Date;
        last_login_at: Date;
      }>(
        `INSERT INTO player_accounts (account_id, username, username_lower, password_hash)
         VALUES ($1, $2, $3, $4)
         RETURNING account_id, username, created_at, last_login_at`,
        [accountId, input.username, input.usernameLower, input.passwordHash],
      );

      const existingSess = await client.query<{
        money: number;
        economy_json: unknown;
        session_secret: string | null;
      }>(
        `SELECT money, economy_json, session_secret FROM player_sessions WHERE session_id = $1 FOR UPDATE`,
        [input.sessionId],
      );
      const baseEco = existingSess.rows[0]
        ? hydrateServerEconomy(existingSess.rows[0].economy_json, Number(existingSess.rows[0].money))
        : createInitialServerEconomy();
      const { economy: reconciledEco, sanitizedState } =
        input.stateJson !== undefined
          ? reconcileClientSync(baseEco, input.stateJson)
          : { economy: baseEco, sanitizedState: undefined };
      const sessionSecret = existingSess.rows[0]?.session_secret ?? generateAuthToken();

      const s = input.summary;
      const stateSerialized = sanitizedState !== undefined ? JSON.stringify(sanitizedState) : null;
      await client.query(
        `INSERT INTO player_sessions (
           session_id, account_id, source, player_name, is_registered, auth_token, session_secret,
           money, sim_day, sim_hour, current_node_id,
           total_caught_count, keepnet_count, personal_best_weight_kg, personal_best_species_id, save_version,
           state_json, state_updated_at, economy_json
         ) VALUES (
           $1, $2, 'account', $3, TRUE, $4, $5,
           $6, $7, $8, $9,
           $10, $11, $12, $13, $14,
           $15::jsonb, CASE WHEN $15 IS NOT NULL THEN NOW() ELSE NULL END, $16::jsonb
         )
         ON CONFLICT (session_id) DO UPDATE SET
           account_id = $2,
           source = 'account',
           player_name = $3,
           is_registered = TRUE,
           auth_token = $4,
           session_secret = COALESCE(player_sessions.session_secret, $5),
           money = $6,
           keepnet_count = $11,
           last_seen_at = NOW(),
           state_json = COALESCE($15::jsonb, player_sessions.state_json),
           state_updated_at = CASE WHEN $15 IS NOT NULL THEN NOW() ELSE player_sessions.state_updated_at END,
           economy_json = $16::jsonb`,
        [
          input.sessionId,
          accountId,
          input.username,
          authToken,
          sessionSecret,
          reconciledEco.money,
          s?.simDay ?? 1,
          s?.simHour ?? 5.5,
          s?.currentNodeId ?? 'spot_chiganak',
          s?.totalCaughtCount ?? 0,
          reconciledEco.keepnet.length,
          s?.personalBestWeightKg ?? 0,
          s?.personalBestSpeciesId ?? null,
          s?.saveVersion ?? 1,
          stateSerialized,
          JSON.stringify(reconciledEco),
        ],
      );

      await client.query(
        `INSERT INTO session_events (session_id, event_type, payload) VALUES ($1, 'register', $2::jsonb)`,
        [input.sessionId, JSON.stringify({ accountId, username: input.username })],
      );
      await client.query('COMMIT');
      const row = accRes.rows[0]!;
      return {
        ok: true,
        sessionId: input.sessionId,
        authToken,
        sessionSecret,
        account: {
          accountId: row.account_id,
          username: row.username,
          isAdmin: false,
          createdAt: toIso(row.created_at),
          lastLoginAt: toIso(row.last_login_at),
        },
        remoteState: sanitizedState ?? null,
        economy: cloneServerEconomy(reconciledEco),
      };
      } catch (err) {
        await safeRollback(client);
        throw err;
      }
    });
  }

  async loginAccount(input: { usernameLower: string; password: string }): Promise<AuthResult> {
    return withPgClient(this.pool, async (client) => {
      try {
        await client.query('BEGIN');
      const accRes = await client.query<{
        account_id: string;
        username: string;
        password_hash: string;
        is_admin: boolean;
        created_at: Date;
        last_login_at: Date;
      }>(
        `SELECT account_id, username, password_hash, is_admin, created_at, last_login_at
         FROM player_accounts WHERE username_lower = $1`,
        [input.usernameLower],
      );
      const acc = accRes.rows[0];
      if (!acc || !(await verifyPasswordAsync(input.password, acc.password_hash))) {
        await client.query('ROLLBACK');
        return { ok: false, error: 'INVALID_CREDENTIALS' };
      }

      const authToken = generateAuthToken();
      await client.query(`UPDATE player_accounts SET last_login_at = NOW() WHERE account_id = $1`, [acc.account_id]);
      const sessRes = await client.query<{
        session_id: string;
        state_json: unknown | null;
        money: number;
        economy_json: unknown;
        session_secret: string | null;
      }>(
        `SELECT session_id, state_json, money, economy_json, session_secret FROM player_sessions
         WHERE account_id = $1 ORDER BY last_seen_at DESC LIMIT 1`,
        [acc.account_id],
      );
      let sessionId = sessRes.rows[0]?.session_id;
      let eco = sessRes.rows[0]
        ? hydrateServerEconomy(sessRes.rows[0].economy_json, Number(sessRes.rows[0].money))
        : createInitialServerEconomy();
      const sessionSecret = sessRes.rows[0]?.session_secret ?? generateAuthToken();
      const remoteState = sessRes.rows[0]?.state_json
        ? stampEconomyOntoStateJson(sessRes.rows[0].state_json, eco)
        : null;

      if (sessionId) {
        await client.query(
          `UPDATE player_sessions
           SET auth_token = $2,
               session_secret = COALESCE(session_secret, $3),
               economy_json = COALESCE(economy_json, $4::jsonb),
               is_registered = TRUE,
               player_name = $5,
               last_seen_at = NOW(),
               visits_count = visits_count + 1
           WHERE session_id = $1`,
          [sessionId, authToken, sessionSecret, JSON.stringify(eco), acc.username],
        );
      } else {
        sessionId = generateUuid();
        eco = createInitialServerEconomy();
        await client.query(
          `INSERT INTO player_sessions (session_id, account_id, source, player_name, is_registered, auth_token, session_secret, money, economy_json)
           VALUES ($1, $2, 'account', $3, TRUE, $4, $5, $6, $7::jsonb)`,
          [sessionId, acc.account_id, acc.username, authToken, sessionSecret, eco.money, JSON.stringify(eco)],
        );
      }
      await client.query('COMMIT');
      this.invalidateSessionAuthTokens(sessionId);
      return {
        ok: true,
        sessionId,
        authToken,
        sessionSecret,
        account: {
          accountId: acc.account_id,
          username: acc.username,
          isAdmin: Boolean(acc.is_admin),
          createdAt: toIso(acc.created_at),
          lastLoginAt: new Date().toISOString(),
        },
        remoteState,
        economy: cloneServerEconomy(eco),
      };
      } catch (err) {
        await safeRollback(client);
        throw err;
      }
    });
  }

  async verifyAuthToken(token: string): Promise<{ sessionId: string; account: AccountProfile } | null> {
    if (!token) return null;
    const now = Date.now();
    const cached = this.authCache.get(token);
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }
    if (cached) this.authCache.delete(token);

    const res = await this.pool.query<{
      session_id: string;
      account_id: string;
      username: string;
      is_admin: boolean;
      created_at: Date;
      last_login_at: Date;
    }>(
      `SELECT s.session_id, a.account_id, a.username, a.is_admin, a.created_at, a.last_login_at
       FROM player_sessions s
       JOIN player_accounts a ON s.account_id ~* '${UUID_TEXT_RE}' AND a.account_id = s.account_id::uuid
       WHERE s.auth_token = $1 AND s.is_registered = TRUE
       LIMIT 1`,
      [token],
    );
    const r = res.rows[0];
    if (!r) return null;
    const result = {
      sessionId: r.session_id,
      account: {
        accountId: r.account_id,
        username: r.username,
        isAdmin: Boolean(r.is_admin),
        createdAt: toIso(r.created_at),
        lastLoginAt: toIso(r.last_login_at),
      },
    };
    if (this.authCache.size >= AUTH_TOKEN_CACHE_MAX) {
      const oldest = this.authCache.keys().next().value;
      if (oldest !== undefined) this.authCache.delete(oldest);
    }
    this.authCache.set(token, { value: result, expiresAtMs: now + AUTH_TOKEN_CACHE_TTL_MS });
    return result;
  }

  async logoutSession(token: string): Promise<void> {
    if (!token) return;
    this.invalidateAuthToken(token);
    await this.pool.query(`UPDATE player_sessions SET auth_token = NULL WHERE auth_token = $1`, [token]);
  }

  async ensureAdminAccount(input: {
    username: string;
    usernameLower: string;
    passwordHash: string;
  }): Promise<{ accountId: string; username: string; created: boolean }> {
    const existing = await this.pool.query<{ account_id: string; username: string; is_admin: boolean }>(
      'SELECT account_id, username, is_admin FROM player_accounts WHERE username_lower = $1',
      [input.usernameLower],
    );
    const row = existing.rows[0];
    if (row) {
      if (!row.is_admin) {
        await this.pool.query('UPDATE player_accounts SET is_admin = TRUE WHERE account_id = $1', [row.account_id]);
      }
      return { accountId: row.account_id, username: row.username, created: false };
    }
    const accountId = generateUuid();
    await this.pool.query(
      `INSERT INTO player_accounts (account_id, username, username_lower, password_hash, is_admin)
       VALUES ($1, $2, $3, $4, TRUE)`,
      [accountId, input.username, input.usernameLower, input.passwordHash],
    );
    return { accountId, username: input.username, created: true };
  }

  async addChatMessage(input: Parameters<MultiplayerStore['addChatMessage']>[0]): Promise<ChatMessageRecord> {
    const res = await this.pool.query<{
      id: string;
      session_id: string;
      account_id: string | null;
      player_name: string;
      channel: string;
      node_id: string;
      sim_hour: number;
      text: string;
      created_at: Date;
    }>(
      `INSERT INTO chat_messages (session_id, account_id, player_name, channel, node_id, sim_hour, text)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, session_id, account_id, player_name, channel, node_id, sim_hour, text, created_at`,
      [input.sessionId, input.accountId, input.playerName, input.channel, input.nodeId, input.simHour, input.text],
    );
    const r = res.rows[0]!;
    return {
      id: Number(r.id),
      sessionId: r.session_id,
      accountId: r.account_id,
      playerName: r.player_name,
      channel: r.channel,
      nodeId: r.node_id,
      simHour: Number(r.sim_hour),
      text: r.text,
      createdAt: toIso(r.created_at),
    };
  }

  async getRecentChat(limit = 50, nodeId?: string): Promise<ChatMessageRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, limit));
    const res = nodeId
      ? await this.pool.query<{
          id: string;
          session_id: string;
          account_id: string | null;
          player_name: string;
          channel: string;
          node_id: string;
          sim_hour: number;
          text: string;
          created_at: Date;
        }>(
          `SELECT id, session_id, account_id, player_name, channel, node_id, sim_hour, text, created_at
           FROM chat_messages WHERE node_id = $1 ORDER BY created_at DESC LIMIT $2`,
          [nodeId, safeLimit],
        )
      : await this.pool.query<{
          id: string;
          session_id: string;
          account_id: string | null;
          player_name: string;
          channel: string;
          node_id: string;
          sim_hour: number;
          text: string;
          created_at: Date;
        }>(
          `SELECT id, session_id, account_id, player_name, channel, node_id, sim_hour, text, created_at
           FROM chat_messages ORDER BY created_at DESC LIMIT $1`,
          [safeLimit],
        );
    return res.rows.reverse().map((r) => ({
      id: Number(r.id),
      sessionId: r.session_id,
      accountId: r.account_id,
      playerName: r.player_name,
      channel: r.channel,
      nodeId: r.node_id,
      simHour: Number(r.sim_hour),
      text: r.text,
      createdAt: toIso(r.created_at),
    }));
  }

  async addNetworkEvent(input: Parameters<MultiplayerStore['addNetworkEvent']>[0]): Promise<NetworkEventRecord> {
    const res = await this.pool.query<{
      id: string;
      session_id: string;
      player_name: string;
      event_kind: string;
      node_id: string;
      waterbody_id: string | null;
      species_id: string | null;
      weight_kg: number | null;
      message: string;
      created_at: Date;
    }>(
      `INSERT INTO network_events (session_id, player_name, event_kind, node_id, waterbody_id, species_id, weight_kg, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, session_id, player_name, event_kind, node_id, waterbody_id, species_id, weight_kg, message, created_at`,
      [
        input.sessionId,
        input.playerName,
        input.eventKind,
        input.nodeId,
        input.waterbodyId,
        input.speciesId,
        input.weightKg,
        input.message,
      ],
    );
    const r = res.rows[0]!;
    return {
      id: Number(r.id),
      sessionId: r.session_id,
      playerName: r.player_name,
      eventKind: r.event_kind as NetworkEventKind,
      nodeId: r.node_id,
      waterbodyId: r.waterbody_id,
      speciesId: r.species_id,
      weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
      message: r.message,
      createdAt: toIso(r.created_at),
    };
  }

  async getRecentEvents(limit = 60, nodeId?: string): Promise<NetworkEventRecord[]> {
    const safeLimit = Math.max(1, Math.min(200, limit));
    const res = nodeId
      ? await this.pool.query<{
          id: string;
          session_id: string;
          player_name: string;
          event_kind: string;
          node_id: string;
          waterbody_id: string | null;
          species_id: string | null;
          weight_kg: number | null;
          message: string;
          created_at: Date;
        }>(
          `SELECT id, session_id, player_name, event_kind, node_id, waterbody_id, species_id, weight_kg, message, created_at
           FROM network_events WHERE node_id = $1 ORDER BY created_at DESC LIMIT $2`,
          [nodeId, safeLimit],
        )
      : await this.pool.query<{
          id: string;
          session_id: string;
          player_name: string;
          event_kind: string;
          node_id: string;
          waterbody_id: string | null;
          species_id: string | null;
          weight_kg: number | null;
          message: string;
          created_at: Date;
        }>(
          `SELECT id, session_id, player_name, event_kind, node_id, waterbody_id, species_id, weight_kg, message, created_at
           FROM network_events ORDER BY created_at DESC LIMIT $1`,
          [safeLimit],
        );
    return res.rows.reverse().map((r) => ({
      id: Number(r.id),
      sessionId: r.session_id,
      playerName: r.player_name,
      eventKind: r.event_kind as NetworkEventKind,
      nodeId: r.node_id,
      waterbodyId: r.waterbody_id,
      speciesId: r.species_id,
      weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
      message: r.message,
      createdAt: toIso(r.created_at),
    }));
  }

  async ensureWaterbodyPools(): Promise<void> {
    const seeded = seedAllWaterbodyPools();
    for (const p of seeded) {
      const existing = await this.pool.query<{ cohorts_json: WaterbodyCohort[] | null }>(
        `SELECT cohorts_json FROM waterbody_pools WHERE waterbody_id = $1`,
        [p.waterbodyId],
      );
      if (!existing.rows[0]) {
        await this.pool.query(
          `INSERT INTO waterbody_pools (
             waterbody_id, name, sim_day, area_ha, carrying_capacity_kg_ha,
             spawning_quality, npc_fishing_pressure, initial_biomass_kg,
             cohorts_json, tracked_fish_json, total_caught_count, total_caught_kg, total_released_count, next_entity_seq
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, 0, 0, 0, $11)
           ON CONFLICT (waterbody_id) DO NOTHING`,
          [
            p.waterbodyId,
            p.name,
            p.simDay,
            p.areaHa,
            p.carryingCapacityKgHa,
            p.spawningQuality,
            p.npcFishingPressure,
            p.initialBiomassKg,
            JSON.stringify(p.cohorts),
            JSON.stringify(p.trackedFish),
            p.nextEntitySeq,
          ],
        );
      } else {
        const curCohorts = Array.isArray(existing.rows[0].cohorts_json) ? existing.rows[0].cohorts_json : [];
        if (!doesPoolMatchSeedSpecies(curCohorts, p.cohorts)) {
          await this.pool.query(
            `UPDATE waterbody_pools
             SET name = $2,
                 area_ha = $3,
                 carrying_capacity_kg_ha = $4,
                 spawning_quality = $5,
                 npc_fishing_pressure = $6,
                 initial_biomass_kg = $7,
                 cohorts_json = $8::jsonb,
                 tracked_fish_json = $9::jsonb,
                 next_entity_seq = $10,
                 updated_at = NOW()
             WHERE waterbody_id = $1`,
            [
              p.waterbodyId,
              p.name,
              p.areaHa,
              p.carryingCapacityKgHa,
              p.spawningQuality,
              p.npcFishingPressure,
              p.initialBiomassKg,
              JSON.stringify(p.cohorts),
              JSON.stringify(p.trackedFish),
              p.nextEntitySeq,
            ],
          );
        }
      }
    }
  }

  async getAllWaterbodyPools(): Promise<WaterbodyPoolRecord[]> {
    const activeIds = loadServerCatalogBundle().waterbodies.map((w) => w.id);
    const res = await this.pool.query<PoolDbRow>(
      `SELECT * FROM waterbody_pools WHERE waterbody_id = ANY($1::text[]) ORDER BY waterbody_id ASC`,
      [activeIds],
    );
    return res.rows.map(mapPoolRow);
  }

  async getWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null> {
    const res = await this.pool.query<PoolDbRow>(`SELECT * FROM waterbody_pools WHERE waterbody_id = $1`, [waterbodyId]);
    return res.rows[0] ? mapPoolRow(res.rows[0]) : null;
  }

  async recordPoolOutcome(input: PoolOutcomeInput) {
    return withPgClient(this.pool, async (client) => {
      try {
        await client.query('BEGIN');
      const res = await client.query<PoolDbRow>(
        `SELECT * FROM waterbody_pools WHERE waterbody_id = $1 FOR UPDATE`,
        [input.waterbodyId],
      );
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const record = mapPoolRow(res.rows[0]);
      const { biomassBeforeKg, biomassAfterKg } = applyCatchOutcomeToPool(record, input);
      await client.query(
        `UPDATE waterbody_pools
         SET cohorts_json = $2::jsonb,
             tracked_fish_json = $3::jsonb,
             total_caught_count = $4,
             total_caught_kg = $5,
             total_released_count = $6,
             updated_at = NOW()
         WHERE waterbody_id = $1`,
        [
          record.waterbodyId,
          JSON.stringify(record.cohorts),
          JSON.stringify(record.trackedFish),
          record.totalCaughtCount,
          record.totalCaughtKg,
          record.totalReleasedCount,
        ],
      );
      await client.query(
        `INSERT INTO waterbody_catch_log (
           waterbody_id, session_id, player_name, species_id, weight_kg,
           outcome, tracked_fish_id, biomass_before_kg, biomass_after_kg
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          record.waterbodyId,
          input.sessionId,
          input.playerName,
          input.speciesId,
          input.weightKg,
          input.outcome,
          input.trackedFishId ?? null,
          biomassBeforeKg,
          biomassAfterKg,
        ],
      );
      await client.query('COMMIT');
      // Update player_sessions stats OUTSIDE the waterbody_pools FOR UPDATE lock to avoid lock contention & deadlocks
      if (input.outcome === 'caught') {
        await client.query(
          `UPDATE player_sessions
           SET total_caught_count = total_caught_count + 1,
               personal_best_weight_kg = CASE WHEN $2 > personal_best_weight_kg THEN $2 ELSE personal_best_weight_kg END,
               personal_best_species_id = CASE WHEN $2 > personal_best_weight_kg THEN $3 ELSE personal_best_species_id END,
               last_seen_at = NOW()
           WHERE session_id = $1`,
          [input.sessionId, input.weightKg, input.speciesId],
        );
      }
      return { pool: record, biomassBeforeKg, biomassAfterKg };
      } catch (err) {
        await safeRollback(client);
        throw err;
      }
    });
  }

  async advanceAllPools(dtDays: number): Promise<WaterbodyPoolRecord[]> {
    const activeIds = loadServerCatalogBundle().waterbodies.map((w) => w.id);
    const updated: WaterbodyPoolRecord[] = [];
    for (const wbId of activeIds) {
      const rec = await withPgClient(this.pool, async (client) => {
        try {
          await client.query('BEGIN');
          const res = await client.query<PoolDbRow>(
            `SELECT * FROM waterbody_pools WHERE waterbody_id = $1 FOR UPDATE`,
            [wbId],
          );
          if (!res.rows[0]) {
            await client.query('ROLLBACK');
            return null;
          }
          const p = mapPoolRow(res.rows[0]);
          advancePoolDays(p, dtDays);
          await client.query(
            `UPDATE waterbody_pools
             SET sim_day = $2, cohorts_json = $3::jsonb, tracked_fish_json = $4::jsonb, updated_at = NOW()
             WHERE waterbody_id = $1`,
            [p.waterbodyId, p.simDay, JSON.stringify(p.cohorts), JSON.stringify(p.trackedFish)],
          );
          await client.query('COMMIT');
          return p;
        } catch (err) {
          await safeRollback(client);
          throw err;
        }
      });
      if (rec) updated.push(rec);
    }
    return updated;
  }

  async resetWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null> {
    const seeded = seedSingleWaterbodyPool(waterbodyId);
    if (!seeded) return null;
    await this.pool.query(
      `INSERT INTO waterbody_pools (
         waterbody_id, name, sim_day, area_ha, carrying_capacity_kg_ha,
         spawning_quality, npc_fishing_pressure, initial_biomass_kg,
         cohorts_json, tracked_fish_json, total_caught_count, total_caught_kg, total_released_count, next_entity_seq, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, 0, 0, 0, $11, NOW())
       ON CONFLICT (waterbody_id) DO UPDATE SET
         sim_day = $3, cohorts_json = $9::jsonb, tracked_fish_json = $10::jsonb,
         initial_biomass_kg = $8, total_caught_count = 0, total_caught_kg = 0,
         total_released_count = 0, next_entity_seq = $11, updated_at = NOW()`,
      [
        seeded.waterbodyId,
        seeded.name,
        seeded.simDay,
        seeded.areaHa,
        seeded.carryingCapacityKgHa,
        seeded.spawningQuality,
        seeded.npcFishingPressure,
        seeded.initialBiomassKg,
        JSON.stringify(seeded.cohorts),
        JSON.stringify(seeded.trackedFish),
        seeded.nextEntitySeq,
      ],
    );
    return seeded;
  }

  async getAdminEcosystemReport(): Promise<WaterbodyAdminReport> {
    const [pools, logRes] = await Promise.all([
      this.getAllWaterbodyPools(),
      this.pool.query<{
        id: string;
        waterbody_id: string;
        session_id: string;
        player_name: string;
        species_id: string;
        weight_kg: number;
        outcome: string;
        tracked_fish_id: string | null;
        biomass_before_kg: number;
        biomass_after_kg: number;
        created_at: Date;
      }>(`SELECT * FROM waterbody_catch_log ORDER BY created_at DESC LIMIT 40`),
    ]);
    const recentCatchLog: WaterbodyCatchLogEntry[] = logRes.rows.map((r) => ({
      id: Number(r.id),
      waterbodyId: r.waterbody_id,
      sessionId: r.session_id,
      playerName: r.player_name,
      speciesId: r.species_id,
      weightKg: Number(r.weight_kg),
      outcome: r.outcome,
      trackedFishId: r.tracked_fish_id,
      biomassBeforeKg: Number(r.biomass_before_kg),
      biomassAfterKg: Number(r.biomass_after_kg),
      createdAt: toIso(r.created_at),
    }));
    return {
      generatedAt: new Date().toISOString(),
      pools: pools.map((p) => computePoolTotals(p)),
      recentCatchLog,
    };
  }

  async getLeaderboard(): Promise<LeaderboardResponse> {
    const bundle = loadServerCatalogBundle();
    const spName = (id: string | null): string => (id ? bundle.speciesMap[id]?.name ?? id : '');
    const [topRes, recRes, angRes] = await Promise.all([
      this.pool.query<{
        id: string;
        waterbody_id: string;
        session_id: string;
        player_name: string;
        species_id: string;
        weight_kg: number;
        created_at: Date;
      }>(`
        SELECT id, waterbody_id, session_id, player_name, species_id, weight_kg, created_at
        FROM waterbody_catch_log
        WHERE outcome = 'caught'
        ORDER BY weight_kg DESC, created_at ASC
        LIMIT 25
      `),
      this.pool.query<{
        species_id: string;
        player_name: string;
        waterbody_id: string;
        weight_kg: number;
        created_at: Date;
      }>(`
        SELECT DISTINCT ON (species_id) species_id, player_name, waterbody_id, weight_kg, created_at
        FROM waterbody_catch_log
        WHERE outcome = 'caught'
        ORDER BY species_id, weight_kg DESC, created_at ASC
      `),
      this.pool.query<{
        session_id: string;
        player_name: string;
        is_registered: boolean;
        total_caught_count: number;
        personal_best_weight_kg: number;
        personal_best_species_id: string | null;
        money: number;
      }>(`
        SELECT session_id, player_name, is_registered, total_caught_count,
               personal_best_weight_kg, personal_best_species_id, money
        FROM player_sessions
        WHERE total_caught_count > 0 OR personal_best_weight_kg > 0 OR is_registered = TRUE
        ORDER BY total_caught_count DESC, personal_best_weight_kg DESC
        LIMIT 25
      `),
    ]);

    const topCatches: LeaderboardCatchRow[] = topRes.rows.map((r) => ({
      id: Number(r.id),
      waterbodyId: r.waterbody_id,
      sessionId: r.session_id,
      playerName: r.player_name,
      speciesId: r.species_id,
      speciesName: spName(r.species_id),
      weightKg: Number(r.weight_kg),
      createdAt: toIso(r.created_at),
    }));
    const speciesRecords: SpeciesRecordRow[] = recRes.rows
      .map((r) => ({
        speciesId: r.species_id,
        speciesName: spName(r.species_id),
        playerName: r.player_name,
        waterbodyId: r.waterbody_id,
        weightKg: Number(r.weight_kg),
        createdAt: toIso(r.created_at),
      }))
      .sort((a, b) => b.weightKg - a.weightKg);
    const topAnglers: TopAnglerRow[] = angRes.rows.map((r) => ({
      sessionId: r.session_id,
      playerName: r.player_name,
      isRegistered: Boolean(r.is_registered),
      totalCaughtCount: Number(r.total_caught_count) || 0,
      personalBestWeightKg: Number(r.personal_best_weight_kg) || 0,
      personalBestSpeciesId: r.personal_best_species_id,
      personalBestSpeciesName: r.personal_best_species_id ? spName(r.personal_best_species_id) : null,
      money: Number(r.money) || 0,
    }));

    return {
      generatedAt: new Date().toISOString(),
      topCatches,
      speciesRecords,
      topAnglers,
    };
  }

  async grantSessionMoney(sessionId: string, amount: number): Promise<{ sessionId: string; money: number } | null> {
    const safeAmount = Math.max(0, Math.min(10_000_000, Math.round(amount)));
    const res = await this.pool.query<{ session_id: string; money: number }>(
      `UPDATE player_sessions SET money = money + $2, last_seen_at = NOW() WHERE session_id = $1 RETURNING session_id, money`,
      [sessionId, safeAmount],
    );
    const row = res.rows[0];
    return row ? { sessionId: row.session_id, money: Number(row.money) } : null;
  }

  async deleteChatMessage(id: number): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM chat_messages WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async getActiveChatMute(sessionId: string): Promise<ChatMuteRecord | null> {
    const res = await this.pool.query<{
      session_id: string;
      player_name: string;
      muted_until: Date;
      reason: string;
      created_at: Date;
    }>(
      `SELECT session_id, player_name, muted_until, reason, created_at
       FROM chat_mutes
       WHERE session_id = $1 AND muted_until > NOW()`,
      [sessionId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      sessionId: r.session_id,
      playerName: r.player_name,
      mutedUntil: toIso(r.muted_until),
      reason: r.reason,
      createdAt: toIso(r.created_at),
    };
  }

  async listActiveChatMutes(): Promise<ChatMuteRecord[]> {
    const res = await this.pool.query<{
      session_id: string;
      player_name: string;
      muted_until: Date;
      reason: string;
      created_at: Date;
    }>(
      `SELECT session_id, player_name, muted_until, reason, created_at
       FROM chat_mutes
       WHERE muted_until > NOW()
       ORDER BY muted_until DESC
       LIMIT 100`,
    );
    return res.rows.map((r) => ({
      sessionId: r.session_id,
      playerName: r.player_name,
      mutedUntil: toIso(r.muted_until),
      reason: r.reason,
      createdAt: toIso(r.created_at),
    }));
  }

  async muteChatSession(input: {
    sessionId: string;
    playerName?: string;
    minutes: number;
    reason?: string;
  }): Promise<ChatMuteRecord> {
    const mins = Math.max(1, Math.min(43_200, Math.round(input.minutes)));
    const mutedUntil = new Date(Date.now() + mins * 60_000);
    const playerName = (input.playerName ?? '').trim().slice(0, 32);
    const reason = (input.reason ?? '').trim().slice(0, 160);
    const res = await this.pool.query<{
      session_id: string;
      player_name: string;
      muted_until: Date;
      reason: string;
      created_at: Date;
    }>(
      `INSERT INTO chat_mutes (session_id, player_name, muted_until, reason)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (session_id) DO UPDATE SET
         player_name = CASE WHEN EXCLUDED.player_name <> '' THEN EXCLUDED.player_name ELSE chat_mutes.player_name END,
         muted_until = EXCLUDED.muted_until,
         reason = EXCLUDED.reason,
         created_at = NOW()
       RETURNING session_id, player_name, muted_until, reason, created_at`,
      [input.sessionId, playerName, mutedUntil, reason],
    );
    const r = res.rows[0]!;
    return {
      sessionId: r.session_id,
      playerName: r.player_name,
      mutedUntil: toIso(r.muted_until),
      reason: r.reason,
      createdAt: toIso(r.created_at),
    };
  }

  async unmuteChatSession(sessionId: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM chat_mutes WHERE session_id = $1', [sessionId]);
    return (res.rowCount ?? 0) > 0;
  }

  async deleteSessionCascade(sessionId: string, deleteAccount: boolean): Promise<SessionDeleteResult> {
    return withPgClient(this.pool, async (client) => {
      try {
        await client.query('BEGIN');
        const sessRes = await client.query<{ account_id: string | null }>(
          'SELECT account_id FROM player_sessions WHERE session_id = $1 FOR UPDATE',
          [sessionId],
        );
        const accountId = sessRes.rows[0]?.account_id ?? null;
        await client.query('DELETE FROM chat_mutes WHERE session_id = $1', [sessionId]);
        await client.query('DELETE FROM chat_messages WHERE session_id = $1', [sessionId]);
        await client.query('DELETE FROM network_events WHERE session_id = $1', [sessionId]);
        const delSess = await client.query('DELETE FROM player_sessions WHERE session_id = $1', [sessionId]);
        let deletedAccountId: string | null = null;
        if (deleteAccount && accountId) {
          const delAcc = await client.query('DELETE FROM player_accounts WHERE account_id = $1::uuid', [accountId]);
          if ((delAcc.rowCount ?? 0) > 0) deletedAccountId = accountId;
        }
        await client.query('COMMIT');
        this.invalidateSessionAuthTokens(sessionId);
        return {
          deletedSession: (delSess.rowCount ?? 0) > 0,
          deletedAccountId,
        };
      } catch (err) {
        await safeRollback(client);
        throw err;
      }
    });
  }
}
