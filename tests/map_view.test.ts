import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/catalogs';
import { AlekseevskayaMapRenderer } from '../src/map/alekseevskayaMapRenderer';
import { fanOutMarkers } from '../src/map/mapFanOut';
import { drawMapNodeIcon, getNodeEmoji, getNodeListIconHtml, isCustomVectorNodeIcon } from '../src/map/mapSpotIcons';
import { IDENTITY_VIEW, MAX_ZOOM, MIN_ZOOM, focusView, zoomAt } from '../src/map/mapView';

describe('map view helpers', () => {
  it('fans out overlapping markers deterministically and keeps them near home', () => {
    const items = [{ x: 100, y: 100, r: 15 }, { x: 102, y: 101, r: 15 }, { x: 100, y: 100, r: 15 }];
    const a = fanOutMarkers(items, { w: 400, h: 300 });
    const b = fanOutMarkers(items, { w: 400, h: 300 });
    expect(a).toEqual(b);
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        expect(Math.hypot(a[i]!.x - a[j]!.x, a[i]!.y - a[j]!.y)).toBeGreaterThanOrEqual(30);
      }
      expect(Math.hypot(a[i]!.x - 100, a[i]!.y - 100)).toBeLessThanOrEqual(73);
    }
  });

  it('leaves distant markers untouched', () => {
    const out = fanOutMarkers([{ x: 50, y: 50, r: 15 }, { x: 250, y: 150, r: 15 }], { w: 400, h: 300 });
    expect(out).toEqual([{ x: 50, y: 50 }, { x: 250, y: 150 }]);
  });

  it('zoomAt keeps the anchor point fixed and clamps zoom', () => {
    const w = 400;
    const h = 300;
    const v = zoomAt(IDENTITY_VIEW, 2, 300, 100, w, h);
    // base point under (300,100) at identity must still map to (300,100)
    const sx = w / 2 + (300 - w / 2) * v.zoom + v.panX;
    const sy = h / 2 + (100 - h / 2) * v.zoom + v.panY;
    expect(sx).toBeCloseTo(300, 5);
    expect(sy).toBeCloseTo(100, 5);
    expect(zoomAt(IDENTITY_VIEW, 100, 0, 0, w, h).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(IDENTITY_VIEW, 0.01, 0, 0, w, h).zoom).toBe(MIN_ZOOM);
  });

  it('focusView places the node at the requested screen point', () => {
    const v = focusView({ x: 120, y: 80 }, 400, 300, 2.4, { x: 200, y: 150 });
    expect(200 + (120 - 200) * v.zoom + v.panX).toBeCloseTo(200, 5);
    expect(150 + (80 - 150) * v.zoom + v.panY).toBeCloseTo(150, 5);
  });

  it('renders custom vector/SVG icons for Tsaplino, Mokhovets, Buzuluk Bridge, Chiganak, Oxbow, and Ostroluchka 1', () => {
    const { catalogs } = loadGameData();
    const tsaplino = catalogs.region.nodes.find((n) => n.waterbodyId === 'tsaplino_lake')!;
    const mokhovets = catalogs.region.nodes.find((n) => n.waterbodyId === 'mokhovets_deep')!;
    const bridge = catalogs.region.nodes.find((n) => n.waterbodyId === 'buzuluk_bridge')!;
    const chiganak = catalogs.region.nodes.find((n) => n.waterbodyId === 'chiganak')!;
    const oxbow = catalogs.region.nodes.find((n) => n.waterbodyId === 'chiganak_oxbow')!;
    const ostroluchka1 = catalogs.region.nodes.find((n) => n.waterbodyId === 'ostroluchka_1')!;
    const ostroluchka2 = catalogs.region.nodes.find((n) => n.waterbodyId === 'ostroluchka_2')!;
    expect(isCustomVectorNodeIcon(tsaplino)).toBe(true);
    expect(isCustomVectorNodeIcon(mokhovets)).toBe(true);
    expect(isCustomVectorNodeIcon(bridge)).toBe(true);
    expect(isCustomVectorNodeIcon(chiganak)).toBe(true);
    expect(isCustomVectorNodeIcon(oxbow)).toBe(true);
    expect(isCustomVectorNodeIcon(ostroluchka1)).toBe(true);
    expect(isCustomVectorNodeIcon(ostroluchka2)).toBe(false);

    const tsaplinoIcon = getNodeListIconHtml(tsaplino);
    expect(tsaplinoIcon).toContain('<svg');
    expect(tsaplinoIcon).toContain('#f59e0b');
    expect(tsaplinoIcon).toContain('#0ea5e9');
    expect(tsaplinoIcon).not.toContain('🦆');

    const mokhovetsIcon = getNodeListIconHtml(mokhovets);
    expect(mokhovetsIcon).toContain('<svg');
    expect(mokhovetsIcon).toContain('#22c55e');
    expect(mokhovetsIcon).toContain('#0ea5e9');
    expect(mokhovetsIcon).not.toContain('🐚');

    const bridgeIcon = getNodeListIconHtml(bridge);
    expect(bridgeIcon).toContain('<svg');
    expect(bridgeIcon).toContain('#e2e8f0');
    expect(bridgeIcon).toContain('#0ea5e9');
    expect(bridgeIcon).not.toContain('🌉');

    const listIcon = getNodeListIconHtml(chiganak);
    expect(listIcon).toContain('<svg');
    expect(listIcon).toContain('#22c55e');
    expect(listIcon).toContain('#78350f');
    expect(listIcon).not.toContain('🪷');
    expect(getNodeEmoji(chiganak)).not.toContain('🪷');

    const oxbowIcon = getNodeListIconHtml(oxbow);
    expect(oxbowIcon).toContain('<svg');
    expect(oxbowIcon).toContain('#0ea5e9');
    expect(oxbowIcon).toContain('#facc15');

    const os1Icon = getNodeListIconHtml(ostroluchka1);
    expect(os1Icon).toContain('<svg');
    expect(os1Icon).toContain('#78350f');
    expect(os1Icon).toContain('#0ea5e9');
    expect(getNodeListIconHtml(ostroluchka2)).toBe('🏖️');

    // No world-map node icon may rely on Unicode 12+ extended emoji (U+1FA70+)
    for (const node of catalogs.region.nodes) {
      for (const ch of getNodeEmoji(node)) {
        expect(ch.codePointAt(0) ?? 0).toBeLessThan(0x1fa70);
      }
    }

    // Canvas painter draws vector paths (never fillText) for Chiganak, Oxbow, and Ostroluchka 1
    let vectorDraws = 0;
    let textDraws = 0;
    const mockCtx = {
      save: () => undefined,
      restore: () => undefined,
      translate: () => undefined,
      rotate: () => undefined,
      scale: () => undefined,
      clip: () => undefined,
      beginPath: () => undefined,
      closePath: () => undefined,
      roundRect: () => undefined,
      fillRect: () => { vectorDraws++; },
      ellipse: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      quadraticCurveTo: () => undefined,
      bezierCurveTo: () => undefined,
      arc: () => undefined,
      fill: () => { vectorDraws++; },
      stroke: () => { vectorDraws++; },
      fillText: () => { textDraws++; },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    for (const node of [tsaplino, mokhovets, bridge, chiganak, oxbow, ostroluchka1]) {
      const before = vectorDraws;
      drawMapNodeIcon(mockCtx, node, 100, 100, 18);
      expect(vectorDraws - before).toBeGreaterThanOrEqual(8);
    }
    expect(textDraws).toBe(0);

    drawMapNodeIcon(mockCtx, ostroluchka2, 100, 100, 18);
    expect(textDraws).toBe(1);
  });

  it('caches the static watercolor map base layer across steady-state animation frames', () => {
    const { catalogs } = loadGameData();
    const makeCtx = () => {
      const counts = { fill: 0, stroke: 0, drawImage: 0 };
      const grad = { addColorStop: () => undefined };
      const ctx = {
        counts,
        save: () => undefined,
        restore: () => undefined,
        translate: () => undefined,
        rotate: () => undefined,
        scale: () => undefined,
        clip: () => undefined,
        setTransform: () => undefined,
        beginPath: () => undefined,
        closePath: () => undefined,
        moveTo: () => undefined,
        lineTo: () => undefined,
        quadraticCurveTo: () => undefined,
        bezierCurveTo: () => undefined,
        arc: () => undefined,
        ellipse: () => undefined,
        roundRect: () => undefined,
        fillRect: () => undefined,
        fill: () => { counts.fill++; },
        stroke: () => { counts.stroke++; },
        fillText: () => undefined,
        measureText: (t: string) => ({ width: t.length * 7 }),
        createLinearGradient: () => grad,
        createRadialGradient: () => grad,
        createPattern: () => ({}),
        drawImage: () => { counts.drawImage++; },
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        font: '',
        textAlign: 'center',
        textBaseline: 'middle',
      };
      return ctx;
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
        width: 800,
        height: 600,
        dpr: 1,
        simHour: 12,
        weatherCondition: 'clear' as const,
        nodes: catalogs.region.nodes,
        roads: catalogs.region.roads,
        currentNodeId: 'spot_chiganak',
        selectedNodeId: 'spot_chiganak',
        hoveredNodeId: null,
        view: IDENTITY_VIEW,
        centerLat: catalogs.region.center.lat,
        centerLon: catalogs.region.center.lon,
      };

      renderer.render(mainCtx as unknown as CanvasRenderingContext2D, { ...baseState, now: 100 });
      const baseCanvasCtx = offscreenCtxs[0]!;
      const firstBaseFills = baseCanvasCtx.counts.fill;
      expect(firstBaseFills).toBeGreaterThan(200);
      expect(mainCtx.counts.drawImage).toBe(1);

      // Next animation frame at identical view must reuse the cached base canvas (zero base redraws)
      renderer.render(mainCtx as unknown as CanvasRenderingContext2D, { ...baseState, now: 116 });
      expect(baseCanvasCtx.counts.fill).toBe(firstBaseFills);
      expect(mainCtx.counts.drawImage).toBe(2);

      // Changing zoom invalidates the cache and re-bakes once
      renderer.render(mainCtx as unknown as CanvasRenderingContext2D, {
        ...baseState,
        now: 132,
        view: { zoom: 2, panX: 0, panY: 0 },
      });
      expect(baseCanvasCtx.counts.fill).toBeGreaterThan(firstBaseFills);
      expect(mainCtx.counts.drawImage).toBe(3);
    } finally {
      (globalThis as unknown as { document?: unknown }).document = origDoc;
    }
  });
});
