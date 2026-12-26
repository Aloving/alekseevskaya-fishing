/**
 * Geographic lat/lon coordinate grid, north arrow (С ↑), and dynamic metric scale bar
 * for the Soviet Genshtab topographic map style.
 */
import { type MapProjector, projectLonLat } from './mapProjection';
import type { WatercolorVillagePalette } from './watercolorPalette';

const METERS_PER_DEG_LAT = 111_320;

function formatDegMin(deg: number, hemi: string): string {
  const d = Math.floor(deg);
  const m = ((deg - d) * 60).toFixed(1);
  return `${d}°${m}'${hemi}`;
}

export function drawTopoCoordGridAndScale(
  ctx: CanvasRenderingContext2D,
  p: MapProjector,
  w: number,
  h: number,
  pal: WatercolorVillagePalette,
): void {
  const cosLat = Math.cos((p.centerLat * Math.PI) / 180);
  const stepLat = p.zoom >= 2.1 ? 0.0025 : 0.005;
  const stepLon = p.zoom >= 2.1 ? 0.005 : 0.01;
  const minLat = p.centerLat - (h - p.cy) / p.scalePxPerDegLat;
  const maxLat = p.centerLat + p.cy / p.scalePxPerDegLat;
  const minLon = p.centerLon - p.cx / (p.scalePxPerDegLat * cosLat);
  const maxLon = p.centerLon + (w - p.cx) / (p.scalePxPerDegLat * cosLat);

  ctx.save();
  ctx.strokeStyle = pal.isDark ? 'rgba(130, 178, 198, 0.2)' : 'rgba(42, 86, 114, 0.22)';
  ctx.fillStyle = pal.isDark ? 'rgba(196, 214, 206, 0.65)' : 'rgba(44, 64, 78, 0.72)';
  ctx.lineWidth = 0.85;
  ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';

  const compact = w < 520;
  const startLon = Math.ceil(minLon / stepLon) * stepLon;
  let lastLonLabelX = -Infinity;
  for (let lon = startLon; lon <= maxLon; lon += stepLon) {
    const x = projectLonLat(p, lon, p.centerLat).x;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    if (x > (compact ? 140 : 250) && x < w - (compact ? 142 : 120) && x - lastLonLabelX >= 68) {
      ctx.fillText(formatDegMin(lon, 'E'), x + 3, 12);
      lastLonLabelX = x;
    }
  }
  const startLat = Math.ceil(minLat / stepLat) * stepLat;
  for (let lat = startLat; lat <= maxLat; lat += stepLat) {
    const y = projectLonLat(p, p.centerLon, lat).y;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    if (y > (compact ? 70 : 54) && y < h - 138) {
      ctx.fillText(formatDegMin(lat, 'N'), 6, y - 3);
    }
  }

  // North Arrow + Dynamic Metric Scale Bar (top-left below OSM badge on mobile, top-right on desktop)
  const pxPerMeter = p.scalePxPerDegLat / METERS_PER_DEG_LAT;
  const targetMeters = (compact ? 62 : 84) / Math.max(0.0001, pxPerMeter);
  const niceSteps = [100, 200, 250, 500, 1000, 2000];
  const barMeters = niceSteps.find((m) => m >= targetMeters) ?? 1000;
  const barPx = Math.max(42, Math.min(compact ? 78 : 110, barMeters * pxPerMeter));
  const bx = compact ? 34 : w - barPx - 14;
  const by = compact ? 38 : 18;

  ctx.fillStyle = pal.isDark ? 'rgba(20, 26, 21, 0.78)' : 'rgba(248, 242, 224, 0.86)';
  ctx.strokeStyle = pal.isDark ? 'rgba(186, 168, 128, 0.45)' : 'rgba(72, 60, 44, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx - 26, by - 10, barPx + 36, 32, 6);
  ctx.fill();
  ctx.stroke();

  const nx = bx - 14;
  ctx.strokeStyle = pal.pillInk;
  ctx.fillStyle = pal.pillInk;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(nx, by + 15);
  ctx.lineTo(nx, by + 1);
  ctx.moveTo(nx - 3.5, by + 5);
  ctx.lineTo(nx, by + 1);
  ctx.lineTo(nx + 3.5, by + 5);
  ctx.stroke();
  ctx.font = '700 8px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('С', nx, by - 1);

  const seg = barPx / 4;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? pal.pillInk : pal.meadowStops[0];
    ctx.fillRect(bx + i * seg, by + 9, seg, 4.5);
  }
  ctx.strokeStyle = pal.pillInk;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(bx, by + 9, barPx, 4.5);
  ctx.fillStyle = pal.pillInk;
  ctx.font = '700 9px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('0', bx, by + 6);
  ctx.textAlign = 'right';
  ctx.fillText(barMeters >= 1000 ? `${barMeters / 1000} км` : `${barMeters} м`, bx + barPx, by + 6);
  ctx.restore();
}
