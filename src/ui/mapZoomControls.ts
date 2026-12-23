/** Small +/−/reset button stack overlaid on the world map. */
export function createMapZoomControls(handlers: {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}): HTMLElement {
  const box = document.createElement('div');
  box.className = 'af-map-zoom';
  const add = (label: string, title: string, onClick: () => void): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title;
    b.onclick = onClick;
    box.appendChild(b);
  };
  add('+', 'Приблизить', handlers.onZoomIn);
  add('−', 'Отдалить', handlers.onZoomOut);
  add('⌂', 'Вся карта', handlers.onReset);
  return box;
}
