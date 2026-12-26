/**
 * Topographic map style type and Soviet Genshtab 1:25 000 day/night color palettes.
 */
import { getNightBlend } from '../core/ecology';
import type { WeatherCondition } from '../core/types';
import type { WatercolorVillagePalette } from './watercolorPalette';

export type MapStyle = 'watercolor' | 'topo';

export function getTopoPaletteForGame(
  simHour: number,
  condition: WeatherCondition,
): WatercolorVillagePalette {
  const isNight = getNightBlend(simHour) > 0.55;
  const isRainy = condition === 'rain' || condition === 'storm';
  if (isNight) {
    return {
      isDark: true,
      meadowStops: ['#1c241d', '#171f19', '#131a15'],
      steppeWash: 'rgba(162, 134, 86, 0.08)',
      villageLand: '#252c23',
      villageBorder: 'rgba(186, 168, 128, 0.42)',
      forestPineBase: '#203828',
      forestLeafBase: '#27422e',
      forestGlow: 'rgba(116, 166, 118, 0.55)',
      waterSandRim: '#35749e',
      waterShallow: '#1b4a69',
      waterDeep: '#133750',
      waterGlint: 'rgba(170, 220, 245, 0.25)',
      roadPrimary: '#b57b3d',
      roadPrimaryCasing: '#0f1310',
      roadSecondary: '#736d5e',
      roadSecondaryCasing: '#151914',
      roadService: 'rgba(166, 142, 108, 0.58)',
      streetInk: '#d8d2be',
      streetHalo: 'rgba(18, 24, 19, 0.9)',
      parkFill: '#24402a',
      parkAccent: '#386342',
      pitchTrack: '#755240',
      pitchGrass: '#284f32',
      cemeteryFill: '#28312c',
      pillBg: 'rgba(24, 31, 25, 0.94)',
      pillInk: '#ece5cf',
      paperAlpha: 0.1,
    };
  }
  return {
    isDark: false,
    meadowStops: isRainy ? ['#e3dcc8', '#dbd3bc', '#e0d7be'] : ['#f3ecd8', '#ece4cc', '#efe7cf'],
    steppeWash: 'rgba(196, 165, 114, 0.18)',
    villageLand: '#e6ddc2',
    villageBorder: 'rgba(72, 62, 48, 0.55)',
    forestPineBase: '#c5dbb0',
    forestLeafBase: '#d4e4be',
    forestGlow: '#5d8351',
    waterSandRim: '#2e71a1',
    waterShallow: '#b4ddf0',
    waterDeep: '#89c4e0',
    waterGlint: 'rgba(255, 255, 255, 0.45)',
    roadPrimary: '#e89d4f',
    roadPrimaryCasing: '#3e3428',
    roadSecondary: '#fcf8ec',
    roadSecondaryCasing: '#5a4f40',
    roadService: 'rgba(112, 82, 52, 0.72)',
    streetInk: '#2c251c',
    streetHalo: 'rgba(245, 239, 222, 0.94)',
    parkFill: '#cbe0b4',
    parkAccent: '#6b945d',
    pitchTrack: '#c98863',
    pitchGrass: '#bdd9a3',
    cemeteryFill: '#d6d2c2',
    pillBg: 'rgba(250, 245, 230, 0.96)',
    pillInk: '#2b241b',
    paperAlpha: 0.34,
  };
}
