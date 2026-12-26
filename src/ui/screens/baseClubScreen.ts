/**
 * Iconic Russian Fishing 1.6 Base / Club Screen (Screenshot #3):
 * Wooden cabins by the pond, left olive status panel (wallet, watch, weekday),
 * Tier 1 active glass medallions, Tier 2 locked online medallions, and bottom status bar.
 */
import { countEligibleBountyFish } from '../../core/bounties';
import type { GameCatalogs, GameState } from '../../core/types';
import { getWeatherEmoji, getWeatherLabelRu } from '../../core/weather';
import { formatSimClock } from '../../core/worldMap';
import type { OnlinePlayerPresence } from '../../multiplayer/multiplayerTypes';
import type { EconomyPort } from '../../session/economyPort';

const WEEKDAYS_RU = [
  'Воскресенье',
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
] as const;

export interface BaseClubCallbacks {
  readonly economy: EconomyPort;
  readonly onOpenShop: () => void;
  readonly onOpenKeepnet: () => void;
  readonly onOpenLeaderboard?: () => void;
  readonly onOpenCabin: () => void;
  readonly onOpenMap: () => void;
  readonly onGoFish: () => void;
  readonly onBackToMenu: () => void;
  readonly onStateMutated: () => void;
}

interface MedallionSpec {
  readonly icon: string;
  readonly label: string;
  readonly hint: string;
  readonly locked?: boolean;
  readonly onClick?: () => void;
}

export class BaseClubScreen {
  readonly element: HTMLElement;
  private readonly moneyEl: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly dayEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly onlineListEl: HTMLElement;
  private readonly onlineTitleEl: HTMLElement;
  private readonly footerHint: HTMLElement;
  private cabinBountyBadgeEl: HTMLElement | null = null;
  private lastStatusHtml = '';
  private lastOnlineKey = '';

  constructor(
    _getState: () => GameState,
    private readonly catalogs: GameCatalogs,
    cb: BaseClubCallbacks,
  ) {
    this.element = document.createElement('section');
    this.element.className = 'af-full-screen';
    this.element.style.backgroundImage = "url('./assets/ui/base_club_bg.jpg')";

    const layout = document.createElement('div');
    layout.className = 'af-base-layout';

    // Left olive status column
    const sidebar = document.createElement('aside');
    sidebar.className = 'af-base-sidebar';

    const walletCard = document.createElement('div');
    walletCard.className = 'af-base-card';
    this.moneyEl = document.createElement('div');
    this.moneyEl.style.cssText = 'font-size:18px;font-weight:900;color:#fef9c3;';
    walletCard.appendChild(this.moneyEl);

    const timeCard = document.createElement('div');
    timeCard.className = 'af-base-card';
    this.clockEl = document.createElement('div');
    this.clockEl.style.cssText = 'font-size:16px;font-weight:800;';
    this.dayEl = document.createElement('div');
    this.dayEl.style.cssText = 'font-size:12px;color:#ecfccb;';
    timeCard.append(this.clockEl, this.dayEl);

    const locCard = document.createElement('div');
    locCard.className = 'af-base-card';
    locCard.style.marginTop = 'auto';
    locCard.innerHTML = '<div style="font-weight:800;font-size:14px;color:#fef08a;">ст. Алексеевская</div>';
    this.statusEl = document.createElement('div');
    this.statusEl.style.cssText = 'font-size:11px;margin-top:4px;line-height:1.45;';
    locCard.appendChild(this.statusEl);

    sidebar.append(walletCard, timeCard, locCard);

    // Right medallion area
    const stage = document.createElement('div');
    stage.className = 'af-base-stage';

    const tiers = document.createElement('div');
    tiers.className = 'af-base-tiers';

    const tier1: readonly MedallionSpec[] = [
      { icon: '🎣', label: 'Купить снасть', hint: 'Магазин «Клёвый»: снасти, оснастка, наживки, еда и бесплатный набор', onClick: cb.onOpenShop },
      { icon: '🐟', label: 'Садок и копчение', hint: 'Взвесить, закоптить (+35%) и продать обычную рыбу (трофеи под заказы сохраняются)', onClick: cb.onOpenKeepnet },
      { icon: '🏡', label: 'Дом охотника', hint: 'Доска объявлений недели (скупка трофеев), сон до 100%, печь, сундук, коптильня и барометр', onClick: cb.onOpenCabin },
      { icon: '📊', label: 'Рекорды', hint: 'Лидерборд сервера: крупнейшие уловы, рекорды по видам и лучшие рыбаки', onClick: cb.onOpenLeaderboard },
    ];

    const tier2: readonly MedallionSpec[] = [
      { icon: '🏅', label: 'Турниры', hint: '🔒 Турниры временно отключены — оставлена базовая рыбалка', locked: true },
      { icon: '🧭', label: 'Поездки', hint: '🔒 Дальние поездки временно отключены', locked: true },
      { icon: '🚗', label: 'Машина', hint: '🔒 Машина временно отключена', locked: true },
    ];

    const onlineCard = document.createElement('div');
    onlineCard.className = 'af-base-online';
    this.onlineTitleEl = document.createElement('div');
    this.onlineTitleEl.className = 'af-base-tier-label';
    this.onlineTitleEl.textContent = '👥 Игроки на базе и водоёмах (0)';
    this.onlineListEl = document.createElement('div');
    this.onlineListEl.className = 'af-base-online-list';
    onlineCard.append(this.onlineTitleEl, this.onlineListEl);

    tiers.append(
      this.buildTier('Уровень 1 · Базовая рыбалка и клуб', tier1),
      this.buildTier('Временно отключено', tier2),
      onlineCard,
    );

    const sign = document.createElement('div');
    sign.className = 'af-club-sign';
    sign.innerHTML = 'КЛУБ<br/><span style="font-size:11px;color:#fde68a;">АЛЕКСЕЕВСКАЯ</span>';

    stage.append(tiers, sign);
    layout.append(sidebar, stage);

    const footer = document.createElement('div');
    footer.className = 'af-base-footer';
    this.footerHint = document.createElement('span');
    this.footerHint.textContent = 'Наведите на значок, чтобы выбрать действие на базе';

    const footBtns = document.createElement('div');
    footBtns.className = 'af-row';
    const mapBtn = document.createElement('button');
    mapBtn.className = 'af-wood-btn';
    mapBtn.textContent = '🗺️ Водоёмы';
    mapBtn.onclick = cb.onOpenMap;

    const goFishBtn = document.createElement('button');
    goFishBtn.className = 'af-wood-btn';
    goFishBtn.textContent = '🎣 На водоём';
    goFishBtn.onclick = cb.onGoFish;

    const exitBtn = document.createElement('button');
    exitBtn.className = 'af-wood-btn';
    exitBtn.textContent = 'Выход в меню';
    exitBtn.onclick = cb.onBackToMenu;

    footBtns.append(mapBtn, goFishBtn, exitBtn);
    footer.append(this.footerHint, footBtns);

    this.element.append(layout, footer);
  }

  private buildTier(title: string, items: readonly MedallionSpec[]): HTMLElement {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
    const lbl = document.createElement('span');
    lbl.className = 'af-base-tier-label';
    lbl.textContent = title;
    const row = document.createElement('div');
    row.className = 'af-medallion-row';

    for (const item of items) {
      const btn = document.createElement('button');
      btn.className = item.locked ? 'af-medallion locked' : 'af-medallion';
      btn.disabled = Boolean(item.locked);
      if (item.locked) btn.setAttribute('aria-disabled', 'true');
      btn.innerHTML = `
        <span class="af-medallion-ico">${item.icon}</span>
        <span class="af-medallion-lbl">${item.label}</span>
        ${item.locked ? '<span class="af-lock-badge">🔒</span>' : ''}
      `;
      if (item.label === 'Дом охотника') {
        const badge = document.createElement('span');
        badge.className = 'af-lock-badge';
        badge.style.cssText = 'display:none;background:#ca8a04;color:#fef9c3;font-size:10px;padding:1px 5px;border-radius:99px;';
        btn.appendChild(badge);
        this.cabinBountyBadgeEl = badge;
      }
      btn.onmouseenter = () => { this.footerHint.textContent = item.hint; };
      btn.onclick = () => {
        if (item.locked) {
          this.footerHint.textContent = item.hint;
          return;
        }
        item.onClick?.();
      };
      row.appendChild(btn);
    }
    wrap.append(lbl, row);
    return wrap;
  }

  setVisible(visible: boolean): void {
    this.element.style.display = visible ? 'flex' : 'none';
  }

  sync(state: GameState, onlinePlayers: readonly OnlinePlayerPresence[] = []): void {
    this.moneyEl.textContent = `👛 ${state.player.money} ₽`;
    this.clockEl.textContent = `⏱️ ${formatSimClock(state.player.simHour)}`;
    const wd = WEEKDAYS_RU[(state.player.simDay - 1) % 7] ?? 'Воскресенье';
    this.dayEl.textContent = `День ${state.player.simDay} · ${wd}`;
    const bountyReady = countEligibleBountyFish(state.keepnet, state.player.simDay, state.bountyProgress);
    if (this.cabinBountyBadgeEl) {
      this.cabinBountyBadgeEl.style.display = bountyReady > 0 ? 'inline-block' : 'none';
      this.cabinBountyBadgeEl.textContent = `📋 ${bountyReady}`;
    }
    const statusHtml = `<div>${getWeatherEmoji(state.weather.condition)} ${getWeatherLabelRu(state.weather.condition)} · ${state.weather.pressureMmHg.toFixed(0)} мм</div><div>Садок: <b>${state.keepnet.length} шт</b></div><div>Еда: <b>${Math.round(state.player.hunger)}%</b> · Вода: <b>${Math.round(state.player.thirst)}%</b></div><div>Бодрость: <b>${Math.round(state.player.energy)}%</b></div>`;
    if (statusHtml !== this.lastStatusHtml) {
      this.lastStatusHtml = statusHtml;
      this.statusEl.innerHTML = statusHtml;
    }
    const onlineKey = onlinePlayers
      .map((p) => `${p.sessionId}:${p.isRegistered ? 1 : 0}:${p.playerName}:${p.currentNodeId}:${Math.floor(p.simHour * 12)}`)
      .join('|');
    if (onlineKey === this.lastOnlineKey && this.onlineListEl.childElementCount > 0) return;
    this.lastOnlineKey = onlineKey;
    this.onlineTitleEl.textContent = `👥 Игроки на базе и водоёмах (${onlinePlayers.length})`;
    if (onlinePlayers.length === 0) {
      this.onlineListEl.innerHTML = '<div style="font-size:11px;color:#cbd5e1;">Пока вы один на сервере — пригласите друзей!</div>';
    } else {
      const frag = document.createDocumentFragment();
      for (const p of onlinePlayers) {
        const loc = this.catalogs.region.nodes.find((n) => n.id === p.currentNodeId)?.name ?? p.currentNodeId;
        const row = document.createElement('div');
        row.className = 'af-base-online-row';
        const left = document.createElement('b');
        left.textContent = `${p.isRegistered ? '✓' : '○'} ${p.playerName}`;
        const right = document.createElement('span');
        right.style.color = '#fde68a';
        right.textContent = `${loc} · ${formatSimClock(p.simHour)}`;
        row.append(left, right);
        frag.appendChild(row);
      }
      this.onlineListEl.replaceChildren(frag);
    }
  }
}
