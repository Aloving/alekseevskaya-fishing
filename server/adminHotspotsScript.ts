/**
 * HTML section & interactive Canvas JS for the Admin Hotspots Table and
 * Interactive Location Depth / Niche-Keys / Population Impact Explorer.
 */

export function renderAdminHotspotsSectionHtml(): string {
  return `
    <section class="card" id="hotspotsSection" style="margin-top:16px;">
      <div class="toolbar">
        <div>
          <h2 style="margin:0;">🗺 Интерактивная карта локаций, глубин и рыбных мест (Админ)</h2>
          <div class="sub">Наводите или кликайте по воде для замера глубины, дна и ключей · справа живое влияние на популяцию локации</div>
        </div>
        <div class="controls">
          <button type="button" onclick="tickEco(1)">+1 день</button>
          <button type="button" onclick="tickEco(7)">+7 дней</button>
          <button type="button" onclick="tickEco(30)">+30 дней</button>
          <button type="button" class="primary" id="refreshHotspotsBtn">Обновить карту</button>
        </div>
      </div>

      <div id="locTabs" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;"></div>

      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:10px;font-size:12px;color:var(--muted);">
        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="layerDepth" checked /> 🗺 Глубины</label>
        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="layerKeys" checked /> 🎯 Рыбные ключи</label>
        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="layerZones" checked /> 🌿 Зоны видов</label>
        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="layerSnags" checked /> 🪵 3D-коряги</label>
        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="checkbox" id="layerTrophies" checked /> 🏆 Именные трофеи</label>
      </div>

      <div style="display:grid;grid-template-columns:minmax(0,1.65fr) minmax(290px,1fr);gap:14px;align-items:start;" id="locInspectorGrid">
        <div>
          <div style="position:relative;border:1px solid var(--border);border-radius:10px;overflow:hidden;background:#0a121b;">
            <canvas id="locDepthCanvas" width="760" height="450" style="width:100%;height:auto;display:block;cursor:crosshair;"></canvas>
          </div>
          <div id="locProbeBar" style="margin-top:8px;padding:10px 12px;background:var(--panel-2);border:1px solid var(--border);border-radius:9px;font-size:12.5px;line-height:1.45;">
            Наведите курсор или кликните по воде на карте локации, чтобы увидеть точную глубину, дно, зоны и рыбные ключи.
          </div>
        </div>

        <div id="locPopPanel" style="background:var(--panel-2);border:1px solid var(--border);border-radius:10px;padding:12px;font-size:12.5px;"></div>
      </div>

      <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);">
        <div class="toolbar">
          <div>
            <h3 style="margin:0;font-size:15px;">🔥 Таблица самых рыбных мест и нишевых ключей</h3>
            <div class="sub">Кликните по строке, чтобы открыть локацию и подсветить рыбную точку на карте выше</div>
          </div>
          <div class="controls">
            <select id="hsFilterWb"><option value="">Все водоёмы</option></select>
            <select id="hsFilterSp"><option value="">Все виды</option></select>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Водоём</th>
                <th>Рыбное место</th>
                <th>Целевой вид</th>
                <th>Глубина дна / Горизонт</th>
                <th>Ключевые наживки</th>
                <th>Аромат-синергия</th>
                <th>Время</th>
                <th>Бонусы</th>
                <th>Популяция (Δ%)</th>
              </tr>
            </thead>
            <tbody id="hotspotsTableBody"></tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}

export function renderAdminHotspotsScript(): string {
  return `
    const SUBSTRATE_RU = ['Песок', 'Ил', 'Ракушечник', 'Галька'];
    let hotspotsData = null;
    let selectedWbId = 'ostroluchka_1';
    let selectedHotspotId = null;
    let lockedProbe = null;
    let hoverProbe = null;
    const bgImageCache = {};

    function fmtWindow(w) {
      if (!w || w.length < 2) return 'Весь день';
      const p = (n) => (n < 10 ? '0' + n : '' + n) + ':00';
      return p(w[0]) + '–' + p(w[1]);
    }

    function depthColor(d, minD, maxD) {
      const t = Math.max(0, Math.min(1, (d - minD) / Math.max(0.4, maxD - minD)));
      const r = Math.round(52 - 36 * t);
      const g = Math.round(196 - 122 * t);
      const b = Math.round(168 + 68 * t);
      return 'rgba(' + r + ',' + g + ',' + b + ',0.44)';
    }

    function pointInPoly(px, py, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        const dy = yj - yi;
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (dy === 0 ? 1e-12 : dy) + xi) inside = !inside;
      }
      return inside;
    }

    function samplePolyY(pts, x, fallback) {
      if (!pts || !pts.length) return fallback;
      if (pts.length === 1 || x <= pts[0][0]) return pts[0][1];
      const last = pts[pts.length - 1];
      if (x >= last[0]) return last[1];
      for (let i = 0; i < pts.length - 1; i++) {
        if (x >= pts[i][0] && x <= pts[i + 1][0]) {
          const t = (x - pts[i][0]) / Math.max(1e-6, pts[i + 1][0] - pts[i][0]);
          return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
        }
      }
      return last[1];
    }

    function isPhotoPtInWater(loc, px, py) {
      const topY = loc.farBankLine && loc.farBankLine.length ? samplePolyY(loc.farBankLine, px, loc.waterHorizonRatio) : loc.waterHorizonRatio;
      const botY = loc.nearShoreLine && loc.nearShoreLine.length ? samplePolyY(loc.nearShoreLine, px, 1) : 1;
      if (py < topY || py > botY) return false;
      for (const poly of loc.blockedCastPolygons || []) {
        if (pointInPoly(px, py, poly)) return false;
      }
      return true;
    }

    function waterToCanvas(loc, nx, ny, W, H) {
      const topPx = H * (loc.waterHorizonRatio || 0.36);
      return { sx: nx * W, sy: topPx + ny * (H - topPx) };
    }

    function canvasToWater(loc, sx, sy, W, H) {
      const topPx = H * (loc.waterHorizonRatio || 0.36);
      const nx = Math.max(0, Math.min(1, sx / W));
      const ny = (sy - topPx) / Math.max(1, H - topPx);
      return { nx, ny, px: sx / W, py: sy / H };
    }

    function sampleLocationAt(loc, nx, ny) {
      const gx = Math.max(0, Math.min(loc.gridW - 1, Math.round(nx * (loc.gridW - 1))));
      const gy = Math.max(0, Math.min(loc.gridH - 1, Math.round(ny * (loc.gridH - 1))));
      const idx = gy * loc.gridW + gx;
      const depth = loc.depths[idx] || 0;
      const sub = SUBSTRATE_RU[loc.substrates[idx] || 0] || 'Песок';
      const dropOff = loc.dropOffs[idx] || 0;
      const zones = (loc.speciesZones || []).filter((z) => Math.hypot((nx - z.x) / Math.max(0.01, z.rx), (ny - z.y) / Math.max(0.01, z.ry)) < 1);
      const keys = (loc.nicheKeys || []).filter((k) => Math.hypot((nx - k.x) / Math.max(0.01, k.rx), (ny - k.y) / Math.max(0.01, k.ry)) < 1);
      const nearSnag = (loc.snags || []).find((s) => Math.hypot(nx - s.x, ny - s.y) <= s.shelterRadiusNorm) || null;
      return { nx, ny, depth, sub, dropOff, zones, keys, nearSnag };
    }

    function getSelectedLocation() {
      if (!hotspotsData || !hotspotsData.locations.length) return null;
      return hotspotsData.locations.find((l) => l.id === selectedWbId) || hotspotsData.locations[0];
    }

    function drawLocationMap() {
      const loc = getSelectedLocation();
      const canvas = $('locDepthCanvas');
      if (!loc || !canvas) return;
      const ctx = canvas.getContext('2d');
      const W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0c1824';
      ctx.fillRect(0, 0, W, H);

      const paintOverlay = () => {
        const topPx = H * (loc.waterHorizonRatio || 0.36);
        const waterH = H - topPx;

        // 1. Depth heatmap clipped to castable water
        if ($('layerDepth').checked) {
          const cw = W / loc.gridW;
          const ch = waterH / loc.gridH;
          for (let gy = 0; gy < loc.gridH; gy++) {
            const ny = (gy + 0.5) / loc.gridH;
            const py = (topPx + ny * waterH) / H;
            for (let gx = 0; gx < loc.gridW; gx++) {
              const nx = (gx + 0.5) / loc.gridW;
              if (!isPhotoPtInWater(loc, nx, py)) continue;
              const d = loc.depths[gy * loc.gridW + gx] || 0;
              ctx.fillStyle = depthColor(d, loc.minDepth, loc.maxDepth);
              ctx.fillRect(gx * cw, topPx + gy * ch, cw + 0.7, ch + 0.7);
            }
          }
          // Sampled depth numbers across water
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          for (let gy = 3; gy < loc.gridH; gy += 5) {
            const ny = gy / (loc.gridH - 1);
            const py = (topPx + ny * waterH) / H;
            for (let gx = 4; gx < loc.gridW; gx += 7) {
              const nx = gx / (loc.gridW - 1);
              if (!isPhotoPtInWater(loc, nx, py)) continue;
              const d = loc.depths[gy * loc.gridW + gx];
              const pt = waterToCanvas(loc, nx, ny, W, H);
              ctx.fillStyle = 'rgba(8,15,24,0.65)';
              ctx.fillText(d.toFixed(1) + 'м', pt.sx + 1, pt.sy + 1);
              ctx.fillStyle = '#e0f2fe';
              ctx.fillText(d.toFixed(1) + 'м', pt.sx, pt.sy);
            }
          }
        }

        // 2. Species zones
        if ($('layerZones').checked) {
          for (const z of loc.speciesZones || []) {
            const c = waterToCanvas(loc, z.x, z.y, W, H);
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(c.sx, c.sy, z.rx * W, z.ry * waterH, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(74, 222, 128, 0.12)';
            ctx.strokeStyle = 'rgba(134, 239, 172, 0.65)';
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 1.5;
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        // 3. 3D Snags
        if ($('layerSnags').checked) {
          for (const s of loc.snags || []) {
            const c = waterToCanvas(loc, s.x, s.y, W, H);
            ctx.save();
            ctx.beginPath();
            ctx.arc(c.sx, c.sy, Math.max(8, s.radiusNorm * W), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(248, 113, 113, 0.28)';
            ctx.strokeStyle = '#f87171';
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fecaca';
            ctx.font = 'bold 11px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('🪵 h=' + s.heightAboveBottomMeters + 'м', c.sx, c.sy - 11);
            ctx.restore();
          }
        }

        // 4. Named tracked trophies
        if ($('layerTrophies').checked && loc.pool) {
          for (const t of loc.pool.trackedFish || []) {
            const c = waterToCanvas(loc, t.homeX, t.homeY, W, H);
            ctx.save();
            ctx.beginPath();
            ctx.arc(c.sx, c.sy, 6.5, 0, Math.PI * 2);
            ctx.fillStyle = t.alive ? '#22c55e' : '#ef4444';
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();
            ctx.font = 'bold 10.5px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = t.alive ? '#bbf7d0' : '#fca5a5';
            ctx.fillText((t.alive ? '🏆 ' : '✕ ') + Number(t.weightKg).toFixed(2) + 'кг', c.sx, c.sy + 17);
            ctx.restore();
          }
        }

        // 5. Niche keys (fish hotspots!)
        if ($('layerKeys').checked) {
          for (const k of loc.nicheKeys || []) {
            const c = waterToCanvas(loc, k.x, k.y, W, H);
            const isSel = selectedHotspotId === k.id;
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(c.sx, c.sy, k.rx * W, k.ry * waterH, 0, 0, Math.PI * 2);
            ctx.fillStyle = isSel ? 'rgba(250, 204, 21, 0.28)' : 'rgba(250, 204, 21, 0.16)';
            ctx.strokeStyle = isSel ? '#fef08a' : '#facc15';
            ctx.lineWidth = isSel ? 3 : 2;
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(c.sx, c.sy, isSel ? 8 : 6, 0, Math.PI * 2);
            ctx.fillStyle = '#facc15';
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();

            const label = '🎯 ' + k.title + ' (' + k.waterDepthMeters.toFixed(1) + 'м)';
            ctx.font = 'bold 11.5px system-ui, sans-serif';
            const tw = ctx.measureText(label).width + 12;
            const lx = Math.max(tw / 2 + 4, Math.min(W - tw / 2 - 4, c.sx));
            const ly = Math.max(22, c.sy - 16);
            ctx.fillStyle = 'rgba(15, 23, 32, 0.88)';
            ctx.fillRect(lx - tw / 2, ly - 13, tw, 18);
            ctx.strokeStyle = isSel ? '#fef08a' : '#ca8a04';
            ctx.lineWidth = 1;
            ctx.strokeRect(lx - tw / 2, ly - 13, tw, 18);
            ctx.fillStyle = '#fef08a';
            ctx.textAlign = 'center';
            ctx.fillText(label, lx, ly);
            ctx.restore();
          }
        }

        // 6. Active crosshair probe
        const active = hoverProbe || lockedProbe;
        if (active && active.ny >= 0 && active.ny <= 1) {
          const p = waterToCanvas(loc, active.nx, active.ny, W, H);
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(p.sx - 12, p.sy); ctx.lineTo(p.sx + 12, p.sy);
          ctx.moveTo(p.sx, p.sy - 12); ctx.lineTo(p.sx, p.sy + 12);
          ctx.stroke();
          ctx.restore();
        }
      };

      if (loc.backgroundImage) {
        let img = bgImageCache[loc.backgroundImage];
        if (!img) {
          img = new Image();
          img.onload = () => drawLocationMap();
          img.src = loc.backgroundImage;
          bgImageCache[loc.backgroundImage] = img;
        }
        if (img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, 0, 0, W, H);
          ctx.fillStyle = 'rgba(9, 15, 22, 0.22)';
          ctx.fillRect(0, 0, W, H);
        }
      }
      paintOverlay();
    }

    function renderProbeBar(loc, probe) {
      const bar = $('locProbeBar');
      if (!loc || !probe) {
        bar.innerHTML = 'Наведите курсор или кликните по воде на карте локации, чтобы увидеть глубину, дно, зоны и рыбные ключи.';
        return;
      }
      const zoneTxt = probe.zones.length
        ? probe.zones.map((z) => '<span class="badge badge-on" style="margin-right:4px;">' + esc(z.label || z.id) + '</span>').join('')
        : '<span class="mono">Общая акватория</span>';
      const snagTxt = probe.nearSnag
        ? ' · <span style="color:#fca5a5;">🪵 Коряга рядом (верхушка на ' + Math.max(0.2, probe.depth - probe.nearSnag.heightAboveBottomMeters).toFixed(1) + ' м, трофей +' + Math.round(probe.nearSnag.trophyWeightBonus * 100) + '%)</span>'
        : '';
      const keyBlock = probe.keys.length
        ? probe.keys.map((k) =>
            '<div style="margin-top:6px;padding:7px 9px;border-radius:7px;background:rgba(250,204,21,0.12);border:1px solid rgba(250,204,21,0.45);">' +
              '<b style="color:#fef08a;">🎯 ' + esc(k.title) + ' (' + esc(k.speciesName) + ')</b> · ' +
              'Горизонт крючка: <b>' + k.hookDepthRange[0] + '–' + k.hookDepthRange[1] + ' м</b> · ' +
              'Наживки: <b>' + esc(k.preferredBaits.map((b) => b.name).join(', ')) + '</b>' +
              (k.synergyFlavors.length ? ' · Аромат: <b style="color:#86efac;">' + esc(k.synergyFlavors.map((f) => f.name).join(', ')) + '</b>' : '') +
              ' · Время: <b>' + fmtWindow(k.timeWindow) + '</b> · Клёв ×' + k.rateMultiplier.toFixed(2) + ', трофей +' + Math.round(k.trophyBiasBonus * 100) + '%' +
            '</div>'
          ).join('')
        : '';
      bar.innerHTML =
        '<div><b>Точка (' + probe.nx.toFixed(2) + ', ' + probe.ny.toFixed(2) + ')</b> · ' +
        'Глубина: <b style="color:#38bdf8;font-size:14px;">' + probe.depth.toFixed(2) + ' м</b> · ' +
        'Дно: <b>' + esc(probe.sub) + '</b> · ' +
        'Бровка: <b>' + probe.dropOff.toFixed(2) + '</b>' + snagTxt + '</div>' +
        '<div style="margin-top:4px;">Зоны: ' + zoneTxt + '</div>' + keyBlock;
    }

    function renderLocationPopPanel() {
      const loc = getSelectedLocation();
      const panel = $('locPopPanel');
      if (!loc || !panel) return;
      const p = loc.pool;
      if (!p) {
        panel.innerHTML = '<div class="sub">Данные экосистемы для ' + esc(loc.name) + ' загружаются...</div>';
        return;
      }
      const deltaColor = p.depletionPct < -0.5 ? '#f87171' : p.depletionPct > 0.5 ? '#4ade80' : '#93a7ba';
      const spRows = (p.species || []).map((sp) => {
        const dc = sp.deltaPct < -0.5 ? '#fca5a5' : sp.deltaPct > 0.5 ? '#86efac' : '#93a7ba';
        return '<tr><td>' + esc(sp.name) + (sp.role === 'predator' ? ' 🦷' : '') + '</td>' +
          '<td>' + sp.count + '</td><td>' + sp.biomassKg.toFixed(1) + ' кг</td>' +
          '<td style="color:' + dc + '">' + (sp.deltaPct > 0 ? '+' : '') + sp.deltaPct.toFixed(1) + '%</td></tr>';
      }).join('');
      const logRows = (loc.recentCatchLog || []).length
        ? loc.recentCatchLog.slice(0, 6).map((l) => {
            const diff = l.biomassAfterKg - l.biomassBeforeKg;
            return '<div style="font-size:11px;padding:3px 0;border-bottom:1px dashed rgba(255,255,255,0.08);">' +
              '<b>' + esc(l.playerName) + '</b> · ' + esc(SPECIES_LABELS[l.speciesId] || l.speciesId) + ' ' + Number(l.weightKg).toFixed(2) + 'кг (' + esc(l.outcome) + ') ' +
              '<span style="color:' + (diff < 0 ? '#fca5a5' : '#86efac') + '">' + (diff > 0 ? '+' : '') + diff.toFixed(2) + 'кг</span></div>';
          }).join('')
        : '<div class="sub" style="margin:4px 0;">По этой локации пока нет выловов игроков.</div>';

      panel.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">' +
          '<div><b style="font-size:15px;">' + esc(loc.name) + '</b><div class="sub">День ' + p.simDay.toFixed(1) + ' · ' + loc.areaHa + ' га · гл. ' + loc.minDepth.toFixed(1) + '–' + loc.maxDepth.toFixed(1) + ' м · течение ' + Math.round(loc.currentStrength * 100) + '%</div></div>' +
          '<button type="button" onclick="resetPool(\\'' + esc(loc.id) + '\\')" style="padding:4px 9px;font-size:11px;">Сбросить пул</button>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">' +
          '<span>Биомасса: <b>' + p.totalBiomassKg.toFixed(1) + ' / ' + p.capacityKg.toFixed(0) + ' кг</b> (' + p.fillPct.toFixed(1) + '%)</span>' +
          '<span style="color:' + deltaColor + '">Δ ' + (p.depletionPct > 0 ? '+' : '') + p.depletionPct.toFixed(2) + '%</span>' +
        '</div>' +
        '<div class="loc-bar-bg" style="margin-bottom:8px;"><div class="loc-bar-fg" style="width:' + Math.min(100, Math.max(0, p.fillPct)) + '%"></div></div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11px;color:var(--muted);margin-bottom:8px;">' +
          '<span>Вылов: <b style="color:var(--gold)">' + p.totalCaughtCount + ' шт (' + p.totalCaughtKg.toFixed(1) + ' кг)</b></span>' +
          '<span>Отпущено: <b style="color:var(--accent)">' + p.totalReleasedCount + '</b></span>' +
          '<span>Трофеи: <b>' + p.aliveTrackedCount + '/' + p.totalTrackedCount + '</b></span>' +
        '</div>' +
        '<div style="max-height:175px;overflow-y:auto;margin-bottom:10px;"><table><thead><tr><th>Вид</th><th>Шт</th><th>Вес</th><th>Δ%</th></tr></thead><tbody>' + spRows + '</tbody></table></div>' +
        '<div style="font-size:11.5px;font-weight:700;color:#cbd5e1;margin-bottom:4px;">Влияние игроков на популяцию локации:</div>' +
        logRows;
    }

    function renderHotspotsTable() {
      if (!hotspotsData) return;
      const wbFilter = $('hsFilterWb').value;
      const spFilter = $('hsFilterSp').value;
      const rows = (hotspotsData.hotspotsTable || []).filter((r) =>
        (!wbFilter || r.waterbodyId === wbFilter) && (!spFilter || r.speciesId === spFilter)
      );
      const tbody = $('hotspotsTableBody');
      tbody.innerHTML = rows.length
        ? rows.map((r) => {
            const dc = r.speciesDeltaPct < -0.5 ? '#fca5a5' : r.speciesDeltaPct > 0.5 ? '#86efac' : '#93a7ba';
            const isSel = selectedHotspotId === r.id;
            return '<tr data-hs-wb="' + esc(r.waterbodyId) + '" data-hs-id="' + esc(r.id) + '" style="cursor:pointer;' + (isSel ? 'background:rgba(250,204,21,0.12);' : '') + '">' +
              '<td><b>' + esc(r.waterbodyName) + '</b></td>' +
              '<td style="color:#fef08a;">🎯 ' + esc(r.title) + '</td>' +
              '<td><b>' + esc(r.speciesName) + '</b></td>' +
              '<td class="mono">дно ' + r.waterDepthMeters.toFixed(1) + 'м · крюч. <b>' + r.hookDepthRange[0] + '–' + r.hookDepthRange[1] + 'м</b></td>' +
              '<td>' + esc(r.preferredBaits.map((b) => b.name).join(', ')) + '</td>' +
              '<td style="color:#86efac;">' + esc(r.synergyFlavors.map((f) => f.name).join(', ') || '—') + '</td>' +
              '<td class="mono">' + fmtWindow(r.timeWindow) + '</td>' +
              '<td><span class="badge badge-on">×' + r.rateMultiplier.toFixed(2) + '</span> <span class="badge badge-src">+' + Math.round(r.trophyBiasBonus * 100) + '% троф.</span></td>' +
              '<td class="mono">' + r.speciesCount + ' шт · ' + r.speciesBiomassKg.toFixed(1) + 'кг (<span style="color:' + dc + '">' + (r.speciesDeltaPct > 0 ? '+' : '') + r.speciesDeltaPct.toFixed(1) + '%</span>)</td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:16px;">Нишевых ключей по выбранному фильтру нет.</td></tr>';
    }

    function renderLocTabs() {
      if (!hotspotsData) return;
      const box = $('locTabs');
      box.innerHTML = hotspotsData.locations.map((l) => {
        const active = l.id === selectedWbId;
        const dep = l.pool ? l.pool.depletionPct : 0;
        const dc = dep < -0.5 ? '#fca5a5' : dep > 0.5 ? '#86efac' : '#93a7ba';
        return '<button type="button" data-loc-tab="' + esc(l.id) + '" class="' + (active ? 'primary' : '') + '" style="padding:6px 11px;font-size:12px;">' +
          esc(l.name) + ' <span style="color:' + dc + ';font-size:11px;">(' + (dep > 0 ? '+' : '') + dep.toFixed(1) + '%)</span>' +
        '</button>';
      }).join('');
    }

    function populateHotspotFilters() {
      if (!hotspotsData) return;
      const wbSel = $('hsFilterWb');
      const spSel = $('hsFilterSp');
      const prevWb = wbSel.value, prevSp = spSel.value;
      wbSel.innerHTML = '<option value="">Все водоёмы (' + hotspotsData.locations.length + ')</option>' +
        hotspotsData.locations.map((l) => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>').join('');
      const spMap = new Map();
      for (const r of hotspotsData.hotspotsTable) spMap.set(r.speciesId, r.speciesName);
      spSel.innerHTML = '<option value="">Все виды (' + spMap.size + ')</option>' +
        Array.from(spMap.entries()).map(([id, name]) => '<option value="' + esc(id) + '">' + esc(name) + '</option>').join('');
      wbSel.value = prevWb;
      spSel.value = prevSp;
    }

    async function loadHotspots() {
      if (!hasAdminAuth()) return;
      try {
        const res = await fetch('/api/admin/hotspots', { headers: adminHeaders() });
        if (res.status === 401) { await handleUnauthorized(res); return; }
        if (!res.ok) return;
        hotspotsData = await res.json();
        if (!hotspotsData.locations.some((l) => l.id === selectedWbId) && hotspotsData.locations[0]) {
          selectedWbId = hotspotsData.locations[0].id;
        }
        renderLocTabs();
        populateHotspotFilters();
        renderHotspotsTable();
        renderLocationPopPanel();
        drawLocationMap();
      } catch (err) {
        console.error('hotspots load error', err);
      }
    }

    $('locTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-loc-tab]');
      if (!btn) return;
      selectedWbId = btn.getAttribute('data-loc-tab');
      selectedHotspotId = null;
      lockedProbe = null;
      hoverProbe = null;
      renderLocTabs();
      renderLocationPopPanel();
      renderHotspotsTable();
      drawLocationMap();
      renderProbeBar(getSelectedLocation(), null);
    });

    $('hotspotsTableBody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-hs-wb]');
      if (!tr) return;
      selectedWbId = tr.getAttribute('data-hs-wb');
      selectedHotspotId = tr.getAttribute('data-hs-id');
      const loc = getSelectedLocation();
      const key = loc ? (loc.nicheKeys || []).find((k) => k.id === selectedHotspotId) : null;
      lockedProbe = loc && key ? sampleLocationAt(loc, key.x, key.y) : null;
      hoverProbe = null;
      renderLocTabs();
      renderLocationPopPanel();
      renderHotspotsTable();
      drawLocationMap();
      renderProbeBar(loc, lockedProbe);
      $('hotspotsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    ['layerDepth', 'layerKeys', 'layerZones', 'layerSnags', 'layerTrophies'].forEach((id) => {
      $(id).addEventListener('change', drawLocationMap);
    });
    $('hsFilterWb').addEventListener('change', renderHotspotsTable);
    $('hsFilterSp').addEventListener('change', renderHotspotsTable);
    $('refreshHotspotsBtn').addEventListener('click', loadHotspots);

    const locCanvas = $('locDepthCanvas');
    function handleCanvasPointer(e, lock) {
      const loc = getSelectedLocation();
      if (!loc) return;
      const rect = locCanvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * locCanvas.width;
      const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * locCanvas.height;
      const pt = canvasToWater(loc, sx, sy, locCanvas.width, locCanvas.height);
      if (pt.ny < 0 || pt.ny > 1 || !isPhotoPtInWater(loc, pt.px, pt.py)) {
        if (!lock) { hoverProbe = null; drawLocationMap(); renderProbeBar(loc, lockedProbe); }
        return;
      }
      const sample = sampleLocationAt(loc, pt.nx, pt.ny);
      if (lock) {
        lockedProbe = sample;
        selectedHotspotId = sample.keys[0] ? sample.keys[0].id : null;
        renderHotspotsTable();
      } else {
        hoverProbe = sample;
      }
      drawLocationMap();
      renderProbeBar(loc, sample);
    }
    locCanvas.addEventListener('mousemove', (e) => handleCanvasPointer(e, false));
    locCanvas.addEventListener('mouseleave', () => { hoverProbe = null; drawLocationMap(); renderProbeBar(getSelectedLocation(), lockedProbe); });
    locCanvas.addEventListener('click', (e) => handleCanvasPointer(e, true));
  `;
}
