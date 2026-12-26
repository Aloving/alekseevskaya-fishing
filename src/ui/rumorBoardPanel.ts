/**
 * Village Fisherman's Rumor Board ("Рыбацкие слухи станицы").
 * Purely data-driven from WaterbodyConfig.nicheKeys — shares evocative hints about secret
 * hotspots, horizons, selective baits, and groundbait flavors in a compact 2x3 carousel
 * with world-map spot icons and illustrated village angler avatars.
 */
import type { GameCatalogs, GameState } from '../core/types';
import { getNodeListIconHtml } from '../map/mapSpotIcons';
import { resolveRumorAuthor } from './rumorAuthors';

export const RUMORS_PER_SLIDE = 6;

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

function getSpotMapIconHtml(catalogs: GameCatalogs, waterbodyId: string): string {
  const node = catalogs.region.nodes.find((n) => n.waterbodyId === waterbodyId);
  return node ? getNodeListIconHtml(node) : '🌿';
}

export function buildRumorBoardPanel(params: {
  readonly state: GameState;
  readonly catalogs: GameCatalogs;
  readonly currentWaterbodyId: string | null;
}): HTMLElement {
  const { state, catalogs, currentWaterbodyId } = params;
  let showAll = !currentWaterbodyId;
  let slideIdx = 0;

  const card = document.createElement('div');
  card.className = 'rr-panel';

  const renderInner = (): void => {
    card.innerHTML = '';
    const allRumors = collectWaterbodyRumors(state, catalogs);
    const localRumors = currentWaterbodyId
      ? collectWaterbodyRumors(state, catalogs, currentWaterbodyId)
      : [];
    const list = showAll || localRumors.length === 0 ? allRumors : localRumors;
    const totalSlides = Math.max(1, Math.ceil(list.length / RUMORS_PER_SLIDE));
    slideIdx = Math.max(0, Math.min(slideIdx, totalSlides - 1));
    const visible = list.slice(slideIdx * RUMORS_PER_SLIDE, (slideIdx + 1) * RUMORS_PER_SLIDE);

    const head = document.createElement('div');
    head.className = 'rr-rumor-board-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'rr-rumor-title-wrap';
    const title = document.createElement('h4');
    title.style.margin = '0';
    title.textContent = `🗣️ Доска рыбацких слухов (${list.length})`;
    const sub = document.createElement('span');
    sub.className = 'rr-rumor-subtitle';
    sub.textContent = 'Намёки на рыбные точки, горизонты, наживки и ароматы';
    titleWrap.append(title, sub);
    head.appendChild(titleWrap);

    const controls = document.createElement('div');
    controls.className = 'rr-rumor-controls';

    if (currentWaterbodyId && localRumors.length > 0 && allRumors.length > localRumors.length) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'af-wood-btn';
      toggle.style.cssText = 'font-size:11px;padding:3px 9px;';
      toggle.textContent = showAll ? 'Только этот водоём' : `Все слухи станицы (${allRumors.length})`;
      toggle.onclick = () => {
        showAll = !showAll;
        slideIdx = 0;
        renderInner();
      };
      controls.appendChild(toggle);
    }

    if (totalSlides > 1) {
      const nav = document.createElement('div');
      nav.className = 'rr-rumor-pager';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'af-wood-btn rr-rumor-nav-btn';
      prevBtn.setAttribute('aria-label', 'Предыдущий слайд слухов');
      prevBtn.textContent = '‹';
      prevBtn.onclick = () => {
        slideIdx = (slideIdx - 1 + totalSlides) % totalSlides;
        renderInner();
      };

      const dots = document.createElement('div');
      dots.className = 'rr-rumor-dots';
      for (let i = 0; i < totalSlides; i++) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = i === slideIdx ? 'rr-rumor-dot active' : 'rr-rumor-dot';
        dot.setAttribute('aria-label', `Слайд ${i + 1} из ${totalSlides}`);
        dot.onclick = () => {
          if (slideIdx === i) return;
          slideIdx = i;
          renderInner();
        };
        dots.appendChild(dot);
      }

      const counter = document.createElement('span');
      counter.className = 'rr-rumor-page-label';
      counter.textContent = `${slideIdx + 1} / ${totalSlides}`;

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'af-wood-btn rr-rumor-nav-btn';
      nextBtn.setAttribute('aria-label', 'Следующий слайд слухов');
      nextBtn.textContent = '›';
      nextBtn.onclick = () => {
        slideIdx = (slideIdx + 1) % totalSlides;
        renderInner();
      };

      nav.append(prevBtn, dots, counter, nextBtn);
      controls.appendChild(nav);
    }

    if (controls.childElementCount > 0) head.appendChild(controls);
    card.appendChild(head);

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:11.5px;color:#ecfccb;opacity:0.85;margin-top:4px;';
      empty.textContent = 'Свежих слухов пока нет — загляните позже.';
      card.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'rr-rumor-grid';

    for (const r of visible) {
      const isLocal = currentWaterbodyId === r.waterbodyId;
      const author = resolveRumorAuthor(r.rumorSource);
      const mapIconHtml = getSpotMapIconHtml(catalogs, r.waterbodyId);

      const item = document.createElement('div');
      item.className = isLocal ? 'rr-rumor-card is-local' : 'rr-rumor-card';
      item.innerHTML = `
        <div class="rr-rumor-head">
          <span class="rr-rumor-loc">
            <span class="rr-rumor-loc-icon" aria-hidden="true">${mapIconHtml}</span>
            <span class="rr-rumor-loc-name">${r.waterbodyName}</span>
          </span>
          <span class="rr-rumor-fish-pill"><span aria-hidden="true">🐟</span><span>${r.speciesName}</span></span>
        </div>
        <div class="rr-rumor-quote">«${r.rumorText}»</div>
        <div class="rr-rumor-author">
          <div class="rr-rumor-avatar">${author.avatarSvg}</div>
          <div class="rr-rumor-author-meta">
            <div class="rr-rumor-author-name">${author.name}</div>
            <div class="rr-rumor-author-role">${author.role}</div>
          </div>
          ${isLocal ? '<span class="rr-rumor-here-tag">Вы здесь</span>' : ''}
        </div>
      `;
      grid.appendChild(item);
    }
    card.appendChild(grid);
  };

  renderInner();
  return card;
}
