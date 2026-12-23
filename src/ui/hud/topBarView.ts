/**
 * Top HUD status bar (location, clock, weather/pressure, money, needs bars, nav buttons).
 */
import type { GameCatalogs, GameState } from '../../core/types';
import { getWeatherEmoji, getWeatherLabelRu } from '../../core/weather';
import { findWorldNode, formatSimClock } from '../../core/worldMap';

export interface TopBarCallbacks {
  readonly onMap: () => void;
  readonly onInventory: () => void;
  readonly onKeepnet: () => void;
  readonly onCamp: () => void;
  readonly onShop: () => void;
  readonly onSandbox: () => void;
  readonly onToggleMute: () => boolean;
  readonly onExit?: () => void;
}

export class TopBarView {
  readonly element: HTMLElement;
  private readonly locBadge: HTMLElement;
  private readonly clockPill: HTMLElement;
  private readonly weatherPill: HTMLElement;
  private readonly moneyPill: HTMLElement;
  private readonly hungerFill: HTMLElement;
  private readonly energyFill: HTMLElement;
  private readonly btnKeep: HTMLButtonElement;
  private readonly btnCamp: HTMLButtonElement;

  constructor(callbacks: TopBarCallbacks) {
    this.element = document.createElement('header');
    this.element.className = 'af-topbar';

    const left = document.createElement('div');
    left.className = 'af-top-group';
    this.locBadge = document.createElement('div');
    this.locBadge.className = 'af-loc-badge';
    this.clockPill = document.createElement('div');
    this.clockPill.className = 'af-pill';
    this.weatherPill = document.createElement('div');
    this.weatherPill.className = 'af-pill';
    this.moneyPill = document.createElement('div');
    this.moneyPill.className = 'af-pill money';

    const { wrap: hungerWrap, fill: hungerFill } = this.buildNeed('🍲', '#f59e0b');
    const { wrap: energyWrap, fill: energyFill } = this.buildNeed('⚡', '#22c55e');
    this.hungerFill = hungerFill;
    this.energyFill = energyFill;

    left.append(this.locBadge, this.clockPill, this.weatherPill, this.moneyPill, hungerWrap, energyWrap);

    const right = document.createElement('div');
    right.className = 'af-top-group';
    const mk = (text: string, cls: string, fn: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.className = cls;
      b.textContent = text;
      b.onclick = fn;
      return b;
    };

    this.btnKeep = mk('🐟 Садок [C]', 'af-btn', callbacks.onKeepnet);
    this.btnCamp = mk('⛺ Лагерь [T]', 'af-btn', callbacks.onCamp);
    const btnMute = mk('🔊', 'af-btn', () => {
      btnMute.textContent = callbacks.onToggleMute() ? '🔇' : '🔊';
    });

    right.append(
      mk('🗺️ Карта [M]', 'af-btn amber', callbacks.onMap),
      mk('🎒 Снасти [I]', 'af-btn', callbacks.onInventory),
      this.btnKeep,
      this.btnCamp,
      mk('🛒 Магазин', 'af-btn', callbacks.onShop),
      mk('🧪 Песочница', 'af-btn', callbacks.onSandbox),
      btnMute,
    );

    if (callbacks.onExit) {
      const exitFn = callbacks.onExit;
      right.appendChild(mk('↩ К глобусу', 'af-btn', exitFn));
    }

    this.element.append(left, right);
  }

  private buildNeed(icon: string, color: string): { wrap: HTMLElement; fill: HTMLElement } {
    const wrap = document.createElement('div');
    wrap.className = 'af-need';
    wrap.innerHTML = `<span>${icon}</span>`;
    const bar = document.createElement('div');
    bar.className = 'af-need-bar';
    const fill = document.createElement('div');
    fill.className = 'af-need-fill';
    fill.style.background = color;
    bar.appendChild(fill);
    wrap.appendChild(bar);
    return { wrap, fill };
  }

  sync(state: GameState, catalogs: GameCatalogs): void {
    const node = findWorldNode(catalogs.region, state.player.currentNodeId);
    this.locBadge.textContent = `📍 ${node?.name ?? state.player.currentNodeId}`;
    this.clockPill.textContent = `День ${state.player.simDay} · ${formatSimClock(state.player.simHour)}`;

    const dP = state.weather.pressureDelta6h;
    const trend = dP > 1.5 ? '↗' : dP < -1.5 ? '↘' : '→';
    this.weatherPill.textContent = `${getWeatherEmoji(state.weather.condition)} ${getWeatherLabelRu(state.weather.condition)} · ${state.weather.pressureMmHg.toFixed(0)} мм ${trend} · ${state.weather.windSpeedMps.toFixed(1)} м/с`;
    this.moneyPill.textContent = `💰 ${state.player.money} м.`;
    this.hungerFill.style.width = `${Math.round(state.player.hunger)}%`;
    this.energyFill.style.width = `${Math.round(state.player.energy)}%`;
    this.btnCamp.textContent = state.player.currentNodeId === 'home_cabin' ? '🏡 Домик [T]' : '⛺ Лагерь [T]';
    this.btnKeep.textContent = `🐟 Садок (${state.keepnet.length}) [C]`;
  }
}
