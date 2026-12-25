/**
 * Sequential flow runner with per-step snapshots and human-readable failure trails ("линейка").
 */
import type { RodPhase } from '../../core/types';
import { formatSimClock } from '../../core/worldMap';
import type { FlowContext } from './flowContext';

export interface FlowStep {
  readonly label: string;
  readonly run: (ctx: FlowContext) => void | Promise<void>;
}

export interface FlowSnapshot {
  readonly index: number;
  readonly label: string;
  readonly nodeId: string;
  readonly simDay: number;
  readonly simHour: number;
  readonly money: number;
  readonly energy: number;
  readonly hunger: number;
  readonly thirst: number;
  readonly inventoryStacks: number;
  readonly keepnetCount: number;
  readonly activePhase: RodPhase;
}

export interface FlowReport {
  readonly ok: boolean;
  readonly snapshots: readonly FlowSnapshot[];
  readonly failedIndex?: number;
  readonly failedLabel?: string;
  readonly error?: string;
}

function captureSnapshot(ctx: FlowContext, index: number, label: string): FlowSnapshot {
  const st = ctx.ctrl.state;
  const activeRs = st.rodStates[st.activeSlotIndex];
  return {
    index,
    label,
    nodeId: st.player.currentNodeId,
    simDay: st.player.simDay,
    simHour: st.player.simHour,
    money: st.player.money,
    energy: Math.round(st.player.energy * 10) / 10,
    hunger: Math.round(st.player.hunger * 10) / 10,
    thirst: Math.round(st.player.thirst * 10) / 10,
    inventoryStacks: st.inventory.length,
    keepnetCount: st.keepnet.length,
    activePhase: activeRs.phase,
  };
}

export async function runFlow(ctx: FlowContext, steps: readonly FlowStep[]): Promise<FlowReport> {
  const snapshots: FlowSnapshot[] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    try {
      await step.run(ctx);
      snapshots.push(captureSnapshot(ctx, i + 1, step.label));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        snapshots,
        failedIndex: i + 1,
        failedLabel: step.label,
        error: msg,
      };
    }
  }
  return { ok: true, snapshots };
}

function formatTrail(snapshots: readonly FlowSnapshot[]): string {
  if (snapshots.length === 0) return '  (no completed steps)';
  return snapshots
    .map(
      (s) =>
        `  #${s.index} «${s.label}» | node=${s.nodeId} | d${s.simDay} ${formatSimClock(s.simHour)} | ${s.money}₽ | E=${s.energy} H=${s.hunger} T=${s.thirst} | inv=${s.inventoryStacks} net=${s.keepnetCount} phase=${s.activePhase}`,
    )
    .join('\n');
}

export async function expectFlow(
  ctx: FlowContext,
  steps: readonly FlowStep[],
): Promise<readonly FlowSnapshot[]> {
  const report = await runFlow(ctx, steps);
  if (!report.ok) {
    throw new Error(
      `Flow failed at step ${report.failedIndex}/${steps.length} «${report.failedLabel}»: ${report.error}\nTrail:\n${formatTrail(report.snapshots)}`,
    );
  }
  return report.snapshots;
}

export function composeFlows(...flows: readonly (readonly FlowStep[])[]): FlowStep[] {
  const out: FlowStep[] = [];
  for (const flow of flows) out.push(...flow);
  return out;
}
