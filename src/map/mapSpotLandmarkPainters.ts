/**
 * Canvas 2D vector painters for landmark & wildlife spot icons on the Stanitsa Alexeyevskaya map.
 * Split from flora painters to keep each module compact and single-purpose.
 */
import { drawWaterBasePill } from './mapSpotIconPainters';

/** Draws Buzuluk Under the Bridge's sleek concrete girder road bridge over open blue river water. */
export function drawBuzulukBridgeIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawWaterBasePill(ctx);

  // Bridge span shadow & crisp wave highlight on open river water
  ctx.beginPath();
  ctx.ellipse(12.0, 18.1, 8.0, 1.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(3, 105, 161, 0.45)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4.6, 19.9);
  ctx.quadraticCurveTo(8.3, 19.0, 12.0, 19.9);
  ctx.quadraticCurveTo(15.7, 20.8, 19.4, 19.9);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.25; ctx.stroke();

  // Two slender concrete piers with tapered haunches standing in the open river
  for (const cx of [7.0, 17.0]) {
    ctx.beginPath();
    ctx.moveTo(cx - 1.8, 11.4); ctx.lineTo(cx + 1.8, 11.4);
    ctx.lineTo(cx + 0.8, 13.0); ctx.lineTo(cx + 1.0, 18.4);
    ctx.lineTo(cx - 1.0, 18.4); ctx.lineTo(cx - 0.8, 13.0);
    ctx.closePath();
    ctx.fillStyle = '#cbd5e1'; ctx.fill();
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 0.8; ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 1.7, 18.5); ctx.quadraticCurveTo(cx, 18.0, cx + 1.7, 18.5);
    ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 0.85; ctx.stroke();
  }

  // Sleek continuous highway guardrail (thin posts + smooth top bar)
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 0.8;
  for (const px of [4.2, 8.1, 12.0, 15.9, 19.8]) {
    ctx.beginPath(); ctx.moveTo(px, 6.7); ctx.lineTo(px, 8.7); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(1.8, 6.7); ctx.lineTo(22.2, 6.7);
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2.0, 6.7); ctx.lineTo(22.0, 6.7);
  ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 0.65; ctx.stroke();

  // Asphalt roadway strip & continuous concrete deck girder
  ctx.beginPath(); ctx.roundRect(1.5, 8.4, 21.0, 1.4, 0.4);
  ctx.fillStyle = '#475569'; ctx.fill();
  ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 0.7; ctx.stroke();

  ctx.beginPath(); ctx.roundRect(1.5, 9.6, 21.0, 2.2, 0.55);
  ctx.fillStyle = '#e2e8f0'; ctx.fill();
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 0.85; ctx.stroke();

  ctx.beginPath(); ctx.moveTo(2.3, 11.1); ctx.lineTo(21.7, 11.1);
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 0.75; ctx.stroke();
  ctx.restore();
}

/** Draws Lake Tsaplino's classic grey heron standing on one leg in blue water. */
export function drawTsaplinoHeronIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawWaterBasePill(ctx);

  // Ripple ring around the standing leg & wave glint
  ctx.beginPath();
  ctx.ellipse(10.8, 18.4, 3.8, 0.95, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 0.9; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(5.2, 20.1);
  ctx.quadraticCurveTo(8.6, 19.3, 12.0, 20.1);
  ctx.quadraticCurveTo(15.4, 20.9, 18.8, 20.1);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.2; ctx.stroke();

  // Standing leg in water & tucked second leg
  ctx.beginPath();
  ctx.moveTo(10.8, 13.2); ctx.lineTo(10.5, 15.6); ctx.lineTo(10.8, 18.4);
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.25; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(11.6, 13.3); ctx.lineTo(13.1, 15.1); ctx.lineTo(11.1, 15.9);
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.1; ctx.stroke();

  // Sleek grey heron body & folded silver-slate wing
  ctx.beginPath();
  ctx.moveTo(5.4, 13.4);
  ctx.bezierCurveTo(6.2, 10.0, 9.8, 9.2, 13.6, 10.4);
  ctx.bezierCurveTo(14.5, 12.0, 12.5, 13.9, 8.4, 14.0);
  ctx.closePath();
  ctx.fillStyle = '#e2e8f0'; ctx.fill();
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 0.9; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(5.6, 13.3);
  ctx.bezierCurveTo(6.9, 10.5, 10.0, 9.9, 12.4, 11.3);
  ctx.bezierCurveTo(11.3, 12.9, 8.4, 13.7, 5.6, 13.3);
  ctx.closePath();
  ctx.fillStyle = '#94a3b8'; ctx.fill();
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 0.75; ctx.stroke();

  // Graceful S-curved white neck
  ctx.beginPath();
  ctx.moveTo(12.9, 10.6);
  ctx.bezierCurveTo(11.4, 8.6, 11.8, 6.4, 14.1, 5.0);
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 2.9; ctx.stroke();
  ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.6; ctx.stroke();

  // Crisp head & signature dark crown plume (хохолок)
  ctx.beginPath();
  ctx.ellipse(14.5, 4.9, 2.0, 1.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc'; ctx.fill();
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 0.85; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(15.4, 3.7);
  ctx.quadraticCurveTo(13.0, 3.0, 9.8, 4.6);
  ctx.quadraticCurveTo(12.3, 4.8, 13.6, 4.5);
  ctx.closePath();
  ctx.fillStyle = '#1e293b'; ctx.fill();

  // Sharp golden-orange dagger beak & dark eye
  ctx.beginPath();
  ctx.moveTo(16.1, 4.4); ctx.lineTo(21.6, 5.2); ctx.lineTo(16.0, 5.6);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b'; ctx.fill();
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 0.7; ctx.stroke();

  ctx.beginPath();
  ctx.arc(15.1, 4.65, 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a'; ctx.fill();
  ctx.restore();
}

/** Draws Lake Mokhovets's 2.5D mossy-green basin with a recessed blue lake & miniature forest pines. */
export function drawMokhovetsLakeIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Sculptural 2.5D mossy-green island basin (base shadow & sunlit top meadow)
  ctx.beginPath();
  ctx.ellipse(12.0, 16.0, 10.2, 5.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#15803d'; ctx.fill();
  ctx.strokeStyle = '#14532d'; ctx.lineWidth = 0.95; ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(12.0, 14.6, 10.1, 5.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#22c55e'; ctx.fill();
  ctx.strokeStyle = '#14532d'; ctx.lineWidth = 0.9; ctx.stroke();

  // Recessed glistening blue lake mirror & deep central pit
  ctx.beginPath();
  ctx.ellipse(12.0, 14.9, 7.2, 3.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0ea5e9'; ctx.fill();
  ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.9; ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(12.6, 15.3, 4.4, 1.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 132, 199, 0.65)'; ctx.fill();

  // Crisp lake surface ripples
  ctx.beginPath();
  ctx.moveTo(7.4, 14.6);
  ctx.quadraticCurveTo(10.0, 13.8, 12.6, 14.6);
  ctx.quadraticCurveTo(14.6, 15.2, 16.6, 14.6);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.1; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(9.6, 16.4);
  ctx.quadraticCurveTo(12.0, 15.9, 14.4, 16.4);
  ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 0.95; ctx.stroke();

  // Three miniature forest pines perched cleanly on the far green ridge
  const pines: readonly [number, number, number, number, number, string, number][] = [
    [8.4, 5.0, 5.8, 10.6, 11.0, '#16a34a', 0.85],
    [12.6, 3.6, 9.6, 10.2, 15.6, '#22c55e', 0.85],
    [16.4, 6.2, 14.2, 10.8, 18.6, '#16a34a', 0.8],
  ];
  for (const [tx, ty, lx, by, rx, fill, sw] of pines) {
    ctx.beginPath();
    ctx.moveTo(tx, ty); ctx.lineTo(lx, by); ctx.lineTo(rx, by);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = '#14532d'; ctx.lineWidth = sw; ctx.stroke();
  }

  ctx.restore();
}
