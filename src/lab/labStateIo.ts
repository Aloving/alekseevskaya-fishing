/**
 * JSON export/import helpers for turning reproduced Lab states into Vitest fixtures.
 */
import type { GameState } from '../core/types';
import { deserializeGameState, serializeGameState } from '../storage';

export function createLabStateIo(hooks: {
  readonly getState: () => GameState | null;
  readonly onImport: (state: GameState) => void;
  readonly onNote: (msg: string) => void;
}): HTMLElement {
  const card = document.createElement('section');
  card.className = 'lab-card';
  const title = document.createElement('h3');
  title.className = 'lab-card-title';
  title.textContent = 'Сейв / фикстура';

  const row = document.createElement('div');
  row.className = 'lab-btn-row';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'lab-btn';
  exportBtn.textContent = 'Экспорт состояния';
  exportBtn.addEventListener('click', () => {
    const st = hooks.getState();
    if (!st) return;
    const blob = new Blob([serializeGameState(st)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lab-state-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    hooks.onNote('Состояние экспортировано в JSON.');
  });

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'application/json,.json';
  fileInput.hidden = true;
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const text = await file.text();
    const restored = deserializeGameState(text);
    if (!restored) {
      hooks.onNote('Ошибка: не удалось разобрать JSON.');
      return;
    }
    hooks.onImport(restored);
    hooks.onNote(`Импортирован файл ${file.name}`);
  });

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'lab-btn';
  importBtn.textContent = 'Импорт';
  importBtn.addEventListener('click', () => fileInput.click());

  row.append(exportBtn, importBtn, fileInput);
  card.append(title, row);
  return card;
}
