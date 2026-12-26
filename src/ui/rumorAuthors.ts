/**
 * Character portraits and display profiles for the Village Fisherman's Rumor Board.
 * Each known local angler gets a recognizable name, role caption, and hand-crafted
 * circular SVG portrait; any custom/modded rumorSource falls back deterministically.
 */

export interface RumorAuthorProfile {
  readonly name: string;
  readonly role: string;
  readonly avatarSvg: string;
}

type HatKind = 'straw' | 'cap' | 'headlamp' | 'ranger' | 'flatcap' | 'bucket' | 'balding' | 'sport' | 'captain';
type BeardKind = 'full' | 'mustache' | 'short' | 'stubble' | 'none';

interface AvatarSpec {
  readonly bgTop: string;
  readonly bgBot: string;
  readonly skin: string;
  readonly shirt: string;
  readonly shirtAccent: string;
  readonly hair: string;
  readonly hat: HatKind;
  readonly hatColor: string;
  readonly beard: BeardKind;
  readonly glasses?: boolean;
}

function renderPortraitSvg(spec: AvatarSpec): string {
  const { bgTop, bgBot, skin, shirt, shirtAccent, hair, hat, hatColor, beard, glasses } = spec;

  const hatSvg = (() => {
    switch (hat) {
      case 'straw':
        return (
          `<ellipse cx="20" cy="14" rx="14.5" ry="3.2" fill="#e6c478" stroke="#6b4b1e" stroke-width="1"/>` +
          `<path d="M12 13.5 C12.5 7 27.5 7 28 13.5 Z" fill="${hatColor}" stroke="#6b4b1e" stroke-width="1"/>` +
          `<path d="M12.6 12.2 H27.4" stroke="#9a3412" stroke-width="1.6"/>`
        );
      case 'cap':
        return (
          `<path d="M11 15 C11.5 8 28.5 8 29 15 Z" fill="${hatColor}" stroke="#1e293b" stroke-width="1"/>` +
          `<path d="M11 14.5 Q22 12.2 31.5 15.2 Q23 16.4 11 15.4 Z" fill="#1e3a5f" stroke="#0f172a" stroke-width="0.8"/>`
        );
      case 'headlamp':
        return (
          `<path d="M11 15.5 C11.5 7.5 28.5 7.5 29 15.5 Z" fill="${hatColor}" stroke="#0f172a" stroke-width="1"/>` +
          `<rect x="11" y="13.2" width="18" height="2.6" rx="1.2" fill="#334155" stroke="#0f172a" stroke-width="0.7"/>` +
          `<circle cx="20" cy="14.4" r="2.2" fill="#fef08a" stroke="#ca8a04" stroke-width="0.8"/>` +
          `<circle cx="20" cy="14.4" r="4.2" fill="#fde047" opacity="0.26"/>`
        );
      case 'ranger':
        return (
          `<path d="M10.5 13.5 L12.5 8.2 Q20 6.8 27.5 8.2 L29.5 13.5 Z" fill="${hatColor}" stroke="#14532d" stroke-width="1"/>` +
          `<path d="M11.5 13.6 H28.5" stroke="#ca8a04" stroke-width="1.5"/>` +
          `<ellipse cx="20" cy="15.2" rx="9.8" ry="1.8" fill="#1e293b"/>` +
          `<circle cx="20" cy="10.8" r="1.4" fill="#facc15"/>`
        );
      case 'flatcap':
        return (
          `<path d="M10.5 14.2 C11 8.5 28 8 29.8 14.2 Z" fill="${hatColor}" stroke="#292524" stroke-width="1"/>` +
          `<path d="M11 14.2 Q20 12.6 29.8 14.8 Q22 16 11 14.8 Z" fill="#44403c"/>`
        );
      case 'bucket':
        return (
          `<path d="M12.5 13.5 L14 8.5 Q20 7.4 26 8.5 L27.5 13.5 Z" fill="${hatColor}" stroke="#365314" stroke-width="1"/>` +
          `<path d="M9.5 15.6 Q20 11.8 30.5 15.6 Q20 17 9.5 15.6 Z" fill="${hatColor}" stroke="#365314" stroke-width="0.95"/>`
        );
      case 'balding':
        return (
          `<path d="M11.5 17.5 C11.2 13.5 13 11.5 14.4 13.8" fill="none" stroke="${hair}" stroke-width="2.2" stroke-linecap="round"/>` +
          `<path d="M28.5 17.5 C28.8 13.5 27 11.5 25.6 13.8" fill="none" stroke="${hair}" stroke-width="2.2" stroke-linecap="round"/>`
        );
      case 'sport':
        return (
          `<path d="M11.2 15 C11.6 8.2 28.4 8.2 28.8 15 Z" fill="${hatColor}" stroke="#1e293b" stroke-width="1"/>` +
          `<path d="M11.5 14.6 Q21 12.6 31.2 15.4 Q22.5 16.4 11.5 15.3 Z" fill="#0f172a"/>` +
          `<rect x="14.2" y="10.4" width="4.8" height="2.6" rx="1.1" fill="#0ea5e9" stroke="#0f172a" stroke-width="0.7"/>` +
          `<rect x="21.0" y="10.4" width="4.8" height="2.6" rx="1.1" fill="#0ea5e9" stroke="#0f172a" stroke-width="0.7"/>` +
          `<line x1="19" y1="11.6" x2="21" y2="11.6" stroke="#0f172a" stroke-width="0.8"/>`
        );
      case 'captain':
        return (
          `<path d="M10.5 13.2 L12.2 8.2 Q20 6.8 27.8 8.2 L29.5 13.2 Z" fill="#f8fafc" stroke="#334155" stroke-width="1"/>` +
          `<rect x="11.8" y="12.6" width="16.4" height="2.2" rx="0.6" fill="${hatColor}"/>` +
          `<ellipse cx="20" cy="15.1" rx="9.4" ry="1.6" fill="#0f172a"/>` +
          `<circle cx="20" cy="10.6" r="1.4" fill="#eab308"/>`
        );
    }
  })();

  const beardSvg = (() => {
    switch (beard) {
      case 'full':
        return (
          `<path d="M12.8 22.5 C12.8 28.8 16.2 31.6 20 31.6 C23.8 31.6 27.2 28.8 27.2 22.5 ` +
          `Q23.5 24.4 20 23.6 Q16.5 24.4 12.8 22.5 Z" fill="${hair}" stroke="#3f3f46" stroke-width="0.7"/>` +
          `<path d="M16.2 23.6 Q20 22.4 23.8 23.6" fill="none" stroke="#e2e8f0" stroke-width="0.7" opacity="0.65"/>`
        );
      case 'mustache':
        return (
          `<path d="M14.8 24.2 Q17.4 21.9 20 23.4 Q22.6 21.9 25.2 24.2 Q22.4 25.4 20 24.4 Q17.6 25.4 14.8 24.2 Z" ` +
          `fill="${hair}" stroke="#292524" stroke-width="0.55"/>`
        );
      case 'short':
        return (
          `<path d="M13.6 22.8 C14 27.6 16.8 29.4 20 29.4 C23.2 29.4 26 27.6 26.4 22.8 ` +
          `Q23.2 25.2 20 24.8 Q16.8 25.2 13.6 22.8 Z" fill="${hair}" opacity="0.92"/>`
        );
      case 'stubble':
        return (
          `<path d="M13.6 22.5 C14 26.8 16.6 28.6 20 28.6 C23.4 28.6 26 26.8 26.4 22.5 ` +
          `Q20 25.6 13.6 22.5 Z" fill="${hair}" opacity="0.32"/>`
        );
      case 'none':
        return '';
    }
  })();

  const glassesSvg = glasses
    ? `<circle cx="16.5" cy="19.3" r="2.6" fill="rgba(255,255,255,0.22)" stroke="#334155" stroke-width="0.9"/>` +
      `<circle cx="23.5" cy="19.3" r="2.6" fill="rgba(255,255,255,0.22)" stroke="#334155" stroke-width="0.9"/>` +
      `<line x1="19.1" y1="19.3" x2="20.9" y2="19.3" stroke="#334155" stroke-width="0.9"/>`
    : '';

  return (
    `<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">` +
    `<rect width="40" height="40" rx="20" fill="${bgBot}"/>` +
    `<path d="M0 0 H40 V23 Q20 28 0 23 Z" fill="${bgTop}"/>` +
    `<path d="M5 40 C6.5 31.2 12.2 28.2 20 28.2 C27.8 28.2 33.5 31.2 35 40 Z" fill="${shirt}" stroke="#23170e" stroke-width="1"/>` +
    `<path d="M15.6 29 L20 35.2 L24.4 29" fill="none" stroke="${shirtAccent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<rect x="17.2" y="25.2" width="5.6" height="4.4" rx="2" fill="${skin}"/>` +
    `<circle cx="12.2" cy="20.2" r="2.1" fill="${skin}" stroke="#7c4a2b" stroke-width="0.6"/>` +
    `<circle cx="27.8" cy="20.2" r="2.1" fill="${skin}" stroke="#7c4a2b" stroke-width="0.6"/>` +
    `<ellipse cx="20" cy="19.8" rx="7.6" ry="8.4" fill="${skin}" stroke="#6b3f23" stroke-width="0.9"/>` +
    `<circle cx="15.2" cy="21.6" r="1.4" fill="#f87171" opacity="0.24"/>` +
    `<circle cx="24.8" cy="21.6" r="1.4" fill="#f87171" opacity="0.24"/>` +
    `<circle cx="16.8" cy="19.2" r="1.05" fill="#1c1917"/>` +
    `<circle cx="23.2" cy="19.2" r="1.05" fill="#1c1917"/>` +
    `<path d="M15.2 17.3 Q16.8 16.5 18.4 17.2" fill="none" stroke="${hair}" stroke-width="1.05" stroke-linecap="round"/>` +
    `<path d="M21.6 17.2 Q23.2 16.5 24.8 17.3" fill="none" stroke="${hair}" stroke-width="1.05" stroke-linecap="round"/>` +
    `<path d="M19.8 19.6 L19.2 21.8 L20.8 22.0" fill="none" stroke="#9a5c37" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M17.2 24.4 Q20 26.2 22.8 24.4" fill="none" stroke="#7c2d12" stroke-width="1" stroke-linecap="round"/>` +
    beardSvg +
    glassesSvg +
    hatSvg +
    `</svg>`
  );
}

interface NamedAuthorEntry {
  readonly name: string;
  readonly role: string;
  readonly spec: AvatarSpec;
}

const KNOWN_AUTHORS: Readonly<Record<string, NamedAuthorEntry>> = {
  'Дед Матвей с восточного края': {
    name: 'Дед Матвей',
    role: 'с восточного края',
    spec: { bgTop: '#fef3c7', bgBot: '#d97706', skin: '#f3c49d', shirt: '#7c2d12', shirtAccent: '#fde68a', hair: '#e5e7eb', hat: 'straw', hatColor: '#f3d58d', beard: 'full' },
  },
  'Рыбак у мостовой опоры': {
    name: 'Виктор',
    role: 'рыбак у мостовой опоры',
    spec: { bgTop: '#bae6fd', bgBot: '#0284c7', skin: '#f5caa5', shirt: '#1e3a8a', shirtAccent: '#f8fafc', hair: '#573b26', hat: 'cap', hatColor: '#2563eb', beard: 'stubble' },
  },
  'Ночной доночник из станицы': {
    name: 'Семён',
    role: 'ночной доночник из станицы',
    spec: { bgTop: '#312e81', bgBot: '#1e1b4b', skin: '#ecc09a', shirt: '#334155', shirtAccent: '#94a3b8', hair: '#44403c', hat: 'headlamp', hatColor: '#1e293b', beard: 'mustache' },
  },
  'Егерь с озера Моховец': {
    name: 'Иваныч',
    role: 'егерь с озера Моховец',
    spec: { bgTop: '#bbf7d0', bgBot: '#15803d', skin: '#f0be96', shirt: '#3f6212', shirtAccent: '#d9f99d', hair: '#9a5b32', hat: 'ranger', hatColor: '#166534', beard: 'mustache' },
  },
  'Сосед с улицы у Чиганака': {
    name: 'Петрович',
    role: 'сосед с улицы у Чиганака',
    spec: { bgTop: '#fde68a', bgBot: '#b45309', skin: '#f3c6a0', shirt: '#713f12', shirtAccent: '#fef08a', hair: '#9ca3af', hat: 'flatcap', hatColor: '#78716c', beard: 'none', glasses: true },
  },
  'Карпятник из Затона': {
    name: 'Григорий',
    role: 'карпятник из Затона',
    spec: { bgTop: '#d9f99d', bgBot: '#4d7c0f', skin: '#f2c197', shirt: '#365314', shirtAccent: '#bef264', hair: '#3f2e21', hat: 'bucket', hatColor: '#65a30d', beard: 'short' },
  },
  'Михалыч из магазина «Клёвый»': {
    name: 'Михалыч',
    role: 'из магазина «Клёвый»',
    spec: { bgTop: '#fed7aa', bgBot: '#c2410c', skin: '#f5c7a2', shirt: '#4d7c0f', shirtAccent: '#fef9c3', hair: '#cbd5e1', hat: 'balding', hatColor: '#cbd5e1', beard: 'mustache', glasses: true },
  },
  'Спиннингист с переката': {
    name: 'Артём',
    role: 'спиннингист с переката',
    spec: { bgTop: '#7dd3fc', bgBot: '#0369a1', skin: '#f6cca9', shirt: '#0f766e', shirtAccent: '#99f6e4', hair: '#451a03', hat: 'sport', hatColor: '#b91c1c', beard: 'none' },
  },
  'Дед Степан с пристани': {
    name: 'Дед Степан',
    role: 'с пристани',
    spec: { bgTop: '#e0f2fe', bgBot: '#1d4ed8', skin: '#efc098', shirt: '#1e3a5f', shirtAccent: '#e2e8f0', hair: '#f1f5f9', hat: 'captain', hatColor: '#1e3a8a', beard: 'full' },
  },
};

const FALLBACK_SPECS: readonly AvatarSpec[] = [
  KNOWN_AUTHORS['Рыбак у мостовой опоры']!.spec,
  KNOWN_AUTHORS['Карпятник из Затона']!.spec,
  KNOWN_AUTHORS['Сосед с улицы у Чиганака']!.spec,
  KNOWN_AUTHORS['Спиннингист с переката']!.spec,
];

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function resolveRumorAuthor(rumorSource: string): RumorAuthorProfile {
  const clean = rumorSource.trim();
  const known = KNOWN_AUTHORS[clean];
  if (known) {
    return { name: known.name, role: known.role, avatarSvg: renderPortraitSvg(known.spec) };
  }
  const spec = FALLBACK_SPECS[hashString(clean) % FALLBACK_SPECS.length]!;
  return {
    name: clean || 'Местный рыбак',
    role: 'рыбак из станицы',
    avatarSvg: renderPortraitSvg(spec),
  };
}
