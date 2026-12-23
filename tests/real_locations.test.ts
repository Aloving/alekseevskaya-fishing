import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bakeBathymetry, sampleBathymetry } from '../src/core/bathymetry';
import { evaluateSpotSpeciesRates } from '../src/core/ecology';
import { syncWaterbodyCatalogConfigs } from '../src/core/ecosystemSync';
import { createInitialGameState } from '../src/core/inventory';
import { createRng } from '../src/core/rng';
import { computeBackdropCrop, getWaterScreenBoundsAtX, isScreenPointInWater } from '../src/core/shoreline';
import type { WeatherState } from '../src/core/types';
import { travelToNode } from '../src/core/worldMap';
import { loadGameData } from '../src/data/catalogs';

const { catalogs, waterbodies } = loadGameData();

const calmDay: WeatherState = {
  condition: 'clear',
  pressureMmHg: 755,
  pressureHistory: [755, 755, 755, 755, 755, 755, 755],
  pressureDelta6h: 0,
  windSpeedMps: 2.0,
  windDirDeg: 90,
  airTempC: 21,
  waterTempC: 18,
  hoursUntilShift: 4,
};

describe('Real Alexeyevskaya Locations (Chiganak, Zaton, Ostroluchka 1 & 2)', () => {
  it('registers all four real spots with exact GPS coordinates and existing backdrop assets', () => {
    const expected = [
      { nodeId: 'spot_chiganak', wbId: 'chiganak', lat: 50.29778, lon: 42.172657, img: 'chiganak.jpg' },
      { nodeId: 'spot_chiganak_oxbow', wbId: 'chiganak_oxbow', lat: 50.297856, lon: 42.169352, img: 'chiganak_zaton.jpg' },
      { nodeId: 'spot_ostroluchka_1', wbId: 'ostroluchka_1', lat: 50.296086, lon: 42.169878, img: 'ostroluchka_1.jpg' },
      { nodeId: 'spot_ostroluchka_2', wbId: 'ostroluchka_2', lat: 50.295794, lon: 42.165458, img: 'ostroluchka_2.jpg' },
    ];

    for (const item of expected) {
      const node = catalogs.region.nodes.find((n) => n.id === item.nodeId);
      expect(node, `Missing node ${item.nodeId}`).toBeDefined();
      expect(node!.waterbodyId).toBe(item.wbId);
      expect(node!.lat).toBeCloseTo(item.lat, 5);
      expect(node!.lon).toBeCloseTo(item.lon, 5);

      const wb = waterbodies.find((w) => w.id === item.wbId);
      expect(wb, `Missing waterbody ${item.wbId}`).toBeDefined();
      expect(wb!.backgroundImage).toBe(`./assets/spots/${item.img}`);
      expect(existsSync(join(process.cwd(), 'public', 'assets', 'spots', item.img))).toBe(true);
    }

    // Cabin renamed to Дом охотника
    const cabin = catalogs.region.nodes.find((n) => n.id === 'home_cabin');
    expect(cabin?.name).toBe('Дом охотника');

    // Coming-soon spots stay in database/catalog, marked locked with "Скоро откроется!"
    const lockedIds = [
      { nodeId: 'spot_buzuluk_bridge', wbId: 'buzuluk_bridge' },
      { nodeId: 'spot_tsaplino_lake', wbId: 'tsaplino_lake' },
      { nodeId: 'spot_mokhovets_deep', wbId: 'mokhovets_deep' },
    ];
    const probeState = createInitialGameState(catalogs, waterbodies, 777);
    for (const { nodeId, wbId } of lockedIds) {
      const node = catalogs.region.nodes.find((n) => n.id === nodeId);
      expect(node?.locked).toBe(true);
      expect(node?.lockedReason).toBe('Скоро откроется!');
      expect(waterbodies.some((w) => w.id === wbId)).toBe(true);
      expect(travelToNode(probeState, nodeId, catalogs, createRng(1))).toEqual({
        ok: false,
        reason: 'NODE_LOCKED',
      });
    }
    expect(waterbodies.length).toBe(7);
  });

  it('calibrates bathymetry depths to real-world measurements on each spot', () => {
    const zaton = bakeBathymetry(waterbodies.find((w) => w.id === 'chiganak_oxbow')!);
    // Steep drop-off 2-3m off the actual grassy waterline to ~3-4m, deeper in the middle
    expect(sampleBathymetry(zaton, 0.55, 0.72).depthMeters).toBeGreaterThanOrEqual(2.9);
    expect(sampleBathymetry(zaton, 0.54, 0.38).depthMeters).toBeGreaterThanOrEqual(4.2);

    const os1 = bakeBathymetry(waterbodies.find((w) => w.id === 'ostroluchka_1')!);
    // Red chub run ~0.6m, orange flat ~0.8m, green reed pocket ~1.3m
    const os1Red = sampleBathymetry(os1, 0.58, 0.12).depthMeters;
    const os1Orange = sampleBathymetry(os1, 0.8, 0.39).depthMeters;
    const os1Green = sampleBathymetry(os1, 0.33, 0.36).depthMeters;
    expect(os1Red).toBeGreaterThanOrEqual(0.45);
    expect(os1Red).toBeLessThanOrEqual(0.75);
    expect(os1Orange).toBeGreaterThanOrEqual(0.7);
    expect(os1Orange).toBeLessThanOrEqual(0.95);
    expect(os1Green).toBeGreaterThanOrEqual(1.15);
    expect(os1Green).toBeLessThanOrEqual(1.48);

    const os2 = bakeBathymetry(waterbodies.find((w) => w.id === 'ostroluchka_2')!);
    // 3-4m off the diagonal sandy shoreline (~1.5m), green left ~1.5m, blue pit ~2.2m, red pits ~3.0m
    const os2Near = sampleBathymetry(os2, 0.55, 0.36).depthMeters;
    const os2Left = sampleBathymetry(os2, 0.37, 0.18).depthMeters;
    const os2Blue = sampleBathymetry(os2, 0.64, 0.14).depthMeters;
    const os2Red1 = sampleBathymetry(os2, 0.77, 0.26).depthMeters;
    const os2Red3 = sampleBathymetry(os2, 0.89, 0.44).depthMeters;
    expect(os2Near).toBeGreaterThanOrEqual(1.25);
    expect(os2Near).toBeLessThanOrEqual(1.7);
    expect(os2Left).toBeGreaterThanOrEqual(1.3);
    expect(os2Left).toBeLessThanOrEqual(1.75);
    expect(os2Blue).toBeGreaterThanOrEqual(2.0);
    expect(os2Blue).toBeLessThanOrEqual(2.45);
    expect(os2Red1).toBeGreaterThanOrEqual(2.75);
    expect(os2Red1).toBeLessThanOrEqual(3.25);
    expect(os2Red3).toBeGreaterThanOrEqual(2.75);
    expect(os2Red3).toBeLessThanOrEqual(3.25);
  });

  it('applies spatial speciesZones accurately across drawn hotspots', () => {
    const state = createInitialGameState(catalogs, waterbodies, 2026);
    const worm = catalogs.shop.baits.find((b) => b.id === 'worm')!;
    const grasshopper = catalogs.shop.baits.find((b) => b.id === 'grasshopper')!;

    // Chiganak: Tench/Crucian at lily edges vs Roach in center
    const chWb = state.waterbodyConfigs['chiganak']!;
    const chBaked = bakeBathymetry(chWb);
    const chEco = state.ecosystems['chiganak']!;
    const chLeft = evaluateSpotSpeciesRates({
      eco: chEco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap,
      sample: sampleBathymetry(chBaked, 0.22, 0.14), hookDepthMeters: 1.5, bait: worm,
      lineDiameterMm: 0.16, simHour: 7, currentSimHours: 7, currentStrength: chWb.currentStrength, weather: calmDay,
    }).rates;
    const chMid = evaluateSpotSpeciesRates({
      eco: chEco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap,
      sample: sampleBathymetry(chBaked, 0.44, 0.26), hookDepthMeters: 1.5, bait: worm,
      lineDiameterMm: 0.16, simHour: 7, currentSimHours: 7, currentStrength: chWb.currentStrength, weather: calmDay,
    }).rates;
    expect(chLeft.find((r) => r.speciesId === 'tench')!.ratePerMin).toBeGreaterThan(
      chMid.find((r) => r.speciesId === 'tench')!.ratePerMin * 2,
    );
    expect(chMid.find((r) => r.speciesId === 'roach')!.ratePerMin).toBeGreaterThan(
      chLeft.find((r) => r.speciesId === 'roach')!.ratePerMin * 2,
    );

    // Ostroluchka 1: Chub schools along far-bank red strip
    const os1Wb = state.waterbodyConfigs['ostroluchka_1']!;
    const os1Baked = bakeBathymetry(os1Wb);
    const os1Eco = state.ecosystems['ostroluchka_1']!;
    const chubRed = evaluateSpotSpeciesRates({
      eco: os1Eco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap,
      sample: sampleBathymetry(os1Baked, 0.58, 0.12), hookDepthMeters: 0.55, bait: grasshopper,
      lineDiameterMm: 0.16, simHour: 10, currentSimHours: 10, currentStrength: os1Wb.currentStrength, weather: calmDay,
    }).rates.find((r) => r.speciesId === 'chub')!.ratePerMin;
    const chubFlat = evaluateSpotSpeciesRates({
      eco: os1Eco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap,
      sample: sampleBathymetry(os1Baked, 0.8, 0.39), hookDepthMeters: 0.55, bait: grasshopper,
      lineDiameterMm: 0.16, simHour: 10, currentSimHours: 10, currentStrength: os1Wb.currentStrength, weather: calmDay,
    }).rates.find((r) => r.speciesId === 'chub')!.ratePerMin;
    expect(chubRed).toBeGreaterThan(chubFlat * 3);

    // Ostroluchka 2: Bream & Ide concentrated in the 2.2m blue pit
    const os2Wb = state.waterbodyConfigs['ostroluchka_2']!;
    const os2Baked = bakeBathymetry(os2Wb);
    const os2Eco = state.ecosystems['ostroluchka_2']!;
    const blueRates = evaluateSpotSpeciesRates({
      eco: os2Eco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap,
      sample: sampleBathymetry(os2Baked, 0.64, 0.14), hookDepthMeters: 2.2, bait: worm,
      lineDiameterMm: 0.16, simHour: 8, currentSimHours: 8, currentStrength: os2Wb.currentStrength, weather: calmDay,
    }).rates;
    const leftRates = evaluateSpotSpeciesRates({
      eco: os2Eco, speciesCatalog: catalogs.species, speciesMap: catalogs.speciesMap,
      sample: sampleBathymetry(os2Baked, 0.37, 0.18), hookDepthMeters: 1.5, bait: worm,
      lineDiameterMm: 0.16, simHour: 8, currentSimHours: 8, currentStrength: os2Wb.currentStrength, weather: calmDay,
    }).rates;
    expect(blueRates.find((r) => r.speciesId === 'bream')!.ratePerMin).toBeGreaterThan(
      leftRates.find((r) => r.speciesId === 'bream')!.ratePerMin * 3,
    );
  });

  it('smoothly upgrades legacy saves with new waterbodies, ecosystems, and Zaton backdrop', () => {
    const state = createInitialGameState(catalogs, waterbodies, 101);
    delete state.waterbodyConfigs['chiganak'];
    delete state.waterbodyConfigs['ostroluchka_1'];
    delete state.waterbodyConfigs['ostroluchka_2'];
    delete state.ecosystems['chiganak'];
    delete state.ecosystems['ostroluchka_1'];
    delete state.ecosystems['ostroluchka_2'];
    state.waterbodyConfigs['chiganak_oxbow'] = {
      ...state.waterbodyConfigs['chiganak_oxbow']!,
      backgroundImage: './assets/spots/buzuluk_summer.jpg',
      speciesZones: undefined,
    };

    state.player.currentNodeId = 'spot_buzuluk_bridge';
    state.rodStates[0].phase = 'waiting';

    syncWaterbodyCatalogConfigs(state, waterbodies, catalogs);

    expect(state.player.currentNodeId).toBe('spot_chiganak');
    expect(state.rodStates[0].phase).toBe('idle');
    expect(state.waterbodyConfigs['buzuluk_bridge']).toBeDefined();
    expect(state.ecosystems['buzuluk_bridge']).toBeDefined();
    expect(state.waterbodyConfigs['chiganak']?.backgroundImage).toBe('./assets/spots/chiganak.jpg');
    expect(state.waterbodyConfigs['ostroluchka_1']?.backgroundImage).toBe('./assets/spots/ostroluchka_1.jpg');
    expect(state.waterbodyConfigs['ostroluchka_2']?.backgroundImage).toBe('./assets/spots/ostroluchka_2.jpg');
    expect(state.waterbodyConfigs['chiganak_oxbow']?.backgroundImage).toBe('./assets/spots/chiganak_zaton.jpg');
    expect(state.waterbodyConfigs['chiganak_oxbow']?.speciesZones?.length).toBeGreaterThanOrEqual(4);
    expect(state.ecosystems['chiganak']?.cohorts.length).toBeGreaterThan(0);
    expect(state.ecosystems['ostroluchka_1']?.cohorts.length).toBeGreaterThan(0);
    expect(state.ecosystems['ostroluchka_2']?.cohorts.length).toBeGreaterThan(0);
  });

  it('respects diagonal shoreline bounds, gentle backdrop zoom, and per-spot rod anchors on Ostroluchka 2', () => {
    const os2 = waterbodies.find((w) => w.id === 'ostroluchka_2')!;
    expect(os2.backdropFraming?.zoom).toBeGreaterThan(1.0);
    expect(os2.backdropFraming?.zoom).toBeLessThanOrEqual(1.12);
    expect(os2.rodAnchors?.length).toBe(3);

    // Crop stays strictly inside photo bounds under gentle zoom
    const crop = computeBackdropCrop(1024, 768, 1280, 720, os2.backdropFraming);
    expect(crop.sx).toBeGreaterThanOrEqual(0);
    expect(crop.sy).toBeGreaterThanOrEqual(0);
    expect(crop.sx + crop.sw).toBeLessThanOrEqual(1024.01);
    expect(crop.sy + crop.sh).toBeLessThanOrEqual(768.01);

    // On Ostroluchka 2, bottom-left sandy beach is strictly NOT water, while mid-right river IS water
    expect(isScreenPointInWater(200, 620, 1280, 720, os2)).toBe(false);
    expect(isScreenPointInWater(900, 420, 1280, 720, os2)).toBe(true);
    // Diagonal beach slopes downward from left to right
    const leftBounds = getWaterScreenBoundsAtX(180, 1280, 720, os2);
    const rightBounds = getWaterScreenBoundsAtX(1100, 1280, 720, os2);
    expect(rightBounds.bottomY).toBeGreaterThan(leftBounds.bottomY + 80);
  });

  it('blocks casting into the dense left reed bed on Chiganak Zaton across both desktop and portrait aspect ratios', () => {
    const zaton = waterbodies.find((w) => w.id === 'chiganak_oxbow')!;
    expect(zaton.blockedCastPolygons?.length).toBeGreaterThanOrEqual(1);

    // 4:3 full view (1024x768): inside reeds is blocked, open water right of reeds & behind reeds is allowed
    expect(isScreenPointInWater(250, 440, 1024, 768, zaton)).toBe(false);
    expect(isScreenPointInWater(390, 480, 1024, 768, zaton)).toBe(false);
    expect(isScreenPointInWater(580, 460, 1024, 768, zaton)).toBe(true);
    expect(isScreenPointInWater(490, 560, 1024, 768, zaton)).toBe(true);
    expect(isScreenPointInWater(310, 322, 1024, 768, zaton)).toBe(true);

    // Portrait mobile canvas (430x520): reeds on the left remain blocked, open water right of reeds stays castable
    expect(isScreenPointInWater(90, 290, 430, 520, zaton)).toBe(false);
    expect(isScreenPointInWater(290, 330, 430, 520, zaton)).toBe(true);

    // Legacy save without blockedCastPolygons gets updated via syncWaterbodyCatalogConfigs
    const state = createInitialGameState(catalogs, waterbodies, 42);
    state.waterbodyConfigs['chiganak_oxbow'] = {
      ...state.waterbodyConfigs['chiganak_oxbow']!,
      blockedCastPolygons: undefined,
    };
    syncWaterbodyCatalogConfigs(state, waterbodies, catalogs);
    expect(state.waterbodyConfigs['chiganak_oxbow']?.blockedCastPolygons?.length).toBeGreaterThanOrEqual(1);
  });

  it('blocks casting into reeds and lily pads on Ostroluchka 1 across desktop and portrait aspect ratios', () => {
    const os1 = waterbodies.find((w) => w.id === 'ostroluchka_1')!;
    expect(os1.blockedCastPolygons?.length).toBeGreaterThanOrEqual(1);

    // 4:3 full view (1024x768): left reeds & lily pads are blocked, open water right of lilies & far chub run are allowed
    expect(isScreenPointInWater(120, 420, 1024, 768, os1)).toBe(false);
    expect(isScreenPointInWater(330, 470, 1024, 768, os1)).toBe(false);
    expect(isScreenPointInWater(560, 460, 1024, 768, os1)).toBe(true);
    expect(isScreenPointInWater(340, 315, 1024, 768, os1)).toBe(true);

    // Portrait mobile canvas (430x520): lily pads on the left remain blocked, open water right of lilies stays castable
    expect(isScreenPointInWater(65, 315, 430, 520, os1)).toBe(false);
    expect(isScreenPointInWater(270, 320, 430, 520, os1)).toBe(true);
  });

  it('blocks casting into reeds and water lilies on Chiganak while keeping open water castable', () => {
    const ch = waterbodies.find((w) => w.id === 'chiganak')!;
    expect(ch.blockedCastPolygons?.length).toBe(2);

    // 4:3 desktop (1024x768):
    // Left reeds & left lily pads blocked
    expect(isScreenPointInWater(80, 490, 1024, 768, ch)).toBe(false);
    expect(isScreenPointInWater(240, 470, 1024, 768, ch)).toBe(false);
    // Right lily pads & right reeds blocked
    expect(isScreenPointInWater(760, 510, 1024, 768, ch)).toBe(false);
    expect(isScreenPointInWater(950, 520, 1024, 768, ch)).toBe(false);
    // Open water: center channel, behind left lilies, and behind right lilies remain castable
    expect(isScreenPointInWater(510, 480, 1024, 768, ch)).toBe(true);
    expect(isScreenPointInWater(220, 360, 1024, 768, ch)).toBe(true);
    expect(isScreenPointInWater(800, 370, 1024, 768, ch)).toBe(true);

    // Portrait mobile canvas (430x520): center channel stays castable, edge lily pads stay blocked
    expect(isScreenPointInWater(215, 310, 430, 520, ch)).toBe(true);
    expect(isScreenPointInWater(35, 330, 430, 520, ch)).toBe(false);
    expect(isScreenPointInWater(395, 345, 430, 520, ch)).toBe(false);
  });
});
