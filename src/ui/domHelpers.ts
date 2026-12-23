/**
 * Compact reusable DOM helpers for RR 1.6 modals and interactive controls.
 * Reduces repetitive createElement boilerplate across UI screens.
 */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mkBtn(
  label: string,
  className: string,
  onClick: () => void,
  opts?: { readonly title?: string; readonly disabled?: boolean },
): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  if (opts?.title) b.title = opts.title;
  if (opts?.disabled) b.disabled = true;
  b.onclick = onClick;
  return b;
}

export function mkModalFrame(
  root: HTMLElement,
  title: string,
  widthCss: string,
  onClose: () => void,
  closeLabel = 'Закрыть',
): {
  readonly backdrop: HTMLElement;
  readonly modal: HTMLElement;
  readonly body: HTMLElement;
  readonly headerActions: HTMLElement;
  readonly close: () => void;
} {
  const backdrop = el('div', 'af-modal-backdrop');
  const modal = el('div', 'af-modal rr-modal');
  modal.style.width = widthCss;

  const header = el('div', 'af-modal-header');
  const h3 = el('h3', undefined, title);
  const headerActions = el('div', 'af-row');

  const close = (): void => {
    backdrop.remove();
    onClose();
  };

  headerActions.appendChild(mkBtn(closeLabel, 'rr-green-btn', close));
  header.append(h3, headerActions);

  const body = el('div', 'af-modal-body');
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };

  return { backdrop, modal, body, headerActions, close };
}

export function mkTabs<T extends string>(
  defs: readonly { readonly id: T; readonly label: string }[],
  activeId: T,
  onSelect: (id: T) => void,
): HTMLElement {
  const row = el('div', 'af-row');
  row.style.marginBottom = '8px';
  for (const d of defs) {
    const b = mkBtn(d.label, d.id === activeId ? 'af-btn primary' : 'af-btn', () => onSelect(d.id));
    b.style.flex = '1';
    row.appendChild(b);
  }
  return row;
}
