/**
 * Canvas 2D vector painters for custom Stanitsa Alexeyevskaya map spot icons.
 * Keeps map medallions crisp and 100% independent of OS emoji font coverage.
 */

export function drawWaterBasePill(ctx: CanvasRenderingContext2D, y = 16.8, h = 5.2): void {
  ctx.beginPath();
  ctx.roundRect(1.8, y, 20.4, h, h / 2);
  ctx.fillStyle = '#0ea5e9';
  ctx.fill();
  ctx.strokeStyle = '#0369a1';
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/** Draws Chiganak's single leafless tilted cattail (рогоз) rising from blue water. */
export function drawChiganakCattailIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawWaterBasePill(ctx);

  // Concentric ripple around the emerging stem & wave glint
  ctx.beginPath();
  ctx.ellipse(10.6, 18.3, 4.2, 1.0, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 0.95; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(5.0, 20.1);
  ctx.quadraticCurveTo(8.6, 19.3, 12.2, 20.1);
  ctx.quadraticCurveTo(15.8, 20.9, 19.4, 20.1);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.2; ctx.stroke();

  // Gently arched leafless green stalk with crisp needle spire
  ctx.beginPath();
  ctx.moveTo(10.6, 18.2);
  ctx.quadraticCurveTo(11.4, 10.6, 13.8, 2.0);
  ctx.strokeStyle = '#14532d'; ctx.lineWidth = 2.55; ctx.stroke();
  ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 1.3; ctx.stroke();

  // Sculptural oversized tilted velvety brown cattail spike
  ctx.save();
  ctx.translate(12.1, 9.1);
  ctx.rotate((14 * Math.PI) / 180);
  ctx.translate(-12.1, -9.1);

  ctx.beginPath();
  ctx.roundRect(9.0, 4.5, 6.2, 9.2, 3.1);
  ctx.fillStyle = '#78350f'; ctx.fill();
  ctx.strokeStyle = '#451a03'; ctx.lineWidth = 1.05; ctx.stroke();

  ctx.beginPath(); ctx.moveTo(13.4, 5.5); ctx.lineTo(13.4, 12.7);
  ctx.strokeStyle = '#5c2808'; ctx.lineWidth = 1.35; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10.6, 6.0); ctx.lineTo(10.6, 12.2);
  ctx.strokeStyle = '#b45309'; ctx.lineWidth = 1.45; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10.25, 6.6); ctx.lineTo(10.25, 10.8);
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/** Draws Ostroluchka 1's iconic overhanging tree over water (дерево над водой). */
export function drawTreeOverWaterIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawWaterBasePill(ctx);

  ctx.beginPath();
  ctx.moveTo(9.0, 18.8);
  ctx.quadraticCurveTo(12.2, 17.8, 15.4, 18.8);
  ctx.quadraticCurveTo(18.0, 19.6, 20.6, 18.8);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.3; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(11.6, 20.5);
  ctx.quadraticCurveTo(14.6, 19.9, 17.6, 20.5);
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)'; ctx.lineWidth = 0.95; ctx.stroke();

  // Left grassy riverbank mound anchoring the leaning trunk
  ctx.beginPath();
  ctx.moveTo(1.8, 19.3);
  ctx.bezierCurveTo(1.8, 16.3, 3.4, 14.8, 6.0, 14.9);
  ctx.bezierCurveTo(8.0, 15.0, 9.1, 16.2, 9.6, 18.1);
  ctx.bezierCurveTo(8.1, 19.2, 4.8, 19.6, 1.8, 19.3);
  ctx.closePath();
  ctx.fillStyle = '#16a34a'; ctx.fill();
  ctx.strokeStyle = '#14532d'; ctx.lineWidth = 0.95; ctx.stroke();

  // Leaning curved tree trunk arching from the left bank out over the water
  ctx.beginPath();
  ctx.moveTo(4.2, 16.7);
  ctx.bezierCurveTo(4.9, 12.6, 7.8, 10.1, 12.0, 9.1);
  ctx.lineTo(13.8, 10.6);
  ctx.bezierCurveTo(10.0, 11.4, 7.8, 13.4, 7.2, 16.8);
  ctx.closePath();
  ctx.fillStyle = '#78350f'; ctx.fill();
  ctx.strokeStyle = '#451a03'; ctx.lineWidth = 0.85; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(5.4, 15.6); ctx.quadraticCurveTo(7.3, 12.1, 11.8, 10.1);
  ctx.strokeStyle = '#b45309'; ctx.lineWidth = 1.15; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(10.6, 10.9); ctx.quadraticCurveTo(13.4, 10.4, 15.6, 10.8);
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.5; ctx.stroke();

  // Overhanging lush tree crown (crisp outer silhouette -> green fill -> sunlit highlights)
  const crownLobes: readonly [number, number, number][] = [
    [10.0, 7.4, 3.65], [14.5, 6.1, 4.25], [18.4, 8.7, 3.45], [14.2, 9.4, 3.15],
  ];
  ctx.fillStyle = '#15803d';
  for (const [cx, cy, r] of crownLobes) { ctx.beginPath(); ctx.arc(cx, cy, r + 0.9, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#22c55e';
  for (const [cx, cy, r] of crownLobes) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }
  const highlights: readonly [number, number, number][] = [[13.8, 5.0, 2.35], [10.2, 6.4, 1.8], [18.2, 7.9, 1.5]];
  ctx.fillStyle = '#4ade80';
  for (const [cx, cy, r] of highlights) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** Draws Chiganak Oxbow's wind-swept golden reed plumes (золотые метёлки камыша) over water. */
export function drawOxbowReedsIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawWaterBasePill(ctx);

  // Crisp wave highlight on the calm oxbow water
  ctx.beginPath();
  ctx.moveTo(4.6, 19.6);
  ctx.quadraticCurveTo(8.3, 18.7, 12.0, 19.6);
  ctx.quadraticCurveTo(15.7, 20.5, 19.4, 19.6);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.25; ctx.stroke();

  // Sweeping golden reed blades at the waterline
  const drawBlade = (
    x0: number, y0: number, cx1: number, cy1: number, tx: number, ty: number,
    cx2: number, cy2: number, x1: number, y1: number, fill: string,
  ) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx1, cy1, tx, ty);
    ctx.quadraticCurveTo(cx2, cy2, x1, y1);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = '#854d0e'; ctx.lineWidth = 0.8; ctx.stroke();
  };
  drawBlade(7.8, 17.6, 4.8, 13.4, 2.4, 10.8, 6.2, 12.2, 9.2, 17.6, '#eab308');
  drawBlade(13.2, 17.6, 17.6, 14.0, 21.6, 12.2, 17.2, 12.8, 12.0, 17.6, '#facc15');

  // Three wind-swept curving golden reed stalks
  const stalks: readonly [number, number, number, number, number, number, string, number, number][] = [
    [7.6, 17.7, 7.4, 11.4, 10.2, 6.8, '#facc15', 2.0, 0.95],
    [10.8, 17.7, 11.4, 10.2, 15.6, 4.4, '#fde047', 2.1, 1.05],
    [14.2, 17.7, 15.4, 12.6, 19.0, 8.8, '#facc15', 1.9, 0.95],
  ];
  for (const [x0, y0, cx, cy, x1, y1, color, ow, iw] of stalks) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = '#854d0e'; ctx.lineWidth = ow; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = iw; ctx.stroke();
  }

  // Fluffy wind-blown reed plumes (пушистые метёлки тростника)
  const drawPlume = (
    x0: number, y0: number, c1x: number, c1y: number, c2x: number, c2y: number, tx: number, ty: number,
    c3x: number, c3y: number, c4x: number, c4y: number, fill: string, sw: number,
  ) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, ty);
    ctx.bezierCurveTo(c3x, c3y, c4x, c4y, x0, y0);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = sw; ctx.stroke();
  };
  drawPlume(9.6, 7.4, 8.8, 5.2, 10.6, 3.5, 12.6, 4.0, 12.0, 5.6, 11.4, 6.8, '#fef08a', 0.85);
  drawPlume(14.2, 5.4, 13.4, 2.8, 16.4, 1.6, 19.4, 3.0, 17.8, 4.8, 16.4, 5.9, '#fef08a', 0.9);
  ctx.beginPath(); ctx.moveTo(15.4, 4.2); ctx.quadraticCurveTo(17.0, 3.0, 18.6, 3.2);
  ctx.strokeStyle = '#d97706'; ctx.lineWidth = 0.7; ctx.stroke();
  drawPlume(17.8, 9.4, 17.4, 7.2, 19.6, 6.2, 21.8, 7.4, 20.6, 8.8, 19.4, 9.7, '#fde047', 0.85);

  ctx.restore();
}
