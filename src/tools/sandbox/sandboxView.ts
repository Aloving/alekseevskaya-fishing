/**
 * Built-in Bathymetry Editor & Ecosystem Sandbox modal controller.
 * Delegates rendering to sandboxCanvas.ts and KPIs to sandboxStats.ts.
 */
import {
  bakeBathymetry,
  exportWaterbodyJson,
  importWaterbodyJson,
  sampleBathymetry,
} from '../../core/bathymetry';
import {
  advanceEcosystemDays,
  initWaterbodyEcosystem,
} from '../../core/ecosystem';
import { createRng } from '../../core/rng';
import type {
  GameCatalogs,
  GameState,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from '../../core/types';
import { drawSandboxCanvas } from './sandboxCanvas';
import { buildSandboxStatsHtml } from './sandboxStats';
import { applySandboxTool, type EditorTool, SANDBOX_TOOL_DEFS } from './sandboxTools';

export function openSandboxModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onApplyWaterbody?: (config: WaterbodyConfig) => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onApplyWaterbody, onClose } = params;

  const wbIds = Object.keys(state.waterbodyConfigs);
  let activeWbId =
    catalogs.region.nodes.find((n) => n.id === state.player.currentNodeId)?.waterbodyId ??
    wbIds[0] ??
    'buzuluk_bridge';

  let config = JSON.parse(exportWaterbodyJson(state.waterbodyConfigs[activeWbId]!)) as WaterbodyConfig;
  let baked = bakeBathymetry(config);
  const rng = createRng(9001);
  let eco: WaterbodyEcosystem = initWaterbodyEcosystem(config, catalogs.species, catalogs.speciesMap, rng);
  let tool: EditorTool = 'pit';
  let bgImage: HTMLImageElement | null = null;
  let autoPlay = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal fullmap';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  const title = document.createElement('h3');
  title.textContent = '🧪 Редактор карт дна и Песочница экосистемы (14 видов)';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'af-btn';
  closeBtn.textContent = 'Закрыть [Esc]';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  const layout = document.createElement('div');
  layout.className = 'af-sandbox-layout';
  const left = document.createElement('div');
  left.className = 'af-card';
  const center = document.createElement('div');
  center.className = 'af-card';
  const right = document.createElement('div');
  right.className = 'af-card';
  layout.append(left, center, right);
  body.appendChild(layout);

  const dayLbl = document.createElement('span');
  dayLbl.className = 'af-pill';
  const playBar = document.createElement('div');
  playBar.className = 'af-row';
  const mkB = (t: string, cls = 'af-btn', fn?: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = t;
    if (fn) b.onclick = fn;
    return b;
  };
  const btnPlay = mkB('▶ Авто', 'af-btn primary', () => {
    autoPlay = !autoPlay;
    btnPlay.textContent = autoPlay ? '⏸ Пауза' : '▶ Авто';
  });
  playBar.append(
    dayLbl,
    btnPlay,
    mkB('+1 день', 'af-btn', () => { advanceEcosystemDays(eco, 1, catalogs.speciesMap); refresh(); }),
    mkB('+30 дней', 'af-btn', () => { advanceEcosystemDays(eco, 30, catalogs.speciesMap); refresh(); }),
    mkB('+1 год', 'af-btn', () => { advanceEcosystemDays(eco, 365, catalogs.speciesMap); refresh(); }),
  );

  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 440;
  canvas.style.cssText = 'width:100%;flex:1;background:#082f49;border-radius:8px;cursor:crosshair;';
  const probe = document.createElement('div');
  probe.className = 'af-pill';
  probe.textContent = 'Наведите курсор на водоём для эхолота или кликните для добавления объекта.';
  center.append(playBar, canvas, probe);

  const wbSel = document.createElement('select');
  wbSel.className = 'af-select';
  for (const id of wbIds) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = state.waterbodyConfigs[id]?.name ?? id;
    if (id === activeWbId) opt.selected = true;
    wbSel.appendChild(opt);
  }

  const toolRow = document.createElement('div');
  toolRow.className = 'af-row';
  const toolBtns: HTMLButtonElement[] = [];
  for (const td of SANDBOX_TOOL_DEFS) {
    const b = mkB(td.label, td.id === tool ? 'af-btn active' : 'af-btn', () => {
      tool = td.id;
      toolBtns.forEach((tb, i) => { tb.className = SANDBOX_TOOL_DEFS[i]?.id === tool ? 'af-btn active' : 'af-btn'; });
    });
    toolBtns.push(b);
    toolRow.appendChild(b);
  }

  const spSel = document.createElement('select');
  spSel.className = 'af-select';
  for (const sp of catalogs.species) {
    const o = document.createElement('option');
    o.value = sp.id;
    o.textContent = `${sp.name} (до ${sp.maxWeightKg} кг)`;
    spSel.appendChild(o);
  }
  const wIn = document.createElement('input');
  wIn.className = 'af-input';
  wIn.type = 'number';
  wIn.step = '0.2';
  wIn.min = '0.05';
  wIn.max = '16';
  wIn.value = '2.5';
  const nickIn = document.createElement('input');
  nickIn.className = 'af-input';
  nickIn.placeholder = 'Кличка (необяз.)';

  const bgInput = document.createElement('input');
  bgInput.type = 'file';
  bgInput.accept = 'image/*';
  bgInput.style.fontSize = '11px';

  const ioRow = document.createElement('div');
  ioRow.className = 'af-row';
  ioRow.append(
    mkB('Экспорт JSON', 'af-btn', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([exportWaterbodyJson(config)], { type: 'application/json' }));
      a.download = `${config.id}.json`;
      a.click();
    }),
    mkB('Импорт JSON', 'af-btn', () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json';
      inp.onchange = () => {
        const file = inp.files?.[0];
        if (!file) return;
        void file.text().then((text) => {
          try {
            config = importWaterbodyJson(text);
            baked = bakeBathymetry(config);
            eco = initWaterbodyEcosystem(config, catalogs.species, catalogs.speciesMap, rng);
            refresh();
          } catch {
            probe.textContent = 'Ошибка чтения JSON файла водоёма.';
          }
        });
      };
      inp.click();
    }),
    mkB('Применить в игру', 'af-btn primary', () => {
      state.waterbodyConfigs[config.id] = config;
      onApplyWaterbody?.(config);
      probe.textContent = `Изменения рельефа «${config.name}» применены в текущую игру!`;
    }),
  );

  left.innerHTML = '<h4>1. Локация и инструменты</h4>';
  const bgLbl = document.createElement('div');
  bgLbl.style.cssText = 'font-size:11px;color:#93a7ba;';
  bgLbl.textContent = 'Фото локации (подложка):';
  const spLbl = document.createElement('h4');
  spLbl.style.marginTop = '8px';
  spLbl.textContent = '2. Спавн особи';
  left.append(wbSel, toolRow, bgLbl, bgInput, spLbl, spSel, wIn, nickIn, ioRow);

  function refresh(): void {
    const { dayText, panelHtml } = buildSandboxStatsHtml(eco, catalogs);
    dayLbl.textContent = dayText;
    right.innerHTML = panelHtml;
    drawSandboxCanvas({ canvas, config, eco, catalogs, bgImage });
  }

  wbSel.onchange = () => {
    activeWbId = wbSel.value;
    config = JSON.parse(exportWaterbodyJson(state.waterbodyConfigs[activeWbId]!)) as WaterbodyConfig;
    baked = bakeBathymetry(config);
    eco = initWaterbodyEcosystem(config, catalogs.species, catalogs.speciesMap, rng);
    refresh();
  };

  bgInput.onchange = () => {
    const file = bgInput.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => { bgImage = img; refresh(); };
    img.src = URL.createObjectURL(file);
  };

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    const s = sampleBathymetry(baked, nx, ny);
    probe.textContent = `Эхолот: X=${Math.round(nx * 100)}% Y=${Math.round(ny * 100)}% · Гл. ${s.depthMeters.toFixed(2)} м · ${s.substrate} · ${s.tactileLog}`;
  });

  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const nx = Math.round(((e.clientX - r.left) / r.width) * 100) / 100;
    const ny = Math.round(((e.clientY - r.top) / r.height) * 100) / 100;
    config = applySandboxTool({
      tool,
      nx,
      ny,
      config,
      eco,
      catalogs,
      speciesId: spSel.value,
      weightKg: parseFloat(wIn.value) || 2.0,
      nickname: nickIn.value.trim(),
      rng,
    });
    baked = bakeBathymetry(config);
    refresh();
  });

  const timerId = window.setInterval(() => {
    if (!autoPlay) return;
    advanceEcosystemDays(eco, 5, catalogs.speciesMap);
    refresh();
  }, 420);

  const cleanup = (): void => { window.clearInterval(timerId); backdrop.remove(); };
  closeBtn.onclick = () => { cleanup(); onClose(); };
  backdrop.onclick = (e) => { if (e.target === backdrop) { cleanup(); onClose(); } };

  refresh();
  return cleanup;
}
