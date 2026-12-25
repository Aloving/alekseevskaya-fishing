/**
 * Village Fisherman's Rumor Board ("Рыбацкие слухи станицы").
 * Purely data-driven from WaterbodyConfig.nicheKeys — shares evocative hints about secret
 * hotspots, horizons, selective baits, and groundbait flavors without spoiling coordinates.
 */
import type { GameCatalogs, GameState } from '../core/types';

export interface RumorItem {
  readonly waterbodyId: string;
  readonly waterbodyName: string;
  readonly speciesId: string;
  readonly speciesName: string;
  readonly rumorText: string;
  readonly rumorSource: string;
}

export function collectWaterbodyRumors(
  state: GameState,
  catalogs: GameCatalogs,
  onlyWaterbodyId?: string | null,
): RumorItem[] {
  const out: RumorItem[] = [];
  for (const wb of Object.values(state.waterbodyConfigs)) {
    if (onlyWaterbodyId && wb.id !== onlyWaterbodyId) continue;
    for (const key of wb.nicheKeys ?? []) {
      out.push({
        waterbodyId: wb.id,
        waterbodyName: wb.name,
        speciesId: key.speciesId,
        speciesName: catalogs.speciesMap[key.speciesId]?.name ?? key.speciesId,
        rumorText: key.rumorText,
        rumorSource: key.rumorSource,
      });
    }
  }
  return out;
}

export function buildRumorBoardPanel(params: {
  readonly state: GameState;
  readonly catalogs: GameCatalogs;
  readonly currentWaterbodyId: string | null;
}): HTMLElement {
  const { state, catalogs, currentWaterbodyId } = params;
  let showAll = !currentWaterbodyId;

  const card = document.createElement('div');
  card.className = 'rr-panel';

  const renderInner = (): void => {
    card.innerHTML = '';
    const allRumors = collectWaterbodyRumors(state, catalogs);
    const localRumors = currentWaterbodyId
      ? collectWaterbodyRumors(state, catalogs, currentWaterbodyId)
      : [];
    const list = showAll || localRumors.length === 0 ? allRumors : localRumors;

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;';
    const title = document.createElement('h4');
    title.style.margin = '0';
    title.textContent = `🗣️ Доска рыбацких слухов (${list.length})`;
    head.appendChild(title);

    if (currentWaterbodyId && localRumors.length > 0 && allRumors.length > localRumors.length) {
      const toggle = document.createElement('button');
      toggle.className = 'af-wood-btn';
      toggle.style.cssText = 'font-size:11px;padding:3px 9px;';
      toggle.textContent = showAll ? 'Только этот водоём' : `Все слухи станицы (${allRumors.length})`;
      toggle.onclick = () => {
        showAll = !showAll;
        renderInner();
      };
      head.appendChild(toggle);
    } else {
      const sub = document.createElement('span');
      sub.style.cssText = 'font-size:11px;color:#fde68a;';
      sub.textContent = 'Намёки на рыбные точки, горизонты, наживки и ароматы';
      head.appendChild(sub);
    }
    card.appendChild(head);

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:11.5px;color:#ecfccb;opacity:0.85;margin-top:4px;';
      empty.textContent = 'Свежих слухов пока нет — загляните позже.';
      card.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;margin-top:6px;';

    for (const r of list) {
      const isLocal = currentWaterbodyId === r.waterbodyId;
      const item = document.createElement('div');
      item.style.cssText = isLocal
        ? 'background:rgba(36,54,24,0.82);border:1px solid #a3e635;border-radius:6px;padding:8px 9px;display:flex;flex-direction:column;gap:4px;'
        : 'background:rgba(34,24,14,0.78);border:1px solid #8a5e32;border-radius:6px;padding:8px 9px;display:flex;flex-direction:column;gap:4px;';

      item.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:10.5px;">
          <span style="color:#fde68a;font-weight:800;">📍 ${r.waterbodyName}</span>
          <span style="color:#bef264;background:rgba(0,0,0,0.35);padding:1px 6px;border-radius:99px;">🐟 ${r.speciesName}</span>
        </div>
        <div style="font-size:11.5px;color:#f5f5f4;line-height:1.4;font-style:italic;">«${r.rumorText}»</div>
        <div style="font-size:10px;color:#d6d3d1;text-align:right;margin-top:auto;">— ${r.rumorSource}</div>
      `;
      grid.appendChild(item);
    }
    card.appendChild(grid);
  };

  renderInner();
  return card;
}
