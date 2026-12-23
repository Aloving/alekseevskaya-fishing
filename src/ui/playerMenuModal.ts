/**
 * Player Menu & Painless Local Registration / Login modal (nickname + password, zero OAuth).
 * Allows guests to rename immediately or register/login to unlock chat and cross-device saves.
 */
import type { GameState } from '../core/types';
import type { AuthApiResult } from '../session/authClient';
import type { SessionStatusSnapshot } from '../session/sessionManager';

const ERROR_TEXT: Record<string, string> = {
  USERNAME_TAKEN: 'Этот ник уже занят. Попробуйте другой или перейдите во вкладку «Вход».',
  INVALID_CREDENTIALS: 'Неверный ник или пароль.',
  INVALID_USERNAME: 'Введите корректный ник (2–24 символа).',
  INVALID_USERNAME_LENGTH: 'Ник должен быть от 2 до 24 символов.',
  INVALID_PASSWORD: 'Введите пароль (4–64 символа).',
  INVALID_PASSWORD_LENGTH: 'Пароль должен быть от 4 до 64 символов.',
  OFFLINE: 'Сервер сейчас недоступен. Ваш прогресс сохраняется локально в браузере.',
};

export interface PlayerMenuParams {
  readonly root: HTMLElement;
  readonly state: GameState;
  readonly getSession: () => SessionStatusSnapshot;
  readonly reasonBanner?: string;
  readonly onRenameGuest: (name: string) => Promise<{ ok: boolean; name: string; synced: boolean }>;
  readonly onRegister: (username: string, password: string) => Promise<AuthApiResult>;
  readonly onLogin: (username: string, password: string) => Promise<AuthApiResult>;
  readonly onLogout: () => Promise<void>;
  readonly onForceSync: () => Promise<boolean>;
  readonly onClose: () => void;
}

export function openPlayerMenuModal(params: PlayerMenuParams): () => void {
  const { root, state, getSession, onClose } = params;
  let activeTab: 'register' | 'login' = 'register';
  let statusMsg = '';
  let statusTone: 'ok' | 'err' | 'info' = 'info';
  let busy = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';
  modal.style.width = 'min(480px, 95vw)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.style.background = 'linear-gradient(180deg,#5b7436,#3f5224)';
  const h3 = document.createElement('h3');
  h3.textContent = '👤 Меню игрока и регистрация';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-wood-btn';
  closeBtn.textContent = 'Закрыть';
  header.append(h3, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function setStatus(msg: string, tone: 'ok' | 'err' | 'info'): void {
    statusMsg = msg;
    statusTone = tone;
    render();
  }

  function mkInput(type: string, placeholder: string, val = ''): HTMLInputElement {
    const inp = document.createElement('input');
    inp.type = type;
    inp.value = val;
    inp.placeholder = placeholder;
    inp.autocomplete = type === 'password' ? 'new-password' : 'username';
    inp.style.cssText =
      'width:100%;padding:8px 10px;border-radius:6px;border:1px solid #3c5368;background:#0f1822;color:#e6eef7;font-size:14px;';
    return inp;
  }

  function render(): void {
    const snap = getSession();
    body.innerHTML = '';

    if (params.reasonBanner && !snap.isRegistered) {
      const rb = document.createElement('div');
      rb.className = 'af-mp-notice';
      rb.textContent = params.reasonBanner;
      body.appendChild(rb);
    }

    const summary = document.createElement('div');
    summary.className = 'af-card';
    const sumRow = document.createElement('div');
    sumRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;';
    const sumLeft = document.createElement('div');
    const sumName = document.createElement('div');
    sumName.style.cssText = 'font-weight:800;font-size:15px;color:#fef3c7;';
    sumName.textContent = state.player.name || snap.playerName;
    const sumMeta = document.createElement('div');
    sumMeta.style.cssText = 'font-size:11px;color:#93a7ba;';
    sumMeta.textContent = `Сессия #${snap.shortId} · Поймано: ${state.player.totalCaughtCount} · ${state.player.money} ₽`;
    sumLeft.append(sumName, sumMeta);
    const sumBadge = document.createElement('span');
    sumBadge.className = `af-badge-pill ${snap.isRegistered ? 'reg' : 'guest'}`;
    sumBadge.textContent = snap.isAdmin ? '👑 Администратор' : snap.isRegistered ? '✓ Зарегистрирован' : 'Гость (сессия)';
    sumRow.append(sumLeft, sumBadge);
    summary.appendChild(sumRow);
    body.appendChild(summary);

    if (snap.isRegistered) {
      const regCard = document.createElement('div');
      regCard.className = 'af-card';
      const rH4 = document.createElement('h4');
      rH4.textContent = 'Аккаунт активен';
      const rP = document.createElement('p');
      rP.style.cssText = 'margin:0 0 10px;font-size:12px;color:#cbd5e1;';
      rP.textContent = snap.isAdmin
        ? `Ник: ${snap.username ?? snap.playerName}. Аккаунт с правами администратора — открыты общий чат, облачное сохранение и раздел «Экосистема».`
        : `Ник: ${snap.username ?? snap.playerName}. Вам доступен общий чат и облачное сохранение прогресса между устройствами.`;
      regCard.append(rH4, rP);
      const row = document.createElement('div');
      row.className = 'af-row';
      const syncBtn = document.createElement('button');
      syncBtn.className = 'af-btn primary';
      syncBtn.textContent = '💾 Сохранить в облако';
      syncBtn.onclick = async () => {
        const ok = await params.onForceSync();
        setStatus(ok ? 'Прогресс синхронизирован с сервером!' : 'Сохранено локально (сервер недоступен).', ok ? 'ok' : 'info');
      };
      const logoutBtn = document.createElement('button');
      logoutBtn.className = 'af-wood-btn';
      logoutBtn.textContent = 'Выйти из аккаунта';
      logoutBtn.onclick = async () => {
        await params.onLogout();
        setStatus('Вы вышли из аккаунта. Продолжаете как гость.', 'info');
      };
      row.append(syncBtn, logoutBtn);
      regCard.appendChild(row);
      body.appendChild(regCard);
    } else {
      // Guest quick rename
      const renameCard = document.createElement('div');
      renameCard.className = 'af-card';
      const rTitle = document.createElement('h4');
      rTitle.textContent = 'Быстрая смена имени гостя';
      const rRow = document.createElement('div');
      rRow.className = 'af-row';
      const rInp = mkInput('text', 'Новый ник', state.player.name || snap.playerName);
      rInp.style.flex = '1';
      rInp.maxLength = 24;
      const rBtn = document.createElement('button');
      rBtn.className = 'af-btn';
      rBtn.textContent = 'Применить';
      rBtn.onclick = async () => {
        const res = await params.onRenameGuest(rInp.value);
        if (!res.ok) setStatus('Введите непустой ник.', 'err');
        else setStatus(`Имя изменено на «${res.name}».`, 'ok');
      };
      rRow.append(rInp, rBtn);
      renameCard.append(rTitle, rRow);
      body.appendChild(renameCard);

      // Painless registration / login card
      const authCard = document.createElement('div');
      authCard.className = 'af-card';
      const tabs = document.createElement('div');
      tabs.className = 'af-row';
      tabs.style.marginBottom = '10px';
      const tReg = document.createElement('button');
      tReg.className = activeTab === 'register' ? 'af-btn primary' : 'af-btn';
      tReg.style.flex = '1';
      tReg.textContent = '✨ Регистрация';
      tReg.onclick = () => { activeTab = 'register'; statusMsg = ''; render(); };
      const tLog = document.createElement('button');
      tLog.className = activeTab === 'login' ? 'af-btn primary' : 'af-btn';
      tLog.style.flex = '1';
      tLog.textContent = '🔑 Вход';
      tLog.onclick = () => { activeTab = 'login'; statusMsg = ''; render(); };
      tabs.append(tReg, tLog);

      const hint = document.createElement('div');
      hint.style.cssText = 'font-size:11.5px;color:#93a7ba;margin-bottom:8px;';
      hint.textContent =
        activeTab === 'register'
          ? 'Без почты и Google: просто придумайте ник и пароль (от 4 символов). Откроет чат и сохранит прогресс на сервере.'
          : 'Войдите по нику и паролю, чтобы вернуть свой прогресс и писать в чат.';

      const form = document.createElement('form');
      form.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
      const userInp = mkInput('text', 'Ник рыбака (2–24 символа)', state.player.name || '');
      userInp.maxLength = 24;
      const passInp = mkInput('password', 'Пароль (от 4 символов)');
      passInp.autocomplete = activeTab === 'register' ? 'new-password' : 'current-password';
      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'af-btn primary';
      submitBtn.disabled = busy;
      submitBtn.textContent = activeTab === 'register' ? 'Зарегистрироваться и открыть чат' : 'Войти';

      form.onsubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        busy = true;
        submitBtn.disabled = true;
        const res =
          activeTab === 'register'
            ? await params.onRegister(userInp.value, passInp.value)
            : await params.onLogin(userInp.value, passInp.value);
        busy = false;
        if (!res.ok) {
          setStatus(ERROR_TEXT[res.error] ?? `Ошибка: ${res.error}`, 'err');
        } else {
          setStatus(
            activeTab === 'register'
              ? `Готово! Аккаунт «${res.account.username}» создан — чат открыт!`
              : `С возвращением, ${res.account.username}!`,
            'ok',
          );
        }
      };

      form.append(userInp, passInp, submitBtn);
      authCard.append(tabs, hint, form);
      body.appendChild(authCard);
    }

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.borderColor = statusTone === 'ok' ? '#22c55e' : statusTone === 'err' ? '#ef4444' : '#38bdf8';
      note.textContent = statusMsg;
      body.appendChild(note);
    }
  }

  closeBtn.onclick = () => { backdrop.remove(); onClose(); };
  backdrop.onclick = (e) => { if (e.target === backdrop) { backdrop.remove(); onClose(); } };
  render();
  return () => backdrop.remove();
}
