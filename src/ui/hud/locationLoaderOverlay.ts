/**
 * Full-viewport loading overlay shown while a destination waterbody photo is downloading,
 * so the previous location never lingers on screen during slow network transitions.
 */
import { isBackdropLoaded, preloadBackdrop } from '../../renderer/backdropLoader';

export interface LocationTransitionParams {
  readonly label: string;
  readonly backdropSrc?: string;
  readonly onCommit: () => void;
}

export class LocationLoaderOverlay {
  readonly element: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly subtitleEl: HTMLElement;
  private seq = 0;
  private busy = false;
  private destroyed = false;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'af-location-loader';
    this.element.setAttribute('role', 'status');
    this.element.setAttribute('aria-live', 'polite');

    const card = document.createElement('div');
    card.className = 'af-location-loader-card';

    const spinner = document.createElement('div');
    spinner.className = 'af-loc-spinner';
    spinner.setAttribute('aria-hidden', 'true');

    this.titleEl = document.createElement('div');
    this.titleEl.className = 'af-location-loader-title';
    this.titleEl.textContent = 'Переход на локацию...';

    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'af-location-loader-sub';
    this.subtitleEl.textContent = 'Загрузка водоёма и карты глубин...';

    card.append(spinner, this.titleEl, this.subtitleEl);
    this.element.appendChild(card);
  }

  isBusy(): boolean {
    return this.busy;
  }

  private setVisible(visible: boolean): void {
    this.element.classList.toggle('visible', visible);
  }

  async transitionTo(params: LocationTransitionParams): Promise<void> {
    if (this.destroyed) return;
    const seq = ++this.seq;

    if (!params.backdropSrc || isBackdropLoaded(params.backdropSrc)) {
      this.busy = false;
      this.setVisible(false);
      params.onCommit();
      return;
    }

    this.busy = true;
    this.titleEl.textContent = params.label || 'Переход на локацию';
    this.subtitleEl.textContent = 'Загрузка водоёма...';
    this.setVisible(true);

    await preloadBackdrop(params.backdropSrc);
    if (this.destroyed || seq !== this.seq) return;

    params.onCommit();

    if (typeof requestAnimationFrame === 'function') {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    if (this.destroyed || seq !== this.seq) return;

    this.busy = false;
    this.setVisible(false);
  }

  destroy(): void {
    this.destroyed = true;
    this.seq++;
    this.busy = false;
    this.element.remove();
  }
}
