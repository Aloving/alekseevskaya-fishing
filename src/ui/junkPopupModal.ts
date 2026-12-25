/**
 * Iconic Russian Fishing 1.6 Sunken Junk Popup Card ("Старый сапог" & "Старая покрышка").
 * Displays crisp custom studio SVG illustration, waterlogged weight, flavor text,
 * cleanup counter, and Space-confirmable discard action.
 */
import type { SunkenJunkCatch } from '../core/types';

export function renderSunkenJunkSvg(kind: SunkenJunkCatch['kind']): string {
  if (kind === 'old_tire') {
    return `<svg viewBox="0 0 220 140" width="210" height="134" aria-hidden="true">
      <ellipse cx="110" cy="116" rx="68" ry="12" fill="rgba(15,23,42,0.38)"/>
      <g transform="rotate(-8 110 68)">
        <ellipse cx="110" cy="68" rx="64" ry="44" fill="#1f2937" stroke="#090d16" stroke-width="4"/>
        <ellipse cx="110" cy="68" rx="48" ry="31" fill="#374151" stroke="#111827" stroke-width="2.5"/>
        <ellipse cx="110" cy="68" rx="28" ry="17" fill="#64748b" stroke="#0f172a" stroke-width="2.5"/>
        <path d="M54 58 L64 52 M66 40 L76 44 M94 28 L98 36 M124 28 L120 36 M152 40 L144 46 M166 58 L156 54 M164 82 L154 78 M142 100 L136 92 M108 108 L108 98 M76 100 L82 92" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
        <path d="M72 86 Q88 94 102 88 Q116 96 132 86" fill="none" stroke="#4d7c0f" stroke-width="4.5" stroke-linecap="round" opacity="0.85"/>
        <path d="M138 50 Q152 46 158 58" fill="none" stroke="#65a30d" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>
      </g>
    </svg>`;
  }
  return `<svg viewBox="0 0 220 140" width="210" height="134" aria-hidden="true">
    <ellipse cx="110" cy="118" rx="60" ry="11" fill="rgba(15,23,42,0.36)"/>
    <path d="M74 24 L118 22 L114 82 L156 90 C166 92, 168 106, 158 112 L74 112 C66 112, 64 104, 66 94 Z" fill="#334155" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M74 24 Q96 30 118 22 Q96 15 74 24 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2.5"/>
    <rect x="66" y="106" width="96" height="8" rx="3" fill="#111827"/>
    <path d="M84 44 Q98 48 110 42 M82 64 Q96 68 108 62" fill="none" stroke="#64748b" stroke-width="2.2" opacity="0.7"/>
    <path d="M126 92 Q138 82 146 92 M96 102 Q108 92 122 102" fill="none" stroke="#4d7c0f" stroke-width="4" stroke-linecap="round" opacity="0.85"/>
    <circle cx="152" cy="100" r="3" fill="#94a3b8"/>
  </svg>`;
}

export function openJunkPopupModal(params: {
  readonly root: HTMLElement;
  readonly junk: SunkenJunkCatch;
  readonly totalCleaned: number;
  readonly onClose: () => void;
}): () => void {
  const { root, junk, totalCleaned, onClose } = params;
  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';

  const card = document.createElement('div');
  card.className = 'af-modal';
  card.style.cssText =
    'width:min(420px,92vw);border:3px solid #7c5228;background:linear-gradient(180deg,#2b2016,#19130d);';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.style.background = 'linear-gradient(180deg,#645335,#453722)';
  header.innerHTML = `
    <h3 style="color:#fef9c3;">🥾 Выловлен донный мусор!</h3>
    <span class="af-tag" style="background:#475569;color:#f1f5f9;">ОЧИСТКА</span>
  `;

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  body.style.alignItems = 'center';
  body.style.textAlign = 'center';

  const artBox = document.createElement('div');
  artBox.style.cssText =
    'width:100%;padding:12px;border-radius:8px;background:radial-gradient(circle,#cbd5e1,#64748b);border:2px solid #8a5e32;';
  artBox.innerHTML = renderSunkenJunkSvg(junk.kind);

  const info = document.createElement('div');
  info.innerHTML = `
    <div style="font-size:20px;font-weight:900;color:#fef3c7;">${junk.name}</div>
    <div style="font-size:12px;color:#e7e5e4;margin-top:4px;line-height:1.4;">${junk.flavorText}</div>
    <div style="margin-top:8px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
      <span class="af-pill">Вес с илом: <b>${junk.weightKg.toFixed(2)} кг</b></span>
      <span class="af-pill">Очищено со дна: <b>${totalCleaned} шт</b></span>
    </div>
  `;

  const btn = document.createElement('button');
  btn.className = 'af-wood-btn';
  btn.style.cssText = 'padding:7px 18px;margin-top:6px;';
  btn.textContent = '🗑 Выкинуть на берег [Space]';
  btn.onclick = () => {
    backdrop.remove();
    onClose();
  };

  body.append(artBox, info, btn);
  card.append(header, body);
  backdrop.appendChild(card);
  root.appendChild(backdrop);

  backdrop.onclick = (e) => {
    if (e.target === backdrop) {
      backdrop.remove();
      onClose();
    }
  };
  return () => backdrop.remove();
}
