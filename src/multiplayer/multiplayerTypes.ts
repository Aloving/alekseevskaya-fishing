/**
 * Client-side multiplayer types mirroring server presence, chat, network events, and shared pools.
 */
import type { CohortState, TrackedFish } from '../core/types';

export type TimeSlot = 'morning' | 'day' | 'evening' | 'night';

export type ScreenMode = 'menu' | 'base' | 'fishing';

export interface OnlinePlayerPresence {
  readonly sessionId: string;
  readonly playerName: string;
  readonly isRegistered: boolean;
  readonly currentNodeId: string;
  readonly screen: ScreenMode;
  readonly simDay: number;
  readonly simHour: number;
  readonly timeSlot: TimeSlot;
  readonly rodPhase: string;
  readonly totalCaughtCount: number;
  readonly personalBestWeightKg: number;
  readonly lastHeartbeatAt: string;
}

export interface ChatMessageRecord {
  readonly id: number;
  readonly sessionId: string;
  readonly accountId: string | null;
  readonly playerName: string;
  readonly channel: string;
  readonly nodeId: string;
  readonly simHour: number;
  readonly text: string;
  readonly createdAt: string;
}

export type NetworkEventKind =
  | 'catch'
  | 'trophy'
  | 'line_break'
  | 'rod_break'
  | 'bite_off'
  | 'release'
  | 'join';

export interface NetworkEventRecord {
  readonly id: number;
  readonly sessionId: string;
  readonly playerName: string;
  readonly eventKind: NetworkEventKind;
  readonly nodeId: string;
  readonly waterbodyId: string | null;
  readonly speciesId: string | null;
  readonly weightKg: number | null;
  readonly message: string;
  readonly createdAt: string;
}

export interface SharedWaterbodyPool {
  readonly waterbodyId: string;
  readonly name?: string;
  readonly simDay: number;
  readonly cohorts: CohortState[];
  readonly trackedFish: TrackedFish[];
  readonly totalCaughtCount: number;
  readonly totalCaughtKg: number;
  readonly totalReleasedCount: number;
  readonly updatedAt: string;
}

export interface MultiplayerSnapshot {
  readonly connected: boolean;
  readonly onlinePlayers: readonly OnlinePlayerPresence[];
  readonly chatMessages: readonly ChatMessageRecord[];
  readonly networkEvents: readonly NetworkEventRecord[];
  readonly pools: readonly SharedWaterbodyPool[];
}

export function getTimeSlotRu(simHour: number): TimeSlot {
  const h = ((simHour % 24) + 24) % 24;
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

export function getTimeSlotLabel(slot: TimeSlot): string {
  if (slot === 'morning') return 'утро';
  if (slot === 'day') return 'день';
  if (slot === 'evening') return 'вечер';
  return 'ночь';
}

export function isPlayerNearby(
  meSessionId: string,
  meNodeId: string,
  meSimHour: number,
  other: OnlinePlayerPresence,
): boolean {
  if (other.sessionId === meSessionId) return false;
  if (other.currentNodeId !== meNodeId) return false;
  const ha = ((meSimHour % 24) + 24) % 24;
  const hb = ((other.simHour % 24) + 24) % 24;
  const diff = Math.min(Math.abs(ha - hb), 24 - Math.abs(ha - hb));
  return other.timeSlot === getTimeSlotRu(meSimHour) || diff <= 3;
}
