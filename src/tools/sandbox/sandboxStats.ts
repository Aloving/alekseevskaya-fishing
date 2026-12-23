/**
 * Renders ecosystem KPIs, tracked trophies, and cohort summary for the Sandbox sidebar.
 */
import { computeEcosystemTotals } from '../../core/ecosystem';
import type { GameCatalogs, WaterbodyEcosystem } from '../../core/types';

export function buildSandboxStatsHtml(
  eco: WaterbodyEcosystem,
  catalogs: GameCatalogs,
): { dayText: string; panelHtml: string } {
  const totals = computeEcosystemTotals(eco, catalogs.speciesMap);
  const dayText = `День ${Math.floor(eco.simDay)} (Год ${Math.floor(eco.simDay / 365) + 1})`;

  const trackedHtml = eco.trackedFish
    .filter((f) => f.alive)
    .slice(0, 12)
    .map((f) => {
      const sp = catalogs.speciesMap[f.speciesId];
      return `<div style="display:flex;justify-content:space-between;font-size:11px;padding:2px 0;border-bottom:1px solid rgba(46,66,86,0.35)"><span>${f.nickname} <small style="color:#93a7ba">(${sp?.name ?? f.speciesId})</small></span><b>${f.weightKg.toFixed(2)} кг · ${f.ageYears.toFixed(1)}л</b></div>`;
    })
    .join('');

  const cohortSums = new Map<string, { count: number; kg: number }>();
  for (const c of eco.cohorts) {
    const prev = cohortSums.get(c.speciesId) ?? { count: 0, kg: 0 };
    prev.count += c.count;
    prev.kg += c.count * c.avgWeightKg;
    cohortSums.set(c.speciesId, prev);
  }

  const cohortHtml = Array.from(cohortSums.entries())
    .map(
      ([id, s]) =>
        `<div style="display:flex;justify-content:space-between;font-size:11px"><span>${catalogs.speciesMap[id]?.name ?? id}</span><span>${s.count} шт (~${Math.round(s.kg)} кг)</span></div>`,
    )
    .join('');

  const panelHtml = `
    <h4>Состояние экосистемы</h4>
    <div class="af-pill">Биомасса: <b>${Math.round(totals.totalKg)} / ${Math.round(totals.capacityKg)} кг</b></div>
    <div class="af-pill">Сытость (c_food): <b>${totals.foodAvail.toFixed(2)}</b></div>
    <div class="af-pill">Доля хищников: <b>${Math.round(totals.predatorShare * 100)}%</b></div>
    <h4 style="margin-top:6px;">Трофеи (tracked_fish: ${totals.aliveTrackedCount})</h4>
    <div style="max-height:160px;overflow-y:auto;">${trackedHtml || '<small>Нет особей</small>'}</div>
    <h4 style="margin-top:6px;">Когорты по видам</h4>
    <div style="max-height:160px;overflow-y:auto;">${cohortHtml || '<small>Пусто</small>'}</div>
  `;

  return { dayText, panelHtml };
}
