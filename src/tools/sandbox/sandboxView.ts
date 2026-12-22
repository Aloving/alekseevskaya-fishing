/**
 * Built-in Bathymetry Editor & Ecosystem Sandbox wired to real src/core/ modules.
 * Edit pits/sandbars/reeds/3D snags over any Alekseevskaya waterbody (or custom photo),
 * spawn nicknamed fish, accelerate time (+1d/+30d/+1y/auto), and export/import JSON.
 */
import {
  bakeBathymetry,
  exportWaterbodyJson,
  importWaterbodyJson,
  sampleBathymetry,
} from '../../core/bathymetry';
import {
  advanceEcosystemDays,
  computeEcosystemTotals,
  createTrackedFish,
  initWaterbodyEcosystem,
} from '../../core/ecosystem';
import { createRng } from '../../core/rng';
import type {
  GameCatalogs,
  GameState,
  WaterbodyConfig,
  WaterbodyEcosystem,
} from '../../core/types';

type EditorTool = 'pit' | 'sandbar' | 'reed' | 'snag' | 'spawn' | 'inspect';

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

  // Work on a deep clone so experimenting doesn't corrupt player save unless applied
  let config: WaterbodyConfig = JSON.parse(
    exportWaterbodyJson(state.waterbodyConfigs[activeWbId]!),
  ) as WaterbodyConfig;
  let baked = bakeBathymetry(config);
  const rng = createRng(9001);
  let eco: WaterbodyEcosystem = initWaterbodyEcosystem(
    config,
    catalogs.species,
    catalogs.speciesMap,
    rng,
  );
  let tool: EditorTool = 'pit';
  let bgImage: HTMLImageElement | null = null;
  let autoPlay = false;
  let timerId = 0;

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

  // Center canvas + controls
  const playBar = document.createElement('div');
  playBar.className = 'af-row';
  const btnPlay = document.createElement('button');
  btnPlay.className = 'af-btn primary';
  btnPlay.textContent = '▶ Авто';
  const btnD1 = document.createElement('button');
  btnD1.className = 'af-btn';
  btnD1.textContent = '+1 день';
  const btnD30 = document.createElement('button');
  btnD30.className = 'af-btn';
  btnD30.textContent = '+30 дней';
  const btnY1 = document.createElement('button');
  btnY1.className = 'af-btn';
  btnY1.textContent = '+1 год';
  const dayLbl = document.createElement('span');
  dayLbl.className = 'af-pill';
  playBar.append(dayLbl, btnPlay, btnD1, btnD30, btnY1);

  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 440;
  canvas.style.width = '100%';
  canvas.style.flex = '1';
  canvas.style.background = '#082f49';
  canvas.style.borderRadius = '8px';
  canvas.style.cursor = 'crosshair';

  const probe = document.createElement('div');
  probe.className = 'af-pill';
  probe.textContent = 'Наведите курсор на водоём для эхолота или кликните для добавления объекта.';
  center.append(playBar, canvas, probe);

  // Left controls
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
  const toolDefs: { id: EditorTool; label: string }[] = [
    { id: 'pit', label: 'Яма' },
    { id: 'sandbar', label: 'Коса' },
    { id: 'reed', label: 'Камыш' },
    { id: 'snag', label: 'Коряга' },
    { id: 'spawn', label: 'Рыба' },
    { id: 'inspect', label: 'Эхолот' },
  ];
  const toolBtns: HTMLButtonElement[] = [];
  for (const td of toolDefs) {
    const b = document.createElement('button');
    b.className = td.id === tool ? 'af-btn active' : 'af-btn';
    b.textContent = td.label;
    b.onclick = () => {
      tool = td.id;
      toolBtns.forEach((tb, i) => {
        tb.className = toolDefs[i]?.id === tool ? 'af-btn active' : 'af-btn';
      });
    };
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
  const btnExport = document.createElement('button');
  btnExport.className = 'af-btn';
  btnExport.textContent = 'Экспорт JSON';
  const btnImport = document.createElement('button');
  btnImport.className = 'af-btn';
  btnImport.textContent = 'Импорт JSON';
  const btnApply = document.createElement('button');
  btnApply.className = 'af-btn primary';
  btnApply.textContent = 'Применить в игру';
  ioRow.append(btnExport, btnImport, btnApply);

  left.innerHTML = '<h4>1. Локация и инструменты</h4>';
  left.append(wbSel, toolRow);
  const bgLbl = document.createElement('div');
  bgLbl.style.fontSize = '11px';
  bgLbl.style.color = '#93a7ba';
  bgLbl.textContent = 'Фото локации (подложка):';
  left.append(bgLbl, bgInput);
  const spLbl = document.createElement('h4');
  spLbl.textContent = '2. Спавн особи';
  spLbl.style.marginTop = '8px';
  left.append(spLbl, spSel, wIn, nickIn, ioRow);

  function drawMap(): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (bgImage) {
      ctx.drawImage(bgImage, 0, 0, w, h);
      ctx.fillStyle = 'rgba(12, 74, 110, 0.35)';
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#082f49');
      grad.addColorStop(0.65, '#0369a1');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    for (const f of config.features) {
      ctx.beginPath();
      ctx.ellipse(f.x * w, f.y * h, f.rx * w, f.ry * h, 0, 0, Math.PI * 2);
      ctx.fillStyle =
        f.type === 'pit' || f.type === 'channel'
          ? 'rgba(15,23,42,0.58)'
          : f.type === 'sandbar'
            ? 'rgba(253,224,71,0.3)'
            : 'rgba(34,197,94,0.35)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        f.type === 'pit' ? 'Яма' : f.type === 'channel' ? 'Русло' : f.type === 'sandbar' ? 'Коса' : 'Камыш',
        f.x * w,
        f.y * h,
      );
    }

    for (const sn of config.snags) {
      ctx.beginPath();
      ctx.arc(sn.x * w, sn.y * h, sn.radiusNorm * w, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(180,83,9,0.55)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Коряга (${sn.heightAboveBottomMeters.toFixed(1)} м)`, sn.x * w, sn.y * h - sn.radiusNorm * w - 4);
    }

    for (const tf of eco.trackedFish) {
      if (!tf.alive) continue;
      const sp = catalogs.speciesMap[tf.speciesId];
      ctx.beginPath();
      ctx.arc(tf.homeX * w, tf.homeY * h, 6, 0, Math.PI * 2);
      ctx.fillStyle = sp?.role === 'predator' ? '#ef4444' : sp?.role === 'opportunist' ? '#f59e0b' : '#4ade80';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${tf.nickname} (${tf.weightKg.toFixed(2)} кг)`, tf.homeX * w + 8, tf.homeY * h + 3);
    }
  }

  function renderStats(): void {
    const totals = computeEcosystemTotals(eco, catalogs.speciesMap);
    dayLbl.textContent = `День ${Math.floor(eco.simDay)} (Год ${Math.floor(eco.simDay / 365) + 1})`;
    const trackedHtml = eco.trackedFish
      .filter((f) => f.alive)
      .slice(0, 12)
      .map((f) => {
        const sp = catalogs.speciesMap[f.speciesId];
        return `<div style="display:flex;justify-content:space-between;font-size:11px;padding:2px 0;border-bottom:1px solid rgba(46,66,86,0.35)"><span>${f.nickname} <small style="color:#93a7ba">(${sp?.name ?? f.speciesId})</small></span><b>${f.weightKg.toFixed(2)} кг · ${f.ageYears.toFixed(1)}л</b></div>`;
      })
      .join('');

    const cohortSums = new Map<string, { count: number; kg: number }>();
    for (const c of eco.cohorts) {
      const prev = cohortSums.get(c.speciesId) ?? { count: 0, kg: 0 };
      prev.count += c.count;
      prev.kg += c.count * c.avgWeightKg;
      cohortSums.set(c.speciesId, prev);
    }
    const cohortHtml = Array.from(cohortSums.entries())
      .map(([id, s]) => `<div style="display:flex;justify-content:space-between;font-size:11px"><span>${catalogs.speciesMap[id]?.name ?? id}</span><span>${s.count} шт (~${Math.round(s.kg)} кг)</span></div>`)
      .join('');

    right.innerHTML = `
      <h4>Состояние экосистемы</h4>
      <div class="af-pill">Биомасса: <b>${Math.round(totals.totalKg)} / ${Math.round(totals.capacityKg)} кг</b></div>
      <div class="af-pill">Сытость (c_food): <b>${totals.foodAvail.toFixed(2)}</b></div>
      <div class="af-pill">Доля хищников: <b>${Math.round(totals.predatorShare * 100)}%</b></div>
      <h4 style="margin-top:6px;">Трофеи (tracked_fish: ${totals.aliveTrackedCount})</h4>
      <div style="max-height:160px;overflow-y:auto;">${trackedHtml || '<small>Нет особей</small>'}</div>
      <h4 style="margin-top:6px;">Когорты по видам</h4>
      <div style="max-height:160px;overflow-y:auto;">${cohortHtml || '<small>Пусто</small>'}</div>
    `;
    drawMap();
  }

  wbSel.onchange = () => {
    activeWbId = wbSel.value;
    config = JSON.parse(exportWaterbodyJson(state.waterbodyConfigs[activeWbId]!)) as WaterbodyConfig;
    baked = bakeBathymetry(config);
    eco = initWaterbodyEcosystem(config, catalogs.species, catalogs.speciesMap, rng);
    renderStats();
  };

  bgInput.onchange = () => {
    const file = bgInput.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      bgImage = img;
      drawMap();
    };
    img.src = URL.createObjectURL(file);
  };

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const s = sampleBathymetry(baked, nx, ny);
    probe.textContent = `Эхолот: X=${Math.round(nx * 100)}% Y=${Math.round(ny * 100)}% · Гл. ${s.depthMeters.toFixed(2)} м · ${s.substrate} · ${s.tactileLog}`;
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = Math.round(((e.clientX - rect.left) / rect.width) * 100) / 100;
    const ny = Math.round(((e.clientY - rect.top) / rect.height) * 100) / 100;
    if (tool === 'pit') {
      config = {
        ...config,
        features: [
          ...config.features,
          { id: `pit_${Date.now()}`, type: 'pit', x: nx, y: ny, rx: 0.12, ry: 0.1, depthOffset: 2.2, edgeSharpness: 2.4, substrate: 'shell', coverBonus: 0.15 },
        ],
      };
    } else if (tool === 'sandbar') {
      config = {
        ...config,
        features: [
          ...config.features,
          { id: `sb_${Date.now()}`, type: 'sandbar', x: nx, y: ny, rx: 0.14, ry: 0.1, depthOffset: -0.5, substrate: 'sand', coverBonus: 0 },
        ],
      };
    } else if (tool === 'reed') {
      config = {
        ...config,
        features: [
          ...config.features,
          { id: `rd_${Date.now()}`, type: 'reed_belt', x: nx, y: ny, rx: 0.12, ry: 0.12, depthOffset: -0.5, substrate: 'silt', coverBonus: 0.85 },
        ],
      };
    } else if (tool === 'snag') {
      config = {
        ...config,
        snags: [
          ...config.snags,
          { id: `sn_${Date.now()}`, x: nx, y: ny, radiusNorm: 0.055, heightAboveBottomMeters: 0.9, density: 0.78, shelterRadiusNorm: 0.095, trophyWeightBonus: 0.22 },
        ],
      };
    } else if (tool === 'spawn') {
      const sp = catalogs.speciesMap[spSel.value];
      if (sp) {
        eco.trackedFish.push(
          createTrackedFish({
            id: `tf_sb_${eco.nextEntitySeq++}`,
            waterbodyId: config.id,
            species: sp,
            weightKg: parseFloat(wIn.value) || 2.0,
            x: nx,
            y: ny,
            nickname: nickIn.value.trim() || `${sp.name} (ручной)`,
            rng,
          }),
        );
      }
    }
    baked = bakeBathymetry(config);
    renderStats();
  });

  btnD1.onclick = () => {
    advanceEcosystemDays(eco, 1, catalogs.speciesMap);
    renderStats();
  };
  btnD30.onclick = () => {
    advanceEcosystemDays(eco, 30, catalogs.speciesMap);
    renderStats();
  };
  btnY1.onclick = () => {
    advanceEcosystemDays(eco, 365, catalogs.speciesMap);
    renderStats();
  };
  btnPlay.onclick = () => {
    autoPlay = !autoPlay;
    btnPlay.textContent = autoPlay ? '⏸ Пауза' : '▶ Авто';
  };
  timerId = window.setInterval(() => {
    if (!autoPlay) return;
    advanceEcosystemDays(eco, 5, catalogs.speciesMap);
    renderStats();
  }, 420);

  btnExport.onclick = () => {
    const blob = new Blob([exportWaterbodyJson(config)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${config.id}.json`;
    a.click();
  };

  btnImport.onclick = () => {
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
          renderStats();
        } catch {
          probe.textContent = 'Ошибка чтения JSON файла водоёма.';
        }
      });
    };
    inp.click();
  };

  btnApply.onclick = () => {
    state.waterbodyConfigs[config.id] = config;
    onApplyWaterbody?.(config);
    probe.textContent = `Изменения рельефа «${config.name}» применены в текущую игру!`;
  };

  closeBtn.onclick = () => {
    cleanup();
    onClose();
  };
  backdrop.onclick = (e) => {
    if (e.target === backdrop) {
      cleanup();
      onClose();
    }
  };

  renderStats();

  function cleanup(): void {
    window.clearInterval(timerId);
    backdrop.remove();
  }

  return cleanup;
}
