/**
 * Watercolor landscape decorations for Stanitsa Alexeyevskaya:
 * trees (pine/broadleaf), Lake Tsaplino pier + bobbing boat, and iconic single traffic signal.
 */

export function drawWatercolorTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  pine: boolean,
  snowy: boolean,
  isDark: boolean,
): void {
  ctx.beginPath();
  ctx.ellipse(x + size * 0.44, y + size * 0.22, size * 0.85, size * 0.42, 0.15, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? 'rgba(2, 6, 23, 0.3)' : 'rgba(58, 86, 54, 0.14)';
  ctx.fill();

  ctx.fillStyle = isDark ? '#5c4234' : '#8b6343';
  ctx.fillRect(x - size * 0.12, y - size * 0.32, size * 0.24, size * 0.48);

  if (pine) {
    const deep = snowy ? (isDark ? '#325f55' : '#5f9486') : isDark ? '#1e5c40' : '#358458';
    const mid = snowy ? (isDark ? '#4a7a6e' : '#85b3a6') : isDark ? '#2a7552' : '#4fa36d';
    const tip = snowy ? 'rgba(246, 252, 255, 0.92)' : isDark ? '#42966b' : '#84c98b';

    ctx.beginPath();
    ctx.moveTo(x, y - size * 1.45);
    ctx.quadraticCurveTo(x - size * 0.88, y - size * 0.35, x - size * 0.72, y - size * 0.14);
    ctx.quadraticCurveTo(x, y + size * 0.04, x + size * 0.72, y - size * 0.14);
    ctx.quadraticCurveTo(x + size * 0.88, y - size * 0.35, x, y - size * 1.45);
    ctx.fillStyle = deep;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, y - size * 1.92);
    ctx.quadraticCurveTo(x - size * 0.62, y - size * 0.95, x - size * 0.52, y - size * 0.78);
    ctx.quadraticCurveTo(x, y - size * 0.62, x + size * 0.52, y - size * 0.78);
    ctx.quadraticCurveTo(x + size * 0.62, y - size * 0.95, x, y - size * 1.92);
    ctx.fillStyle = mid;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - size * 0.1, y - size * 1.38, size * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = tip;
    ctx.fill();
  } else {
    const deep = snowy ? (isDark ? '#487064' : '#8cb8a8') : isDark ? '#246644' : '#539e62';
    const mid = snowy ? (isDark ? '#668f82' : '#b4d6c8') : isDark ? '#328256' : '#74bf73';
    const sun = snowy
      ? 'rgba(248, 252, 255, 0.88)'
      : isDark
        ? 'rgba(134, 214, 152, 0.45)'
        : 'rgba(232, 248, 178, 0.58)';

    ctx.beginPath();
    ctx.arc(x + size * 0.24, y - size * 0.78, size * 0.54, 0, Math.PI * 2);
    ctx.fillStyle = deep;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - size * 0.22, y - size * 0.84, size * 0.56, 0, Math.PI * 2);
    ctx.arc(x, y - size * 1.12, size * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = mid;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - size * 0.22, y - size * 1.18, size * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = sun;
    ctx.fill();
  }
}

export function drawWatercolorPierAndBoat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  zoom: number,
  now: number,
  snowy: boolean,
): void {
  const s = Math.max(0.68, Math.min(1.5, 0.62 + zoom * 0.24));
  ctx.save();
  const bob = Math.sin(now * 0.0022) * 1.2 * s;
  ctx.beginPath();
  ctx.ellipse(x + 11 * s, y + 3 * s + bob, 9.5 * s, 4.5 * s, -0.18, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#9c6e44';
  ctx.beginPath();
  ctx.roundRect(x - 10 * s, y - 3.2 * s, 15 * s, 6.4 * s, 2 * s);
  ctx.fill();
  ctx.fillStyle = snowy ? '#e6f3fc' : '#d6a46c';
  ctx.fillRect(x - 9 * s, y - 2 * s, 13 * s, 4 * s);

  ctx.beginPath();
  ctx.ellipse(x + 11 * s, y + 2 * s + bob, 7.2 * s, 3.2 * s, -0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#b97b4c';
  ctx.fill();
  ctx.strokeStyle = '#784c2a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawRealTrafficSignal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  zoom: number,
  now: number,
  highlighted: boolean,
): { hitR: number } {
  const s = Math.max(0.76, Math.min(1.55, 0.68 + zoom * 0.22));
  ctx.save();
  if (highlighted) {
    ctx.beginPath();
    ctx.arc(x, y - 9 * s, 15 * s, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(x + 4 * s, y + 2 * s, 6.5 * s, 2.5 * s, 0.15, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(54, 72, 54, 0.2)';
  ctx.fill();

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 1);
  ctx.lineTo(x, y - 16 * s);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(x - 4 * s, y - 23 * s, 8 * s, 15 * s, 3 * s);
  ctx.fill();

  const phase = Math.floor((now / 1500) % 3);
  const lights: ReadonlyArray<[number, string, string]> = [
    [y - 19.5 * s, '#fb7185', '#4c1d24'],
    [y - 15.5 * s, '#fde047', '#4a3a12'],
    [y - 11.5 * s, '#4ade80', '#143822'],
  ];
  lights.forEach(([ly, onCol, offCol], idx) => {
    ctx.beginPath();
    ctx.arc(x, ly, 2.1 * s, 0, Math.PI * 2);
    ctx.fillStyle = phase === idx ? onCol : offCol;
    ctx.fill();
  });
  ctx.restore();
  return { hitR: Math.max(12, 15 * s) };
}
