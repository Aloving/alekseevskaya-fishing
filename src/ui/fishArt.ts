/**
 * Species-specific visuals for all Russian freshwater fish species
 * (used in the RR 1.6 Catch Popup & Trophy Book): prefers data-driven realistic
 * images when configured in species_14_catalog.json, with vector SVG fallback.
 */
import type { SpeciesDef } from '../core/types';
import { isAssetPreloaded } from '../renderer/assetPreloader';

interface FishVisualSpec {
  readonly back: string;
  readonly belly: string;
  readonly fin: string;
  readonly bodyScaleY: number;
  readonly stripes?: boolean;
  readonly spots?: boolean;
}

const FISH_SPECS: Readonly<Record<string, FishVisualSpec>> = {
  pike: { back: '#3f6212', belly: '#ecfccb', fin: '#a16207', bodyScaleY: 0.56, spots: true },
  zander: { back: '#475569', belly: '#e2e8f0', fin: '#64748b', bodyScaleY: 0.64, stripes: true },
  perch: { back: '#365314', belly: '#fef08a', fin: '#dc2626', bodyScaleY: 0.86, stripes: true },
  chub: { back: '#334155', belly: '#f1f5f9', fin: '#ea580c', bodyScaleY: 0.72 },
  ide: { back: '#475569', belly: '#fef9c3', fin: '#dc2626', bodyScaleY: 0.82 },
  gudgeon: { back: '#78716c', belly: '#f5f5f4', fin: '#a8a29e', bodyScaleY: 0.58, spots: true },
  bleak: { back: '#64748b', belly: '#f8fafc', fin: '#cbd5e1', bodyScaleY: 0.54 },
  roach: { back: '#475569', belly: '#f8fafc', fin: '#ef4444', bodyScaleY: 0.84 },
  rudd: { back: '#65a30d', belly: '#fef08a', fin: '#dc2626', bodyScaleY: 0.9 },
  bream: { back: '#78350f', belly: '#fde68a', fin: '#451a03', bodyScaleY: 1.15 },
  silver_bream: { back: '#64748b', belly: '#f1f5f9', fin: '#fb7185', bodyScaleY: 1.05 },
  crucian: { back: '#a16207', belly: '#fef08a', fin: '#ca8a04', bodyScaleY: 1.12 },
  tench: { back: '#14532d', belly: '#a3e635', fin: '#365314', bodyScaleY: 0.92 },
  carp: { back: '#92400e', belly: '#fde68a', fin: '#b45309', bodyScaleY: 0.98 },
  burbot: { back: '#57534e', belly: '#fef3c7', fin: '#78716c', bodyScaleY: 0.56, spots: true },
  catfish: { back: '#374151', belly: '#d1d5db', fin: '#4b5563', bodyScaleY: 0.62, spots: true },
};

export function renderFishSvg(speciesId: string, width = 220): string {
  const spec = FISH_SPECS[speciesId] ?? {
    back: '#475569',
    belly: '#f1f5f9',
    fin: '#94a3b8',
    bodyScaleY: 0.8,
  };
  const h = Math.round(width * 0.48);
  const ry = Math.round(30 * spec.bodyScaleY);
  const gid = `fg_${speciesId}`;

  const stripes = spec.stripes
    ? `<g stroke="#1e293b" stroke-width="4" opacity="0.42">
        <line x1="95" y1="${55 - ry}" x2="90" y2="${55 + ry * 0.2}"/>
        <line x1="115" y1="${55 - ry}" x2="110" y2="${55 + ry * 0.3}"/>
        <line x1="135" y1="${55 - ry}" x2="130" y2="${55 + ry * 0.25}"/>
        <line x1="155" y1="${55 - ry + 4}" x2="150" y2="${55 + ry * 0.15}"/>
      </g>`
    : '';
  const spots = spec.spots
    ? `<g fill="#fef9c3" opacity="0.48">
        <circle cx="96" cy="48" r="3"/><circle cx="118" cy="54" r="3.5"/>
        <circle cx="138" cy="46" r="3"/><circle cx="154" cy="56" r="2.8"/>
      </g>`
    : '';

  return `<svg viewBox="0 0 240 112" width="${width}" height="${h}">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${spec.back}"/>
        <stop offset="58%" stop-color="${spec.belly}"/>
        <stop offset="100%" stop-color="#ffffff"/>
      </linearGradient>
    </defs>
    <!-- Tail fin -->
    <path d="M52 56 L14 26 Q26 56 14 86 Z" fill="${spec.fin}" stroke="#1e293b" stroke-width="1.6"/>
    <!-- Dorsal fin -->
    <path d="M90 ${56 - ry + 4} Q126 ${32 - ry} 156 ${56 - ry + 6} Z" fill="${spec.fin}" stroke="#1e293b" stroke-width="1.4"/>
    <!-- Lower fins -->
    <path d="M96 ${56 + ry - 4} L84 ${66 + ry} L112 ${56 + ry - 2} Z" fill="${spec.fin}" stroke="#1e293b" stroke-width="1.3"/>
    <path d="M142 ${56 + ry - 6} L134 ${66 + ry} L158 ${56 + ry - 4} Z" fill="${spec.fin}" stroke="#1e293b" stroke-width="1.3"/>
    <!-- Body -->
    <ellipse cx="132" cy="56" rx="84" ry="${ry}" fill="url(#${gid})" stroke="#1e293b" stroke-width="2"/>
    ${stripes}${spots}
    <!-- Gill & Eye -->
    <path d="M174 ${56 - ry * 0.55} Q166 56 174 ${56 + ry * 0.55}" fill="none" stroke="#1e293b" stroke-width="1.8" opacity="0.7"/>
    <circle cx="192" cy="${56 - ry * 0.16}" r="5.5" fill="#fef08a" stroke="#0f172a" stroke-width="1.4"/>
    <circle cx="193.5" cy="${56 - ry * 0.16}" r="2.7" fill="#0f172a"/>
    <circle cx="194.5" cy="${54 - ry * 0.16}" r="1" fill="#ffffff"/>
  </svg>`;
}

export function renderFishVisual(
  species: SpeciesDef | undefined,
  speciesId: string,
  width = 240,
): string {
  const fallbackSvg = renderFishSvg(speciesId, width);
  if (species?.image) {
    const loaded = isAssetPreloaded(species.image);
    const loadedCls = loaded ? ' is-loaded' : '';
    const decoding = loaded ? 'sync' : 'async';
    const alt = species.name.replace(/"/g, '&quot;');
    return `<div class="af-art-frame af-art-frame--fish${loadedCls}">
      <div class="af-art-placeholder" aria-hidden="true">${fallbackSvg}</div>
      <img
        src="${species.image}"
        data-af-asset="${species.image}"
        alt="${alt}"
        class="af-art-photo af-fish-img"
        decoding="${decoding}"
        onload="this.parentElement&&this.parentElement.classList.add('is-loaded')"
        onerror="this.parentElement&&this.parentElement.classList.add('is-error')"
      />
    </div>`;
  }
  return fallbackSvg;
}
