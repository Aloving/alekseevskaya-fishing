/**
 * Initial GameState & idle rod state factory (Single Responsibility).
 */
import { initWaterbodyEcosystem } from '../ecosystem';
import { createRng } from '../rng';
import type {
  GameCatalogs,
  GameState,
  RigSlot,
  RodRuntimeState,
  WaterbodyConfig,
} from '../types';
import { createInitialWeather } from '../weather';
import { addInventoryItem } from './storageOps';

export function createIdleRodState(slotIndex: 0 | 1 | 2): RodRuntimeState {
  return {
    slotIndex,
    phase: 'idle',
    castX: 0.5,
    castY: 0.55,
    waterDepthAtCast: 1.5,
    effectiveHookDepth: 1.2,
    lineOutMeters: 0,
    rodLoadRatio: 0,
    lineLoadRatio: 0,
    bite: null,
    hooked: null,
    snag: null,
    elapsedWaitingSec: 0,
    spinRetrieveProgress: 0,
    lastOutcome: null,
  };
}

function emptySlot(slotIndex: 0 | 1 | 2, baitItemId: string | null, depth: number): RigSlot {
  return {
    slotIndex,
    rodInstanceId: null,
    reelInstanceId: null,
    lineInstanceId: null,
    leaderInstanceId: null,
    hookInstanceId: null,
    floatInstanceId: null,
    feederWeightInstanceId: null,
    biteAlarmInstanceId: null,
    feederGumInstanceId: null,
    rigMode: 'float',
    feederMount: 'sliding',
    baitItemId,
    floatDepthMeters: depth,
    dragLevel: 4,
  };
}

export function createInitialGameState(
  catalogs: GameCatalogs,
  waterbodies: readonly WaterbodyConfig[],
  seed = 20261223,
  initialNodeId = 'spot_chiganak',
): GameState {
  const rng = createRng(seed);
  const waterbodyConfigs: Record<string, WaterbodyConfig> = {};
  const ecosystems: GameState['ecosystems'] = {};

  for (const wb of waterbodies) {
    waterbodyConfigs[wb.id] = wb;
    ecosystems[wb.id] = initWaterbodyEcosystem(wb, catalogs.species, catalogs.speciesMap, rng);
  }

  const cabinUpgrades: Record<string, boolean> = {};
  for (const upg of catalogs.shop.cabinUpgrades) {
    cabinUpgrades[upg.id] = Boolean(upg.ownedByDefault);
  }

  const state: GameState = {
    version: 1,
    seed,
    player: {
      name: 'Рыбак',
      money: 350,
      hunger: 96,
      thirst: 96,
      energy: 98,
      currentNodeId: initialNodeId,
      simDay: 1,
      simHour: 5.5,
      lastDailyKitDay: 0,
      nextItemSeq: 1,
      nextFishSeq: 1,
      nextPinSeq: 1,
      totalCaughtCount: 0,
      personalBestWeightKg: 0,
      personalBestSpeciesId: null,
    },
    cabinUpgrades,
    inventory: [],
    preparedGroundbaits: [],
    selectedGroundbaitId: null,
    rigSlots: [emptySlot(0, 'maggot', 1.2), emptySlot(1, 'bread', 1.5), emptySlot(2, null, 1.5)],
    rodStates: [createIdleRodState(0), createIdleRodState(1), createIdleRodState(2)],
    activeSlotIndex: 0,
    keepnet: [],
    bountyProgress: {},
    weather: createInitialWeather(rng),
    waterbodyConfigs,
    ecosystems,
    userPins: [],
    encounterLog: [],
    eventFeed: [
      'Добро пожаловать в станицу Алексеевскую! Кликните по воде ближе к берегу, чтобы забросить поплавок. При поклёвке — [Space], тянуть — [G] или ЛКМ.',
    ],
  };

  const starterRod = addInventoryItem(state, 'rod', 'rod_bamboo_old', 1);
  const starterReel = addInventoryItem(state, 'reel', 'reel_nevskaya', 1);
  const starterLine = addInventoryItem(state, 'line', 'line_klinskaya_018', 1);
  const starterFloat = addInventoryItem(state, 'float', 'float_quill', 1);
  const starterHook = addInventoryItem(state, 'hook', 'hook_simple_10', 8);
  addInventoryItem(state, 'hook', 'hook_universal_6', 5);
  addInventoryItem(state, 'bait', 'maggot', 35);
  addInventoryItem(state, 'bait', 'worm', 30);
  addInventoryItem(state, 'bait', 'bread', 30);
  addInventoryItem(state, 'bait', 'pearl_barley', 20);
  addInventoryItem(state, 'groundbait', 'gb_breadcrumbs', 2);
  addInventoryItem(state, 'food', 'food_bread_tea', 2);
  addInventoryItem(state, 'food', 'drink_spring_water', 2);

  state.rigSlots[0] = {
    ...state.rigSlots[0],
    rodInstanceId: starterRod.instanceId,
    reelInstanceId: starterReel.instanceId,
    lineInstanceId: starterLine.instanceId,
    floatInstanceId: starterFloat.instanceId,
    hookInstanceId: starterHook.instanceId,
    baitItemId: 'maggot',
    rigMode: 'float',
  };

  return state;
}
