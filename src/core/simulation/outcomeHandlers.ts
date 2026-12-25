/**
 * Resolves terminal fight outcomes (caught, bite_off, line_break, rod_break, escaped)
 * cleanly separated from the tick loop (Single Responsibility Principle).
 */
import { getNightBlend } from '../ecology';
import { recordFishOutcome } from '../ecosystem';
import { findHookOrToolDef, getInventoryItem } from '../inventory';
import type { RngFn } from '../rng';
import type {
  GameCatalogs,
  GameEvent,
  GameState,
  HookedFish,
  KeepnetFish,
  RigEffectiveStrengths,
  SpeciesDef,
  WaterbodyEcosystem,
} from '../types';
import { pushEventFeed } from './casting';
import type { FightStepResult } from './fightPhysics';
import { buildSunkenJunkCatch, getJunkDisplayName } from './junkLogic';

export function resolveFightOutcome(params: {
  state: GameState;
  slotIndex: 0 | 1 | 2;
  outcome: Exclude<FightStepResult['outcome'], 'ongoing' | 'snagged'>;
  hooked: HookedFish;
  species: SpeciesDef | null;
  strengths: RigEffectiveStrengths;
  eco: WaterbodyEcosystem;
  waterbodyId: string;
  catalogs: GameCatalogs;
  rng: RngFn;
}): GameEvent[] {
  const { state, slotIndex, outcome, hooked, species, strengths, eco, waterbodyId, catalogs, rng } = params;
  const slot = state.rigSlots[slotIndex];
  const rs = state.rodStates[slotIndex];
  const events: GameEvent[] = [];

  if (hooked.isJunk) {
    if (outcome === 'caught') {
      const junk = buildSunkenJunkCatch(hooked, waterbodyId, state.player.simDay, rng);
      state.player.junkCleanedCount = (state.player.junkCleanedCount ?? 0) + 1;
      const msg = `Выловлен донный мусор: ${junk.name} (${junk.weightKg.toFixed(2)} кг)! ${junk.flavorText}`;
      events.push({ kind: 'junk_caught', message: msg, slotIndex, junk });
      pushEventFeed(state, msg);
      return events;
    }
    if (outcome === 'line_break' || outcome === 'rod_break') {
      if (outcome === 'rod_break') {
        const ri = getInventoryItem(state, slot.rodInstanceId);
        if (ri) { ri.durability = 0; state.inventory = state.inventory.filter((i) => i.instanceId !== ri.instanceId); }
        slot.rodInstanceId = null;
        const msg = `[Слот ${slotIndex + 1}] ХРУСТ! Удилище не выдержало веса «${getJunkDisplayName(hooked.junkKind ?? 'old_tire')}»!`;
        events.push({ kind: 'rod_break', message: msg, slotIndex });
        pushEventFeed(state, msg);
        return events;
      }
      if (strengths.weakestLink === 'leader' && slot.leaderInstanceId) {
        state.inventory = state.inventory.filter((i) => i.instanceId !== slot.leaderInstanceId);
        slot.leaderInstanceId = null;
      } else if (slot.hookInstanceId) {
        const hi = getInventoryItem(state, slot.hookInstanceId);
        if (hi) { hi.quantity -= 1; if (hi.quantity <= 0) { state.inventory = state.inventory.filter((i) => i.instanceId !== hi.instanceId); slot.hookInstanceId = null; } }
      }
      const msg = `[Слот ${slotIndex + 1}] Обрыв на донном мусоре (${getJunkDisplayName(hooked.junkKind ?? 'old_tire')})! Удилище цело.`;
      events.push({ kind: 'line_break', message: msg, slotIndex });
      pushEventFeed(state, msg);
      return events;
    }
    return events;
  }

  if (!species) return events;

  if (outcome === 'caught') {
    const fish: KeepnetFish = {
      id: state.player.nextFishSeq++,
      speciesId: species.id,
      weightKg: hooked.weightKg,
      lengthCm: hooked.lengthCm,
      caughtDay: state.player.simDay,
      caughtWaterbodyId: waterbodyId,
      isTrophy: hooked.isTrophy,
      usedAsLiveBait: false,
      smoked: false,
      trackedFishId: hooked.trackedFishId ?? undefined,
      nickname: hooked.nickname || undefined,
    };
    state.keepnet.push(fish);
    state.player.totalCaughtCount += 1;
    if (fish.weightKg > state.player.personalBestWeightKg) {
      state.player.personalBestWeightKg = fish.weightKg;
      state.player.personalBestSpeciesId = species.id;
    }

    recordFishOutcome({
      eco,
      species,
      outcome: 'caught',
      baitCategory: hooked.baitCategory,
      weightKg: hooked.weightKg,
      x: rs.castX,
      y: rs.castY,
      trackedFishId: hooked.trackedFishId,
      nickname: hooked.nickname,
      lostGearName: null,
      rng,
    });

    state.encounterLog.unshift({
      id: state.encounterLog.length + 1,
      waterbodyId,
      fishId: hooked.trackedFishId,
      speciesId: species.id,
      simDay: state.player.simDay,
      weightKg: hooked.weightKg,
      outcome: 'caught',
      baitId: hooked.baitItemId,
      spotX: rs.castX,
      spotY: rs.castY,
      notes: fish.isTrophy ? 'Трофей!' : '',
    });

    const msg = `${fish.isTrophy ? 'ТРОФЕЙ! ' : ''}Поймана: ${species.name} — ${fish.weightKg.toFixed(2)} кг (${fish.lengthCm.toFixed(1)} см)${fish.nickname ? ` · «${fish.nickname}»` : ''}`;
    events.push({ kind: fish.isTrophy ? 'trophy' : 'caught', message: msg, slotIndex, fish });
    pushEventFeed(state, msg);

    if (hooked.embeddedGearFound.length > 0) {
      const gMsg = `В пасти рыбы найдены ваши старые снасти: ${hooked.embeddedGearFound.join(', ')}!`;
      events.push({ kind: 'gear_recovered', message: gMsg, slotIndex, recoveredGear: hooked.embeddedGearFound });
      pushEventFeed(state, gMsg);
    }
    if (getNightBlend(state.player.simHour) > 0.5 && species.id === 'zander') {
      pushEventFeed(state, 'Ночной выход судака в самом разгаре!');
    }
    return events;
  }

  if (outcome === 'bite_off') {
    const hookItem = getInventoryItem(state, slot.hookInstanceId);
    const lostGear = hookItem ? findHookOrToolDef(catalogs.shop, hookItem.itemId)?.name ?? 'крючок' : 'крючок';
    if (slot.leaderInstanceId) {
      state.inventory = state.inventory.filter((i) => i.instanceId !== slot.leaderInstanceId);
      slot.leaderInstanceId = null;
    }
    recordFishOutcome({
      eco,
      species,
      outcome: 'line_break',
      baitCategory: hooked.baitCategory,
      weightKg: hooked.weightKg,
      x: rs.castX,
      y: rs.castY,
      trackedFishId: hooked.trackedFishId,
      nickname: hooked.nickname,
      lostGearName: lostGear,
      rng,
    });
    const msg = `[Слот ${slotIndex + 1}] Щука перекусила леску! Ставьте стальной поводок.`;
    events.push({ kind: 'bite_off', message: msg, slotIndex });
    pushEventFeed(state, msg);
    return events;
  }

  if (outcome === 'line_break') {
    const lostGear = strengths.weakestLink === 'leader' ? 'поводок' : 'крючок';
    if (strengths.weakestLink === 'leader' && slot.leaderInstanceId) {
      state.inventory = state.inventory.filter((i) => i.instanceId !== slot.leaderInstanceId);
      slot.leaderInstanceId = null;
    } else if (slot.hookInstanceId) {
      const hi = getInventoryItem(state, slot.hookInstanceId);
      if (hi) {
        hi.quantity -= 1;
        if (hi.quantity <= 0) {
          state.inventory = state.inventory.filter((i) => i.instanceId !== hi.instanceId);
          slot.hookInstanceId = null;
        }
      }
    }
    recordFishOutcome({
      eco,
      species,
      outcome: 'line_break',
      baitCategory: hooked.baitCategory,
      weightKg: hooked.weightKg,
      x: rs.castX,
      y: rs.castY,
      trackedFishId: hooked.trackedFishId,
      nickname: hooked.nickname,
      lostGearName: lostGear,
      rng,
    });
    const msg = `[Слот ${slotIndex + 1}] Обрыв (${strengths.weakestLink === 'leader' ? 'поводок' : 'леска'})! Удилище спасено.`;
    events.push({ kind: 'line_break', message: msg, slotIndex });
    pushEventFeed(state, msg);
    return events;
  }

  if (outcome === 'rod_break') {
    const ri = getInventoryItem(state, slot.rodInstanceId);
    if (ri) {
      ri.durability = 0;
      state.inventory = state.inventory.filter((i) => i.instanceId !== ri.instanceId);
    }
    slot.rodInstanceId = null;
    recordFishOutcome({
      eco,
      species,
      outcome: 'rod_break',
      baitCategory: hooked.baitCategory,
      weightKg: hooked.weightKg,
      x: rs.castX,
      y: rs.castY,
      trackedFishId: hooked.trackedFishId,
      nickname: hooked.nickname,
      lostGearName: 'крючок',
      rng,
    });
    const msg = `[Слот ${slotIndex + 1}] ХРУСТ! Сломалось удилище — не ставьте леску прочнее бланка!`;
    events.push({ kind: 'rod_break', message: msg, slotIndex });
    pushEventFeed(state, msg);
    return events;
  }

  // escaped
  recordFishOutcome({
    eco,
    species,
    outcome: 'escaped',
    baitCategory: hooked.baitCategory,
    weightKg: hooked.weightKg,
    x: rs.castX,
    y: rs.castY,
    trackedFishId: hooked.trackedFishId,
    nickname: hooked.nickname,
    lostGearName: null,
    rng,
  });
  const msg = `[Слот ${slotIndex + 1}] Сход! ${species.name} запомнил наживку и стал осторожнее.`;
  events.push({ kind: 'escaped', message: msg, slotIndex });
  pushEventFeed(state, msg);
  return events;
}
