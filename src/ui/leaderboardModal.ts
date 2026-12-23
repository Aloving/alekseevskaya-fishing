/**
 * Server Leaderboard modal in RR 1.6 olive-wood style:
 * Tabs: Largest Catches, Species Records, Top Anglers.
 */
import type { GameCatalogs } from '../core/types';
import { el, mkBtn, mkModalFrame, mkTabs } from './domHelpers';

interface LeaderboardCatchRow {
  readonly id: number;
  readonly waterbodyId: string;
  readonly playerName: string;
  readonly speciesId: string;
  readonly speciesName: string;
  readonly weightKg: number;
  readonly createdAt: string;
}

interface SpeciesRecordRow {
  readonly speciesId: string;
  readonly speciesName: string;
  readonly playerName: string;
  readonly waterbodyId: string;
  readonly weightKg: number;
}

interface TopAnglerRow {
  readonly sessionId: string;
  readonly playerName: string;
  readonly isRegistered: boolean;
  readonly totalCaughtCount: number;
  readonly personalBestWeightKg: number;
  readonly personalBestSpeciesName: string | null;
}

interface LeaderboardPayload {
  readonly ok: boolean;
  readonly topCatches: LeaderboardCatchRow[];
  readonly speciesRecords: SpeciesRecordRow[];
  readonly topAnglers: TopAnglerRow[];
}

function resolveApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (env?.['VITE_API_BASE_URL']) return env['VITE_API_BASE_URL'].replace(/\/+$/, '');
  } catch {
    // Ignore outside Vite
  }
  return '';
}

export function openLeaderboardModal(params: {
  readonly root: HTMLElement;
  readonly catalogs: GameCatalogs;
  readonly apiBaseUrl?: string;
  readonly onClose: () => void;
}): () => void {
  const { root, catalogs, onClose } = params;
  const baseUrl = (params.apiBaseUrl ?? resolveApiBase()).replace(/\/+$/, '');
  let tab: 'catches' | 'species' | 'anglers' = 'catches';
  let data: LeaderboardPayload | null = null;
  let errorMsg = '';
  let loading = true;

  const frame = mkModalFrame(root, '🏆 Таблица рекордов (Лидерборд)', 'min(720px, 96vw)', onClose, 'Выход ▸');
  const refreshBtn = mkBtn('↻ Обновить', 'af-wood-btn', () => {
    void load();
  });
  frame.headerActions.prepend(refreshBtn);

  const wbName = (wbId: string): string =>
    catalogs.region.nodes.find((n) => n.waterbodyId === wbId)?.name ?? wbId;

  function mkTable(headers: readonly string[], rows: readonly (readonly string[])[]): HTMLElement {
    const wrap = el('div');
    wrap.style.cssText = 'overflow-x:auto;background:rgba(15,23,42,0.8);border:1px solid #3c2815;border-radius:6px;';
    const tbl = el('table');
    tbl.style.cssText = 'width:100%;border-collapse:collapse;font-size:12px;color:#f1f5f9;';
    const thead = el('thead');
    const htr = el('tr');
    for (const h of headers) {
      const th = el('th', undefined, h);
      th.style.cssText = 'text-align:left;padding:7px 9px;border-bottom:1px solid #475569;color:#fde68a;font-size:11px;white-space:nowrap;';
      htr.appendChild(th);
    }
    thead.appendChild(htr);
    const tbody = el('tbody');
    if (rows.length === 0) {
      const tr = el('tr');
      const td = el('td', undefined, 'Записей пока нет — поймайте рыбу и попадите в таблицу!');
      td.colSpan = headers.length;
      td.style.cssText = 'padding:18px;text-align:center;color:#94a3b8;';
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      for (const r of rows) {
        const tr = el('tr');
        r.forEach((cell, idx) => {
          const td = el('td', undefined, cell);
          td.style.cssText = `padding:6px 9px;border-bottom:1px solid rgba(148,163,184,0.18);${idx === 0 ? 'font-weight:800;color:#fef08a;' : ''}`;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
    }
    tbl.append(thead, tbody);
    wrap.appendChild(tbl);
    return wrap;
  }

  function render(): void {
    frame.body.innerHTML = '';
    frame.body.appendChild(
      mkTabs(
        [
          { id: 'catches', label: '🏆 Крупнейшие уловы' },
          { id: 'species', label: '🐟 Рекорды по видам' },
          { id: 'anglers', label: '👑 Лучшие рыбаки' },
        ],
        tab,
        (next) => {
          tab = next;
          render();
        },
      ),
    );

    if (loading) {
      frame.body.appendChild(el('div', 'af-pill', 'Загрузка рекордов с сервера...'));
      return;
    }
    if (errorMsg) {
      frame.body.appendChild(el('div', 'af-mp-notice', errorMsg));
      return;
    }
    if (!data) return;

    if (tab === 'catches') {
      frame.body.appendChild(
        mkTable(
          ['#', 'Рыбак', 'Вид', 'Вес', 'Водоём'],
          data.topCatches.map((c, i) => [
            `${i + 1}`,
            c.playerName,
            c.speciesName,
            `${c.weightKg.toFixed(2)} кг`,
            wbName(c.waterbodyId),
          ]),
        ),
      );
    } else if (tab === 'species') {
      frame.body.appendChild(
        mkTable(
          ['Вид', 'Рекорд', 'Рыбак', 'Водоём'],
          data.speciesRecords.map((s) => [
            s.speciesName,
            `${s.weightKg.toFixed(2)} кг`,
            s.playerName,
            wbName(s.waterbodyId),
          ]),
        ),
      );
    } else {
      frame.body.appendChild(
        mkTable(
          ['#', 'Рыбак', 'Поймано', 'Личный рекорд', 'Статус'],
          data.topAnglers.map((a, i) => [
            `${i + 1}`,
            a.playerName,
            `${a.totalCaughtCount}`,
            a.personalBestWeightKg > 0
              ? `${a.personalBestWeightKg.toFixed(2)} кг${a.personalBestSpeciesName ? ` (${a.personalBestSpeciesName})` : ''}`
              : '—',
            a.isRegistered ? '✓ аккаунт' : 'гость',
          ]),
        ),
      );
    }
  }

  async function load(): Promise<void> {
    loading = true;
    errorMsg = '';
    render();
    try {
      const res = await fetch(`${baseUrl}/api/leaderboard`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = (await res.json()) as LeaderboardPayload;
    } catch {
      errorMsg = 'Не удалось загрузить лидерборд (сервер недоступен).';
    } finally {
      loading = false;
      render();
    }
  }

  void load();
  return () => frame.backdrop.remove();
}
