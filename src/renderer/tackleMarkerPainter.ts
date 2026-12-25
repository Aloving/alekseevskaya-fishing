/**
 * Water surface tackle markers (distinct modular float styles with night glow,
 * feeder submerged entry, spinning lure ripple), user pins, and feeder alarms (bells & LED).
 */
import { getNightBlend } from '../core/ecology';
import type { BiteAlarmDef, FloatDef, RigType, RodRuntimeState, UserMapPin } from '../core/types';
import { WATER_TOP_RATIO, waterNormToScreen } from './sceneMath';

export function paintRodBankstick(ctx: CanvasRenderingContext2D, baseX: number, rodBaseY: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(baseX + 2, rodBaseY + 2, 13, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  const forkY = rodBaseY - 22;
  ctx.strokeStyle = '#3b2410';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(baseX + 9, rodBaseY + 2);
  ctx.lineTo(baseX + 7, forkY);
  ctx.stroke();
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(baseX + 7, forkY);
  ctx.lineTo(baseX + 1, forkY - 7);
  ctx.moveTo(baseX + 7, forkY);
  ctx.lineTo(baseX + 12, forkY - 7);
  ctx.stroke();
  ctx.restore();
}

export function paintUserPins(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pins: readonly UserMapPin[],
  waterbodyId: string,
  waterTopRatio = WATER_TOP_RATIO,
): void {
  for (const pin of pins) {
    if (pin.waterbodyId !== waterbodyId) continue;
    const { sx, sy } = waterNormToScreen(pin.x, pin.y, w, h, waterTopRatio);
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    const tw = ctx.measureText(pin.label).width;
    ctx.fillRect(sx - tw * 0.5 - 4, sy - 21, tw + 8, 14);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pin.label, sx, sy - 14);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'start';
  }
}

export function paintFeederBell(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  rs: RodRuntimeState,
  nowMs: number,
  alarmDef?: BiteAlarmDef | null,
): void {
  const isStrike = rs.phase === 'strike';
  const isNibble = rs.phase === 'nibble';
  const isElectronic = alarmDef?.soundStyle === 'electronic';
  const isSingle = alarmDef?.soundStyle === 'single_bell';
  const hasGlow = Boolean(alarmDef?.nightGlow);
  const jitter = isStrike ? Math.sin(nowMs * 0.055) * 0.42 : isNibble ? Math.sin(nowMs * 0.036) * 0.16 : 0;

  ctx.save();
  ctx.translate(tipX, tipY + 12);
  ctx.rotate(isElectronic ? 0 : jitter);

  if (isElectronic) {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.fillRect(-5, -4, 10, 12);
    ctx.strokeRect(-5, -4, 10, 12);
    const blink = isStrike ? Math.sin(nowMs * 0.04) > 0 : isNibble ? Math.sin(nowMs * 0.015) > 0 : true;
    ctx.fillStyle = isStrike ? (blink ? '#ef4444' : '#38bdf8') : isNibble ? '#38bdf8' : '#22c55e';
    ctx.beginPath();
    ctx.arc(0, 1.5, isStrike ? 3.2 : 2.1, 0, Math.PI * 2);
    ctx.fill();
    if (isStrike || isNibble) {
      ctx.fillStyle = isStrike ? 'rgba(56,189,248,0.35)' : 'rgba(56,189,248,0.18)';
      ctx.beginPath();
      ctx.arc(0, 1.5, isStrike ? 11 : 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#15803d';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 0.9;
    ctx.fillRect(-3.5, -3, 7, 6);
    ctx.strokeRect(-3.5, -3, 7, 6);
    if (hasGlow) {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
      ctx.beginPath();
      ctx.arc(0, -4, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(-2, -6, 4, 4);
    }
    const offsets = isSingle ? [0] : [-5.5, 5.5];
    for (const dx of offsets) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.lineTo(dx, 5);
      ctx.stroke();
      const grad = ctx.createRadialGradient(dx - 1, 5.5, 0.5, dx, 7.5, 4.5);
      grad.addColorStop(0, isStrike ? '#fef9c3' : '#fde68a');
      grad.addColorStop(0.65, '#d97706');
      grad.addColorStop(1, '#78350f');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(dx, 7.5, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  if (isStrike || (isNibble && alarmDef?.alertsOnNibble !== false)) {
    const waveCount = isStrike ? 2 : 1;
    for (let i = 0; i < waveCount; i++) {
      const phase = (nowMs * (isStrike ? 0.008 : 0.004) + i * 0.5) % 1;
      const r = 9 + phase * (isStrike ? 16 : 9);
      const alpha = (1 - phase) * (isStrike ? 0.92 : 0.55);
      ctx.strokeStyle = isElectronic ? `rgba(56, 189, 248, ${alpha})` : `rgba(253, 224, 71, ${alpha})`;
      ctx.lineWidth = isStrike ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.arc(0, 6, r, -0.55, 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 6, r, Math.PI - 0.55, Math.PI + 0.55);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (isStrike) {
    ctx.save();
    ctx.fillStyle = isElectronic ? '#38bdf8' : '#fde047';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${isElectronic ? '⚡' : '🔔'} [${rs.slotIndex + 1}]`, tipX, tipY - 8);
    ctx.restore();
  }
}

export function paintTackleMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rs: RodRuntimeState,
  rigType: RigType,
  isSelected: boolean,
  nowMs: number,
  floatDef?: FloatDef | null,
  simHour = 12,
): void {
  if (rs.phase === 'fighting') {
    const r = 10 + Math.sin(nowMs * 0.018) * 6;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.65, r * 0.65, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    return;
  }
  if (rs.phase === 'snagged') {
    const tag = rs.snag?.source === 'shore' ? '⚠ ЗАЦЕП: БЕРЕГ' : '⚠ ЗАЦЕП: КОРЯГА';
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tag, x, y - 10);
    ctx.textAlign = 'start';
    return;
  }

  if (rigType === 'feeder' || rigType === 'spin') {
    const pulse = rs.phase === 'strike' ? 1.9 : rs.phase === 'nibble' ? 1.3 : 1;
    const ringR = (6.5 + Math.sin(nowMs * 0.009) * 2.0) * pulse;
    ctx.beginPath();
    ctx.ellipse(x, y, ringR, ringR * 0.36, 0, 0, Math.PI * 2);
    ctx.strokeStyle =
      rs.phase === 'strike'
        ? 'rgba(253, 224, 71, 0.92)'
        : rigType === 'spin'
          ? 'rgba(56, 189, 248, 0.65)'
          : 'rgba(226, 232, 240, 0.44)';
    ctx.lineWidth = rs.phase === 'strike' ? 2 : 1.1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, rigType === 'spin' ? 3 : 2.2, 0, Math.PI * 2);
    ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : rigType === 'spin' ? '#38bdf8' : 'rgba(226, 232, 240, 0.72)';
    ctx.fill();
    if (rs.phase === 'strike' || isSelected) {
      ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : 'rgba(226, 232, 240, 0.85)';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(rs.phase === 'strike' ? `[${rs.slotIndex + 1}] !` : `${rs.slotIndex + 1}`, x, y - 11);
      ctx.textAlign = 'start';
    }
    return;
  }

  const style = floatDef?.visualStyle ?? 'classic';
  const night = getNightBlend(simHour);
  const pulse = rs.phase === 'strike' ? 1.85 : rs.phase === 'nibble' ? 1.25 : 1;
  const ringR = (8 + Math.sin(nowMs * 0.008) * 2.2) * pulse;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, ringR, ringR * 0.35, 0, 0, Math.PI * 2);
  ctx.strokeStyle = rs.phase === 'strike' ? 'rgba(251, 191, 36, 0.95)' : 'rgba(255,255,255,0.5)';
  ctx.lineWidth = rs.phase === 'strike' ? 2.2 : 1.1;
  ctx.stroke();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rs.bite?.floatTilt ?? (style === 'quill' ? 0.14 : 0));
  if (style === 'glow') {
    const glowAlpha = 0.28 + night * 0.45 + Math.sin(nowMs * 0.01) * 0.08;
    ctx.fillStyle = `rgba(74, 222, 128, ${glowAlpha})`;
    ctx.beginPath();
    ctx.arc(0, -12, 9 + night * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tipCol = rs.phase === 'strike' ? '#fde047' : style === 'glow' ? '#4ade80' : style === 'waggler' ? '#f97316' : style === 'bolognese' ? '#facc15' : '#ef4444';
  const antH = style === 'waggler' ? 16 : style === 'needle' ? 14 : 11;
  ctx.fillStyle = tipCol;
  ctx.fillRect(-1.3, -antH - 4, 2.6, antH);
  ctx.beginPath();
  ctx.ellipse(0, -3, style === 'needle' || style === 'quill' ? 2.5 : 4.2, style === 'quill' ? 7 : 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = style === 'waggler' || style === 'glow' ? '#1e293b' : style === 'bolognese' ? '#0284c7' : '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  if (style === 'classic' || style === 'quill') {
    ctx.beginPath();
    ctx.ellipse(0, -5.5, style === 'quill' ? 2.2 : 3.8, 3, 0, Math.PI, 0);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
  }
  ctx.restore();

  if (rs.phase === 'strike' || isSelected) {
    ctx.fillStyle = rs.phase === 'strike' ? '#fde047' : 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(rs.phase === 'strike' ? `[${rs.slotIndex + 1}] !` : `${rs.slotIndex + 1}`, x, y - 20);
    ctx.textAlign = 'start';
  }
}
