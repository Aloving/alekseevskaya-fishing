import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashPassword, hashPasswordAsync, verifyPassword, verifyPasswordAsync } from '../server/authCrypto';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { MultiplayerHub } from '../server/multiplayerHub';
import { createAppHandler } from '../server/router';
import { bakeBathymetry, createFogMask, getFogRevealPercent, isFogRevealed, revealFogCircle } from '../src/core/bathymetry';
import { createInitialGameState } from '../src/core/inventory';
import { loadGameData } from '../src/data/catalogs';
import { AlekseevskayaMapRenderer } from '../src/map/alekseevskayaMapRenderer';
import { IDENTITY_VIEW } from '../src/map/mapView';
import { deserializeGameState, serializeGameState } from '../src/storage';

const { catalogs, waterbodies } = loadGameData();

describe('Performance Optimizations & Regression Guards', () => {
  it('keeps serialized GameState well below 64 KB sendBeacon limit while preserving custom waterbody edits', () => {
    const state = createInitialGameState(catalogs, waterbodies, 20261223, 'spot_chiganak');
    const serialized = serializeGameState(state);
    expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThan(45_000);

    // Round-trip restores all default waterbodyConfigs automatically
    const restored = deserializeGameState(serialized);
    expect(restored).not.toBeNull();
    expect(Object.keys(restored!.waterbodyConfigs).length).toBe(waterbodies.length);

    // Custom edited waterbody config is preserved through serialization
    state.waterbodyConfigs['chiganak'] = {
      ...state.waterbodyConfigs['chiganak']!,
      name: 'Чиганак (Кастом)',
    };
    const customRestored = deserializeGameState(serializeGameState(state));
    expect(customRestored?.waterbodyConfigs['chiganak']?.name).toBe('Чиганак (Кастом)');
  });

  it('computes LUT-accelerated getFogRevealPercent identically to exact bit count', () => {
    const mask = createFogMask();
    expect(getFogRevealPercent(mask)).toBe(0);
    revealFogCircle(mask, 0.35, 0.45, 0.14);
    revealFogCircle(mask, 0.72, 0.62, 0.11);

    let exactBits = 0;
    for (let gy = 0; gy < 90; gy++) {
      for (let gx = 0; gx < 160; gx++) {
        if (isFogRevealed(mask, gx, gy)) exactBits++;
      }
    }
    expect(getFogRevealPercent(mask)).toBe(Math.round((exactBits / (160 * 90)) * 1000) / 10);
  });

  it('bakes bathymetry across all waterbodies rapidly without precision loss', () => {
    const t0 = performance.now();
    for (const wb of waterbodies) {
      const baked = bakeBathymetry(wb);
      expect(baked.depthGrid.length).toBe(160 * 90);
      expect(baked.depthGrid[0]).toBeGreaterThanOrEqual(0.3);
    }
    // Generous bound: guards against order-of-magnitude regressions without flaking under parallel test load.
    expect(performance.now() - t0).toBeLessThan(3000);
  });

  it('interoperates async scrypt hashing/verification with sync format', async () => {
    const asyncHash = await hashPasswordAsync('fisher2026');
    expect(verifyPassword('fisher2026', asyncHash)).toBe(true);
    expect(await verifyPasswordAsync('fisher2026', asyncHash)).toBe(true);
    expect(await verifyPasswordAsync('wrong', asyncHash)).toBe(false);

    const syncHash = hashPassword('river42');
    expect(await verifyPasswordAsync('river42', syncHash)).toBe(true);
  }, 15_000);

  it('skips redundant 2.5D map base re-bakes while viewMoving=true and re-bakes once settled', () => {
    const makeCtx = () => {
      const counts = { fill: 0, drawImage: 0 };
      const grad = { addColorStop: () => undefined };
      return {
        counts,
        save: () => undefined, restore: () => undefined, translate: () => undefined,
        rotate: () => undefined, scale: () => undefined, clip: () => undefined,
        setTransform: () => undefined, beginPath: () => undefined, closePath: () => undefined,
        moveTo: () => undefined, lineTo: () => undefined, quadraticCurveTo: () => undefined,
        bezierCurveTo: () => undefined, arc: () => undefined, ellipse: () => undefined,
        roundRect: () => undefined, fillRect: () => undefined,
        fill: () => { counts.fill++; }, stroke: () => undefined, fillText: () => undefined,
        measureText: (t: string) => ({ width: t.length * 7 }),
        createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({}),
        drawImage: () => { counts.drawImage++; },
        fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
        globalAlpha: 1, globalCompositeOperation: 'source-over', font: '',
        textAlign: 'center', textBaseline: 'middle',
      };
    };

    const offscreenCtxs: ReturnType<typeof makeCtx>[] = [];
    const origDoc = globalThis.document;
    (globalThis as unknown as { document?: unknown }).document = {
      createElement: () => {
        const c = makeCtx();
        offscreenCtxs.push(c);
        return { width: 0, height: 0, getContext: () => c };
      },
    };
    try {
      const renderer = new AlekseevskayaMapRenderer();
      const mainCtx = makeCtx();
      const baseState = {
        width: 800, height: 600, dpr: 1, simHour: 12, weatherCondition: 'clear' as const,
        nodes: catalogs.region.nodes, roads: catalogs.region.roads,
        currentNodeId: 'spot_chiganak', selectedNodeId: 'spot_chiganak', hoveredNodeId: null,
        centerLat: catalogs.region.center.lat, centerLon: catalogs.region.center.lon,
      };

      renderer.render(mainCtx as unknown as CanvasRenderingContext2D, { ...baseState, now: 100, view: IDENTITY_VIEW, viewMoving: false });
      const baseCtx = offscreenCtxs[0]!;
      const initialFills = baseCtx.counts.fill;

      // 5 animated pan/zoom frames with viewMoving=true must blit cached base with ZERO vector re-bakes
      for (let i = 1; i <= 5; i++) {
        renderer.render(mainCtx as unknown as CanvasRenderingContext2D, {
          ...baseState,
          now: 100 + i * 16,
          view: { zoom: 1 + i * 0.2, panX: i * 12, panY: -i * 8 },
          viewMoving: true,
        });
      }
      expect(baseCtx.counts.fill).toBe(initialFills);
      expect(mainCtx.counts.drawImage).toBe(6);

      // Once settled (viewMoving=false), crisp vector base re-bakes once
      renderer.render(mainCtx as unknown as CanvasRenderingContext2D, {
        ...baseState,
        now: 300,
        view: { zoom: 2, panX: 60, panY: -40 },
        viewMoving: false,
      });
      expect(baseCtx.counts.fill).toBeGreaterThan(initialFills);
    } finally {
      (globalThis as unknown as { document?: unknown }).document = origDoc;
    }
  });

  it('filters SSE pool updates per waterbody and avoids presence broadcast storm on steady heartbeats', () => {
    const hub = new MultiplayerHub();
    const writesChiganak: string[] = [];
    const writesTsaplino: string[] = [];
    const mkFakeRes = (sink: string[]) =>
      ({
        writableEnded: false,
        destroyed: false,
        writableLength: 0,
        on: () => undefined,
        write: (chunk: string) => { sink.push(chunk); return true; },
        destroy: () => undefined,
      }) as unknown as ServerResponse;

    hub.addSseClient(mkFakeRes(writesChiganak), 'spot_chiganak', 'chiganak');
    hub.addSseClient(mkFakeRes(writesTsaplino), 'spot_tsaplino_lake', 'tsaplino_lake');

    hub.broadcastPoolUpdate({ waterbodyId: 'chiganak', simDay: 2 });
    expect(writesChiganak.length).toBe(1);
    expect(writesTsaplino.length).toBe(0);

    // Repeating an identical heartbeat does not trigger immediate synchronous broadcast fanout
    const hb = {
      sessionId: '11111111-1111-4111-8111-111111111111',
      playerName: 'Рыбак',
      isRegistered: false,
      currentNodeId: 'spot_chiganak',
      screen: 'fishing' as const,
      simDay: 1,
      simHour: 6.2,
      rodPhase: 'waiting',
      totalCaughtCount: 0,
      personalBestWeightKg: 0,
    };
    hub.upsertPresence(hb);
    hub.upsertPresence({ ...hb, simHour: 6.3 });
    expect(writesChiganak.length).toBe(1); // Coalesced, not synchronously blasted on every heartbeat
    hub.stopTimers();
  });

  it('returns 404 for missing static asset extensions instead of SPA index.html fallback', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'af-static-404-'));
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<html><body>app</body></html>');

    const handler = createAppHandler(new InMemorySessionStore(), { staticDir: dir });
    const srv = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;

    try {
      const missingWav = await fetch(`${url}/assets/sounds/ring.wav`);
      expect(missingWav.status).toBe(404);

      const spaRoute = await fetch(`${url}/play/chiganak`);
      expect(spaRoute.status).toBe(200);
      expect(await spaRoute.text()).toContain('app');
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
