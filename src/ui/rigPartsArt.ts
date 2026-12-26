/**
 * Vintage watercolor-and-sepia-ink SVG illustrations for modular rig components:
 * Floats, Feeder weights/cages, Bite alarms (single/twin bell, glow, LED), Feeder gum,
 * and Shop tab icons. Serves both as studio art and seamless fallback for raster assets.
 */
import type { ItemCategory } from '../core/types';

const INK = '#2f2217';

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

function wcRigPlate(id: string, compact: boolean, defs: string, body: string): string {
  const w = compact ? '100%' : '168';
  const h = compact ? '100%' : '126';
  const uid = id.replace(/[^a-z0-9]/gi, '_');
  return `<svg viewBox="0 0 120 120" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id="rp_${uid}" cx="46%" cy="44%" r="68%">
        <stop offset="0%" stop-color="#faf4e6"/>
        <stop offset="68%" stop-color="#f2e7d0"/>
        <stop offset="100%" stop-color="#e5d5b7"/>
      </radialGradient>
      <radialGradient id="rw_${uid}" cx="52%" cy="58%" r="42%">
        <stop offset="0%" stop-color="#c4ad86" stop-opacity="0.34"/>
        <stop offset="72%" stop-color="#d4c09e" stop-opacity="0.14"/>
        <stop offset="100%" stop-color="#d4c09e" stop-opacity="0"/>
      </radialGradient>
      ${defs}
    </defs>
    <rect width="120" height="120" fill="url(#rp_${uid})"/>
    <path d="M18 52 Q30 22 66 26 Q98 28 102 60 Q100 94 64 98 Q26 100 18 76 Z" fill="url(#rw_${uid})"/>
    ${body}
  </svg>`;
}

export function renderFloatSvg(itemId: string, compact = false): string {
  if (itemId.includes('glow')) {
    return wcRigPlate(itemId, compact, '', `
      <g transform="rotate(24 60 60)">
        <ellipse cx="64" cy="64" rx="13" ry="26" fill="#7c684a" opacity="0.22"/>
        <circle cx="60" cy="20" r="15" fill="#84cc16" opacity="0.28"/>
        <line x1="60" y1="14" x2="60" y2="105" stroke="${INK}" stroke-width="2.6"/>
        <rect x="56.5" y="12" width="7" height="18" rx="3.5" fill="#bef264" stroke="#365314" stroke-width="1.3"/>
        <rect x="56" y="27" width="8" height="7" rx="1.5" fill="#94a3b8" stroke="${INK}" stroke-width="1.2"/>
        <ellipse cx="60" cy="62" rx="12" ry="20" fill="#2c353d" stroke="${INK}" stroke-width="1.8"/>
        <path d="M49 55 H71" stroke="#a3e635" stroke-width="4.2"/>
        <ellipse cx="56" cy="56" rx="2.5" ry="9" fill="#f8fafc" opacity="0.28"/>
        <circle cx="60" cy="107" r="3" fill="none" stroke="#855e28" stroke-width="1.8"/>
      </g>`);
  }
  if (itemId.includes('waggler')) {
    return wcRigPlate(itemId, compact, '', `
      <g transform="rotate(26 60 60)">
        <line x1="60" y1="10" x2="60" y2="106" stroke="${INK}" stroke-width="2.4"/>
        <rect x="57.5" y="10" width="5" height="24" rx="2" fill="#ea580c" stroke="${INK}" stroke-width="1.1"/>
        <rect x="57.5" y="34" width="5" height="26" fill="#ebe3ce" stroke="${INK}" stroke-width="1.1"/>
        <ellipse cx="60" cy="74" rx="10" ry="15" fill="#292d33" stroke="${INK}" stroke-width="1.7"/>
        <rect x="55" y="88" width="10" height="14" rx="2" fill="#c79b44" stroke="${INK}" stroke-width="1.4"/>
        <circle cx="60" cy="106" r="3.2" fill="none" stroke="#855e28" stroke-width="1.7"/>
      </g>`);
  }
  if (itemId.includes('needle')) {
    return wcRigPlate(itemId, compact, '', `
      <g transform="rotate(28 60 60)">
        <line x1="60" y1="10" x2="60" y2="110" stroke="#475569" stroke-width="2"/>
        <line x1="60" y1="10" x2="60" y2="34" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>
        <ellipse cx="60" cy="58" rx="6" ry="24" fill="#e8d6b3" stroke="${INK}" stroke-width="1.5"/>
        <path d="M55 44 H65 M54.5 48 H65.5" stroke="#b91c1c" stroke-width="1.8"/>
        <path d="M54.5 68 Q60 82 65.5 68 L60 83 Z" fill="#2f3b2e"/>
      </g>`);
  }
  if (itemId.includes('bolognese')) {
    return wcRigPlate(itemId, compact, '', `
      <g transform="rotate(24 60 60)">
        <line x1="60" y1="12" x2="60" y2="108" stroke="${INK}" stroke-width="2.4"/>
        <rect x="57" y="12" width="6" height="22" rx="2" fill="#f59e0b" stroke="${INK}" stroke-width="1.2"/>
        <path d="M57 18 H63 M57 26 H63" stroke="#dc2626" stroke-width="3.5"/>
        <path d="M60 34 C76 44, 73 66, 60 80 C47 66, 44 44, 60 34 Z" fill="#2c5573" stroke="${INK}" stroke-width="1.7"/>
        <path d="M49 48 H71" stroke="#f5edd8" stroke-width="3.6"/>
        <circle cx="71" cy="43" r="2.4" fill="none" stroke="${INK}" stroke-width="1.4"/>
      </g>`);
  }
  if (itemId.includes('quill')) {
    return wcRigPlate(itemId, compact, '', `
      <g transform="rotate(18 60 60)">
        <path d="M60 12 Q57 58 60 102" fill="none" stroke="#efe4c8" stroke-width="7.5" stroke-linecap="round"/>
        <path d="M60 12 Q57 58 60 102" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M60 12 L59 32" stroke="#c82d23" stroke-width="7" stroke-linecap="round"/>
        <rect x="56" y="84" width="8" height="4" rx="1" fill="#2c3035"/>
        <circle cx="60" cy="105" r="2.8" fill="none" stroke="${INK}" stroke-width="1.5"/>
      </g>`);
  }
  return wcRigPlate(itemId, compact, '', `
    <g transform="rotate(22 60 60)">
      <line x1="60" y1="12" x2="60" y2="106" stroke="${INK}" stroke-width="2.4"/>
      <rect x="57.5" y="12" width="5" height="22" rx="2" fill="#d43524" stroke="${INK}" stroke-width="1.1"/>
      <ellipse cx="60" cy="56" rx="12" ry="20" fill="#f3e9d2" stroke="${INK}" stroke-width="1.7"/>
      <path d="M48.5 52 A12 20 0 0 1 71.5 52 Z" fill="#cf3d26" stroke="${INK}" stroke-width="1.4"/>
      <path d="M48.5 52 H71.5" stroke="${INK}" stroke-width="2.5"/>
    </g>`);
}

export function renderFeederWeightSvg(itemId: string, compact = false): string {
  const metalDef = `<linearGradient id="leadG" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#9aa4ad"/><stop offset="55%" stop-color="#69737d"/><stop offset="100%" stop-color="#3f474f"/>
  </linearGradient>
  <linearGradient id="brassG" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#f3d478"/><stop offset="52%" stop-color="#c28e34"/><stop offset="100%" stop-color="#764e15"/>
  </linearGradient>`;
  if (itemId.includes('spoon')) {
    return wcRigPlate(itemId, compact, metalDef, `
      <g transform="rotate(26 60 60)">
        <ellipse cx="63" cy="68" rx="20" ry="30" fill="#7c684a" opacity="0.22"/>
        <path d="M60 32 C76 38, 82 64, 78 82 C74 96, 46 96, 42 82 C38 64, 44 38, 60 32 Z" fill="url(#leadG)" stroke="${INK}" stroke-width="1.8"/>
        <ellipse cx="60" cy="66" rx="12" ry="18" fill="#525b63" stroke="${INK}" stroke-width="1.1" opacity="0.65"/>
        <ellipse cx="56" cy="61" rx="4" ry="8" fill="#cbd5e1" opacity="0.35"/>
        <circle cx="60" cy="39" r="3.2" fill="#f2e7d0" stroke="${INK}" stroke-width="1.4"/>
        <rect x="57" y="18" width="6" height="10" rx="2" fill="url(#brassG)" stroke="${INK}" stroke-width="1.2"/>
        <circle cx="60" cy="14" r="3.4" fill="none" stroke="${INK}" stroke-width="1.6"/>
      </g>`);
  }
  if (itemId.includes('spring')) {
    return wcRigPlate(itemId, compact, metalDef, `
      <g transform="rotate(26 60 60)">
        <ellipse cx="64" cy="64" rx="24" ry="34" fill="#7c684a" opacity="0.22"/>
        <rect x="56.5" y="18" width="7" height="84" rx="3" fill="#465239" stroke="${INK}" stroke-width="1.5"/>
        <circle cx="60" cy="14" r="3.6" fill="none" stroke="${INK}" stroke-width="1.8"/>
        <circle cx="60" cy="106" r="3.6" fill="none" stroke="${INK}" stroke-width="1.8"/>
        <rect x="53" y="42" width="14" height="36" rx="4" fill="url(#leadG)" stroke="${INK}" stroke-width="1.3"/>
        <g fill="none" stroke="url(#brassG)" stroke-width="2.5">
          <path d="M60 24 C32 34, 32 86, 60 96"/>
          <path d="M60 24 C88 34, 88 86, 60 96"/>
          <path d="M60 24 C44 38, 44 82, 60 96"/>
          <path d="M60 24 C76 38, 76 82, 60 96"/>
        </g>
        <g fill="none" stroke="${INK}" stroke-width="0.9">
          <path d="M60 24 C32 34, 32 86, 60 96 M60 24 C88 34, 88 86, 60 96 M60 24 C44 38, 44 82, 60 96 M60 24 C76 38, 76 82, 60 96"/>
        </g>
        <path d="M36 52 Q60 46 84 52 M36 68 Q60 74 84 68" fill="none" stroke="${INK}" stroke-width="1.4" opacity="0.72"/>
      </g>`);
  }
  if (itemId.includes('flat')) {
    return wcRigPlate(itemId, compact, metalDef, `
      <g transform="rotate(24 60 60)">
        <ellipse cx="63" cy="64" rx="26" ry="32" fill="#7c684a" opacity="0.24"/>
        <path d="M60 12 L57 30 H63 Z" fill="#4f5f37" stroke="${INK}" stroke-width="1.4"/>
        <rect x="34" y="30" width="52" height="58" rx="22" fill="#4c5c34" stroke="${INK}" stroke-width="1.9"/>
        <rect x="39" y="35" width="42" height="48" rx="17" fill="#3a4727" stroke="${INK}" stroke-width="1.1"/>
        <line x1="60" y1="30" x2="60" y2="94" stroke="#2c351e" stroke-width="5"/>
        <path d="M37 45 Q60 40 83 45 M36 57 Q60 52 84 57 M37 71 Q60 66 83 71" fill="none" stroke="#6f844c" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M37 45 Q60 40 83 45 M36 57 Q60 52 84 57 M37 71 Q60 66 83 71" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/>
        <ellipse cx="60" cy="96" rx="4.5" ry="6" fill="#2b2f33" stroke="${INK}" stroke-width="1.4"/>
      </g>`);
  }
  if (itemId.includes('bullet')) {
    return wcRigPlate(itemId, compact, metalDef, `
      <g transform="rotate(22 60 60)">
        <ellipse cx="63" cy="66" rx="20" ry="36" fill="#7c684a" opacity="0.22"/>
        <circle cx="60" cy="13" r="3.4" fill="none" stroke="${INK}" stroke-width="1.6"/>
        <path d="M60 16 L46 30 M60 16 L74 30" stroke="${INK}" stroke-width="1.8"/>
        <rect x="40" y="30" width="40" height="44" rx="4" fill="#525b63" fill-opacity="0.32" stroke="${INK}" stroke-width="1.8"/>
        <path d="M40 40 H80 M40 50 H80 M40 60 H80 M40 68 H80 M50 30 V74 M60 30 V74 M70 30 V74" stroke="${INK}" stroke-width="1.35"/>
        <path d="M44 74 L46 86 M76 74 L74 86" stroke="${INK}" stroke-width="2.2"/>
        <path d="M40 84 H80 L74 102 Q60 108 46 102 Z" fill="url(#leadG)" stroke="${INK}" stroke-width="1.9"/>
        <ellipse cx="60" cy="84" rx="20" ry="4" fill="#7b8691" stroke="${INK}" stroke-width="1.3"/>
      </g>`);
  }
  return wcRigPlate(itemId, compact, metalDef, `
    <g>
      <ellipse cx="60" cy="96" rx="34" ry="9" fill="#7c684a" opacity="0.26"/>
      <circle cx="38" cy="18" r="3.5" fill="none" stroke="url(#brassG)" stroke-width="1.8"/>
      <path d="M41 21 L54 34 M41 21 L66 34" stroke="${INK}" stroke-width="1.8"/>
      <rect x="30" y="34" width="60" height="46" rx="5" fill="#475569" fill-opacity="0.22" stroke="${INK}" stroke-width="1.9"/>
      <path d="M30 45 H90 M30 57 H90 M30 69 H90 M45 34 V80 M60 34 V80 M75 34 V80" stroke="${INK}" stroke-width="1.4"/>
      <rect x="32" y="78" width="56" height="13" rx="3" fill="url(#leadG)" stroke="${INK}" stroke-width="1.8"/>
    </g>`);
}

export function renderBiteAlarmSvg(itemId: string, compact = false): string {
  const defs = `<linearGradient id="baBrass" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#fce38a"/><stop offset="45%" stop-color="#d49b35"/><stop offset="100%" stop-color="#7c5012"/>
  </linearGradient>
  <linearGradient id="baClip" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#4e7a3d"/><stop offset="100%" stop-color="#26421d"/>
  </linearGradient>`;
  if (itemId.includes('electronic')) {
    return wcRigPlate(itemId, compact, defs, `
      <ellipse cx="54" cy="96" rx="36" ry="8" fill="#7c684a" opacity="0.24"/>
      <rect x="24" y="24" width="44" height="62" rx="8" fill="#32383e" stroke="${INK}" stroke-width="2"/>
      <path d="M36 24 V39 Q46 43 56 39 V24 Z" fill="#f2e7d0" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="35" cy="48" r="7" fill="#38bdf8" opacity="0.26"/>
      <circle cx="35" cy="48" r="3.4" fill="#38bdf8" stroke="${INK}" stroke-width="1.1"/>
      <circle cx="57" cy="48" r="6" fill="#ef4444" opacity="0.24"/>
      <circle cx="57" cy="48" r="3.2" fill="#ef4444" stroke="${INK}" stroke-width="1.1"/>
      <circle cx="46" cy="64" r="7.5" fill="#1f2428" stroke="#64748b" stroke-width="1.4"/>
      <circle cx="33" cy="76" r="4" fill="#475569" stroke="${INK}" stroke-width="1.2"/>
      <circle cx="59" cy="76" r="4" fill="#475569" stroke="${INK}" stroke-width="1.2"/>
      <rect x="42" y="86" width="8" height="16" rx="1.5" fill="#94a3b8" stroke="${INK}" stroke-width="1.4"/>
      <path d="M42 90 H50 M42 94 H50 M42 98 H50" stroke="${INK}" stroke-width="1"/>
      <path d="M74 88 L96 42" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="81" y="60" width="9" height="12" rx="2" transform="rotate(24 85 66)" fill="url(#baBrass)" stroke="${INK}" stroke-width="1.2"/>
      <circle cx="98" cy="39" r="9" fill="#38bdf8" opacity="0.25"/>
      <rect x="92" y="32" width="12" height="14" rx="4" fill="#38bdf8" stroke="${INK}" stroke-width="1.5"/>`);
  }
  const twin = itemId.includes('twin') || itemId.includes('glow');
  const glow = itemId.includes('glow');
  return wcRigPlate(itemId, compact, defs, `
    <ellipse cx="60" cy="96" rx="${twin ? 38 : 26}" ry="8" fill="#7c684a" opacity="0.24"/>
    ${glow ? `<circle cx="60" cy="20" r="16" fill="#84cc16" opacity="0.34"/>
      <rect x="55" y="10" width="10" height="19" rx="4" fill="#bef264" stroke="#365314" stroke-width="1.4"/>` : ''}
    <path d="M42 26 H78 L82 44 L73 48 H47 L38 44 Z" fill="url(#baClip)" stroke="${INK}" stroke-width="1.8"/>
    <path d="M46 44 L51 40 L56 44 L60 40 L64 44 L69 40 L74 44" fill="none" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="60" cy="35" r="3" fill="#cbd5e1" stroke="${INK}" stroke-width="1.2"/>
    ${twin
      ? `<path d="M51 48 C44 54, 42 60, 38 66" fill="none" stroke="#64748b" stroke-width="3" stroke-dasharray="3 2"/>
         <path d="M69 48 C76 54, 78 60, 82 66" fill="none" stroke="#64748b" stroke-width="3" stroke-dasharray="3 2"/>
         <circle cx="36" cy="78" r="16" fill="url(#baBrass)" stroke="${INK}" stroke-width="1.8"/>
         <circle cx="84" cy="78" r="16" fill="url(#baBrass)" stroke="${INK}" stroke-width="1.8"/>
         <path d="M25 81 Q36 86 47 81 M73 81 Q84 86 95 81" fill="none" stroke="${INK}" stroke-width="2"/>
         <ellipse cx="31" cy="72" rx="4" ry="2.5" fill="#fffbeb" opacity="0.55"/>
         <ellipse cx="79" cy="72" rx="4" ry="2.5" fill="#fffbeb" opacity="0.55"/>`
      : `<path d="M60 48 C56 52, 64 56, 60 61" fill="none" stroke="#64748b" stroke-width="3.2" stroke-linecap="round"/>
         <path d="M42 86 C42 64, 50 58, 60 58 C70 58, 78 64, 78 86 Q60 93 42 86 Z" fill="url(#baBrass)" stroke="${INK}" stroke-width="1.9"/>
         <ellipse cx="60" cy="87" rx="17" ry="4.5" fill="#6b4410" stroke="${INK}" stroke-width="1.4"/>
         <circle cx="60" cy="91" r="4" fill="#d49b35" stroke="${INK}" stroke-width="1.3"/>
         <path d="M51 64 C48 70, 48 78, 50 82" fill="none" stroke="#fffbeb" stroke-width="2.6" stroke-linecap="round" opacity="0.55"/>`}`);
}

export function renderFeederGumSvg(itemId: string, compact = false): string {
  const pro = itemId.includes('pro');
  const cord = pro ? '#1f8a99' : '#7b9c36';
  const cordHi = pro ? '#67d4e0' : '#bfd468';
  const flange = pro ? '#4a4f55' : '#cbd5e1';
  return wcRigPlate(itemId, compact, '', `
    <ellipse cx="56" cy="88" rx="34" ry="12" fill="#7c684a" opacity="0.26"/>
    <ellipse cx="54" cy="74" rx="32" ry="17" fill="${flange}" stroke="${INK}" stroke-width="1.7"/>
    <path d="M24 52 V73 A30 16 0 0 0 84 73 V52 Z" fill="${cord}" stroke="${INK}" stroke-width="1.7"/>
    <path d="M24 58 A30 15 0 0 0 84 58 M24 64 A30 15 0 0 0 84 64 M24 70 A30 15 0 0 0 84 70" fill="none" stroke="${cordHi}" stroke-width="1.5" opacity="0.72"/>
    <ellipse cx="54" cy="50" rx="32" ry="17" fill="${flange}" stroke="${INK}" stroke-width="1.7"/>
    <ellipse cx="54" cy="50" rx="23" ry="11" fill="${cord}" stroke="${INK}" stroke-width="1.3"/>
    <ellipse cx="54" cy="50" rx="10" ry="5.5" fill="#f2e7d0" stroke="${INK}" stroke-width="1.4"/>
    <path d="M82 62 C98 64, 106 78, 96 86 C86 93, 74 84, 84 78 C92 73, 102 88, 92 98" fill="none" stroke="${cord}" stroke-width="3" stroke-linecap="round"/>
    <path d="M82 62 C98 64, 106 78, 96 86 C86 93, 74 84, 84 78 C92 73, 102 88, 92 98" fill="none" stroke="${INK}" stroke-width="0.9" stroke-linecap="round"/>
    ${pro ? `<circle cx="91" cy="100" r="3" fill="#c79b44" stroke="${INK}" stroke-width="1.2"/>` : ''}`);
}

export function renderRigPartSvg(category: ItemCategory, itemId: string, compact = false): string | null {
  if (category === 'float') return renderFloatSvg(itemId, compact);
  if (category === 'feeder_weight') return renderFeederWeightSvg(itemId, compact);
  if (category === 'bite_alarm') return renderBiteAlarmSvg(itemId, compact);
  if (category === 'feeder_gum') return renderFeederGumSvg(itemId, compact);
  return null;
}
