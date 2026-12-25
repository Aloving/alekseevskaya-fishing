/**
 * Wires MultiplayerClient, RightNetworkPanel, shared waterbody fish pools,
 * and network event reporting into the game shell while keeping embed.ts compact.
 */
import type { GameController } from '../app/gameController';
import { applySharedWaterbodyPool } from '../core/ecosystemSync';
import type { GameEvent, KeepnetFish } from '../core/types';
import { MultiplayerClient } from '../multiplayer/multiplayerClient';
import type { MultiplayerSnapshot, ScreenMode } from '../multiplayer/multiplayerTypes';
import type { SessionManager } from '../session/sessionManager';
import { RightNetworkPanel } from '../ui/multiplayer/rightNetworkPanel';

export interface MultiplayerWiringHandle {
  readonly client: MultiplayerClient;
  readonly panel: RightNetworkPanel;
  readonly reportGameEvents: (events: readonly GameEvent[], waterbodyId: string | null) => void;
  readonly reportRelease: (fish: KeepnetFish) => void;
  readonly pushPresence: (screen: ScreenMode, force?: boolean) => void;
  readonly start: () => void;
  readonly destroy: () => void;
}

export function createMultiplayerWiring(params: {
  readonly apiBaseUrl?: string;
  readonly ctrl: GameController;
  readonly session: SessionManager;
  readonly getScreen: () => ScreenMode;
  readonly onPromptRegister: (reason: string) => void;
  readonly onPresenceChange: (snap: MultiplayerSnapshot) => void;
  readonly offline?: boolean;
}): MultiplayerWiringHandle {
  const { apiBaseUrl, ctrl, session, getScreen, onPromptRegister, onPresenceChange, offline } = params;

  const client = new MultiplayerClient({
    apiBaseUrl,
    getAuthToken: () => session.getAuthToken(),
    onPoolUpdate: (pool) => {
      const eco = ctrl.state.ecosystems[pool.waterbodyId];
      if (eco) applySharedWaterbodyPool(eco, pool);
    },
  });

  const panel = new RightNetworkPanel(ctrl.catalogs, {
    onSendChat: (text) => {
      const snap = session.getSnapshot(ctrl.state);
      return client.sendChat(text, {
        sessionId: snap.sessionId,
        playerName: ctrl.state.player.name || snap.playerName,
        nodeId: ctrl.state.player.currentNodeId,
        simHour: ctrl.state.player.simHour,
        channel: 'location',
      });
    },
    onPromptRegister,
    isRegistered: () => session.getSnapshot(ctrl.state).isRegistered,
    getSelfContext: () => ({
      sessionId: session.meta.sessionId,
      nodeId: ctrl.state.player.currentNodeId,
      simHour: ctrl.state.player.simHour,
    }),
    getNearbyPlayers: () =>
      client.getNearbyPlayers(
        session.meta.sessionId,
        ctrl.state.player.currentNodeId,
        ctrl.state.player.simHour,
      ),
  });

  const buildPresence = (screen: ScreenMode) => {
    const snap = session.getSnapshot(ctrl.state);
    const activePhase = ctrl.state.rodStates[ctrl.state.activeSlotIndex]?.phase ?? 'idle';
    return {
      sessionId: snap.sessionId,
      playerName: ctrl.state.player.name || snap.playerName,
      isRegistered: snap.isRegistered,
      currentNodeId: ctrl.state.player.currentNodeId,
      screen,
      simDay: ctrl.state.player.simDay,
      simHour: ctrl.state.player.simHour,
      rodPhase: activePhase,
      totalCaughtCount: ctrl.state.player.totalCaughtCount,
      personalBestWeightKg: ctrl.state.player.personalBestWeightKg,
    };
  };

  let unsubscribe: (() => void) | null = null;
  if (offline) {
    panel.element.hidden = true;
    panel.mobileToggleBtn.hidden = true;
  }

  return {
    client,
    panel,
    start: () => {
      if (offline || unsubscribe) return;
      unsubscribe = client.subscribe((snap) => {
        panel.update(snap);
        onPresenceChange(snap);
      });
      client.start(buildPresence(getScreen()));
    },
    pushPresence: (screen, force = false) => {
      if (offline) return;
      client.updatePresence(buildPresence(screen), force);
      panel.refreshNearby();
    },
    reportGameEvents: (events, waterbodyId) => {
      if (offline) return;
      const snap = session.getSnapshot(ctrl.state);
      const name = ctrl.state.player.name || snap.playerName;
      for (const ev of events) {
        if (ev.kind === 'caught' || ev.kind === 'trophy') {
          const spName = ev.fish
            ? ctrl.catalogs.speciesMap[ev.fish.speciesId]?.name ?? ev.fish.speciesId
            : 'рыбу';
          const weightStr = ev.fish ? `${ev.fish.weightKg.toFixed(2)} кг` : '';
          void client.reportEvent({
            sessionId: snap.sessionId,
            playerName: name,
            eventKind: ev.kind === 'trophy' ? 'trophy' : 'catch',
            nodeId: ctrl.state.player.currentNodeId,
            waterbodyId: ev.fish?.caughtWaterbodyId ?? waterbodyId,
            speciesId: ev.fish?.speciesId ?? null,
            weightKg: ev.fish?.weightKg ?? null,
            trackedFishId: ev.fish?.trackedFishId ?? null,
            nickname: ev.fish?.nickname ?? null,
            message: ev.kind === 'trophy' ? `ТРОФЕЙ! ${spName} ${weightStr}` : `поймал ${spName} ${weightStr}`,
          });
        } else if (ev.kind === 'line_break' || ev.kind === 'rod_break' || ev.kind === 'bite_off') {
          const label =
            ev.kind === 'rod_break'
              ? 'сломал удилище!'
              : ev.kind === 'bite_off'
                ? 'щука срезала леску!'
                : 'обрыв лески/поводка';
          void client.reportEvent({
            sessionId: snap.sessionId,
            playerName: name,
            eventKind: ev.kind,
            nodeId: ctrl.state.player.currentNodeId,
            waterbodyId,
            speciesId: null,
            weightKg: null,
            message: label,
          });
        }
      }
    },
    reportRelease: (fish) => {
      if (offline) return;
      const snap = session.getSnapshot(ctrl.state);
      const spName = ctrl.catalogs.speciesMap[fish.speciesId]?.name ?? fish.speciesId;
      void client.reportEvent({
        sessionId: snap.sessionId,
        playerName: ctrl.state.player.name || snap.playerName,
        eventKind: 'release',
        nodeId: ctrl.state.player.currentNodeId,
        waterbodyId: fish.caughtWaterbodyId,
        speciesId: fish.speciesId,
        weightKg: fish.weightKg,
        trackedFishId: fish.trackedFishId ?? null,
        message: `выпустил ${spName} ${fish.weightKg.toFixed(2)} кг`,
      });
    },
    destroy: () => {
      unsubscribe?.();
      unsubscribe = null;
      client.destroy();
    },
  };
}
