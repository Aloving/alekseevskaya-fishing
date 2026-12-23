/**
 * Iconic Russian Fishing 1.6 Main Menu Screen (Screenshot #2):
 * Summer Buzuluk background, golden fishhook emblem, wallet balance,
 * semicircle of 8 carved dark-wood tiles, locked network tile, and roach banner.
 */
import type { GameState } from '../../core/types';
import type { SessionStatusSnapshot } from '../../session/sessionManager';
import { renderFishSvg } from '../fishArt';

export interface MainMenuCallbacks {
  readonly onOpenMap: () => void;
  readonly onOpenBase: () => void;
  readonly onOpenTrophies: () => void;
  readonly onOpenBackpack: () => void;
  readonly onOpenSandbox: () => void;
  readonly onOpenSettings?: () => void;
  readonly onOpenPlayerMenu?: () => void;
  readonly onSaveGame: () => void;
  readonly onContinueFishing: () => void;
  readonly onExit?: () => void;
}

interface MenuTileDef {
  readonly icon: string;
  readonly label: string;
  readonly hint: string;
  readonly xPct: number;
  readonly yPct: number;
  readonly locked?: boolean;
  readonly action?: () => void;
}

const HOOK_SVG = `<svg viewBox="0 0 64 78" width="54" height="64" fill="none">
  <path d="M40 10 C40 36, 40 52, 26 56 C14 59, 10 46, 17 38 L22 43" stroke="#facc15" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="40" cy="8" r="4.5" stroke="#facc15" stroke-width="3.5"/>
  <path d="M30 22 C44 26, 48 42, 34 52 C24 60, 14 54, 16 42" stroke="#eab308" stroke-width="2.2" opacity="0.65"/>
</svg>`;

export class MainMenuScreen {
  readonly element: HTMLElement;
  private readonly walletAmt: HTMLElement;
  private readonly profileBtn: HTMLButtonElement;
  private readonly profileNameEl: HTMLElement;
  private readonly syncDotEl: HTMLElement;
  private readonly hintLabel: HTMLElement;
  private latestSession: SessionStatusSnapshot | null = null;

  constructor(cb: MainMenuCallbacks) {
    this.element = document.createElement('section');
    this.element.className = 'af-full-screen';
    this.element.style.backgroundImage = "url('./assets/ui/main_menu_bg.jpg')";

    const top = document.createElement('div');
    top.className = 'af-menu-top';

    const brand = document.createElement('div');
    brand.className = 'af-menu-brand';
    brand.innerHTML = `
      ${HOOK_SVG}
      <div>
        <h1 class="af-menu-title">АЛЕКСЕЕВСКАЯ<br/><span>РЫБАЛКА</span></h1>
      </div>
      <div class="af-menu-ver">1.6</div>
    `;

    const topRight = document.createElement('div');
    topRight.className = 'af-menu-top-right';

    this.profileBtn = document.createElement('button');
    this.profileBtn.className = 'af-profile-pill';
    this.syncDotEl = document.createElement('span');
    this.syncDotEl.className = 'af-sync-dot';
    this.profileNameEl = document.createElement('span');
    this.profileBtn.append(document.createTextNode('👤 '), this.profileNameEl, this.syncDotEl);
    this.profileBtn.onmouseenter = () => {
      const s = this.latestSession;
      this.hintLabel.textContent = s
        ? `Сессия #${s.shortId} (визитов: ${s.visitsCount}) · Нажмите, чтобы сменить имя рыбака или проверить синхронизацию`
        : 'Профиль рыбака и настройки сессии';
    };
    this.profileBtn.onclick = () => (cb.onOpenPlayerMenu ?? cb.onOpenSettings)?.();

    const wallet = document.createElement('div');
    wallet.className = 'af-wallet-pill';
    this.walletAmt = document.createElement('span');
    wallet.append(this.walletAmt, document.createTextNode(' 👛'));
    topRight.append(this.profileBtn, wallet);
    top.append(brand, topRight);

    const arc = document.createElement('div');
    arc.className = 'af-menu-arc';

    const tiles: readonly MenuTileDef[] = [
      { icon: '🧭', label: 'Водоёмы', hint: '2.5D-карта станицы Алексеевской — выбор водоёма', xPct: 50, yPct: 16, action: cb.onOpenMap },
      { icon: '🐟', label: 'Трофеи', hint: 'Садок, личные рекорды и 14 видов рыб', xPct: 24, yPct: 30, action: cb.onOpenTrophies },
      { icon: '🏡', label: 'База', hint: 'Станичный рыболовный клуб — магазин, продажа, турниры, домик', xPct: 76, yPct: 30, action: cb.onOpenBase },
      { icon: '🎒', label: 'Рюкзак', hint: 'Снасти, сборка 3 удилищ, глубина, еда и вода', xPct: 14, yPct: 54, action: cb.onOpenBackpack },
      { icon: '🧪', label: 'Экосистема', hint: 'Редактор карт дна и песочница экосистемы', xPct: 86, yPct: 54, action: cb.onOpenSandbox },
      { icon: '👤', label: 'Игрок / Сеть', hint: 'Выбор ника, регистрация, вход и доступ к общему чату', xPct: 25, yPct: 77, action: cb.onOpenPlayerMenu ?? cb.onOpenSettings },
      {
        icon: '💾',
        label: 'Сохранить',
        hint: 'Сохранить прогресс рыбака локально и в облако',
        xPct: 75,
        yPct: 77,
        action: () => {
          cb.onSaveGame();
          this.hintLabel.textContent = '💾 Прогресс сохранён!';
        },
      },
      { icon: '🎣', label: cb.onExit ? 'Выход' : 'На рыбалку', hint: cb.onExit ? 'Вернуться к глобусу Lemon Boards' : 'Сразу на берег выбранного водоёма', xPct: 50, yPct: 83, action: cb.onExit ?? cb.onContinueFishing },
    ];

    for (const t of tiles) {
      const btn = document.createElement('button');
      btn.className = t.locked ? 'af-wood-tile locked' : 'af-wood-tile';
      btn.style.left = `${t.xPct}%`;
      btn.style.top = `${t.yPct}%`;
      btn.innerHTML = `<span class="af-wood-tile-ico">${t.icon}</span><span class="af-wood-tile-lbl">${t.label}</span>`;
      btn.onmouseenter = () => { this.hintLabel.textContent = t.hint; };
      btn.onclick = () => {
        if (t.locked) {
          this.hintLabel.textContent = '🔒 Сетевая игра и онлайн-рекорды пока заблокированы (этап 2).';
          return;
        }
        t.action?.();
      };
      arc.appendChild(btn);
    }

    const banner = document.createElement('div');
    banner.className = 'af-menu-banner';
    const bLeft = document.createElement('div');
    this.hintLabel = document.createElement('div');
    this.hintLabel.style.cssText = 'font-size:13px;font-weight:800;color:#0f172a;';
    this.hintLabel.textContent = 'Выберите водоём на карте или зайдите на Базу (домик)';
    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:11px;color:#334155;';
    sub.textContent = 'Alekseevskaya Fishing · Рыболовный симулятор · Волгоградская обл., р. Бузулук';
    bLeft.append(this.hintLabel, sub);

    const bRight = document.createElement('div');
    bRight.innerHTML = renderFishSvg('roach', 135);
    banner.append(bLeft, bRight);

    this.element.append(top, arc, banner);
  }

  setVisible(visible: boolean): void {
    this.element.style.display = visible ? 'flex' : 'none';
  }

  sync(state: GameState, session?: SessionStatusSnapshot, onlineCount?: number): void {
    this.walletAmt.textContent = `${state.player.money} ₽`;
    const badge = session?.isRegistered ? ' ✓' : '';
    this.profileNameEl.textContent = `${state.player.name || session?.playerName || 'Рыбак'}${badge}`;
    if (typeof onlineCount === 'number') {
      this.profileBtn.title = `Онлайн на сервере: ${onlineCount} · Нажмите для меню игрока`;
    }
    if (session) {
      this.latestSession = session;
      this.syncDotEl.dataset['status'] = session.syncStatus;
      this.syncDotEl.title =
        session.syncStatus === 'synced'
          ? `Синхронизировано с сервером (ID ${session.shortId})`
          : session.syncStatus === 'syncing'
            ? 'Синхронизация сессии...'
            : 'Локальное сохранение (сервер недоступен)';
    }
  }
}
