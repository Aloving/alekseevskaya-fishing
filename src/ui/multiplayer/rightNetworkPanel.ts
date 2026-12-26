/**
 * Right-column collapsible multiplayer panel on the fishing screen:
 * Tabs: "Лог" (catches, trophies, breaks, releases), "Чат" (registered only), "Рядом" (same spot & time).
 */
import type { GameCatalogs } from '../../core/types';
import type { MultiplayerSnapshot, OnlinePlayerPresence } from '../../multiplayer/multiplayerTypes';
import { renderNetworkChatTab, renderNetworkLogTab, renderNetworkNearbyTab } from './networkPanelViews';

export interface RightNetworkPanelCallbacks {
  readonly onSendChat: (text: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
  readonly onPromptRegister: (reason: string) => void;
  readonly isRegistered: () => boolean;
  readonly getSelfContext: () => { sessionId: string; nodeId: string; simHour: number };
  readonly getNearbyPlayers: () => OnlinePlayerPresence[];
}

export class RightNetworkPanel {
  readonly element: HTMLElement;
  readonly mobileToggleBtn: HTMLButtonElement;
  private tab: 'log' | 'chat' | 'nearby' = 'log';
  private collapsed = false;
  private mobileOpen = false;
  private lastSnap: MultiplayerSnapshot | null = null;
  private lastRenderedNodeId = '';
  private lastBodyKey = '';
  private chatNotice = '';

  private readonly tabLogBtn: HTMLButtonElement;
  private readonly tabChatBtn: HTMLButtonElement;
  private readonly tabNearBtn: HTMLButtonElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly contentEl: HTMLElement;
  private readonly chatForm: HTMLFormElement;
  private readonly chatInput: HTMLInputElement;
  private readonly chatBanner: HTMLElement;
  private readonly statusDot: HTMLElement;

  constructor(private readonly catalogs: GameCatalogs, private readonly cb: RightNetworkPanelCallbacks) {
    this.element = document.createElement('aside');
    this.element.className = 'af-mp-panel';

    const head = document.createElement('div');
    head.className = 'af-olive-head';
    const titleWrap = document.createElement('span');
    titleWrap.style.cssText = 'display:flex;align-items:center;gap:5px;';
    this.statusDot = document.createElement('span');
    this.statusDot.className = 'af-mp-dot';
    titleWrap.append(this.statusDot, document.createTextNode('Сеть'));

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.className = 'af-olive-toggle';
    this.toggleBtn.textContent = '▲';
    this.toggleBtn.onclick = () => {
      if (this.mobileOpen) {
        this.mobileOpen = false;
        this.collapsed = false;
        this.element.classList.remove('mobile-open', 'collapsed');
        this.toggleBtn.textContent = '▲';
        return;
      }
      this.collapsed = !this.collapsed;
      this.element.classList.toggle('collapsed', this.collapsed);
      this.toggleBtn.textContent = this.collapsed ? '▼' : '▲';
    };
    head.append(titleWrap, this.toggleBtn);

    const body = document.createElement('div');
    body.className = 'af-mp-body';
    const tabs = document.createElement('div');
    tabs.className = 'af-mp-tabs';
    this.tabLogBtn = this.mkTab('📡 Лог', 'log');
    this.tabChatBtn = this.mkTab('💬 Чат', 'chat');
    this.tabNearBtn = this.mkTab('👥 Рядом', 'nearby');
    tabs.append(this.tabLogBtn, this.tabChatBtn, this.tabNearBtn);

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'af-mp-scroll';
    this.chatBanner = document.createElement('div');
    this.chatBanner.className = 'af-mp-notice';
    this.chatBanner.style.display = 'none';

    this.chatForm = document.createElement('form');
    this.chatForm.className = 'af-mp-chat-form';
    this.chatForm.style.display = 'none';
    this.chatInput = document.createElement('input');
    this.chatInput.type = 'text';
    this.chatInput.maxLength = 280;
    this.chatInput.placeholder = 'Сообщение на локацию...';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'af-btn primary';
    sendBtn.textContent = '➤';
    sendBtn.style.padding = '3px 8px';
    this.chatForm.append(this.chatInput, sendBtn);

    this.chatForm.onsubmit = async (e) => {
      e.preventDefault();
      const text = this.chatInput.value.trim();
      if (!text) return;
      this.chatInput.value = '';
      const res = await this.cb.onSendChat(text);
      if (!res.ok) {
        this.chatNotice = res.message ?? 'Не удалось отправить сообщение.';
        this.renderBody();
      } else {
        this.chatNotice = '';
      }
    };

    body.append(tabs, this.contentEl, this.chatBanner, this.chatForm);
    this.element.append(head, body);

    this.mobileToggleBtn = document.createElement('button');
    this.mobileToggleBtn.className = 'af-mp-mobile-pill';
    this.mobileToggleBtn.textContent = '📡 Лог / Чат';
    this.mobileToggleBtn.onclick = () => {
      this.mobileOpen = !this.mobileOpen;
      this.collapsed = false;
      this.element.classList.remove('collapsed');
      this.element.classList.toggle('mobile-open', this.mobileOpen);
      this.toggleBtn.textContent = '▲';
    };
  }

  private mkTab(label: string, key: 'log' | 'chat' | 'nearby'): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'af-mp-tab';
    b.textContent = label;
    b.onclick = () => { this.tab = key; this.chatNotice = ''; this.syncTabs(); this.renderBody(); };
    return b;
  }

  private syncTabs(): void {
    this.tabLogBtn.classList.toggle('active', this.tab === 'log');
    this.tabChatBtn.classList.toggle('active', this.tab === 'chat');
    this.tabNearBtn.classList.toggle('active', this.tab === 'nearby');
    const n = this.cb.getNearbyPlayers().length;
    const nearTxt = n > 0 ? `👥 Рядом (${n})` : '👥 Рядом';
    if (this.tabNearBtn.textContent !== nearTxt) this.tabNearBtn.textContent = nearTxt;
    const mobTxt = `📡 Сеть (${this.lastSnap?.onlinePlayers.length ?? 0})`;
    if (this.mobileToggleBtn.textContent !== mobTxt) this.mobileToggleBtn.textContent = mobTxt;
  }

  update(snap: MultiplayerSnapshot): void {
    this.lastSnap = snap;
    this.statusDot.dataset['online'] = snap.connected ? '1' : '0';
    this.statusDot.title = snap.connected ? 'Онлайн (SSE подключён)' : 'Переподключение...';
    this.syncTabs();
    this.renderBody();
  }

  refreshNearby(): void {
    const nodeChanged = this.cb.getSelfContext().nodeId !== this.lastRenderedNodeId;
    this.syncTabs();
    if (nodeChanged || this.tab === 'nearby' || this.tab === 'chat') this.renderBody();
  }

  private computeBodyKey(self: { nodeId: string; simHour: number }, nearby: readonly OnlinePlayerPresence[]): string {
    if (this.tab === 'log') {
      const evs = this.lastSnap?.networkEvents ?? [];
      const last = evs[evs.length - 1];
      return `log|${self.nodeId}|${evs.length}|${last?.id ?? 0}`;
    }
    if (this.tab === 'chat') {
      const msgs = this.lastSnap?.chatMessages ?? [];
      const last = msgs[msgs.length - 1];
      return `chat|${self.nodeId}|${msgs.length}|${last?.id ?? 0}|${this.chatNotice}|${this.cb.isRegistered() ? 1 : 0}`;
    }
    const nearSig = nearby.map((p) => `${p.sessionId}:${p.playerName}:${Math.floor(p.simHour * 4)}:${p.rodPhase}:${p.screen}`).join(',');
    return `nearby|${self.nodeId}|${Math.floor(self.simHour * 12)}|${this.lastSnap?.onlinePlayers.length ?? 0}|${nearSig}`;
  }

  private renderBody(): void {
    const self = this.cb.getSelfContext();
    const nearby = this.tab === 'nearby' ? this.cb.getNearbyPlayers() : [];
    const key = this.computeBodyKey(self, nearby);
    if (key === this.lastBodyKey) return;
    this.lastBodyKey = key;

    this.contentEl.innerHTML = '';
    this.chatForm.style.display = this.tab === 'chat' ? 'flex' : 'none';
    this.chatBanner.style.display = 'none';
    this.lastRenderedNodeId = self.nodeId;
    if (this.tab === 'log') {
      renderNetworkLogTab(this.contentEl, this.catalogs, this.lastSnap, self);
    } else if (this.tab === 'chat') {
      renderNetworkChatTab(this.contentEl, this.catalogs, this.lastSnap, self, {
        banner: this.chatBanner,
        isRegistered: this.cb.isRegistered(),
        notice: this.chatNotice,
        onPromptRegister: this.cb.onPromptRegister,
      });
    } else {
      renderNetworkNearbyTab(this.contentEl, this.catalogs, this.lastSnap, self, nearby);
    }
  }
}
