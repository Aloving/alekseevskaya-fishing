/**
 * Floating Groundbait Spot-Selection Prompt & Notification Toast overlay for the fishing stage.
 * Shows clear feedback when no groundbait is selected (with direct button to Backpack mixer)
 * and guides the player while choosing a water spot to throw groundbait.
 */
import type { GameController } from '../../app/gameController';
import { sampleBathymetry } from '../../core/bathymetry';
import type { PreparedGroundbait } from '../../core/types';

export class ChumOverlayController {
  readonly element: HTMLElement;
  private targeting = false;
  private toastTimer: number | null = null;
  private toastEl: HTMLElement | null = null;
  private targetEl: HTMLElement | null = null;

  constructor(private readonly onModeChanged: (active: boolean) => void) {
    this.element = document.createElement('div');
    this.element.className = 'af-chum-overlay';
  }

  isTargeting(): boolean {
    return this.targeting;
  }

  toggle(
    ctrl: GameController,
    onOpenGroundbait: () => void,
    onCancelOtherModes?: () => void,
  ): boolean {
    if (this.targeting) {
      this.cancel();
      return false;
    }

    const wbId = ctrl.getActiveWaterbodyId();
    if (!wbId) {
      const msg = 'Прикормку можно бросать только на водоёме.';
      this.showToast(msg, 'warn');
      return false;
    }

    const mix = ctrl.getSelectedGroundbait();
    if (!mix) {
      const hasAny = ctrl.state.preparedGroundbaits.some((m) => m.portions > 0);
      const msg = hasAny
        ? 'Прикормка не выбрана! Выберите собранную прикормку в рюкзаке [I].'
        : 'Прикормка не выбрана! Соберите и выберите прикормку в рюкзаке [I].';
      if (ctrl.state.eventFeed[0] !== msg) {
        ctrl.state.eventFeed.unshift(msg);
      }
      this.showToast(msg, 'warn', {
        label: '🎒 Собрать прикормку',
        onClick: () => {
          this.clearToast();
          onOpenGroundbait();
        },
      });
      return false;
    }

    onCancelOtherModes?.();
    this.clearToast();
    this.targeting = true;
    this.renderTargetBar(mix);
    this.onModeChanged(true);
    return true;
  }

  throwAt(ctrl: GameController, nx: number, ny: number): boolean {
    const wbId = ctrl.getActiveWaterbodyId();
    const baked = wbId ? ctrl.getBaked(wbId) : null;
    const res = ctrl.throwChumAt(nx, ny);
    this.cancel();

    if (res.ok) {
      const depthTxt = baked ? ` (гл. ${sampleBathymetry(baked, nx, ny).depthMeters.toFixed(1)} м)` : '';
      this.showToast(`🥣 ${res.message}${depthTxt}`, 'ok');
      return true;
    }
    this.showToast(`⚠ ${res.message}`, 'warn');
    return false;
  }

  cancel(): void {
    if (!this.targeting && !this.targetEl) return;
    this.targeting = false;
    this.targetEl?.remove();
    this.targetEl = null;
    this.onModeChanged(false);
  }

  sync(ctrl: GameController): void {
    if (!this.targeting) return;
    const mix = ctrl.getSelectedGroundbait();
    if (!mix) {
      this.cancel();
      return;
    }
    this.renderTargetBar(mix);
  }

  destroy(): void {
    this.clearToast();
    this.cancel();
    this.element.remove();
  }

  private renderTargetBar(mix: PreparedGroundbait): void {
    if (!this.targetEl) {
      this.targetEl = document.createElement('div');
      this.targetEl.className = 'af-chum-banner targeting';
      this.element.appendChild(this.targetEl);
    }
    this.targetEl.innerHTML = '';
    const txt = document.createElement('span');
    txt.innerHTML = `🥣 <b>Выбор места:</b> «${mix.name}» (×${mix.portions} ш.) — кликните по воде · ПКМ / Esc — отмена`;
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'af-wood-btn';
    cancelBtn.type = 'button';
    cancelBtn.style.padding = '2px 8px';
    cancelBtn.textContent = 'Отмена';
    cancelBtn.onclick = () => this.cancel();
    this.targetEl.append(txt, cancelBtn);
  }

  private showToast(
    message: string,
    tone: 'warn' | 'ok',
    action?: { readonly label: string; readonly onClick: () => void },
  ): void {
    this.clearToast();
    const box = document.createElement('div');
    box.className = `af-chum-banner ${tone}`;
    const txt = document.createElement('span');
    txt.textContent = tone === 'warn' && !message.startsWith('⚠') ? `⚠ ${message}` : message;
    box.appendChild(txt);

    if (action) {
      const btn = document.createElement('button');
      btn.className = 'rr-green-btn';
      btn.type = 'button';
      btn.style.padding = '2px 9px';
      btn.textContent = action.label;
      btn.onclick = action.onClick;
      box.appendChild(btn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.className = 'af-olive-toggle';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.onclick = () => this.clearToast();
    box.appendChild(closeBtn);

    this.toastEl = box;
    this.element.appendChild(box);
    this.toastTimer = window.setTimeout(() => this.clearToast(), tone === 'warn' ? 6000 : 3500);
  }

  private clearToast(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastEl?.remove();
    this.toastEl = null;
  }
}
