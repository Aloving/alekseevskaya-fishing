/**
 * Canvas 2D vector painters for custom Stanitsa Alexeyevskaya map spot icons.
 * Keeps map medallions crisp and 100% independent of OS emoji font coverage.
 */

/** Draws a solid flood-protection sand dam (сплошная песчаная плотина от паводков) centered at (x, y). */
export function drawSandDamIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // High lake/flood water held back behind the levee
  ctx.beginPath();
  ctx.roundRect(2.6, 4.2, 18.8, 7.0, 2.4);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(5.0, 6.7);
  ctx.quadraticCurveTo(8.5, 5.9, 12.0, 6.7);
  ctx.quadraticCurveTo(15.5, 7.5, 19.0, 6.7);
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Solid, unbroken sand dam embankment + sunlit crest + lower shade
  ctx.beginPath();
  ctx.moveTo(1.8, 18.8); ctx.lineTo(4.7, 9.1); ctx.lineTo(19.3, 9.1); ctx.lineTo(22.2, 18.8);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(4.7, 9.1); ctx.lineTo(19.3, 9.1); ctx.lineTo(20.0, 11.4); ctx.lineTo(4.0, 11.4);
  ctx.closePath();
  ctx.fillStyle = '#fde68a';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(5.4, 10.2); ctx.lineTo(18.6, 10.2);
  ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 0.9; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(2.6, 15.8); ctx.lineTo(21.4, 15.8); ctx.lineTo(22.2, 18.8); ctx.lineTo(1.8, 18.8);
  ctx.closePath();
  ctx.fillStyle = 'rgba(217, 119, 6, 0.55)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(4.2, 13.6); ctx.lineTo(19.8, 13.6);
  ctx.strokeStyle = 'rgba(180, 83, 9, 0.5)'; ctx.lineWidth = 0.85; ctx.stroke();

  ctx.fillStyle = '#92400e';
  const grains: readonly [number, number, number][] = [
    [7.0, 13.0, 0.8], [11.8, 15.2, 0.8], [16.8, 13.2, 0.8], [9.2, 16.5, 0.7], [15.0, 16.4, 0.7],
  ];
  for (const [gx, gy, gr] of grains) {
    ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(1.8, 18.8); ctx.lineTo(4.7, 9.1); ctx.lineTo(19.3, 9.1); ctx.lineTo(22.2, 18.8);
  ctx.closePath();
  ctx.strokeStyle = '#92400e'; ctx.lineWidth = 1.15; ctx.stroke();

  // Protected green bank/meadow at the foot of the flood dam
  ctx.beginPath();
  ctx.roundRect(2.2, 18.2, 19.6, 2.9, 1.4);
  ctx.fillStyle = '#22c55e'; ctx.fill();
  ctx.strokeStyle = '#15803d'; ctx.lineWidth = 0.85; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(6.2, 18.2); ctx.lineTo(5.6, 16.7);
  ctx.moveTo(6.6, 18.2); ctx.lineTo(7.2, 16.9);
  ctx.moveTo(17.4, 18.2); ctx.lineTo(16.8, 16.8);
  ctx.moveTo(17.8, 18.2); ctx.lineTo(18.5, 16.9);
  ctx.strokeStyle = '#15803d'; ctx.lineWidth = 1.0; ctx.stroke();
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

/** Draws a miniature of Chiganak Oxbow: calm backwater, far-bank reed wall & left foreground reeds. */
export function drawOxbowReedsIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - 12 * s, y - 12 * s);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.roundRect(2.4, 3.0, 19.2, 18.0, 4.6);
  ctx.fillStyle = '#bae6fd';
  ctx.fill();
  ctx.save();
  ctx.clip();

  // Far horizon tree line
  ctx.beginPath();
  ctx.moveTo(2.0, 9.5);
  ctx.quadraticCurveTo(5.0, 6.2, 7.8, 7.8);
  ctx.quadraticCurveTo(10.6, 5.6, 13.8, 7.3);
  ctx.quadraticCurveTo(16.8, 5.8, 19.5, 7.4);
  ctx.quadraticCurveTo(21.2, 6.8, 22.4, 9.5);
  ctx.closePath();
  ctx.fillStyle = '#166534';
  ctx.fill();

  // Far steppe bank + dense far-shore reed wall (как на локации Старица Чиганак)
  ctx.fillStyle = '#84cc16';
  ctx.fillRect(2.0, 8.8, 20.4, 2.8);
  ctx.fillStyle = '#15803d';
  ctx.fillRect(2.0, 10.1, 20.4, 2.0);
  ctx.beginPath();
  for (let rx = 3.2; rx <= 20.8; rx += 2.2) {
    ctx.moveTo(rx, 11.8);
    ctx.lineTo(rx + 0.5, 8.6 + (Math.round(rx) % 2) * 0.8);
  }
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Calm wide oxbow water + soft reflections
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(2.0, 11.7, 20.4, 9.6);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(2.0, 11.7, 20.4, 2.4);
  ctx.beginPath();
  ctx.moveTo(11.4, 14.3); ctx.lineTo(18.6, 14.3);
  ctx.moveTo(13.2, 16.5); ctx.lineTo(19.6, 16.5);
  ctx.moveTo(11.8, 18.6); ctx.lineTo(16.8, 18.6);
  ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 0.95; ctx.stroke();

  // Iconic left-foreground reed clump + cattails dipping into the backwater
  ctx.beginPath();
  ctx.moveTo(3.4, 21.2); ctx.quadraticCurveTo(4.2, 15.2, 3.8, 12.2);
  ctx.moveTo(5.1, 21.2); ctx.quadraticCurveTo(6.0, 15.5, 6.7, 12.4);
  ctx.moveTo(6.6, 21.2); ctx.quadraticCurveTo(8.0, 16.2, 9.6, 13.6);
  ctx.moveTo(4.4, 21.2); ctx.quadraticCurveTo(7.0, 17.5, 10.2, 16.2);
  ctx.strokeStyle = '#15803d'; ctx.lineWidth = 1.5; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(4.1, 21.2); ctx.quadraticCurveTo(4.9, 16.2, 5.4, 13.4);
  ctx.moveTo(5.8, 21.2); ctx.quadraticCurveTo(7.2, 16.8, 8.6, 14.4);
  ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.0; ctx.stroke();

  // Two tiny cattail heads on the reeds
  ctx.beginPath();
  ctx.moveTo(6.5, 13.5); ctx.lineTo(6.8, 12.2);
  ctx.moveTo(8.9, 14.6); ctx.lineTo(9.5, 13.5);
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.7; ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(2.4, 3.0, 19.2, 18.0, 4.6);
  ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 1.0; ctx.stroke();
  ctx.restore();
}
