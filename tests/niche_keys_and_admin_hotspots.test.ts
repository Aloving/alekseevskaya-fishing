import { describe, expect, it } from 'vitest';
import { bakeBathymetry, sampleBathymetry } from '../src/core/bathymetry';
import {
  computeBaitSizeRateMultiplier,
  evaluateSpotSpeciesRates,
  getBaitSizeTrophyBias,
} from '../src/core/ecology';
import { craftGroundbaitMix, createInitialGameState } from '../src/core/inventory';
import { throwSelectedGroundbait } from '../src/core/simulation';
import type { WeatherState } from '../src/core/types';
import { loadGameData } from '../src/data/catalogs';
import { collectWaterbodyRumors, RUMORS_PER_SLIDE } from '../src/ui/rumorBoardPanel';
import { resolveRumorAuthor } from '../src/ui/rumorAuthors';
import { buildAdminHotspotsReport } from '../server/adminHotspots';
import { renderAdminDashboardHtml } from '../server/adminPage';
import { InMemoryMultiplayerStore } from '../server/inMemoryMultiplayerStore';

const { catalogs, waterbodies } = loadGameData();

const clearMorning: WeatherState = {
  condition: 'clear',
  pressureMmHg: 756,
  pressureHistory: [756, 756, 756, 756, 756, 756, 756],
  pressureDelta6h: 0,
  windSpeedMps: 1.8,
  windDirDeg: 90,
  airTempC: 19,
  waterTempC: 17,
  hoursUntilShift: 4,
};

describe('Niche Keys, Bait Size Selectivity, Groundbait Synergy & Admin Hotspots', () => {
  it('baitSize gives higher trophy bias to large/xlarge baits and penalizes tiny-mouth species', () => {
    const maggot = catalogs.shop.baits.find((b) => b.id === 'maggot')!;
    const worm = catalogs.shop.baits.find((b) => b.id === 'worm')!;
    const larva = catalogs.shop.baits.find((b) => b.id === 'bark_beetle_larva')!;
    const boilie = catalogs.shop.baits.find((b) => b.id === 'boilie_sweet')!;
    const bleak = catalogs.speciesMap['bleak']!;
    const carp = catalogs.speciesMap['carp']!;

    expect(getBaitSizeTrophyBias(maggot)).toBe(0);
    expect(getBaitSizeTrophyBias(worm)).toBeGreaterThan(0);
    expect(getBaitSizeTrophyBias(larva)).toBeGreaterThan(getBaitSizeTrophyBias(worm));
    expect(getBaitSizeTrophyBias(boilie)).toBeGreaterThan(getBaitSizeTrophyBias(larva));

    // Tiny-mouthed bleak struggles with xlarge boilie (no override), while carp takes it normally
    expect(computeBaitSizeRateMultiplier(bleak, boilie)).toBeLessThan(0.3);
    expect(computeBaitSizeRateMultiplier(carp, boilie)).toBe(1);
  });

  it('niche keys activate only when spot + horizon + bait + time window all align', () => {
    const state = createInitialGameState(catalogs, waterbodies, 101);
    const os1Wb = state.waterbodyConfigs['ostroluchka_1']!;
    const os1Eco = state.ecosystems['ostroluchka_1']!;
    const os1Baked = bakeBathymetry(os1Wb);
    const reedSample = sampleBathymetry(os1Baked, 0.33, 0.36);

    const larva = catalogs.shop.baits.find((b) => b.id === 'bark_beetle_larva')!;
    const worm = catalogs.shop.baits.find((b) => b.id === 'worm')!;

    const evalRudd = (bait: typeof larva, hookDepth: number, hour: number) =>
      evaluateSpotSpeciesRates({
        eco: os1Eco,
        speciesCatalog: catalogs.species,
        speciesMap: catalogs.speciesMap,
        sample: reedSample,
        hookDepthMeters: hookDepth,
        bait,
        lineDiameterMm: 0.16,
        simHour: hour,
        currentSimHours: hour,
        currentStrength: os1Wb.currentStrength,
        weather: clearMorning,
        groundbaitFlavors: catalogs.shop.groundbaitFlavors,
      }).rates.find((r) => r.speciesId === 'rudd')!;

    const hit = evalRudd(larva, 0.75, 9);
    const wrongDepth = evalRudd(larva, 1.35, 9);
    const wrongHour = evalRudd(larva, 0.75, 1);
    const wrongBait = evalRudd(worm, 0.75, 9);

    expect(hit.matchedNicheKeyId).toBe('nk_os1_reed_rudd');
    expect(hit.nicheMult).toBeGreaterThan(1.5);
    expect(hit.trophyBiasBonus).toBeGreaterThan(0.25);

    expect(wrongDepth.matchedNicheKeyId).toBeNull();
    expect(wrongDepth.nicheMult).toBe(1);
    expect(wrongHour.matchedNicheKeyId).toBeNull();
    expect(wrongBait.matchedNicheKeyId).toBeNull();

    // Night niche key on Mokhovets shell pit for Zander
    const mkWb = state.waterbodyConfigs['mokhovets_deep']!;
    const mkEco = state.ecosystems['mokhovets_deep']!;
    const mkBaked = bakeBathymetry(mkWb);
    const pitSample = sampleBathymetry(mkBaked, 0.72, 0.24);
    const gudgeonLive = catalogs.shop.baits.find((b) => b.id === 'gudgeon_live')!;

    const zanderNight = evaluateSpotSpeciesRates({
      eco: mkEco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample: pitSample,
      hookDepthMeters: 3.8,
      bait: gudgeonLive,
      lineDiameterMm: 0.22,
      simHour: 23,
      currentSimHours: 23,
      currentStrength: mkWb.currentStrength,
      weather: clearMorning,
      groundbaitFlavors: catalogs.shop.groundbaitFlavors,
    }).rates.find((r) => r.speciesId === 'zander')!;

    const zanderDay = evaluateSpotSpeciesRates({
      eco: mkEco,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample: pitSample,
      hookDepthMeters: 3.8,
      bait: gudgeonLive,
      lineDiameterMm: 0.22,
      simHour: 13,
      currentSimHours: 13,
      currentStrength: mkWb.currentStrength,
      weather: clearMorning,
      groundbaitFlavors: catalogs.shop.groundbaitFlavors,
    }).rates.find((r) => r.speciesId === 'zander')!;

    expect(zanderNight.matchedNicheKeyId).toBe('nk_mokhovets_zander_shellpit');
    expect(zanderDay.matchedNicheKeyId).toBeNull();
  });

  it('recognizable groundbait flavors (coriander) create rate & trophy synergy with matching bait', () => {
    const stateA = createInitialGameState(catalogs, waterbodies, 202);
    const stateB = createInitialGameState(catalogs, waterbodies, 202);
    for (const st of [stateA, stateB]) {
      st.player.simDay = 1;
      st.player.simHour = 9;
      st.inventory.push({
        instanceId: 'gb_test_1',
        itemId: 'gb_crucian_tench',
        category: 'groundbait',
        quantity: 2,
        durability: 1,
        storedIn: 'backpack',
      });
    }

    const craftPlain = craftGroundbaitMix(
      stateA,
      { baseItemId: 'gb_crucian_tench', additiveBaitId: null, flavorId: null },
      catalogs,
    );
    const craftCoriander = craftGroundbaitMix(
      stateB,
      { baseItemId: 'gb_crucian_tench', additiveBaitId: null, flavorId: 'flavor_coriander' },
      catalogs,
    );
    expect(craftPlain.ok).toBe(true);
    expect(craftCoriander.ok).toBe(true);

    expect(throwSelectedGroundbait(stateA, 0.33, 0.36, 'ostroluchka_1').ok).toBe(true);
    expect(throwSelectedGroundbait(stateB, 0.33, 0.36, 'ostroluchka_1').ok).toBe(true);

    const wb = stateA.waterbodyConfigs['ostroluchka_1']!;
    const baked = bakeBathymetry(wb);
    const sample = sampleBathymetry(baked, 0.33, 0.36);
    const larva = catalogs.shop.baits.find((b) => b.id === 'bark_beetle_larva')!;

    const plainRudd = evaluateSpotSpeciesRates({
      eco: stateA.ecosystems['ostroluchka_1']!,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample,
      hookDepthMeters: 0.75,
      bait: larva,
      lineDiameterMm: 0.16,
      simHour: 9,
      currentSimHours: 9,
      currentStrength: wb.currentStrength,
      weather: clearMorning,
      groundbaitFlavors: catalogs.shop.groundbaitFlavors,
    }).rates.find((r) => r.speciesId === 'rudd')!;

    const corianderRudd = evaluateSpotSpeciesRates({
      eco: stateB.ecosystems['ostroluchka_1']!,
      speciesCatalog: catalogs.species,
      speciesMap: catalogs.speciesMap,
      sample,
      hookDepthMeters: 0.75,
      bait: larva,
      lineDiameterMm: 0.16,
      simHour: 9,
      currentSimHours: 9,
      currentStrength: wb.currentStrength,
      weather: clearMorning,
      groundbaitFlavors: catalogs.shop.groundbaitFlavors,
    }).rates.find((r) => r.speciesId === 'rudd')!;

    expect(corianderRudd.ratePerMin).toBeGreaterThan(plainRudd.ratePerMin * 1.25);
    expect(corianderRudd.trophyBiasBonus!).toBeGreaterThan(plainRudd.trophyBiasBonus! + 0.12);
  });

  it('Rumor Board collects all 9 hotspot rumors data-driven across all 7 waterbodies with 2x3 carousel & angler avatars', () => {
    const state = createInitialGameState(catalogs, waterbodies, 303);
    const all = collectWaterbodyRumors(state, catalogs);
    expect(all.length).toBe(9);
    expect(RUMORS_PER_SLIDE).toBe(6);

    const names = new Set<string>();
    for (const r of all) {
      expect(r.rumorText.length).toBeGreaterThan(30);
      expect(r.rumorSource.length).toBeGreaterThan(3);
      const author = resolveRumorAuthor(r.rumorSource);
      expect(author.name.length).toBeGreaterThan(2);
      expect(author.role.length).toBeGreaterThan(2);
      expect(author.avatarSvg).toContain('<svg');
      expect(author.avatarSvg).toContain('viewBox="0 0 40 40"');
      names.add(author.name);
    }
    expect(names.size).toBe(9);

    const customAuthor = resolveRumorAuthor('Гость из соседней станицы');
    expect(customAuthor.name).toBe('Гость из соседней станицы');
    expect(customAuthor.avatarSvg).toContain('<svg');

    const os1Only = collectWaterbodyRumors(state, catalogs, 'ostroluchka_1');
    expect(os1Only.length).toBe(2);
    expect(os1Only.every((r) => r.waterbodyId === 'ostroluchka_1')).toBe(true);
  });

  it('Admin Hotspots report aggregates depth grids, niche keys, live population & renders in admin HTML', async () => {
    const mpStore = new InMemoryMultiplayerStore();
    await mpStore.ensureWaterbodyPools();
    const ecoReport = await mpStore.getAdminEcosystemReport();
    const report = buildAdminHotspotsReport(ecoReport);

    expect(report.locations.length).toBe(7);
    expect(report.hotspotsTable.length).toBe(9);

    const ruddKey = report.hotspotsTable.find((h) => h.id === 'nk_os1_reed_rudd')!;
    expect(ruddKey).toBeDefined();
    expect(ruddKey.speciesName).toBe('Красноперка');
    expect(ruddKey.waterDepthMeters).toBeGreaterThan(0.8);
    expect(ruddKey.preferredBaits.some((b) => b.name === 'Личинка короеда')).toBe(true);
    expect(ruddKey.synergyFlavors.some((f) => f.id === 'flavor_coriander')).toBe(true);
    expect(ruddKey.speciesCount).toBeGreaterThan(0);

    for (const loc of report.locations) {
      expect(loc.depths.length).toBe(loc.gridW * loc.gridH);
      expect(loc.pool).not.toBeNull();
      expect(loc.maxDepth).toBeGreaterThan(loc.minDepth);
    }

    const html = renderAdminDashboardHtml(false);
    expect(html).toContain('id="hotspotsSection"');
    expect(html).toContain('id="locDepthCanvas"');
    expect(html).toContain('/api/admin/hotspots');
  });
});
