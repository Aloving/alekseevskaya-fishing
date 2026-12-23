/**
 * Canvas renderer for the built-in Bathymetry Editor & Ecosystem Sandbox.
 */
import type { GameCatalogs, WaterbodyConfig, WaterbodyEcosystem } from '../../core/types';

export function drawSandboxCanvas(params: {
  canvas: HTMLCanvasElement;
  config: WaterbodyConfig;
  eco: WaterbodyEcosystem;
  catalogs: GameCatalogs;
  bgImage: HTMLImageElement | null;
}): void {
  const { canvas, config, eco, catalogs, bgImage } = params;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (bgImage) {
    ctx.drawImage(bgImage, 0, 0, w, h);
    ctx.fillStyle = 'rgba(12, 74, 110, 0.35)';
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#082f49');
    grad.addColorStop(0.65, '#0369a1');
    grad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  for (const f of config.features) {
    ctx.beginPath();
    ctx.ellipse(f.x * w, f.y * h, f.rx * w, f.ry * h, 0, 0, Math.PI * 2);
    ctx.fillStyle =
      f.type === 'pit' || f.type === 'channel'
        ? 'rgba(15,23,42,0.58)'
        : f.type === 'sandbar'
          ? 'rgba(253,224,71,0.3)'
          : 'rgba(34,197,94,0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      f.type === 'pit' ? 'Яма' : f.type === 'channel' ? 'Русло' : f.type === 'sandbar' ? 'Коса' : 'Камыш',
      f.x * w,
      f.y * h,
    );
  }

  for (const z of config.speciesZones ?? []) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(z.x * w, z.y * h, z.rx * w, z.ry * h, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(z.label ?? z.id, z.x * w, z.y * h - 2);
    ctx.restore();
  }

  for (const sn of config.snags) {
    ctx.beginPath();
    ctx.arc(sn.x * w, sn.y * h, sn.radiusNorm * w, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(180,83,9,0.55)';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Коряга (${sn.heightAboveBottomMeters.toFixed(1)} м)`, sn.x * w, sn.y * h - sn.radiusNorm * w - 4);
  }

  for (const tf of eco.trackedFish) {
    if (!tf.alive) continue;
    const sp = catalogs.speciesMap[tf.speciesId];
    ctx.beginPath();
    ctx.arc(tf.homeX * w, tf.homeY * h, 6, 0, Math.PI * 2);
    ctx.fillStyle =
      sp?.role === 'predator' ? '#ef4444' : sp?.role === 'opportunist' ? '#f59e0b' : '#4ade80';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${tf.nickname} (${tf.weightKg.toFixed(2)} кг)`, tf.homeX * w + 8, tf.homeY * h + 3);
  }
}
