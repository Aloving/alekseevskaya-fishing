/**
 * Canvas 2D vector painters for custom Stanitsa Alexeyevskaya map spot icons.
 * Keeps map medallions crisp and 100% independent of OS emoji font coverage.
 */

/** Draws an unmistakable Chiganak dam with upper reservoir, twin spillways, and foam splash. */
export function drawSandDamIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // High reservoir water held back behind the dam
  ctx.beginPath();
  ctx.roundRect(2.6, 2.6, 18.8, 6.4, 2.4);
  ctx.fillStyle = '#0ea5e9'; ctx.fill();
  ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.9; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(5.0, 5.0);
  ctx.quadraticCurveTo(8.5, 4.1, 12.0, 5.0);
  ctx.quadraticCurveTo(15.5, 5.9, 19.0, 5.0);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.2; ctx.stroke();

  // Lower river pool below the dam
  ctx.beginPath();
  ctx.roundRect(1.8, 16.4, 20.4, 5.4, 2.6);
  ctx.fillStyle = '#0ea5e9'; ctx.fill();
  ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.9; ctx.stroke();

  // Solid trapezoidal dam wall + lower slope shading + sunlit crest
  ctx.beginPath();
  ctx.moveTo(2.0, 17.6); ctx.lineTo(3.8, 7.4); ctx.lineTo(20.2, 7.4); ctx.lineTo(22.0, 17.6);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b'; ctx.fill();

  ctx.beginPath();
  ctx.moveTo(2.4, 15.2); ctx.lineTo(21.6, 15.2); ctx.lineTo(22.0, 17.6); ctx.lineTo(2.0, 17.6);
  ctx.closePath();
  ctx.fillStyle = 'rgba(217, 119, 6, 0.45)'; ctx.fill();

  ctx.beginPath();
  ctx.moveTo(3.4, 7.4); ctx.lineTo(20.6, 7.4); ctx.lineTo(21.0, 9.8); ctx.lineTo(3.0, 9.8);
  ctx.closePath();
  ctx.fillStyle = '#fde68a'; ctx.fill();
  ctx.strokeStyle = '#92400e'; ctx.lineWidth = 0.9; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(4.4, 8.5); ctx.lineTo(19.6, 8.5);
  ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 0.85; ctx.stroke();

  // Twin spillway cascades pouring down the face of the dam
  const chutes: readonly [number, number, number, number][] = [
    [6.6, 10.4, 11.1, 5.9],
    [13.6, 17.4, 18.1, 12.9],
  ];
  for (const [tl, tr, br, bl] of chutes) {
    ctx.beginPath();
    ctx.moveTo(tl, 9.8); ctx.lineTo(tr, 9.8); ctx.lineTo(br, 17.8); ctx.lineTo(bl, 17.8);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8'; ctx.fill();
    ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 0.75; ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(7.9, 10.6); ctx.lineTo(7.6, 17.0);
  ctx.moveTo(9.2, 11.4); ctx.lineTo(9.5, 17.0);
  ctx.moveTo(14.8, 10.6); ctx.lineTo(14.5, 17.0);
  ctx.moveTo(16.1, 11.4); ctx.lineTo(16.4, 17.0);
  ctx.strokeStyle = '#f0f9ff'; ctx.lineWidth = 1.15; ctx.stroke();

  // Crisp outer silhouette of the dam shoulders
  ctx.beginPath();
  ctx.moveTo(2.0, 17.6); ctx.lineTo(3.8, 7.4); ctx.lineTo(20.2, 7.4); ctx.lineTo(22.0, 17.6);
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.15; ctx.stroke();

  // Frothy white splashdown clouds & lower river glint
  const foam: readonly [number, number, number][] = [
    [6.7, 17.8, 1.55], [9.5, 18.1, 1.65], [14.5, 18.1, 1.65], [17.3, 17.8, 1.55],
  ];
  ctx.fillStyle = '#f0f9ff';
  for (const [fx, fy, fr] of foam) {
    ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(4.6, 20.1);
  ctx.quadraticCurveTo(12.0, 19.3, 19.4, 20.1);
  ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 1.1; ctx.stroke();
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

  // Water band across the bottom directly underneath the overhanging tree
  ctx.beginPath();
  ctx.roundRect(1.8, 16.8, 20.4, 5.2, 2.6);
  ctx.fillStyle = '#0ea5e9'; ctx.fill();
  ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.9; ctx.stroke();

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

/** Draws Chiganak Oxbow's golden-yellow reeds and cattails rising from calm blue water. */
export function drawOxbowReedsIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Water pill at the base (matches Tree Over Water family)
  ctx.beginPath();
  ctx.roundRect(1.8, 16.8, 20.4, 5.2, 2.6);
  ctx.fillStyle = '#0ea5e9'; ctx.fill();
  ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.9; ctx.stroke();

  // Fanning golden-yellow reed blades (outlined in ochre so they pop on light and dark medallions)
  const drawBlade = (
    x0: number, y0: number, cx1: number, cy1: number, tx: number, ty: number,
    cx2: number, cy2: number, x1: number, y1: number, fill: string, sw: number,
  ) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx1, cy1, tx, ty);
    ctx.quadraticCurveTo(cx2, cy2, x1, y1);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = sw; ctx.stroke();
  };
  drawBlade(9.2, 17.4, 6.4, 13.0, 2.2, 9.4, 7.0, 11.2, 10.8, 17.4, '#facc15', 0.85);
  drawBlade(14.8, 17.4, 17.6, 13.0, 21.8, 9.8, 17.0, 11.4, 13.2, 17.4, '#facc15', 0.85);
  drawBlade(10.0, 17.4, 8.2, 11.6, 5.2, 5.4, 9.2, 9.8, 11.4, 17.4, '#fde047', 0.8);
  drawBlade(14.0, 17.4, 15.8, 11.8, 18.8, 6.0, 14.8, 10.2, 12.6, 17.4, '#fde047', 0.8);

  // Three golden reed stalks supporting the cattail heads
  const stalks: readonly [number, number, number, number, string, number, number][] = [
    [10.6, 17.4, 7.4, 6.2, '#facc15', 2.1, 1.1],
    [12.0, 17.4, 12.0, 2.6, '#fde047', 2.3, 1.2],
    [13.4, 17.4, 16.6, 6.8, '#facc15', 2.1, 1.1],
  ];
  for (const [x0, y0, x1, y1, color, ow, iw] of stalks) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = ow; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = iw; ctx.stroke();
  }

  // Flanking tilted cattails + tall central cattail with sunlit amber highlight
  const drawSideCattail = (x0: number, y0: number, x1: number, y1: number, gx0: number, gy0: number, gx1: number, gy1: number) => {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = '#451a03'; ctx.lineWidth = 3.7; ctx.stroke();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx0, gy0); ctx.lineTo(gx1, gy1);
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 0.8; ctx.stroke();
  };
  drawSideCattail(8.5, 11.2, 7.6, 7.9, 8.1, 10.5, 7.5, 8.4);

  ctx.beginPath();
  ctx.roundRect(10.35, 4.6, 3.3, 6.4, 1.65);
  ctx.fillStyle = '#92400e'; ctx.fill();
  ctx.strokeStyle = '#451a03'; ctx.lineWidth = 0.85; ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(11.1, 5.5, 0.95, 4.5, 0.48);
  ctx.fillStyle = '#f59e0b'; ctx.fill();

  drawSideCattail(15.6, 11.5, 16.4, 8.4, 15.9, 10.8, 16.4, 8.9);

  // Water surface collar & crisp wave highlight
  ctx.beginPath();
  ctx.moveTo(6.0, 17.2); ctx.quadraticCurveTo(12.0, 16.4, 18.0, 17.2);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.2; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(4.6, 19.2);
  ctx.quadraticCurveTo(8.3, 18.2, 12.0, 19.2);
  ctx.quadraticCurveTo(15.7, 20.2, 19.4, 19.2);
  ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.restore();
}
