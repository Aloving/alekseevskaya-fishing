/**
 * Compact First-Fish Onboarding Coach Banner anchored at the bottom-center of the fishing stage.
 * Guides new players through Cast -> Strike -> Reel / Drag control for their first 3 catches,
 * then automatically hides (and can be dismissed anytime).
 */
import type { GameState } from '../../core/types';

type CoachTone = 'info' | 'strike' | 'fight' | 'danger';

interface CoachPrompt {
  readonly tone: CoachTone;
  readonly html: string;
}

const ONBOARDING_TARGET_CATCHES = 3;

function resolveCoachPrompt(state: GameState): CoachPrompt | null {
  const caught = state.player.totalCaughtCount;
  if (caught >= ONBOARDING_TARGET_CATCHES) return null;

  const slot = state.rigSlots[state.activeSlotIndex];
  const rs = state.rodStates[state.activeSlotIndex];

  if (rs.phase === 'strike') {
    return {
      tone: 'strike',
      html: '⚡ <b>ПОКЛЁВКА!</b> Нажмите <b>[Space]</b> или кликните по воде прямо сейчас!',
    };
  }

  if (rs.phase === 'nibble') {
    return {
      tone: 'info',
      html: '👀 <b>Рыба пробует наживку...</b> Подождите 1–2 сек до уверенной поклёвки, затем <b>[Space]</b>.',
    };
  }

  if (rs.phase === 'fighting') {
    const peak = Math.max(rs.lineLoadRatio, rs.rodLoadRatio);
    if (peak >= 0.8) {
      return {
        tone: 'danger',
        html: `⚠ <b>Красная зона!</b> Отпустите <b>[G]/[H]</b> на секунду или ослабьте фрикцион <b>[Q / −]</b> (сейчас ${slot.dragLevel}/10).`,
      };
    }
    return {
      tone: 'fight',
      html: `🎣 <b>Шаг 3/3 · Вываживание:</b> удерживайте <b>[G]</b> или <b>ЛКМ</b>. <b>[H]</b> ускоряет подтяжку, <b>[Q]/[E]</b> — фрикцион (${slot.dragLevel}/10).`,
    };
  }

  if (rs.phase === 'snagged') {
    return {
      tone: 'danger',
      html: '🪵 <b>Зацеп за корягу!</b> Жмите <b>[Space]</b> (отстрел) или <b>«Отцеп»</b> на панели снизу.',
    };
  }

  if (rs.phase === 'waiting') {
    return {
      tone: 'info',
      html: '⏳ <b>Шаг 2/3 · Ожидание:</b> следите за поплавком — как уйдёт под воду или в сторону, жмите <b>[Space]</b> или кликните.',
    };
  }

  if (caught === 0) {
    return {
      tone: 'info',
      html: '🎯 <b>Шаг 1/3 · Первый заброс:</b> кликните по воде ближе к берегу (крючок №10 + опарыш уже готовы).',
    };
  }

  return {
    tone: 'info',
    html: `🎯 <b>Освоение (${caught}/${ONBOARDING_TARGET_CATCHES}):</b> кликните по воде для заброса · <b>[Space]</b> подсечь · <b>[G]/ЛКМ</b> тянуть.`,
  };
}

export class OnboardingCoachBanner {
  readonly element: HTMLElement;
  private readonly textEl: HTMLElement;
  private dismissed = false;
  private lastKey = '';

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'af-coach-banner info';
    this.element.style.display = 'none';

    this.textEl = document.createElement('span');
    const closeBtn = document.createElement('button');
    closeBtn.className = 'af-olive-toggle';
    closeBtn.type = 'button';
    closeBtn.title = 'Скрыть подсказку новичка';
    closeBtn.textContent = '×';
    closeBtn.onclick = () => {
      this.dismissed = true;
      this.element.style.display = 'none';
    };

    this.element.append(this.textEl, closeBtn);
  }

  sync(state: GameState): void {
    if (this.dismissed) return;
    const prompt = resolveCoachPrompt(state);
    if (!prompt) {
      if (this.lastKey !== 'hidden') {
        this.lastKey = 'hidden';
        this.element.style.display = 'none';
      }
      return;
    }

    const key = `${prompt.tone}|${prompt.html}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.element.className = `af-coach-banner ${prompt.tone}`;
    this.textEl.innerHTML = prompt.html;
    this.element.style.display = 'flex';
  }

  destroy(): void {
    this.element.remove();
  }
}
