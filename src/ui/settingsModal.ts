/**
 * Settings & Player Session Modal (Настройка) in RR 1.6 style:
 * Fisherman profile / local session ID & PostgreSQL sync status,
 * Window aspect (4:3 vs fullscreen), Sound toggle, Fog-of-Depth overlay, Sandbox, and Save.
 */
import type { GameState } from '../core/types';
import type { SessionStatusSnapshot } from '../session/sessionManager';

export interface SettingsState {
  readonly fullscreen: boolean;
  readonly muted: boolean;
  readonly showDepthOverlay: boolean;
}

function formatSyncLabel(snap: SessionStatusSnapshot): string {
  if (snap.syncStatus === 'synced') return '🟢 Синхронизировано с БД';
  if (snap.syncStatus === 'syncing') return '🟡 Синхронизация...';
  if (snap.syncStatus === 'offline') return '⚪ Только локально (сервер недоступен)';
  return '⚪ Локальная сессия';
}

export function openSettingsModal(params: {
  root: HTMLElement;
  state: GameState;
  settings: SettingsState;
  getSession?: () => SessionStatusSnapshot;
  onRenamePlayer?: (name: string) => Promise<{ ok: boolean; name: string; synced: boolean }>;
  onToggleFullscreen: () => boolean;
  onToggleMute: () => boolean;
  onTestBell?: () => boolean;
  onToggleDepthOverlay: () => boolean;
  onOpenSandbox?: () => void;
  onSaveNow: () => void | Promise<boolean>;
  onBackToMenu: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, settings, onClose } = params;
  let cur = { ...settings };
  let noteText = '';
  let nameDraft = state.player.name || 'Рыбак';

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';
  modal.style.width = 'min(540px, 94vw)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.style.background = 'linear-gradient(180deg,#5b7436,#3f5224)';
  const h3 = document.createElement('h3');
  h3.textContent = '⚙️ Настройки и профиль (Алексеевская рыбалка 1.6)';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-wood-btn';
  closeBtn.textContent = 'Закрыть [Esc]';
  header.append(h3, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function buildProfileCard(): HTMLElement {
    const snap = params.getSession?.();
    const card = document.createElement('div');
    card.className = 'af-card';

    const title = document.createElement('h4');
    title.textContent = '👤 Профиль рыбака и сессия';
    card.appendChild(title);

    const nameRow = document.createElement('div');
    nameRow.className = 'af-row';
    nameRow.style.marginBottom = '8px';

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 32;
    input.value = nameDraft;
    input.placeholder = 'Имя рыбака';
    input.style.cssText =
      'flex:1;min-width:140px;padding:6px 10px;border-radius:6px;border:1px solid #3c5368;background:#0f1822;color:#e6eef7;font-size:13px;';
    input.oninput = () => { nameDraft = input.value; };

    const renameBtn = document.createElement('button');
    renameBtn.className = 'af-btn primary';
    renameBtn.textContent = 'Сменить имя';
    renameBtn.onclick = async () => {
      if (params.onRenamePlayer) {
        const res = await params.onRenamePlayer(nameDraft);
        if (!res.ok) {
          noteText = 'Введите непустое имя рыбака (до 32 символов).';
        } else {
          nameDraft = res.name;
          noteText = res.synced
            ? `Имя обновлено на «${res.name}» и сохранено в базе данных.`
            : `Имя обновлено на «${res.name}» локально (сервер пока недоступен).`;
        }
      } else {
        const cleaned = nameDraft.trim().slice(0, 32);
        if (cleaned) {
          state.player.name = cleaned;
          nameDraft = cleaned;
          noteText = `Имя обновлено на «${cleaned}».`;
        }
      }
      render();
    };
    nameRow.append(input, renameBtn);
    card.appendChild(nameRow);

    if (snap) {
      const metaRow = document.createElement('div');
      metaRow.className = 'af-row';
      metaRow.style.cssText = 'justify-content:space-between;font-size:11px;color:#93a7ba;gap:8px;';

      const info = document.createElement('div');
      info.innerHTML = `<div>ID сессии: <code style="color:#e2e8f0;">${snap.shortId}…</code> · Визитов: <b>${snap.visitsCount}</b></div>
        <div>${formatSyncLabel(snap)}</div>`;

      const copyBtn = document.createElement('button');
      copyBtn.className = 'af-btn';
      copyBtn.textContent = '📋 Копировать ID';
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(snap.sessionId);
          noteText = `ID сессии скопирован: ${snap.sessionId}`;
        } catch {
          noteText = `ID сессии: ${snap.sessionId}`;
        }
        render();
      };
      metaRow.append(info, copyBtn);
      card.appendChild(metaRow);
    }

    return card;
  }

  function render(): void {
    body.innerHTML = '';
    const profileCard = buildProfileCard();

    const card = document.createElement('div');
    card.className = 'af-card';

    const mkToggle = (label: string, active: boolean, fn: () => void): HTMLElement => {
      const row = document.createElement('div');
      row.className = 'af-row';
      row.style.justifyContent = 'space-between';
      const span = document.createElement('span');
      span.textContent = label;
      const btn = document.createElement('button');
      btn.className = active ? 'af-btn primary' : 'af-btn';
      btn.textContent = active ? 'Вкл' : 'Выкл';
      btn.onclick = fn;
      row.append(span, btn);
      return row;
    };

    card.append(
      mkToggle('Окно действия: классика 4:3 (960×720) / во весь экран', !cur.fullscreen, () => {
        cur = { ...cur, fullscreen: params.onToggleFullscreen() };
        render();
      }),
      mkToggle('Звуковые эффекты (плюх, колокольчик, фрикцион)', !cur.muted, () => {
        cur = { ...cur, muted: params.onToggleMute() };
        render();
      }),
      mkToggle('Показать слой разведки дна (Fog of Depth [O])', cur.showDepthOverlay, () => {
        cur = { ...cur, showDepthOverlay: params.onToggleDepthOverlay() };
        render();
      }),
    );

    const tools = document.createElement('div');
    tools.className = 'af-card';
    tools.innerHTML = `<h4>Инструменты и управление</h4>
      <div style="font-size:11px;color:#93a7ba;line-height:1.45;">
        <b>ЛКМ по воде</b> — заброс / тянуть рыбу · <b>Space</b> — подсечка / отстрел · <b>1/2/3</b> — выбор удочки · <b>G/H</b> — тянуть / подтяжка · <b>Q/E</b> — фрикцион · <b>R/F</b> — глубина · <b>M</b> — карта
      </div>`;
    const btnRow = document.createElement('div');
    btnRow.className = 'af-row';

    const bellBtn = document.createElement('button');
    bellBtn.className = 'af-btn';
    bellBtn.textContent = '🔔 Тест колокольчика';
    bellBtn.onclick = () => {
      const custom = params.onTestBell?.() ?? false;
      noteText = custom
        ? 'Проигран пользовательский звук донки (assets/sounds/ring.wav).'
        : 'Проигран синтез латунного бубенчика донки (можно подменить файлом public/assets/sounds/ring.wav).';
      render();
    };

    const saveBtn = document.createElement('button');
    saveBtn.className = 'af-btn primary';
    saveBtn.textContent = '💾 Сохранить сейчас';
    saveBtn.onclick = async () => {
      const synced = await params.onSaveNow();
      noteText = synced
        ? `Сохранено локально и в БД (День ${state.player.simDay}, поймано ${state.player.totalCaughtCount} рыб).`
        : `Сохранено локально (День ${state.player.simDay}, поймано ${state.player.totalCaughtCount} рыб).`;
      render();
    };

    const menuBtn = document.createElement('button');
    menuBtn.className = 'af-wood-btn';
    menuBtn.textContent = 'Главное меню';
    menuBtn.onclick = () => { backdrop.remove(); params.onBackToMenu(); };

    btnRow.append(bellBtn);
    if (params.getSession?.().isAdmin && params.onOpenSandbox) {
      const sbBtn = document.createElement('button');
      sbBtn.className = 'af-btn';
      sbBtn.textContent = '🧪 Редактор дна и песочница';
      sbBtn.onclick = () => { backdrop.remove(); params.onOpenSandbox?.(); };
      btnRow.append(sbBtn);
    }
    btnRow.append(saveBtn, menuBtn);
    tools.appendChild(btnRow);
    body.append(profileCard, card, tools);

    if (noteText) {
      const p = document.createElement('div');
      p.className = 'af-pill';
      p.style.borderColor = '#22c55e';
      p.textContent = noteText;
      body.appendChild(p);
    }
  }

  closeBtn.onclick = () => { backdrop.remove(); onClose(); };
  backdrop.onclick = (e) => { if (e.target === backdrop) { backdrop.remove(); onClose(); } };

  render();
  return () => backdrop.remove();
}
