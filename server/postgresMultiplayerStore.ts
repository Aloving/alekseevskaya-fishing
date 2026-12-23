/**
 * PostgreSQL implementation of MultiplayerStore: painless accounts, chat history,
 * network activity log, and authoritative shared waterbody fish pools.
 */
import type { Pool } from 'pg';
import { generateAuthToken, generateUuid, verifyPassword } from './authCrypto';
import type {
  AccountProfile,
  AuthResult,
  ChatMessageRecord,
  MultiplayerStore,
  NetworkEventKind,
  NetworkEventRecord,
  PoolOutcomeInput,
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

export class PostgresMultiplayerStore implements MultiplayerStore {
  constructor(private readonly pool: Pool) {}

  async registerAccount(input: Parameters<MultiplayerStore['registerAccount']>[0]): Promise<AuthResult> {
    const client = await this.pool.connect();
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

      const s = input.summary;
      const stateSerialized = input.stateJson !== undefined ? JSON.stringify(input.stateJson) : null;
      await client.query(
        `INSERT INTO player_sessions (
           session_id, account_id, source, player_name, is_registered, auth_token,
           money, sim_day, sim_hour, current_node_id,
           total_caught_count, keepnet_count, personal_best_weight_kg, personal_best_species_id, save_version,
           state_json, state_updated_at
         ) VALUES (
           $1, $2, 'account', $3, TRUE, $4,
           $5, $6, $7, $8,
           $9, $10, $11, $12, $13,
           $14::jsonb, CASE WHEN $14 IS NOT NULL THEN NOW() ELSE NULL END
         )
         ON CONFLICT (session_id) DO UPDATE SET
           account_id = $2,
           source = 'account',
           player_name = $3,
           is_registered = TRUE,
           auth_token = $4,
           last_seen_at = NOW(),
           state_json = COALESCE($14::jsonb, player_sessions.state_json),
           state_updated_at = CASE WHEN $14 IS NOT NULL THEN NOW() ELSE player_sessions.state_updated_at END`,
        [
          input.sessionId,
          accountId,
          input.username,
          authToken,
          s?.money ?? 350,
          s?.simDay ?? 1,
          s?.simHour ?? 5.5,
          s?.currentNodeId ?? 'spot_buzuluk_bridge',
          s?.totalCaughtCount ?? 0,
          s?.keepnetCount ?? 0,
          s?.personalBestWeightKg ?? 0,
          s?.personalBestSpeciesId ?? null,
          s?.saveVersion ?? 1,
          stateSerialized,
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
        account: {
          accountId: row.account_id,
          username: row.username,
          createdAt: toIso(row.created_at),
          lastLoginAt: toIso(row.last_login_at),
        },
        remoteState: input.stateJson ?? null,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async loginAccount(input: { usernameLower: string; password: string }): Promise<AuthResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const accRes = await client.query<{
        account_id: string;
        username: string;
        password_hash: string;
        created_at: Date;
        last_login_at: Date;
      }>(
        `SELECT account_id, username, password_hash, created_at, last_login_at
         FROM player_accounts WHERE username_lower = $1`,
        [input.usernameLower],
      );
      const acc = accRes.rows[0];
      if (!acc || !verifyPassword(input.password, acc.password_hash)) {
        await client.query('ROLLBACK');
        return { ok: false, error: 'INVALID_CREDENTIALS' };
      }

      const authToken = generateAuthToken();
      await client.query(`UPDATE player_accounts SET last_login_at = NOW() WHERE account_id = $1`, [acc.account_id]);
      const sessRes = await client.query<{ session_id: string; state_json: unknown | null }>(
        `SELECT session_id, state_json FROM player_sessions
         WHERE account_id = $1 ORDER BY last_seen_at DESC LIMIT 1`,
        [acc.account_id],
      );
      let sessionId = sessRes.rows[0]?.session_id;
      const remoteState = sessRes.rows[0]?.state_json ?? null;

      if (sessionId) {
        await client.query(
          `UPDATE player_sessions
           SET auth_token = $2, is_registered = TRUE, player_name = $3, last_seen_at = NOW(), visits_count = visits_count + 1
           WHERE session_id = $1`,
          [sessionId, authToken, acc.username],
        );
      } else {
        sessionId = generateUuid();
        await client.query(
          `INSERT INTO player_sessions (session_id, account_id, source, player_name, is_registered, auth_token)
           VALUES ($1, $2, 'account', $3, TRUE, $4)`,
          [sessionId, acc.account_id, acc.username, authToken],
        );
      }
      await client.query('COMMIT');
      return {
        ok: true,
        sessionId,
        authToken,
        account: {
          accountId: acc.account_id,
          username: acc.username,
          createdAt: toIso(acc.created_at),
          lastLoginAt: new Date().toISOString(),
        },
        remoteState,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async verifyAuthToken(token: string): Promise<{ sessionId: string; account: AccountProfile } | null> {
    if (!token) return null;
    const res = await this.pool.query<{
      session_id: string;
      account_id: string;
      username: string;
      created_at: Date;
      last_login_at: Date;
    }>(
      `SELECT s.session_id, a.account_id, a.username, a.created_at, a.last_login_at
       FROM player_sessions s
       JOIN player_accounts a ON a.account_id::text = s.account_id
       WHERE s.auth_token = $1 AND s.is_registered = TRUE
       LIMIT 1`,
      [token],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      sessionId: r.session_id,
      account: {
        accountId: r.account_id,
        username: r.username,
        createdAt: toIso(r.created_at),
        lastLoginAt: toIso(r.last_login_at),
      },
    };
  }

  async logoutSession(token: string): Promise<void> {
    if (!token) return;
    await this.pool.query(`UPDATE player_sessions SET auth_token = NULL WHERE auth_token = $1`, [token]);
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

  async getRecentChat(limit = 50): Promise<ChatMessageRecord[]> {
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
      `SELECT id, session_id, account_id, player_name, channel, node_id, sim_hour, text, created_at
       FROM chat_messages ORDER BY created_at DESC LIMIT $1`,
      [Math.max(1, Math.min(200, limit))],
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

  async getRecentEvents(limit = 60): Promise<NetworkEventRecord[]> {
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
      `SELECT id, session_id, player_name, event_kind, node_id, waterbody_id, species_id, weight_kg, message, created_at
       FROM network_events ORDER BY created_at DESC LIMIT $1`,
      [Math.max(1, Math.min(200, limit))],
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
    }
  }

  async getAllWaterbodyPools(): Promise<WaterbodyPoolRecord[]> {
    const res = await this.pool.query<PoolDbRow>(`SELECT * FROM waterbody_pools ORDER BY waterbody_id ASC`);
    return res.rows.map(mapPoolRow);
  }

  async getWaterbodyPool(waterbodyId: string): Promise<WaterbodyPoolRecord | null> {
    const res = await this.pool.query<PoolDbRow>(`SELECT * FROM waterbody_pools WHERE waterbody_id = $1`, [waterbodyId]);
    return res.rows[0] ? mapPoolRow(res.rows[0]) : null;
  }

  async recordPoolOutcome(input: PoolOutcomeInput) {
    const client = await this.pool.connect();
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
      return { pool: record, biomassBeforeKg, biomassAfterKg };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async advanceAllPools(dtDays: number): Promise<WaterbodyPoolRecord[]> {
    const pools = await this.getAllWaterbodyPools();
    for (const p of pools) {
      advancePoolDays(p, dtDays);
      await this.pool.query(
        `UPDATE waterbody_pools
         SET sim_day = $2, cohorts_json = $3::jsonb, tracked_fish_json = $4::jsonb, updated_at = NOW()
         WHERE waterbody_id = $1`,
        [p.waterbodyId, p.simDay, JSON.stringify(p.cohorts), JSON.stringify(p.trackedFish)],
      );
    }
    return pools;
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
}
