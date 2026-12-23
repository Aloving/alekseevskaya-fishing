/**
 * Friendly Save Prompt shown to guest anglers when clicking Save.
 * Always saves locally immediately and lets the player decline registration cleanly.
 */
export function openSavePromptModal(params: {
  readonly root: HTMLElement;
  readonly playerName: string;
  readonly simDay: number;
  readonly totalCaught: number;
  readonly onRegisterClick: () => void;
  readonly onDeclineLocal: () => void;
  readonly onClose: () => void;
}): () => void {
  const { root, playerName, simDay, totalCaught, onRegisterClick, onDeclineLocal, onClose } = params;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal';
  modal.style.width = 'min(440px, 94vw)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.style.background = 'linear-gradient(180deg,#5b7436,#3f5224)';
  const h3 = document.createElement('h3');
  h3.textContent = '💾 Сохранение прогресса';
  header.appendChild(h3);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  const card = document.createElement('div');
  card.className = 'af-card';
  const cTitle = document.createElement('div');
  cTitle.style.cssText = 'font-size:13.5px;color:#fef3c7;font-weight:700;margin-bottom:6px;';
  cTitle.textContent = `✅ Прогресс «${playerName}» сохранён в этом браузере!`;
  const cText = document.createElement('div');
  cText.style.cssText = 'font-size:12px;color:#cbd5e1;line-height:1.45;';
  cText.textContent = `День ${simDay} · Поймано рыб: ${totalCaught}. Хотите быстро зарегистрироваться (только ник и пароль, без Google/почты), чтобы сохранять прогресс между устройствами и писать в общий чат?`;
  card.append(cTitle, cText);
  body.appendChild(card);

  const row = document.createElement('div');
  row.className = 'af-row';
  row.style.cssText = 'justify-content:stretch;gap:8px;flex-wrap:wrap;';

  const regBtn = document.createElement('button');
  regBtn.className = 'af-btn primary';
  regBtn.style.flex = '1';
  regBtn.textContent = '✨ Зарегистрироваться';
  regBtn.onclick = () => {
    backdrop.remove();
    onRegisterClick();
  };

  const declineBtn = document.createElement('button');
  declineBtn.className = 'af-wood-btn';
  declineBtn.style.flex = '1';
  declineBtn.textContent = 'Отказаться (локально)';
  declineBtn.onclick = () => {
    backdrop.remove();
    onDeclineLocal();
    onClose();
  };

  row.append(regBtn, declineBtn);
  body.appendChild(row);
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  backdrop.onclick = (e) => {
    if (e.target === backdrop) {
      backdrop.remove();
      onClose();
    }
  };
  return () => backdrop.remove();
}
