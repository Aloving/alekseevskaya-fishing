/**
 * Public mount options and handle types for the embeddable Alekseevskaya Fishing shell.
 */
import type { ExternalWeatherSync } from './gameController';
import type { GameUiFacade } from './gameUiFacade';
import type { GameState, StorageAdapter } from '../core/types';
import type { EconomyPort } from '../session/economyPort';

export type ScreenMode = 'menu' | 'base' | 'fishing';

export interface MountFishingOptions {
  readonly initialNodeId?: string;
  readonly startScreen?: ScreenMode;
  readonly storage?: StorageAdapter;
  readonly apiBaseUrl?: string;
  readonly externalWeather?: ExternalWeatherSync;
  readonly onExit?: () => void;
  /**
   * When true, disables all network activity (session bootstrap/sync/beacon,
   * multiplayer SSE/heartbeats, updates fetch, and account ops) and avoids
   * writing session metadata to browser localStorage.
   */
  readonly offline?: boolean;
  /**
   * Optional economy implementation override (defaults to SessionManager.economy).
   * Used by the dev-only Lab to inject LocalEconomyService.
   */
  readonly economy?: EconomyPort;
}

export interface FishingHandle {
  readonly destroy: () => void;
  readonly getState: () => GameState;
  readonly openMap: () => void;
  readonly ui: GameUiFacade;
}
