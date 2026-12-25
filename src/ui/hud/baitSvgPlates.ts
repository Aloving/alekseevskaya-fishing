/**
 * Vintage naturalist watercolor-and-sepia-ink SVG plates for all 18 baits.
 * Matches the warm cream cold-pressed paper + soft dusty-blue wash + fine ink
 * contour aesthetic of public/assets/fish/{carp,gudgeon,rudd}.jpg and serves as
 * the seamless fallback when a bait does not have a raster image configured.
 */

const INK = '#3b2b1d';

function wcPlate(id: string, body: string): string {
  return `<svg viewBox="0 0 120 120" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
    <defs>
      <radialGradient id="wp_${id}" cx="48%" cy="46%" r="62%">
        <stop offset="0%" stop-color="#fbf7ec"/>
        <stop offset="72%" stop-color="#f5eddc"/>
        <stop offset="100%" stop-color="#ebe0c9"/>
      </radialGradient>
      <radialGradient id="wh_${id}" cx="50%" cy="52%" r="42%">
        <stop offset="0%" stop-color="#b9cdd9" stop-opacity="0.46"/>
        <stop offset="68%" stop-color="#c9d8e0" stop-opacity="0.24"/>
        <stop offset="100%" stop-color="#c9d8e0" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="120" height="120" fill="url(#wp_${id})"/>
    <path d="M22 46 Q34 18 66 22 Q98 24 100 56 Q104 88 74 96 Q44 104 24 84 Q12 68 22 46 Z" fill="url(#wh_${id})"/>
    <ellipse cx="60" cy="84" rx="34" ry="8" fill="#8b9aa6" opacity="0.22"/>
    ${body}
  </svg>`;
}

function breadPlate(): string {
  return wcPlate('bread', `
    <path d="M26 60 Q28 36 52 34 Q72 32 76 48 Q80 68 62 74 Q36 78 26 60 Z" fill="#f7ebd0" stroke="${INK}" stroke-width="1.6"/>
    <path d="M27 56 Q26 39 48 34 Q63 31 71 39" fill="none" stroke="#b67a34" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M27 56 Q26 39 48 34 Q63 31 71 39" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/>
    <g fill="#d9c6a3" opacity="0.55">
      <circle cx="44" cy="48" r="2.1"/><circle cx="56" cy="52" r="2.6"/><circle cx="39" cy="58" r="1.8"/><circle cx="51" cy="61" r="1.6"/>
    </g>
    <g stroke="${INK}" stroke-width="1.5">
      <circle cx="77" cy="66" r="12" fill="#f5e6c5"/>
      <circle cx="59" cy="75" r="11" fill="#efe0bc"/>
      <circle cx="84" cy="48" r="9.5" fill="#f8ecd2"/>
    </g>
    <g fill="#fffdf6" opacity="0.65">
      <circle cx="73" cy="62" r="3"/><circle cx="55" cy="71" r="2.8"/><circle cx="81" cy="45" r="2.3"/>
    </g>
  `);
}

function barleyPlate(): string {
  const grains: readonly [number, number, number][] = [
    [42, 46, -24], [64, 42, 18], [80, 56, 38], [56, 59, -12], [40, 68, 22], [68, 72, -20],
  ];
  const items = grains.map(([x, y, r]) => `
    <g transform="translate(${x} ${y}) rotate(${r})">
      <ellipse cx="0" cy="0" rx="12" ry="7.5" fill="#ead8b1" stroke="${INK}" stroke-width="1.4"/>
      <path d="M-10 0 Q0 2 10 0" fill="none" stroke="#6b4b2a" stroke-width="1.5" stroke-linecap="round"/>
      <ellipse cx="-2" cy="-2.6" rx="5.5" ry="1.8" fill="#fffaf0" opacity="0.6"/>
    </g>`).join('');
  return wcPlate('barley', items);
}

function mastyrkaPlate(): string {
  return wcPlate('mastyrka', `
    <g stroke="${INK}" stroke-width="1.5">
      <circle cx="44" cy="58" r="16" fill="#e5b842"/>
      <circle cx="74" cy="55" r="15" fill="#deb039"/>
      <circle cx="60" cy="72" r="15.5" fill="#ecc452"/>
      <circle cx="57" cy="43" r="12.5" fill="#f0ca5e"/>
    </g>
    <g fill="#b57e1c" opacity="0.45">
      <circle cx="40" cy="62" r="1.8"/><circle cx="48" cy="54" r="1.4"/><circle cx="76" cy="59" r="1.7"/>
      <circle cx="63" cy="75" r="1.9"/><circle cx="54" cy="45" r="1.4"/><circle cx="68" cy="48" r="1.5"/>
    </g>
    <g fill="#fff8d6" opacity="0.62">
      <circle cx="39" cy="52" r="4"/><circle cx="69" cy="49" r="3.6"/><circle cx="55" cy="66" r="4"/><circle cx="53" cy="39" r="3"/>
    </g>
  `);
}

function curdDoughPlate(): string {
  return wcPlate('curd', `
    <g stroke="${INK}" stroke-width="1.45">
      <circle cx="44" cy="60" r="15" fill="#f5ecd6"/>
      <circle cx="76" cy="60" r="15" fill="#efe4ca"/>
      <circle cx="60" cy="44" r="14.5" fill="#f9f2e1"/>
      <circle cx="60" cy="72" r="15.5" fill="#f7efdc"/>
    </g>
    <g stroke="#5b8439" stroke-width="1.3" stroke-linecap="round" opacity="0.75">
      <path d="M56 40 l3 2 M63 44 l-2 3 M41 58 l3 2 M75 56 l-2 3 M58 70 l3 -2 M64 75 l-3 2"/>
    </g>
  `);
}

function peaPlate(): string {
  const peas: readonly [number, number, number][] = [
    [45, 50, 12], [67, 46, 12], [80, 62, 12.5], [38, 66, 12], [58, 63, 13], [67, 76, 12],
  ];
  return wcPlate('pea', peas.map(([x, y, r]) => `
    <circle cx="${x}" cy="${y}" r="${r}" fill="#dfba4a" stroke="${INK}" stroke-width="1.45"/>
    <path d="M${x - 4} ${y - 6} Q${x} ${y - 1} ${x + 3} ${y - 7}" fill="none" stroke="#855a1c" stroke-width="1.1"/>
    <circle cx="${x - 3.5}" cy="${y - 3.5}" r="3.2" fill="#fff8d4" opacity="0.65"/>
  `).join(''));
}

function cornPlate(): string {
  const kernels: readonly [number, number, number][] = [
    [44, 46, -24], [64, 42, 14], [81, 56, 36], [37, 64, -38], [58, 59, -6], [73, 73, 18], [50, 77, -14],
  ];
  return wcPlate('corn', kernels.map(([x, y, r]) => `
    <g transform="translate(${x} ${y}) rotate(${r})">
      <path d="M-9 -6 Q0 -12 9 -6 L7 8 Q0 11 -7 8 Z" fill="#f2be29" stroke="${INK}" stroke-width="1.45"/>
      <path d="M-6 5 Q0 9 6 5 L5 8 Q0 10 -5 8 Z" fill="#faf0c2"/>
      <ellipse cx="-2" cy="-4" rx="4" ry="2.2" fill="#fff9d6" opacity="0.72"/>
    </g>`).join(''));
}

function wormPlate(large: boolean): string {
  const body = large ? '#8d3a36' : '#ba4938';
  const hi = large ? '#d98f84' : '#e89580';
  const band = large ? '#d89b8a' : '#e5aa8c';
  const w = large ? 11.5 : 8.5;
  return wcPlate(large ? 'nc' : 'worm', `
    <g fill="none" stroke-linecap="round">
      <path d="M26 76 C26 42, 48 30, 62 48 C74 64, 94 60, 90 36" stroke="${INK}" stroke-width="${w + 3}"/>
      <path d="M26 76 C26 42, 48 30, 62 48 C74 64, 94 60, 90 36" stroke="${body}" stroke-width="${w}"/>
      <path d="M46 39 C51 39, 56 42, 60 46" stroke="${band}" stroke-width="${w + 1}"/>
      <path d="M26 76 C26 42, 48 30, 62 48 C74 64, 94 60, 90 36" stroke="${hi}" stroke-width="2.2" stroke-dasharray="2 5"/>
      <path d="M36 82 C52 88, 76 80, 92 66" stroke="${INK}" stroke-width="${w + 1}"/>
      <path d="M36 82 C52 88, 76 80, 92 66" stroke="${body}" stroke-width="${w - 1.5}"/>
      <path d="M36 82 C52 88, 76 80, 92 66" stroke="${hi}" stroke-width="1.8" stroke-dasharray="2 5"/>
    </g>
  `);
}

function larvaPlate(kind: 'maggot' | 'bloodworm' | 'bark_beetle'): string {
  if (kind === 'bloodworm') {
    return wcPlate('bloodworm', `
      <g fill="none" stroke-linecap="round">
        <path d="M28 66 C38 42, 60 40, 74 56 C84 68, 94 58, 92 44" stroke="${INK}" stroke-width="5.6"/>
        <path d="M28 66 C38 42, 60 40, 74 56 C84 68, 94 58, 92 44" stroke="#b91c26" stroke-width="3.8"/>
        <path d="M34 46 C46 66, 68 78, 86 68" stroke="${INK}" stroke-width="5.4"/>
        <path d="M34 46 C46 66, 68 78, 86 68" stroke="#cf2330" stroke-width="3.6"/>
        <path d="M40 78 C54 56, 70 40, 86 38" stroke="${INK}" stroke-width="5.2"/>
        <path d="M40 78 C54 56, 70 40, 86 38" stroke="#a61822" stroke-width="3.4"/>
        <path d="M28 66 C38 42, 60 40, 74 56 C84 68, 94 58, 92 44" stroke="#f78b91" stroke-width="1.2" stroke-dasharray="2 4"/>
      </g>
    `);
  }
  if (kind === 'bark_beetle') {
    const grubs: readonly [number, number, number][] = [[44, 52, -28], [72, 46, 26], [62, 68, -8], [38, 70, 38]];
    return wcPlate('barkbeetle', grubs.map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M-15 4 C-14 -9, 8 -10, 14 2 C10 8, -8 9, -15 4 Z" fill="#f7eed2" stroke="${INK}" stroke-width="1.45"/><path d="M-8 -4 V6 M-2 -5 V6 M4 -4 V5" stroke="#c9b489" stroke-width="1.1"/><circle cx="13" cy="1" r="3.4" fill="#a86228" stroke="${INK}" stroke-width="1.2"/></g>`).join(''));
  }
  const grubs: readonly [number, number, number][] = [
    [42, 46, -24], [70, 42, 22], [58, 58, 6], [78, 66, -26], [38, 68, 30], [56, 76, -12],
  ];
  return wcPlate('maggot', grubs.map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse cx="0" cy="0" rx="15" ry="5.5" fill="#f7f1db" stroke="${INK}" stroke-width="1.35"/><path d="M-8 -4 V4 M-2 -5 V5 M4 -5 V5 M9 -4 V4" stroke="#c8b992" stroke-width="0.9"/><circle cx="13" cy="0" r="1.2" fill="${INK}"/></g>`).join(''));
}

function insectPlate(isBeetle: boolean): string {
  if (isBeetle) {
    return wcPlate('beetle', `
      <g stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round">
        <path d="M46 46 L28 34 M42 60 L24 62 M46 74 L30 88"/>
        <path d="M74 46 L92 34 M78 60 L96 62 M74 74 L90 88"/>
        <path d="M54 32 Q46 22 40 24 M66 32 Q74 22 80 24"/>
      </g>
      <ellipse cx="60" cy="36" rx="12" ry="9" fill="#473428" stroke="${INK}" stroke-width="1.6"/>
      <ellipse cx="60" cy="64" rx="19" ry="24" fill="#9a552c" stroke="${INK}" stroke-width="1.7"/>
      <line x1="60" y1="42" x2="60" y2="88" stroke="${INK}" stroke-width="1.4"/>
      <path d="M52 46 V82 M68 46 V82" stroke="#6e3618" stroke-width="1.1" opacity="0.65"/>
      <ellipse cx="52" cy="56" rx="4" ry="8" fill="#d48c58" opacity="0.45"/>
    `);
  }
  return wcPlate('grasshopper', `
    <g stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round">
      <path d="M58 60 L34 36 L22 72"/>
      <path d="M54 66 L44 84 M66 64 L62 84 M76 58 L84 76"/>
      <path d="M88 45 Q100 32 106 24 M86 43 Q96 28 98 18" stroke-width="1.2"/>
    </g>
    <ellipse cx="58" cy="58" rx="28" ry="10.5" fill="#7c9f35" stroke="${INK}" stroke-width="1.6" transform="rotate(-18 58 58)"/>
    <path d="M36 62 Q60 44 82 48 Q64 62 36 62 Z" fill="#9bb84c" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="84" cy="48" r="7.5" fill="#6b8d2b" stroke="${INK}" stroke-width="1.5"/>
    <circle cx="87" cy="46" r="2.2" fill="#3a2a19"/>
  `);
}

function boiliePlate(): string {
  return wcPlate('boilie', `
    <g stroke="${INK}" stroke-width="1.6">
      <circle cx="44" cy="62" r="15.5" fill="#c95b58"/>
      <circle cx="76" cy="60" r="15.5" fill="#d99a38"/>
      <circle cx="60" cy="44" r="15" fill="#e0a843"/>
      <circle cx="60" cy="74" r="15" fill="#b84c4a"/>
    </g>
    <g fill="#fff5e0" opacity="0.52">
      <circle cx="39" cy="56" r="4"/><circle cx="71" cy="54" r="4"/><circle cx="55" cy="39" r="3.8"/><circle cx="55" cy="68" r="3.8"/>
    </g>
  `);
}

function liveBaitPlate(isBleak: boolean): string {
  const back = isBleak ? '#5f7382' : '#7b7256';
  const belly = isBleak ? '#f3f6f8' : '#efe7d2';
  const spots = isBleak
    ? ''
    : '<g fill="#4d606e" opacity="0.72"><circle cx="46" cy="59" r="3.2"/><circle cx="57" cy="58" r="3.5"/><circle cx="68" cy="58" r="3.3"/><circle cx="78" cy="59" r="2.8"/></g>';
  return wcPlate(isBleak ? 'bleak' : 'gudgeon', `
    <path d="M30 60 L14 45 Q22 60 14 75 Z" fill="#c7bea8" stroke="${INK}" stroke-width="1.4"/>
    <path d="M52 46 Q62 34 72 47 Z" fill="#c7bea8" stroke="${INK}" stroke-width="1.3"/>
    <path d="M26 60 Q60 39 98 58 Q62 77 26 60 Z" fill="${belly}" stroke="${INK}" stroke-width="1.6"/>
    <path d="M28 59 Q60 40 97 57 Q62 56 28 59 Z" fill="${back}" opacity="0.82"/>
    ${spots}
    <path d="M80 51 Q76 59 80 66" fill="none" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="88" cy="56" r="3.4" fill="#f7e8a4" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="88.8" cy="56" r="1.6" fill="#1e1b18"/>
  `);
}

function lurePlate(id: string): string {
  if (id === 'jig_silicone') {
    return wcPlate('jig', `
      <path d="M36 46 Q56 28 74 44 L70 49" fill="none" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M24 62 Q48 44 82 54 Q96 58 102 48 L100 66 Q94 62 82 64 Q48 72 24 62 Z" fill="#9bc938" stroke="${INK}" stroke-width="1.6"/>
      <path d="M32 61 Q56 53 84 58" fill="none" stroke="#e5f7a8" stroke-width="2.6" opacity="0.7"/>
      <circle cx="24" cy="60" r="8.5" fill="#64748b" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="22" cy="57" r="2.2" fill="#cbd5e1"/>
    `);
  }
  if (id === 'spoon_metal') {
    return wcPlate('spoon', `
      <g transform="rotate(-24 60 60)">
        <path d="M22 60 C34 42, 68 44, 90 54 C94 58, 94 62, 90 66 C68 76, 34 78, 22 60 Z" fill="#d5dce2" stroke="${INK}" stroke-width="1.7"/>
        <path d="M28 60 C40 48, 66 50, 84 57 C66 66, 40 68, 28 60 Z" fill="#c9a55a" opacity="0.68"/>
        <path d="M10 60 L22 55 L22 65 Z" fill="#c93832" stroke="${INK}" stroke-width="1.3"/>
        <path d="M90 60 H102 M102 60 L96 50 M102 60 L96 70" fill="none" stroke="#475569" stroke-width="2.2" stroke-linecap="round"/>
      </g>
    `);
  }
  return wcPlate('wobbler', `
    <g transform="rotate(-14 60 60)">
      <path d="M88 58 L104 66 L98 71 L84 64 Z" fill="#dcebf2" stroke="${INK}" stroke-width="1.2" opacity="0.82"/>
      <ellipse cx="58" cy="56" rx="28" ry="14" fill="#c88135" stroke="${INK}" stroke-width="1.7"/>
      <path d="M32 54 Q58 41 84 53 Q58 53 32 54 Z" fill="#4f5e2e"/>
      <path d="M34 62 Q58 72 82 62 Q58 66 34 62 Z" fill="#e86a2c"/>
      <circle cx="77" cy="53" r="3.6" fill="#f7e38c" stroke="${INK}" stroke-width="1.2"/>
      <circle cx="78" cy="53" r="1.7" fill="#1e1b18"/>
      <path d="M54 70 V78 M54 78 L49 74 M54 78 L59 74 M30 56 L22 62 M22 62 L27 65" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round"/>
    </g>
  `);
}

export function renderWatercolorBaitSvg(baitId: string, category?: string): string {
  switch (baitId) {
    case 'bread': return breadPlate();
    case 'pearl_barley': return barleyPlate();
    case 'mastyrka': return mastyrkaPlate();
    case 'curd_dough': return curdDoughPlate();
    case 'pea': return peaPlate();
    case 'corn': return cornPlate();
    case 'worm': return wormPlate(false);
    case 'nightcrawler': return wormPlate(true);
    case 'maggot': return larvaPlate('maggot');
    case 'bloodworm': return larvaPlate('bloodworm');
    case 'bark_beetle_larva': return larvaPlate('bark_beetle');
    case 'grasshopper': return insectPlate(false);
    case 'may_beetle': return insectPlate(true);
    case 'boilie_sweet': return boiliePlate();
    case 'gudgeon_live': return liveBaitPlate(false);
    case 'bleak_live': return liveBaitPlate(true);
    case 'jig_silicone':
    case 'spoon_metal':
    case 'wobbler_crank':
      return lurePlate(baitId);
    default:
      if (category === 'worm') return wormPlate(false);
      if (category === 'larva') return larvaPlate('maggot');
      if (category === 'insect') return insectPlate(false);
      if (category === 'boilie') return boiliePlate();
      if (category === 'live_bait') return liveBaitPlate(true);
      if (category === 'lure') return lurePlate('spoon_metal');
      return breadPlate();
  }
}
