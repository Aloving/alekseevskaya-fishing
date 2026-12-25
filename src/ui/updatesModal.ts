/**
 * RR 1.6 Player Updates Board modal + compact Hunter Cabin wall-board preview card.
 * Displays admin-published release notes, balance changes, and club events with category filters.
 */
import {
  UPDATE_CATEGORY_META,
  type PlayerUpdateCategory,
  type PlayerUpdateItem,
  type UpdatesClient,
  type UpdatesSnapshot,
} from '../session/updatesClient';
import { el, mkBtn, mkModalFrame } from './domHelpers';

type FilterTab = 'all' | PlayerUpdateCategory;

const FILTER_DEFS: readonly { readonly id: FilterTab; readonly label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'update', label: '📢 Обновления' },
  { id: 'feature', label: '✨ Новое' },
  { id: 'balance', label: '⚖️ Баланс' },
  { id: 'fix', label: '🛠 Правки' },
  { id: 'event', label: '🎉 События' },
];

function formatUpdateDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function buildCabinUpdatesCard(
  snap: UpdatesSnapshot,
  onOpenUpdates: () => void,
): HTMLElement {
  const card = el('div', 'rr-panel rr-cabin-board-card');
  const head = el('div', 'rr-cabin-board-head');
  const title = el('h4', undefined, '📌 Доска обновлений в домике');
  head.appendChild(title);
  if (snap.hasUnread) {
    head.appendChild(el('span', 'af-unread-badge', 'Новое!'));
  }

  const latest = snap.updates[0];
  const preview = el('div', 'rr-cabin-board-preview');
  if (latest) {
    const meta = UPDATE_CATEGORY_META[latest.category] ?? UPDATE_CATEGORY_META.update;
    const ver = latest.version ? ` · v${latest.version}` : '';
    const line1 = el('div', 'rr-cabin-board-title', `${meta.icon} ${latest.title}`);
    const line2 = el(
      'div',
      'rr-cabin-board-meta',
      `${meta.label}${ver} · ${formatUpdateDate(latest.publishedAt)} · всего записей: ${snap.updates.length}`,
    );
    preview.append(line1, line2);
  } else {
    preview.appendChild(
      el('div', 'rr-cabin-board-meta', 'Свежие новости, патчи и объявления администрации клуба.'),
    );
  }

  const openBtn = mkBtn('📋 Открыть доску обновлений', 'rr-green-btn', onOpenUpdates);
  card.append(head, preview, openBtn);
  return card;
}

export function openUpdatesBoardModal(params: {
  readonly root: HTMLElement;
  readonly client: UpdatesClient;
  readonly isAdmin?: boolean;
  readonly getAuthToken?: () => string | null;
  readonly onClose: () => void;
}): () => void {
  const { root, client, onClose } = params;
  const canPublish = Boolean(params.isAdmin && params.getAuthToken?.());
  let filter: FilterTab = 'all';
  let composerOpen = false;
  let composerStatus = '';
  let composerBusy = false;

  const frame = mkModalFrame(root, '📋 Доска обновлений клуба', 'min(740px, 96vw)', () => {
    unsubscribe();
    onClose();
  }, 'Выход ▸');

  const refreshBtn = mkBtn('↻ Обновить', 'af-wood-btn', () => { void loadAndMarkSeen(); });
  frame.headerActions.prepend(refreshBtn);
  if (canPublish) {
    const pubToggle = mkBtn('+ Опубликовать', 'rr-green-btn', () => {
      composerOpen = !composerOpen;
      composerStatus = '';
      render();
    });
    frame.headerActions.prepend(pubToggle);
  }

  function renderComposer(): HTMLElement {
    const form = el('form', 'rr-panel rr-update-composer');
    form.appendChild(el('h4', undefined, '✍️ Новая публикация на доску'));
    const topRow = el('div', 'rr-update-composer-row');

    const titleInp = el('input', 'rr-update-input');
    titleInp.type = 'text';
    titleInp.maxLength = 120;
    titleInp.required = true;
    titleInp.placeholder = 'Заголовок обновления';

    const verInp = el('input', 'rr-update-input');
    verInp.type = 'text';
    verInp.maxLength = 24;
    verInp.placeholder = 'Версия (1.6.x)';

    const catSel = el('select', 'rr-update-input');
    for (const key of Object.keys(UPDATE_CATEGORY_META) as PlayerUpdateCategory[]) {
      const opt = el('option');
      opt.value = key;
      opt.textContent = `${UPDATE_CATEGORY_META[key].icon} ${UPDATE_CATEGORY_META[key].label}`;
      catSel.appendChild(opt);
    }
    topRow.append(titleInp, verInp, catSel);

    const bodyInp = el('textarea', 'rr-update-textarea');
    bodyInp.maxLength = 4000;
    bodyInp.required = true;
    bodyInp.placeholder = 'Подробности для игроков (поддерживаются переносы строк)...';

    const bottomRow = el('div', 'af-row');
    const pinLbl = el('label', 'rr-update-pin-lbl');
    const pinChk = el('input');
    pinChk.type = 'checkbox';
    pinLbl.append(pinChk, document.createTextNode(' 📌 Закрепить сверху'));

    const submitBtn = el('button', 'rr-green-btn', composerBusy ? 'Публикация...' : 'Опубликовать');
    submitBtn.type = 'submit';
    submitBtn.disabled = composerBusy;
    bottomRow.append(pinLbl, submitBtn);

    form.onsubmit = async (e) => {
      e.preventDefault();
      if (composerBusy) return;
      const token = params.getAuthToken?.() ?? '';
      composerBusy = true;
      composerStatus = '';
      render();
      const res = await client.publish(token, {
        title: titleInp.value.trim(),
        body: bodyInp.value.trim(),
        category: catSel.value as PlayerUpdateCategory,
        version: verInp.value.trim(),
        pinned: pinChk.checked,
      });
      composerBusy = false;
      if (res.ok) {
        client.markSeen();
        composerOpen = false;
        composerStatus = '';
      } else {
        composerStatus = `Не удалось опубликовать (${res.error ?? 'ошибка'}).`;
      }
      render();
    };

    form.append(topRow, bodyInp, bottomRow);
    if (composerStatus) form.appendChild(el('div', 'af-mp-notice', composerStatus));
    return form;
  }

  function renderCard(item: PlayerUpdateItem): HTMLElement {
    const meta = UPDATE_CATEGORY_META[item.category] ?? UPDATE_CATEGORY_META.update;
    const card = el('article', item.pinned ? 'rr-update-card pinned' : 'rr-update-card');
    const head = el('div', 'rr-update-head');
    const left = el('div', 'rr-update-head-main');

    const titleLine = el('div', 'rr-update-title-line');
    if (item.pinned) titleLine.appendChild(el('span', 'rr-update-pin', '📌'));
    titleLine.appendChild(el('span', 'rr-update-title', item.title));
    left.appendChild(titleLine);

    const badges = el('div', 'rr-update-badges');
    const catBadge = el('span', 'rr-update-cat', `${meta.icon} ${meta.label}`);
    catBadge.style.borderColor = meta.color;
    catBadge.style.color = meta.color;
    badges.appendChild(catBadge);
    if (item.version) badges.appendChild(el('span', 'rr-update-ver', `v${item.version}`));
    badges.appendChild(el('span', 'rr-update-date', `${formatUpdateDate(item.publishedAt)} · ${item.author}`));
    left.appendChild(badges);
    head.appendChild(left);

    if (canPublish) {
      const delBtn = mkBtn('✕', 'af-wood-btn', async () => {
        const token = params.getAuthToken?.() ?? '';
        if (!token) return;
        await client.remove(token, item.id);
      }, { title: 'Удалить запись' });
      delBtn.style.padding = '3px 8px';
      head.appendChild(delBtn);
    }

    const bodyEl = el('div', 'rr-update-body', item.body);
    card.append(head, bodyEl);
    return card;
  }

  function render(): void {
    const snap = client.getSnapshot();
    frame.body.innerHTML = '';

    const filters = el('div', 'rr-update-filters');
    for (const def of FILTER_DEFS) {
      const btn = mkBtn(def.label, def.id === filter ? 'af-btn primary' : 'af-btn', () => {
        filter = def.id;
        render();
      });
      filters.appendChild(btn);
    }
    frame.body.appendChild(filters);

    if (composerOpen && canPublish) {
      frame.body.appendChild(renderComposer());
    }
    if (snap.loading && !snap.loaded) {
      frame.body.appendChild(el('div', 'af-pill', 'Загрузка доски обновлений...'));
      return;
    }
    if (snap.error) {
      frame.body.appendChild(el('div', 'af-mp-notice', snap.error));
      return;
    }

    const visible = filter === 'all' ? snap.updates : snap.updates.filter((u) => u.category === filter);
    if (visible.length === 0) {
      frame.body.appendChild(
        el(
          'div',
          'rr-panel rr-update-empty',
          filter === 'all'
            ? 'На доске пока нет объявлений. Как только администрация опубликует обновление — оно появится здесь!'
            : 'В этой категории пока нет записей.',
        ),
      );
      return;
    }

    const list = el('div', 'rr-updates-list');
    for (const item of visible) list.appendChild(renderCard(item));
    frame.body.appendChild(list);
  }

  async function loadAndMarkSeen(): Promise<void> {
    await client.refresh();
    client.markSeen();
    render();
  }

  const unsubscribe = client.subscribe(() => render());
  render();
  void loadAndMarkSeen();

  return () => {
    unsubscribe();
    frame.backdrop.remove();
  };
}
