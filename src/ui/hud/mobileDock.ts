/**
 * Mobile dock: replaces the cluster of tiny wooden nav buttons (Рюкзак / Настройка / Трофеи / Меню / компас / Сеть)
 * with three big round thumb targets — 🎒 backpack, 🥣 groundbait, ☰ menu sheet with the rest.
 * Hidden on desktop via CSS (`.af-mobile-dock { display: none }`), shown inside the mobile media query.
 */
export interface MobileDockCallbacks {
  readonly onOpenBackpack: () => void;
  readonly onThrowChum: () => void;
  readonly onOpenTrophies: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenMap: () => void;
  readonly onOpenNetwork: () => void;
  readonly onBackToMenu: () => void;
}

export class MobileDock {
  readonly element: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly trophyItem: HTMLButtonElement;
  private readonly onOutside = (e: Event): void => {
    if (!this.element.contains(e.target as Node)) this.setOpen(false);
  };

  constructor(cb: MobileDockCallbacks) {
    this.element = document.createElement('div');
    this.element.className = 'af-mobile-dock';

    const mkRound = (icon: string, label: string, fn: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'af-dock-btn';
      b.textContent = icon;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.onclick = () => { b.blur(); fn(); };
      return b;
    };

    this.sheet = document.createElement('div');
    this.sheet.className = 'af-mobile-sheet';
    const mkItem = (text: string, fn: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'af-sheet-item';
      b.textContent = text;
      b.onclick = () => { this.setOpen(false); fn(); };
      this.sheet.append(b);
      return b;
    };
    this.trophyItem = mkItem('🏆 Трофеи', cb.onOpenTrophies);
    mkItem('⚙️ Настройка', cb.onOpenSettings);
    mkItem('🧭 Карта', cb.onOpenMap);
    mkItem('📡 Сеть', cb.onOpenNetwork);
    mkItem('🏠 Главное меню', cb.onBackToMenu);

    this.menuBtn = mkRound('☰', 'Меню', () => this.setOpen(!this.sheet.classList.contains('open')));
    this.element.append(
      mkRound('🎒', 'Рюкзак', cb.onOpenBackpack),
      mkRound('🥣', 'Прикормка', cb.onThrowChum),
      this.menuBtn,
      this.sheet,
    );
  }

  setTrophies(count: number): void {
    const text = count > 0 ? `🏆 Трофеи (${count})` : '🏆 Трофеи';
    if (this.trophyItem.textContent !== text) this.trophyItem.textContent = text;
  }

  private setOpen(open: boolean): void {
    this.sheet.classList.toggle('open', open);
    this.menuBtn.classList.toggle('active', open);
    if (open) document.addEventListener('pointerdown', this.onOutside, true);
    else document.removeEventListener('pointerdown', this.onOutside, true);
  }
}
