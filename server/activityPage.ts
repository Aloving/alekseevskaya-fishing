/**
 * Self-contained HTML/CSS/JS dashboard rendered at GET {ADMIN_PATH}/activity.
 * Shows live online players (presence hub), SSE connections, request activity charts,
 * the recent connections log and top visitor IPs. Data comes from /api/admin/activity (ADMIN_TOKEN).
 */

export interface ActivityPageOptions {
  readonly requiresToken: boolean;
  /** Path of the main admin dashboard, used for the back link. */
  readonly adminHref?: string;
}

function escapeAttr(value: string): string {
  return value.replace(/[&"<>]/g, (ch) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' }[ch] ?? ch));
}

export function renderActivityDashboardHtml(options: ActivityPageOptions): string {
  const adminLink = options.adminHref
    ? `<a href="${escapeAttr(options.adminHref)}" style="color:#7dd3fc;text-decoration:none;font-size:13px;margin-right:6px;">← Дашборд сессий</a>`
    : '';
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Алексеевская рыбалка — Активность подключений</title>
  <style>
    :root {
      --bg: #0f1720; --panel: #162230; --panel-2: #1c2c3d; --border: #2b3f55;
      --text: #e6eef7; --muted: #93a7ba; --accent: #4ade80; --gold: #facc15; --sky: #38bdf8; --violet: #a78bfa; --danger: #f87171;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); }
    .wrap { max-width: 1280px; margin: 0 auto; padding: 20px 18px 40px; }
    header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 18px; }
    h1 { margin: 0; font-size: 22px; display: flex; align-items: center; gap: 10px; }
    .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button, input, select {
      background: var(--panel-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 8px 12px; font-size: 13px;
    }
    button { cursor: pointer; font-weight: 600; }
    button:hover { border-color: var(--sky); }
    button.primary { background: #1f4d35; border-color: #2f7a52; color: #dcfce7; }
    .grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
    .kpi-lbl { font-size: 12px; color: var(--muted); margin-bottom: 6px; }
    .kpi-val { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 11px; color: var(--muted); margin-top: 4px; }
    .green { color: var(--accent); }
    .gold { color: var(--gold); }
    .sky { color: var(--sky); }
    .danger { color: var(--danger); }
    .grid-two { display: grid; grid-template-columns: 1.25fr 1fr; gap: 12px; margin-bottom: 16px; }
    @media (max-width: 960px) { .grid-two { grid-template-columns: 1fr; } }
    .card h2 { margin: 0 0 12px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .chart { min-height: 190px; }
    .chart svg { width: 100%; height: auto; display: block; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: var(--muted); margin-bottom: 6px; }
    .legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .legend-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; }
    .empty { color: var(--muted); font-size: 13px; padding: 16px 4px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 9px; border-bottom: 1px solid var(--border); white-space: nowrap; }
    th { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    tr:hover td { background: rgba(255, 255, 255, 0.03); }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 99px; font-size: 11px; font-weight: 700; }
    .badge-on { background: rgba(74, 222, 128, 0.16); color: #86efac; border: 1px solid rgba(74, 222, 128, 0.4); }
    .badge-src { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.35); }
    .badge-funnel { background: rgba(251, 146, 60, 0.16); color: #fdba74; border: 1px solid rgba(251, 146, 60, 0.4); }
    .badge-local { background: rgba(147, 167, 186, 0.14); color: #cbd5e1; border: 1px solid rgba(147, 167, 186, 0.35); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); }
    .ua { color: var(--muted); max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
    .err { background: rgba(248, 113, 113, 0.12); border: 1px solid rgba(248, 113, 113, 0.45); color: #fecaca; padding: 12px 14px; border-radius: 10px; margin-bottom: 14px; display: none; }
    .auth-box { display: none; gap: 8px; align-items: center; margin-bottom: 14px; }
    .auth-box.visible { display: flex; flex-wrap: wrap; }
    .summary-list { display: flex; flex-direction: column; gap: 8px; }
    .summary-row { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; border-bottom: 1px dashed var(--border); padding-bottom: 6px; }
    .summary-row:last-child { border-bottom: 0; }
    .summary-row span:first-child { color: var(--muted); }
    .hint { font-size: 11px; color: var(--muted); margin-top: 8px; line-height: 1.45; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>📡 Активность подключений</h1>
        <div class="sub" id="statusLine">Загрузка данных...</div>
      </div>
      <div class="controls">
        ${adminLink}
        <a href="/" style="color:#7dd3fc;text-decoration:none;font-size:13px;margin-right:6px;">← В игру</a>
        <select id="windowSelect" title="Окно графика">
          <option value="60">Последний час</option>
          <option value="360">6 часов</option>
          <option value="1440" selected>24 часа</option>
          <option value="10080">7 дней</option>
        </select>
        <label style="font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;">
          <input type="checkbox" id="autoRefresh" checked /> Авто (5с)
        </label>
        <button class="primary" id="refreshBtn">Обновить</button>
        <button type="button" id="logoutBtn" style="display:none;">Выйти</button>
      </div>
    </header>

    <div class="card auth-box" id="authBox" style="flex-direction:column;align-items:stretch;gap:10px;">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        <span style="font-size:13px;min-width:175px;">🔐 Вход по ADMIN_TOKEN:</span>
        <input type="password" id="tokenInput" placeholder="Введите ADMIN_TOKEN" style="min-width:240px;flex:1;max-width:360px;" autocomplete="off" />
        <button type="button" class="primary" id="tokenSaveBtn">Войти по токену</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-top:1px dashed var(--border);padding-top:10px;">
        <span style="font-size:13px;min-width:175px;">👤 Или админ-аккаунт:</span>
        <input type="text" id="adminUserInput" placeholder="Логин (ADMIN_USERNAME)" style="min-width:160px;" autocomplete="username" />
        <input type="password" id="adminPassInput" placeholder="Пароль" style="min-width:160px;" autocomplete="current-password" />
        <button type="button" id="accountLoginBtn">Войти по аккаунту</button>
      </div>
    </div>

    <div class="err" id="errBox"></div>

    <section class="grid-kpi" id="kpiGrid"></section>

    <section class="grid-two">
      <div class="card">
        <h2><span>Онлайн и SSE-подключения</span><span class="mono" id="onlineHint"></span></h2>
        <div class="chart" id="onlineChart"></div>
        <div class="hint">Онлайн — игроки из presence-хаба (heartbeat каждые 12 с, TTL 45 с). График — пик за минуту/час.</div>
      </div>
      <div class="card">
        <h2><span>HTTP-активность</span><span class="mono" id="httpHint"></span></h2>
        <div class="chart" id="httpChart"></div>
        <div class="hint">Только API игры и открытия страницы. Статика, healthcheck и запросы самого дашборда не учитываются.</div>
      </div>
    </section>

    <section class="grid-two">
      <div class="card">
        <h2><span>Онлайн-игроки</span><span class="mono" id="onlineCountLbl"></span></h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Игрок</th><th>Тип</th><th>Локация</th><th>Экран</th><th>Игровое время</th><th>Улов</th><th>Рекорд</th><th>Heartbeat</th></tr>
            </thead>
            <tbody id="onlinePlayersBody"></tbody>
          </table>
        </div>
      </div>
      <div class="card">
        <h2><span>Сводка и здоровье сервера</span><span class="mono" id="sysHealthHint">PostgreSQL</span></h2>
        <div class="summary-list" id="summaryBox"></div>
      </div>
    </section>

    <section class="card" style="margin-bottom: 16px;">
      <h2><span>🛡️ Ошибки 5xx и срабатывания защиты (429 / 401 / муты)</span><span class="mono" id="alertsHint"></span></h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Время</th><th>Тип</th><th>IP</th><th>Маршрут</th><th>Статус</th><th>Детали</th></tr>
          </thead>
          <tbody id="alertsBody"></tbody>
        </table>
      </div>
    </section>

    <section class="card" style="margin-bottom: 16px;">
      <h2><span>Последние подключения</span><span class="mono" id="eventsHint"></span></h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Время</th><th>IP</th><th>Источник</th><th>Запрос</th><th>Статус</th><th>Длительность</th><th>User-Agent</th></tr>
          </thead>
          <tbody id="eventsBody"></tbody>
        </table>
      </div>
      <div class="hint">Query-строка не логируется. Heartbeat-запросы учитываются в счётчиках, но не показываются в ленте. Funnel и Tailnet определяются по заголовкам Tailscale; IP берётся из X-Forwarded-For, который Tailscale перезаписывает адресом клиента.</div>
    </section>

    <section class="card">
      <h2><span>Топ IP за последние 60 минут</span><span class="mono">по числу запросов</span></h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>IP</th><th>Источник</th><th>Запросов</th><th>Последняя активность</th><th>User-Agent</th></tr>
          </thead>
          <tbody id="visitorsBody"></tbody>
        </table>
      </div>
    </section>
  </div>

  <script>
    const REQUIRES_TOKEN = ${options.requiresToken ? 'true' : 'false'};
    const NODE_LABELS = {
      home_cabin: 'Дом охотника',
      local_shop: 'Магазин «Клёвый»',
      shop_mikhalyich: 'Магазин «Клёвый»',
      spot_buzuluk_bridge: 'р. Бузулук (мост)',
      spot_tsaplino_lake: 'оз. Цаплино',
      spot_mokhovets_deep: 'оз. Моховец',
      spot_chiganak: 'Чиганак',
      spot_chiganak_oxbow: 'Старица Чиганак (Затон)',
      spot_ostroluchka_1: 'Остролучка 1',
      spot_ostroluchka_2: 'Остролучка 2 (Пристань)',
    };
    const TOKEN_KEY = 'af_admin_token';
    const BEARER_KEY = 'af_admin_bearer';
    const GAME_SESSION_KEY = 'alekseevskaya_fishing_session_v1';
    const $ = function (id) { return document.getElementById(id); };
    const esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

    function readGameAdminBearer() {
      try {
        const raw = localStorage.getItem(GAME_SESSION_KEY);
        if (!raw) return '';
        const parsed = JSON.parse(raw);
        if (parsed && parsed.isAdmin && typeof parsed.authToken === 'string' && parsed.authToken.trim()) {
          return parsed.authToken.trim();
        }
      } catch (e) {}
      return '';
    }

    let token = sessionStorage.getItem(TOKEN_KEY) || '';
    let bearerToken = sessionStorage.getItem(BEARER_KEY) || '';
    let bearerFromGame = false;
    if (!token && !bearerToken) {
      const gameBearer = readGameAdminBearer();
      if (gameBearer) {
        bearerToken = gameBearer;
        bearerFromGame = true;
      }
    }
    let authOk = !REQUIRES_TOKEN;

    function hasAdminAuth() {
      return !REQUIRES_TOKEN || Boolean(token || bearerToken);
    }

    function adminHeaders() {
      const h = {};
      if (token) h['x-admin-token'] = token;
      else if (bearerToken) h['Authorization'] = 'Bearer ' + bearerToken;
      return h;
    }

    function syncAuthUi() {
      $('authBox').classList.toggle('visible', REQUIRES_TOKEN && !authOk);
      $('logoutBtn').style.display = (REQUIRES_TOKEN && authOk) ? '' : 'none';
    }

    let windowMinutes = 1440;
    let loading = false;

    function showError(msg) {
      const box = $('errBox');
      if (!msg) { box.style.display = 'none'; return; }
      box.textContent = msg;
      box.style.display = 'block';
    }

    function fmtNum(n) { return Number(n || 0).toLocaleString('ru-RU'); }
    function fmtClock(iso) {
      const d = new Date(iso);
      if (!isFinite(d.getTime())) return '—';
      const now = new Date();
      const sameDay = d.toDateString() === now.toDateString();
      const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return sameDay ? time : time + ' ' + d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
    }
    function fmtAgo(iso) {
      const diff = Date.now() - new Date(iso).getTime();
      if (!isFinite(diff)) return '—';
      if (diff < 5000) return 'только что';
      if (diff < 60000) return Math.round(diff / 1000) + ' с назад';
      if (diff < 3600000) return Math.round(diff / 60000) + ' мин назад';
      if (diff < 86400000) return Math.round(diff / 3600000) + ' ч назад';
      return Math.round(diff / 86400000) + ' дн назад';
    }
    function fmtDurationMs(ms) {
      const v = Math.max(0, Number(ms) || 0);
      if (v < 1000) return Math.round(v) + ' мс';
      const s = Math.round(v / 1000);
      if (s < 60) return s + ' с';
      const m = Math.floor(s / 60);
      if (m < 60) return m + ' мин ' + (s % 60) + ' с';
      const h = Math.floor(m / 60);
      return h + ' ч ' + (m % 60) + ' мин';
    }
    function fmtBucket(iso) {
      const d = new Date(iso);
      if (!isFinite(d.getTime())) return '';
      if (windowMinutes > 1440) return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
      return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }
    function sourceBadge(source) {
      if (source === 'funnel') return '<span class="badge badge-funnel">🌐 Funnel</span>';
      if (source === 'tailnet') return '<span class="badge badge-on">📡 Tailnet</span>';
      if (source === 'proxy') return '<span class="badge badge-src">🌍 Интернет</span>';
      return '<span class="badge badge-local">🖥 локально</span>';
    }
    function niceMax(value) {
      if (value <= 1) return 1;
      const pow = Math.pow(10, Math.floor(Math.log10(value)));
      const n = value / pow;
      const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
      return nice * pow;
    }

    function drawChart(hostId, points, series) {
      const host = $(hostId);
      if (!points || !points.length) {
        host.innerHTML = '<div class="empty">За выбранный период данных пока нет.</div>';
        return;
      }
      const W = 700, H = 210, L = 42, R = 12, T = 14, B = 26;
      const innerW = W - L - R, innerH = H - T - B, n = points.length;
      let rawMax = 0;
      for (const p of points) for (const s of series) rawMax = Math.max(rawMax, Number(p[s.key]) || 0);
      const max = niceMax(rawMax);
      const xAt = function (i) { return n === 1 ? L + innerW / 2 : L + (i / (n - 1)) * innerW; };
      const yAt = function (v) { return T + innerH - (v / max) * innerH; };
      let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="график">';
      for (let g = 0; g <= 4; g++) {
        const gy = T + innerH - (g / 4) * innerH;
        const val = max * g / 4;
        const lbl = Number.isInteger(val) ? String(val) : val.toFixed(1);
        svg += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="rgba(147,167,186,0.16)" stroke-width="1"/>';
        svg += '<text x="' + (L - 6) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="#93a7ba">' + lbl + '</text>';
      }
      const tickCount = Math.min(5, n);
      const tickIdx = [];
      for (let t = 0; t < tickCount; t++) tickIdx.push(Math.round(t * (n - 1) / Math.max(1, tickCount - 1)));
      for (const idx of tickIdx) {
        const anchor = idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle';
        svg += '<text x="' + xAt(idx).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '" font-size="10" fill="#93a7ba">' + esc(fmtBucket(points[idx].bucket)) + '</text>';
      }
      for (const s of series) {
        const coords = [];
        for (let i = 0; i < n; i++) coords.push(xAt(i).toFixed(1) + ',' + yAt(Number(points[i][s.key]) || 0).toFixed(1));
        svg += '<polyline fill="none" stroke="' + s.color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="' + coords.join(' ') + '"/>';
        if (n <= 120) {
          for (let i = 0; i < n; i++) {
            svg += '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(Number(points[i][s.key]) || 0).toFixed(1) + '" r="2.2" fill="' + s.color + '"/>';
          }
        }
      }
      svg += '</svg>';
      const legend = series.map(function (s) {
        return '<span class="legend-item"><span class="legend-dot" style="background:' + s.color + '"></span>' + esc(s.label) + '</span>';
      }).join('');
      host.innerHTML = '<div class="legend">' + legend + '</div>' + svg;
    }

    function renderKpis(data) {
      const live = data.live;
      const players = live.onlinePlayers || [];
      const registered = players.filter(function (p) { return p.isRegistered; }).length;
      const sse = live.sse || { total: 0, byNode: {} };
      const sseNodes = Object.keys(sse.byNode || {}).map(function (k) {
        return (NODE_LABELS[k] || k) + ': ' + sse.byNode[k];
      }).join(', ');
      const summary = data.summary;
      const cards = [
        { lbl: 'Онлайн сейчас', val: players.length, sub: 'аккаунты: ' + registered + ' · гости: ' + (players.length - registered), cls: 'green' },
        { lbl: 'SSE-подключений', val: sse.total, sub: sseNodes || 'нет открытых потоков', cls: 'sky' },
        { lbl: 'API-запросов / мин', val: fmtNum(live.apiRequestsLastMinute), sub: 'за прошлую полную минуту', cls: 'gold' },
        { lbl: 'Уникальных IP / 15 мин', val: fmtNum(live.uniqueIps15m), sub: 'по HTTP-запросам к игре', cls: '' },
        { lbl: 'Активны за 15 мин (БД)', val: summary ? fmtNum(summary.activeLast15m) : '—', sub: summary ? 'за 24ч: ' + fmtNum(summary.activeLast24h) + ' · новых: ' + fmtNum(summary.newLast24h) : 'нет подключения к БД', cls: 'green' },
        { lbl: 'Ошибки 4xx–5xx / 15 мин', val: fmtNum(live.errorsLast15m), sub: 'включая 404 от сканеров', cls: live.errorsLast15m > 0 ? 'danger' : '' },
      ];
      $('kpiGrid').innerHTML = cards.map(function (c) {
        return '<div class="card"><div class="kpi-lbl">' + esc(c.lbl) + '</div><div class="kpi-val ' + c.cls + '">' + esc(c.val) + '</div><div class="kpi-sub">' + esc(c.sub) + '</div></div>';
      }).join('');
    }

    function renderOnlinePlayers(data) {
      const list = data.live.onlinePlayers || [];
      $('onlineCountLbl').textContent = list.length ? list.length + ' чел.' : '';
      $('onlinePlayersBody').innerHTML = list.length ? list.map(function (p) {
        const rec = Number(p.personalBestWeightKg) > 0 ? Number(p.personalBestWeightKg).toFixed(2) + ' кг' : '—';
        return '<tr>' +
          '<td><b>' + esc(p.playerName) + '</b></td>' +
          '<td>' + (p.isRegistered ? '<span class="badge badge-on">аккаунт</span>' : '<span class="badge badge-src">гость</span>') + '</td>' +
          '<td>' + esc(NODE_LABELS[p.currentNodeId] || p.currentNodeId) + '</td>' +
          '<td class="mono">' + esc(p.screen) + '</td>' +
          '<td>' + esc(p.simDay) + ' д · ' + esc(Number(p.simHour).toFixed(1)) + ' ч</td>' +
          '<td>' + esc(p.totalCaughtCount) + '</td>' +
          '<td>' + esc(rec) + '</td>' +
          '<td class="mono" title="' + esc(p.lastHeartbeatAt) + '">' + esc(fmtAgo(p.lastHeartbeatAt)) + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="8" class="empty">Сейчас никто не рыбачит: presence-хаб пуст.</td></tr>';
    }

    function renderSummary(data) {
      const summary = data.summary;
      const points = data.timeline || [];
      let api = 0, pages = 0, sseConnects = 0, errors = 0, peakOnline = 0, peakSse = 0;
      for (const p of points) {
        api += Number(p.apiRequests) || 0;
        pages += Number(p.pageViews) || 0;
        sseConnects += Number(p.sseConnects) || 0;
        errors += Number(p.errors) || 0;
        peakOnline = Math.max(peakOnline, Number(p.onlinePeak) || 0);
        peakSse = Math.max(peakSse, Number(p.ssePeak) || 0);
      }
      const sys = data.system || null;
      const db = sys && sys.db ? sys.db : null;
      const poolText = db && db.poolTotal !== null
        ? db.poolTotal + ' / ' + db.poolMax + ' (idle ' + db.poolIdle + ', wait ' + db.poolWaiting + ')'
        : '—';
      const memText = sys && sys.memory
        ? sys.memory.rssMb + ' МБ RSS · ' + sys.memory.heapUsedMb + '/' + sys.memory.heapTotalMb + ' МБ heap'
        : '—';
      const dbText = db
        ? (db.ok ? 'OK (' + (db.latencyMs !== null ? db.latencyMs + ' мс' : '—') + ')' : 'ОШИБКА')
        : '—';
      $('sysHealthHint').textContent = sys ? (sys.nodeVersion + ' · uptime ' + fmtDurationMs(sys.uptimeSec * 1000)) : 'PostgreSQL';

      const rows = [
        ['PostgreSQL SELECT 1', dbText],
        ['Пул соединений PG', poolText],
        ['Память процесса', memText],
        ['Алерты защиты / 5xx (15м)', fmtNum(data.live.alertsLast15m || 0)],
        ['Всего сессий в БД', summary ? fmtNum(summary.totalSessions) : '—'],
        ['Активны за 24ч (БД)', summary ? fmtNum(summary.activeLast24h) : '—'],
        ['Новых сессий за 24ч', summary ? fmtNum(summary.newLast24h) : '—'],
        ['Пик онлайна / SSE за окно', fmtNum(peakOnline) + ' / ' + fmtNum(peakSse)],
        ['API / Страницы / SSE', fmtNum(api) + ' / ' + fmtNum(pages) + ' / ' + fmtNum(sseConnects)],
        ['Ошибок 4xx–5xx за окно', fmtNum(errors)],
      ];
      $('summaryBox').innerHTML = rows.map(function (r) {
        return '<div class="summary-row"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>';
      }).join('');
    }

    function alertKindBadge(kind) {
      if (kind === 'server_error') return '<span class="badge" style="background:rgba(248,113,113,0.2);color:#fecaca;border:1px solid rgba(248,113,113,0.45);">🔥 5xx</span>';
      if (kind === 'auth_rate_limit') return '<span class="badge badge-funnel">🔒 Брутфорс / 429</span>';
      if (kind === 'admin_auth_fail') return '<span class="badge badge-funnel">🚨 Админ 401</span>';
      if (kind === 'chat_rate_limit') return '<span class="badge badge-src">💬 Флуд чата</span>';
      if (kind === 'catch_rate_limit') return '<span class="badge badge-src">🐟 Лимит улова</span>';
      if (kind === 'chat_muted') return '<span class="badge badge-local">🔇 Мут чата</span>';
      return '<span class="badge badge-local">' + esc(kind) + '</span>';
    }

    function renderAlerts(data) {
      const list = data.live.recentAlerts || [];
      $('alertsHint').textContent = list.length ? 'последние ' + list.length : 'чисто';
      $('alertsBody').innerHTML = list.length ? list.map(function (a) {
        return '<tr>' +
          '<td class="mono" title="' + esc(a.at) + '">' + esc(fmtClock(a.at)) + '</td>' +
          '<td>' + alertKindBadge(a.kind) + '</td>' +
          '<td class="mono">' + esc(a.ip) + '</td>' +
          '<td class="mono" style="color:var(--text)">' + esc(a.path) + '</td>' +
          '<td class="danger"><b>' + esc(a.status) + '</b></td>' +
          '<td style="white-space:normal;max-width:420px;">' + esc(a.detail) + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="6" class="empty">Ошибок 5xx и срабатываний защиты не зафиксировано.</td></tr>';
    }

    function renderEvents(data) {
      const list = data.live.recentEvents || [];
      $('eventsHint').textContent = list.length ? 'последние ' + list.length : '';
      $('eventsBody').innerHTML = list.length ? list.map(function (e) {
        const method = e.kind === 'sse' ? 'SSE' : (e.method || '');
        const statusCls = e.status >= 400 ? 'danger' : '';
        return '<tr>' +
          '<td class="mono" title="' + esc(e.at) + '">' + esc(fmtClock(e.at)) + '</td>' +
          '<td class="mono">' + esc(e.ip) + '</td>' +
          '<td>' + sourceBadge(e.source) + '</td>' +
          '<td><span class="badge badge-src">' + esc(method) + '</span> <span class="mono" style="color:var(--text)">' + esc(e.path) + '</span></td>' +
          '<td class="' + statusCls + '"><b>' + esc(e.status) + '</b></td>' +
          '<td class="mono">' + esc(fmtDurationMs(e.durationMs)) + '</td>' +
          '<td class="ua" title="' + esc(e.userAgent || '') + '">' + esc(e.userAgent || '—') + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="7" class="empty">Событий пока нет.</td></tr>';
    }

    function renderVisitors(data) {
      const list = data.live.topVisitors || [];
      $('visitorsBody').innerHTML = list.length ? list.map(function (v) {
        return '<tr>' +
          '<td class="mono" style="color:var(--text)">' + esc(v.ip) + '</td>' +
          '<td>' + sourceBadge(v.source) + '</td>' +
          '<td><b>' + esc(v.requests) + '</b></td>' +
          '<td class="mono" title="' + esc(v.lastSeenAt) + '">' + esc(fmtAgo(v.lastSeenAt)) + '</td>' +
          '<td class="ua" title="' + esc(v.userAgent || '') + '">' + esc(v.userAgent || '—') + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="5" class="empty">Пока нет данных о посетителях.</td></tr>';
    }

    function render(data) {
      windowMinutes = Number(data.windowMinutes) || windowMinutes;
      const stepLbl = data.stepMinutes >= 60 ? '1 час' : '1 минута';
      $('statusLine').textContent = 'Обновлено: ' + fmtClock(data.generatedAt) + ' · окно: ' + fmtNum(windowMinutes) + ' мин · шаг: ' + stepLbl + (data.summary ? ' · PostgreSQL подключён' : ' · БД недоступна');
      renderKpis(data);
      drawChart('onlineChart', data.timeline, [
        { key: 'onlinePeak', label: 'Онлайн (пик за интервал)', color: '#4ade80' },
        { key: 'ssePeak', label: 'SSE-соединения (пик)', color: '#38bdf8' },
      ]);
      drawChart('httpChart', data.timeline, [
        { key: 'apiRequests', label: 'API-запросы', color: '#facc15' },
        { key: 'pageViews', label: 'Открытия страницы', color: '#a78bfa' },
      ]);
      $('onlineHint').textContent = 'живые данные';
      $('httpHint').textContent = stepLbl;
      renderOnlinePlayers(data);
      renderSummary(data);
      renderAlerts(data);
      renderEvents(data);
      renderVisitors(data);
    }

    async function loadActivity() {
      if (!hasAdminAuth()) {
        syncAuthUi();
        $('statusLine').textContent = '🔐 Требуется вход администратора (ADMIN_TOKEN или админ-аккаунт)';
        return;
      }
      if (loading) return;
      loading = true;
      try {
        const res = await fetch('/api/admin/activity?minutes=' + encodeURIComponent(windowMinutes), { headers: adminHeaders() });
        if (res.status === 401) {
          authOk = false;
          if (bearerFromGame) {
            bearerToken = '';
            bearerFromGame = false;
          }
          syncAuthUi();
          const body = await res.json().catch(function () { return {}; });
          if (body && body.error === 'ADMIN_LOCKED') {
            showError('Слишком много неверных попыток — доступ с этого IP временно заблокирован на ' + (body.retryAfterSec || 60) + ' с.');
          } else {
            showError('Нет доступа: введите корректный ADMIN_TOKEN или войдите под админ-аккаунтом.');
          }
          $('statusLine').textContent = '🔐 Требуется вход администратора';
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        authOk = true;
        syncAuthUi();
        showError('');
        render(data);
      } catch (err) {
        showError('Не удалось загрузить активность: ' + (err && err.message ? err.message : err));
      } finally {
        loading = false;
      }
    }

    $('refreshBtn').onclick = function () { loadActivity(); };
    $('windowSelect').onchange = function () {
      windowMinutes = Number(this.value) || 1440;
      if (authOk) loadActivity();
    };
    $('tokenSaveBtn').onclick = function () {
      const val = $('tokenInput').value.trim();
      if (!val) { showError('Введите ADMIN_TOKEN.'); return; }
      token = val;
      bearerToken = '';
      bearerFromGame = false;
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.removeItem(BEARER_KEY);
      loadActivity();
    };
    $('tokenInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') $('tokenSaveBtn').click();
    });
    async function loginByAccount() {
      const username = $('adminUserInput').value.trim();
      const password = $('adminPassInput').value;
      if (!username || !password) {
        showError('Введите логин и пароль админ-аккаунта.');
        return;
      }
      showError('');
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: username, password: password }),
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) {
          showError('Ошибка входа: ' + (data.error || ('HTTP ' + res.status)));
          return;
        }
        if (!data.account || !data.account.isAdmin || !data.authToken) {
          showError('У этого аккаунта нет прав администратора.');
          return;
        }
        token = '';
        bearerToken = data.authToken;
        bearerFromGame = false;
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.setItem(BEARER_KEY, bearerToken);
        $('adminPassInput').value = '';
        loadActivity();
      } catch (err) {
        showError('Ошибка сети при входе: ' + (err && err.message ? err.message : err));
      }
    }
    $('accountLoginBtn').onclick = loginByAccount;
    $('adminPassInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') loginByAccount();
    });
    $('logoutBtn').onclick = function () {
      token = '';
      bearerToken = '';
      bearerFromGame = false;
      authOk = !REQUIRES_TOKEN;
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(BEARER_KEY);
      $('tokenInput').value = '';
      showError('');
      syncAuthUi();
      $('statusLine').textContent = '🔐 Вы вышли из админ-панели';
    };
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && $('autoRefresh').checked && (!REQUIRES_TOKEN || authOk)) loadActivity();
    });
    setInterval(function () {
      if ($('autoRefresh').checked && !document.hidden && (!REQUIRES_TOKEN || authOk)) loadActivity();
    }, 5000);

    windowMinutes = Number($('windowSelect').value) || 1440;
    syncAuthUi();
    if (hasAdminAuth()) {
      loadActivity();
    } else {
      $('statusLine').textContent = '🔐 Требуется вход администратора (ADMIN_TOKEN или админ-аккаунт)';
    }
  </script>
</body>
</html>`;
}
