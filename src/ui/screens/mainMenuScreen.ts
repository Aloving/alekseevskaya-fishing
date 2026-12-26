/**
 * Iconic Russian Fishing 1.6 Main Menu Screen (Screenshot #2):
 * Summer Buzuluk background, golden fishhook emblem, wallet balance,
 * semicircle of 8 carved dark-wood tiles, locked network tile, and Cossacks caricature banner.
 */
import type { GameState } from '../../core/types';
import type { SessionStatusSnapshot } from '../../session/sessionManager';
import type { UpdatesSnapshot } from '../../session/updatesClient';
import { renderCossacksCaricatureSvg } from '../cossacksArt';
import {
  MENU_HOOK_SVG,
  MENU_ICON_ADMIN_SVG,
  MENU_ICON_PROFILE_SVG,
  MENU_ICON_UPDATES_SVG,
  MENU_ICON_WALLET_SVG,
  MENU_TILE_ICONS,
  type MenuTileIconKey,
} from './mainMenuIcons';

export interface MainMenuCallbacks {
  readonly onOpenMap: () => void;
  readonly onOpenBase: () => void;
  readonly onOpenTrophies: () => void;
  readonly onOpenBackpack: () => void;
  readonly onOpenSandbox: () => void;
  readonly onOpenUpdates?: () => void;
  readonly onOpenSettings?: () => void;
  readonly onOpenPlayerMenu?: () => void;
  readonly onSaveGame: () => void;
  readonly onContinueFishing: () => void;
  readonly onExit?: () => void;
}

interface MenuTileDef {
  readonly iconKey: MenuTileIconKey;
  readonly label: string;
  readonly hint: string;
  readonly xPct: number;
  readonly yPct: number;
  readonly guestXPct?: number;
  readonly guestYPct?: number;
  readonly adminOnly?: boolean;
  readonly locked?: boolean;
  readonly action?: () => void;
}

export class MainMenuScreen {
  readonly element: HTMLElement;
  private readonly walletAmt: HTMLElement;
  private readonly updatesBtn: HTMLButtonElement;
  private readonly updatesDotEl: HTMLElement;
  private readonly profileBtn: HTMLButtonElement;
  private readonly profileNameEl: HTMLElement;
  private readonly profileBadgeEl: HTMLElement;
  private readonly syncDotEl: HTMLElement;
  private readonly hintLabel: HTMLElement;
  private readonly tileEntries: Array<{ def: MenuTileDef; el: HTMLButtonElement }> = [];
  private lastAdminVisible: boolean | null = null;
  private lastBadgeKey = '';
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
      ${MENU_HOOK_SVG}
      <div>
        <h1 class="af-menu-title">АЛЕКСЕЕВСКАЯ<br/><span>РЫБАЛКА</span></h1>
      </div>
      <div class="af-menu-ver">1.6</div>
    `;

    const topRight = document.createElement('div');
    topRight.className = 'af-menu-top-right';

    this.updatesBtn = document.createElement('button');
    this.updatesBtn.type = 'button';
    this.updatesBtn.className = 'af-updates-pill';
    this.updatesBtn.innerHTML = `${MENU_ICON_UPDATES_SVG}<span>Обновления</span>`;
    this.updatesDotEl = document.createElement('span');
    this.updatesDotEl.className = 'af-unread-dot';
    this.updatesBtn.append(this.updatesDotEl);
    const showUpdatesHint = () => {
      this.hintLabel.textContent = 'Доска обновлений клуба: патчи, баланс и события от администрации';
    };
    this.updatesBtn.onmouseenter = showUpdatesHint;
    this.updatesBtn.onfocus = showUpdatesHint;
    this.updatesBtn.onclick = () => cb.onOpenUpdates?.();

    this.profileBtn = document.createElement('button');
    this.profileBtn.className = 'af-profile-pill';
    this.profileBtn.innerHTML = MENU_ICON_PROFILE_SVG;
    this.syncDotEl = document.createElement('span');
    this.syncDotEl.className = 'af-sync-dot';
    this.profileNameEl = document.createElement('span');
    this.profileBadgeEl = document.createElement('span');
    this.profileBadgeEl.className = 'af-profile-badge';
    this.profileBtn.append(this.profileNameEl, this.profileBadgeEl, this.syncDotEl);
    const showProfileHint = () => {
      const s = this.latestSession;
      this.hintLabel.textContent = s
        ? `Сессия #${s.shortId} (визитов: ${s.visitsCount}) · профиль`
        : 'Профиль рыбака и настройки сессии';
    };
    this.profileBtn.onmouseenter = showProfileHint;
    this.profileBtn.onfocus = showProfileHint;
    this.profileBtn.onclick = () => (cb.onOpenPlayerMenu ?? cb.onOpenSettings)?.();

    const wallet = document.createElement('div');
    wallet.className = 'af-wallet-pill';
    this.walletAmt = document.createElement('span');
    const walletIco = document.createElement('span');
    walletIco.className = 'af-pill-ico-wrap';
    walletIco.innerHTML = MENU_ICON_WALLET_SVG;
    wallet.append(this.walletAmt, walletIco);
    topRight.append(this.updatesBtn, this.profileBtn, wallet);
    top.append(brand, topRight);

    const arc = document.createElement('div');
    arc.className = 'af-menu-arc';

    const tiles: readonly MenuTileDef[] = [
      { iconKey: 'waterbodies', label: 'Водоёмы', hint: 'Карта станицы Алексеевской и выбор водоёма', xPct: 50, yPct: 16, guestXPct: 50, guestYPct: 16, action: cb.onOpenMap },
      { iconKey: 'trophies', label: 'Садок', hint: 'Садок, личные рекорды и 14 видов рыб', xPct: 24, yPct: 30, guestXPct: 22, guestYPct: 29, action: cb.onOpenTrophies },
      { iconKey: 'base', label: 'База', hint: 'Рыболовный клуб: магазин, продажа и домик', xPct: 76, yPct: 30, guestXPct: 78, guestYPct: 29, action: cb.onOpenBase },
      { iconKey: 'backpack', label: 'Рюкзак', hint: 'Снасти, сборка удилищ, еда и вода', xPct: 14, yPct: 54, guestXPct: 15, guestYPct: 58, action: cb.onOpenBackpack },
      { iconKey: 'ecosystem', label: 'Экосистема', hint: 'Редактор карт дна и песочница (админ)', xPct: 86, yPct: 54, adminOnly: true, action: cb.onOpenSandbox },
      { iconKey: 'player', label: 'Игрок / Сеть', hint: 'Ник, вход, профиль и доступ к чату', xPct: 25, yPct: 77, guestXPct: 34, guestYPct: 81, action: cb.onOpenPlayerMenu ?? cb.onOpenSettings },
      {
        iconKey: 'save',
        label: 'Сохранить',
        hint: 'Сохранить прогресс локально и в облако',
        xPct: 75,
        yPct: 77,
        guestXPct: 85,
        guestYPct: 58,
        action: () => {
          cb.onSaveGame();
          this.hintLabel.textContent = '✓ Прогресс сохранён!';
        },
      },
      {
        iconKey: cb.onExit ? 'exit' : 'fishing',
        label: cb.onExit ? 'Выход' : 'На рыбалку',
        hint: cb.onExit ? 'Вернуться к глобусу Lemon Boards' : 'Сразу на берег выбранного водоёма',
        xPct: 50,
        yPct: 83,
        guestXPct: 66,
        guestYPct: 81,
        action: cb.onExit ?? cb.onContinueFishing,
      },
    ];

    for (const t of tiles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = t.locked ? 'af-wood-tile locked' : 'af-wood-tile';
      btn.innerHTML =
        `<span class="af-wood-tile-ico">${MENU_TILE_ICONS[t.iconKey]}</span>` +
        `<span class="af-wood-tile-lbl">${t.label}</span>`;
      const showTileHint = () => { this.hintLabel.textContent = t.hint; };
      btn.onmouseenter = showTileHint;
      btn.onfocus = showTileHint;
      btn.onclick = () => {
        if (t.locked) {
          this.hintLabel.textContent = 'Сетевая игра пока недоступна';
          return;
        }
        t.action?.();
      };
      arc.appendChild(btn);
      this.tileEntries.push({ def: t, el: btn });
    }
    this.applyTileLayout(false);

    const banner = document.createElement('div');
    banner.className = 'af-menu-banner';
    const bLeft = document.createElement('div');
    bLeft.className = 'af-menu-banner-copy';
    this.hintLabel = document.createElement('div');
    this.hintLabel.className = 'af-menu-hint';
    this.hintLabel.textContent = 'Выберите водоём или зайдите на Базу';
    const sub = document.createElement('div');
    sub.className = 'af-menu-sub';
    sub.textContent = 'Alekseevskaya Fishing · Волгоградская обл., р. Бузулук';
    bLeft.append(this.hintLabel, sub);

    const bRight = document.createElement('div');
    bRight.className = 'af-menu-cossacks';
    bRight.title = '«Казаки на лавочке» — местная достопримечательность станицы Алексеевской';
    bRight.innerHTML = renderCossacksCaricatureSvg(168);
    bRight.onmouseenter = () => {
      this.hintLabel.textContent = '«Казаки на лавочке» — символ ст. Алексеевской';
    };
    banner.append(bLeft, bRight);

    this.element.append(top, arc, banner);
  }

  private applyTileLayout(isAdmin: boolean): void {
    if (this.lastAdminVisible === isAdmin) return;
    this.lastAdminVisible = isAdmin;
    for (const { def, el } of this.tileEntries) {
      if (def.adminOnly) {
        el.style.display = isAdmin ? '' : 'none';
      }
      const x = isAdmin ? def.xPct : (def.guestXPct ?? def.xPct);
      const y = isAdmin ? def.yPct : (def.guestYPct ?? def.yPct);
      el.style.left = `${x}%`;
      el.style.top = `${y}%`;
    }
  }

  setVisible(visible: boolean): void {
    this.element.style.display = visible ? 'flex' : 'none';
  }

  syncUpdates(snap: UpdatesSnapshot): void {
    this.updatesDotEl.classList.toggle('visible', snap.hasUnread);
    const latest = snap.updates[0];
    this.updatesBtn.title = latest
      ? `Последнее обновление: ${latest.title}${snap.hasUnread ? ' (есть непрочитанное)' : ''}`
      : 'Доска обновлений для игроков';
  }

  sync(state: GameState, session?: SessionStatusSnapshot, onlineCount?: number): void {
    const moneyTxt = `${state.player.money} ₽`;
    if (this.walletAmt.textContent !== moneyTxt) this.walletAmt.textContent = moneyTxt;
    const isAdmin = Boolean(session?.isAdmin);
    this.applyTileLayout(isAdmin);
    const nameTxt = state.player.name || session?.playerName || 'Рыбак';
    if (this.profileNameEl.textContent !== nameTxt) this.profileNameEl.textContent = nameTxt;
    const badgeKey = isAdmin ? 'admin' : session?.isRegistered ? 'reg' : 'guest';
    if (badgeKey !== this.lastBadgeKey) {
      this.lastBadgeKey = badgeKey;
      if (isAdmin) this.profileBadgeEl.innerHTML = MENU_ICON_ADMIN_SVG;
      else this.profileBadgeEl.textContent = session?.isRegistered ? '✓' : '';
    }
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
