/**
 * Crisp Russian Fishing 1.6 studio SVG illustrations for modular rig components:
 * Floats (quill, classic, needle, glow, bolognese, waggler), Feeder weights/cages,
 * Bite alarms (single/twin bell, glow, electronic LED), Feeder gum, and Shop tab icons.
 */
import type { ItemCategory } from '../core/types';

export const SHOP_ICON_FLOAT = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
  <line x1="12" y1="2" x2="12" y2="22" stroke="#1e293b" stroke-width="1.6"/>
  <rect x="10.8" y="3" width="2.4" height="6" rx="1" fill="#ef4444"/>
  <ellipse cx="12" cy="12" rx="4.2" ry="5.2" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/>
  <path d="M8.3 10.2 A4.2 5.2 0 0 1 15.7 10.2 Z" fill="#dc2626"/>
</svg>`;

export const SHOP_ICON_FEEDER = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
  <rect x="6" y="7" width="12" height="12" rx="2" fill="#94a3b8" stroke="#1e293b" stroke-width="1.5"/>
  <path d="M6 11 H18 M6 15 H18 M10 7 V19 M14 7 V19" stroke="#334155" stroke-width="1.1"/>
  <path d="M12 3 V7" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
  <circle cx="12" cy="3" r="1.5" fill="#fde047"/>
</svg>`;

export const SHOP_ICON_LURE = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
  <path d="M4 13 C8 7, 16 7, 20 12 C16 17, 8 17, 4 13 Z" fill="#38bdf8" stroke="#0f172a" stroke-width="1.4"/>
  <circle cx="16.5" cy="11.2" r="1.3" fill="#fef08a"/>
  <path d="M4 13 L2 10 M4 13 L2 16" stroke="#ef4444" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export function renderFloatSvg(itemId: string, compact = false): string {
  const w = compact ? 54 : 156;
  const h = compact ? 48 : 122;
  if (itemId.includes('glow')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <circle cx="60" cy="24" r="16" fill="#4ade80" opacity="0.28"/>
      <line x1="60" y1="12" x2="60" y2="108" stroke="#0f172a" stroke-width="3"/>
      <rect x="56" y="12" width="8" height="26" rx="4" fill="#4ade80" stroke="#166534" stroke-width="1.8"/>
      <ellipse cx="60" cy="64" rx="14" ry="22" fill="#1e293b" stroke="#0f172a" stroke-width="2.2"/>
      <rect x="49" y="54" width="22" height="7" fill="#a3e635"/>
    </svg>`;
  }
  if (itemId.includes('waggler')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <line x1="60" y1="10" x2="60" y2="110" stroke="#0f172a" stroke-width="3"/>
      <rect x="57" y="10" width="6" height="32" rx="2" fill="#f97316"/>
      <rect x="56" y="42" width="8" height="22" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>
      <ellipse cx="60" cy="80" rx="15" ry="18" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
      <rect x="53" y="96" width="14" height="8" rx="2" fill="#d97706" stroke="#78350f" stroke-width="1.5"/>
    </svg>`;
  }
  if (itemId.includes('needle')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <line x1="60" y1="8" x2="60" y2="112" stroke="#1e293b" stroke-width="2.4"/>
      <rect x="57.5" y="10" width="5" height="24" rx="2" fill="#ef4444"/>
      <ellipse cx="60" cy="58" rx="7" ry="26" fill="#fef3c7" stroke="#78350f" stroke-width="2"/>
      <path d="M53.5 46 H66.5" stroke="#dc2626" stroke-width="4"/>
    </svg>`;
  }
  if (itemId.includes('bolognese')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <line x1="60" y1="10" x2="60" y2="112" stroke="#0f172a" stroke-width="2.6"/>
      <rect x="56.5" y="10" width="7" height="22" rx="2" fill="#facc15" stroke="#854d0e" stroke-width="1.2"/>
      <path d="M60 32 C76 46, 75 68, 60 82 C45 68, 44 46, 60 32 Z" fill="#0284c7" stroke="#0f172a" stroke-width="2"/>
      <path d="M49 52 H71" stroke="#f8fafc" stroke-width="4"/>
    </svg>`;
  }
  if (itemId.includes('quill')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <path d="M68 12 C62 36, 56 68, 52 108" fill="none" stroke="#f8fafc" stroke-width="9" stroke-linecap="round"/>
      <path d="M68 12 C62 36, 56 68, 52 108" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M68 12 L64 28" stroke="#dc2626" stroke-width="8" stroke-linecap="round"/>
      <circle cx="52" cy="108" r="3" fill="#475569"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
    <line x1="60" y1="12" x2="60" y2="108" stroke="#0f172a" stroke-width="2.6"/>
    <rect x="57" y="12" width="6" height="24" rx="2" fill="#ef4444"/>
    <ellipse cx="60" cy="58" rx="15" ry="22" fill="#f8fafc" stroke="#0f172a" stroke-width="2"/>
    <path d="M46 52 A15 22 0 0 1 74 52 Z" fill="#dc2626"/>
  </svg>`;
}

export function renderFeederWeightSvg(itemId: string, compact = false): string {
  const w = compact ? 54 : 156;
  const h = compact ? 48 : 122;
  if (itemId.includes('spoon')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <circle cx="60" cy="18" r="6" fill="none" stroke="#475569" stroke-width="3.2"/>
      <ellipse cx="60" cy="68" rx="24" ry="38" fill="#64748b" stroke="#1e293b" stroke-width="3"/>
      <ellipse cx="53" cy="56" rx="7" ry="15" fill="#cbd5e1" opacity="0.45"/>
      <text x="60" y="75" text-anchor="middle" font-size="14" font-weight="900" fill="#f8fafc">30г</text>
    </svg>`;
  }
  if (itemId.includes('flat')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <line x1="60" y1="10" x2="60" y2="110" stroke="#334155" stroke-width="4"/>
      <rect x="30" y="30" width="60" height="62" rx="22" fill="#3f6212" stroke="#1a2e05" stroke-width="3"/>
      <path d="M36 46 H84 M34 60 H86 M36 74 H84" stroke="#bef264" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`;
  }
  if (itemId.includes('spring')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <line x1="60" y1="10" x2="60" y2="110" stroke="#475569" stroke-width="3.5"/>
      <ellipse cx="60" cy="60" rx="28" ry="34" fill="none" stroke="#b45309" stroke-width="4"/>
      <path d="M36 46 Q60 36 84 46 M32 60 Q60 50 88 60 M36 74 Q60 64 84 74" fill="none" stroke="#d97706" stroke-width="3.5"/>
    </svg>`;
  }
  const isBullet = itemId.includes('bullet');
  return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
    <path d="M60 10 L60 28" stroke="#475569" stroke-width="3.5"/>
    <rect x="36" y="28" width="48" height="${isBullet ? 50 : 64}" rx="6" fill="#475569" stroke="#0f172a" stroke-width="2.6"/>
    <path d="M36 42 H84 M36 56 H84 M36 70 H84 M52 28 V${isBullet ? 78 : 92} M68 28 V${isBullet ? 78 : 92}" stroke="#cbd5e1" stroke-width="1.8"/>
    ${isBullet ? '<path d="M36 78 L60 106 L84 78 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2.4"/>' : '<rect x="34" y="84" width="52" height="12" rx="3" fill="#1e293b"/>'}
  </svg>`;
}

export function renderBiteAlarmSvg(itemId: string, compact = false): string {
  const w = compact ? 54 : 156;
  const h = compact ? 48 : 122;
  if (itemId.includes('electronic')) {
    return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
      <rect x="34" y="20" width="52" height="72" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="3"/>
      <path d="M46 20 V38 H74 V20" fill="#0f172a"/>
      <circle cx="46" cy="52" r="6" fill="#38bdf8"/>
      <circle cx="74" cy="52" r="6" fill="#ef4444"/>
      <circle cx="60" cy="72" r="10" fill="#475569" stroke="#94a3b8" stroke-width="2"/>
      <rect x="54" y="92" width="12" height="18" fill="#64748b"/>
    </svg>`;
  }
  const twin = itemId.includes('twin') || itemId.includes('glow');
  const glow = itemId.includes('glow');
  return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
    <rect x="44" y="18" width="32" height="22" rx="4" fill="#15803d" stroke="#052e16" stroke-width="2.5"/>
    ${glow ? '<circle cx="60" cy="24" r="12" fill="#4ade80" opacity="0.38"/><rect x="54" y="14" width="12" height="14" rx="4" fill="#4ade80"/>' : ''}
    ${twin
      ? '<path d="M52 40 L38 66 M68 40 L82 66" stroke="#cbd5e1" stroke-width="3"/><circle cx="36" cy="76" r="18" fill="#f59e0b" stroke="#78350f" stroke-width="2.5"/><circle cx="84" cy="76" r="18" fill="#f59e0b" stroke="#78350f" stroke-width="2.5"/>'
      : '<path d="M60 40 L60 62" stroke="#cbd5e1" stroke-width="3.5"/><circle cx="60" cy="78" r="22" fill="#f59e0b" stroke="#78350f" stroke-width="2.8"/>'}
  </svg>`;
}

export function renderFeederGumSvg(itemId: string, compact = false): string {
  const w = compact ? 54 : 156;
  const h = compact ? 48 : 122;
  const col = itemId.includes('pro') ? '#06b6d4' : '#84cc16';
  return `<svg viewBox="0 0 120 120" width="${w}" height="${h}">
    <circle cx="60" cy="60" r="40" fill="#1e293b" stroke="#0f172a" stroke-width="3"/>
    <circle cx="60" cy="60" r="30" fill="none" stroke="${col}" stroke-width="9" stroke-dasharray="14 6"/>
    <circle cx="60" cy="60" r="15" fill="#f8fafc" stroke="#334155" stroke-width="2"/>
    <text x="60" y="64" text-anchor="middle" font-size="10" font-weight="900" fill="#0f172a">GUM</text>
  </svg>`;
}

export function renderRigPartSvg(category: ItemCategory, itemId: string, compact = false): string | null {
  if (category === 'float') return renderFloatSvg(itemId, compact);
  if (category === 'feeder_weight') return renderFeederWeightSvg(itemId, compact);
  if (category === 'bite_alarm') return renderBiteAlarmSvg(itemId, compact);
  if (category === 'feeder_gum') return renderFeederGumSvg(itemId, compact);
  return null;
}
