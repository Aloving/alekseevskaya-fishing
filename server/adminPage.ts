/**
 * Self-contained HTML/CSS/JS analytics dashboard rendered at GET /admin.
 * Shows active users, returning sessions, 14-day visit chart, location breakdown, and player progress table.
 */

import { renderAdminHotspotsScript, renderAdminHotspotsSectionHtml } from './adminHotspotsScript';

export interface AdminDashboardOptions {
  /** Optional path to the connection activity dashboard, rendered as a nav link. */
  readonly activityHref?: string;
}

export function renderAdminDashboardHtml(requiresToken: boolean, options: AdminDashboardOptions = {}): string {
  const activityHref = (options.activityHref ?? '').replace(/[&"<>]/g, (ch) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' }[ch] ?? ch));
  const activityLink = activityHref
    ? `<a href="${activityHref}" style="color:#7dd3fc;text-decoration:none;font-size:13px;margin-right:6px;">📡 Активность</a>`
    : '';
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Алексеевская рыбалка — Дашборд сессий</title>
  <style>
    :root {
      --bg: #0f1720; --panel: #162230; --panel-2: #1c2c3d; --border: #2b3f55;
      --text: #e6eef7; --muted: #93a7ba; --accent: #4ade80; --gold: #facc15; --sky: #38bdf8; --danger: #f87171;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); }
    .wrap { max-width: 1280px; margin: 0 auto; padding: 20px 18px 40px; }
    header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 18px; }
    h1 { margin: 0; font-size: 22px; display: flex; align-items: center; gap: 10px; }
    .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button, input, select, textarea {
      background: var(--panel-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 8px 12px; font-size: 13px; font-family: inherit;
    }
    textarea { width: 100%; resize: vertical; min-height: 84px; line-height: 1.45; }
    .upd-form { display: grid; gap: 10px; margin-bottom: 14px; }
    .upd-form-row { display: grid; grid-template-columns: 2fr 120px 160px auto; gap: 8px; align-items: center; }
    @media (max-width: 820px) { .upd-form-row { grid-template-columns: 1fr; } }
    .upd-list { display: flex; flex-direction: column; gap: 8px; }
    .upd-item { background: var(--panel-2); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
    .upd-item.pinned { border-color: rgba(250, 204, 21, 0.55); }
    .upd-item-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
    .upd-item-body { font-size: 13px; color: #dbe7f3; white-space: pre-wrap; line-height: 1.45; }
    button.danger { background: rgba(127, 29, 29, 0.5); border-color: rgba(248, 113, 113, 0.5); color: #fecaca; }
    button { cursor: pointer; font-weight: 600; }
    button:hover { border-color: var(--sky); }
    button.primary { background: #1f4d35; border-color: #2f7a52; color: #dcfce7; }
    .grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
    .kpi-lbl { font-size: 12px; color: var(--muted); margin-bottom: 6px; }
    .kpi-val { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 11px; color: var(--muted); margin-top: 4px; }
    .green { color: var(--accent); }
    .gold { color: var(--gold); }
    .sky { color: var(--sky); }
    .grid-two { display: grid; grid-template-columns: 2fr 1fr; gap: 12px; margin-bottom: 16px; }
    @media (max-width: 860px) { .grid-two { grid-template-columns: 1fr; } #locInspectorGrid { grid-template-columns: 1fr !important; } }
    .card h2 { margin: 0 0 12px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
    .chart { display: grid; grid-template-columns: repeat(14, 1fr); gap: 6px; align-items: end; height: 148px; padding-top: 8px; overflow: hidden; }
    .bar-col { display: flex; flex-direction: column; align-items: center; gap: 4px; height: 100%; justify-content: flex-end; min-height: 0; }
    .bar-stack { width: 100%; max-width: 28px; display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; flex: 1; min-height: 0; overflow: hidden; }
    .bar-visits { background: rgba(56, 189, 248, 0.35); border: 1px solid rgba(56, 189, 248, 0.7); border-radius: 4px 4px 0 0; min-height: 2px; max-height: 55px; }
    .bar-new { background: rgba(74, 222, 128, 0.85); border-radius: 3px; min-height: 2px; max-height: 55px; }
    .bar-lbl { font-size: 10px; color: var(--muted); }
    .loc-list { display: flex; flex-direction: column; gap: 8px; }
    .loc-row { display: flex; align-items: center; justify-content: space-between; font-size: 13px; gap: 8px; }
    .loc-bar-bg { flex: 1; height: 8px; background: var(--panel-2); border-radius: 99px; overflow: hidden; }
    .loc-bar-fg { height: 100%; background: linear-gradient(90deg, #38bdf8, #4ade80); border-radius: 99px; }
    .toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
    th { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    tr:hover td { background: rgba(255, 255, 255, 0.03); }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 99px; font-size: 11px; font-weight: 700; }
    .badge-on { background: rgba(74, 222, 128, 0.16); color: #86efac; border: 1px solid rgba(74, 222, 128, 0.4); }
    .badge-src { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.35); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); }
    .err { background: rgba(248, 113, 113, 0.12); border: 1px solid rgba(248, 113, 113, 0.45); color: #fecaca; padding: 12px 14px; border-radius: 10px; margin-bottom: 14px; display: none; }
    .auth-box { display: none; gap: 8px; align-items: center; margin-bottom: 14px; }
    .auth-box.visible { display: flex; flex-wrap: wrap; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>🎣 Алексеевская рыбалка — Сессии и прогресс</h1>
        <div class="sub" id="statusLine">Загрузка данных из PostgreSQL...</div>
      </div>
      <div class="controls">
        <a href="#hotspotsSection" style="color:#86efac;text-decoration:none;font-size:13px;margin-right:6px;">🎯 Рыбные места и карта</a>
        <a href="#updatesSection" style="color:#fde68a;text-decoration:none;font-size:13px;margin-right:6px;">📢 Обновления</a>
        ${activityLink}
        <a href="/" style="color:#7dd3fc;text-decoration:none;font-size:13px;margin-right:6px;">← В игру</a>
        <label style="font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;">
          <input type="checkbox" id="autoRefresh" checked /> Авто (15с)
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
        <h2>
          <span>Посещаемость за 14 дней</span>
          <span style="font-size:11px;color:var(--muted);font-weight:400;">
            <span style="color:#38bdf8;">■</span> визиты &nbsp; <span style="color:#4ade80;">■</span> новые сессии
          </span>
        </h2>
        <div class="chart" id="activityChart"></div>
      </div>
      <div class="card">
        <h2>Популярные локации</h2>
        <div class="loc-list" id="locList"></div>
      </div>
    </section>

    <section class="card">
      <div class="toolbar">
        <h2 style="margin:0;">Игровые сессии</h2>
        <div class="controls">
          <input type="search" id="searchInput" placeholder="Поиск по имени, ID, локации..." style="min-width:220px;" />
          <select id="sortSelect">
            <option value="last_seen">По последней активности</option>
            <option value="created">По дате первого входа</option>
            <option value="caught">По количеству рыб</option>
            <option value="record">По рекорду (кг)</option>
            <option value="money">По балансу (₽)</option>
            <option value="visits">По числу визитов</option>
            <option value="play_seconds">По времени в игре</option>
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Рыбак</th>
              <th>Session ID</th>
              <th>Визиты</th>
              <th>В игре</th>
              <th>День</th>
              <th>Баланс</th>
              <th>Поймано</th>
              <th>Рекорд</th>
              <th>Локация</th>
              <th>Первый вход</th>
              <th>Последняя активность</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody id="sessionsBody"></tbody>
        </table>
      </div>
    </section>

    <section class="card" id="moderationSection" style="margin-top:16px;">
      <div class="toolbar">
        <div>
          <h2 style="margin:0;">💬 Модерация чата и муты</h2>
          <div class="sub">Удаление сообщений локационного чата и временная блокировка отправки (сохраняется в PostgreSQL)</div>
        </div>
        <button class="primary" type="button" id="refreshChatBtn">Обновить чат</button>
      </div>
      <div id="mutesList" style="margin-bottom:12px;"></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Время</th><th>Локация</th><th>Игрок</th><th>Session ID</th><th>Сообщение</th><th>Действия</th></tr>
          </thead>
          <tbody id="chatModBody"></tbody>
        </table>
      </div>
    </section>

    <section class="card" id="updatesSection" style="margin-top:16px;">
      <div class="toolbar">
        <div>
          <h2 style="margin:0;">📢 Доска обновлений для игроков</h2>
          <div class="sub">Публикации сразу появляются в Главном меню и в Доме охотника у всех игроков</div>
        </div>
        <button class="primary" type="button" id="refreshUpdatesBtn">Обновить список</button>
      </div>
      <form class="upd-form" id="updateForm">
        <input type="hidden" id="updEditId" value="" />
        <div class="upd-form-row">
          <input type="text" id="updTitle" maxlength="120" placeholder="Заголовок обновления (например: Новые локации и правки клёва)" required />
          <input type="text" id="updVersion" maxlength="24" placeholder="Версия (1.6.x)" />
          <select id="updCategory">
            <option value="update">📢 Обновление</option>
            <option value="feature">✨ Новое</option>
            <option value="balance">⚖️ Баланс</option>
            <option value="fix">🛠 Исправление</option>
            <option value="event">🎉 Событие</option>
          </select>
          <label style="font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;white-space:nowrap;">
            <input type="checkbox" id="updPinned" /> 📌 Закрепить
          </label>
        </div>
        <textarea id="updBody" maxlength="4000" placeholder="Текст для игроков (поддерживаются переносы строк и списки с • или -)" required></textarea>
        <div class="controls">
          <button type="submit" class="primary" id="updSubmitBtn">Опубликовать обновление</button>
          <button type="button" id="updCancelBtn" style="display:none;">Отмена редактирования</button>
          <span class="sub" id="updStatus" style="margin:0;"></span>
        </div>
      </form>
      <div class="upd-list" id="updatesList"></div>
    </section>

    ${renderAdminHotspotsSectionHtml()}

    <section class="card" style="margin-top:16px;">
      <div class="toolbar">
        <div>
          <h2 style="margin:0;">🐟 Экосистема и общие пулы водоёмов</h2>
          <div class="sub">Независимая популяция по каждому водоёму: влияние улова, рост по фон Берталанфи и симулятор дней</div>
        </div>
        <div class="controls">
          <button onclick="tickEco(1)">+1 день</button>
          <button onclick="tickEco(7)">+7 дней</button>
          <button onclick="tickEco(30)">+30 дней</button>
          <button class="primary" onclick="loadEcosystem()">Обновить пулы</button>
        </div>
      </div>
      <div id="ecoGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;margin-top:10px;"></div>
      <h3 style="margin:18px 0 8px;font-size:14px;">Последние влияния игроков на популяцию</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Время</th>
              <th>Водоём</th>
              <th>Игрок</th>
              <th>Вид</th>
              <th>Действие</th>
              <th>Вес</th>
              <th>Биомасса водоёма</th>
            </tr>
          </thead>
          <tbody id="ecoLogBody"></tbody>
        </table>
      </div>
    </section>
  </div>

  <script>
    const REQUIRES_TOKEN = ${requiresToken ? 'true' : 'false'};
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
    const SPECIES_LABELS = {
      crucian: 'Карась', roach: 'Плотва', bleak: 'Уклейка', gudgeon: 'Пескарь',
      rudd: 'Краснопёрка', perch: 'Окунь', bream: 'Лещ', chub: 'Голавль',
      ide: 'Язь', tench: 'Линь', pike: 'Щука', zander: 'Судак', carp: 'Карп', burbot: 'Налим', catfish: 'Сом',
    };

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const fmtDuration = (sec) => {
      const s = Math.max(0, Math.floor(sec || 0));
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
      if (h > 0) return h + 'ч ' + m + 'м';
      if (m > 0) return m + 'м ' + (s % 60) + 'с';
      return s + 'с';
    };
    const fmtDate = (iso) => iso ? new Date(iso).toLocaleString('ru-RU', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '—';
    const isOnline = (iso) => iso && (Date.now() - new Date(iso).getTime()) < 15 * 60 * 1000;

    const TOKEN_KEY = 'af_admin_token';
    const BEARER_KEY = 'af_admin_bearer';
    const GAME_SESSION_KEY = 'alekseevskaya_fishing_session_v1';

    function readGameAdminBearer() {
      try {
        const raw = localStorage.getItem(GAME_SESSION_KEY);
        if (!raw) return '';
        const parsed = JSON.parse(raw);
        if (parsed && parsed.isAdmin && typeof parsed.authToken === 'string' && parsed.authToken.trim()) {
          return parsed.authToken.trim();
        }
      } catch {}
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

    function adminHeaders(extra) {
      const h = Object.assign({}, extra || {});
      if (token) h['x-admin-token'] = token;
      else if (bearerToken) h['Authorization'] = 'Bearer ' + bearerToken;
      return h;
    }

    function syncAuthUi() {
      $('authBox').classList.toggle('visible', REQUIRES_TOKEN && !authOk);
      $('logoutBtn').style.display = (REQUIRES_TOKEN && authOk) ? '' : 'none';
    }

    async function handleUnauthorized(res) {
      authOk = false;
      if (bearerFromGame) {
        bearerToken = '';
        bearerFromGame = false;
      }
      syncAuthUi();
      const body = await res.json().catch(() => ({}));
      if (body && body.error === 'ADMIN_LOCKED') {
        showError('Слишком много неверных попыток — доступ с этого IP временно заблокирован на ' + (body.retryAfterSec || 60) + ' с.');
      } else {
        showError('Нет доступа: введите корректный ADMIN_TOKEN или войдите под админ-аккаунтом.');
      }
      $('statusLine').textContent = '🔐 Требуется вход администратора';
    }

    function showError(msg) {
      const box = $('errBox');
      if (!msg) { box.style.display = 'none'; return; }
      box.textContent = msg;
      box.style.display = 'block';
    }

    async function loadStats() {
      if (!hasAdminAuth()) {
        syncAuthUi();
        $('statusLine').textContent = '🔐 Требуется вход администратора (ADMIN_TOKEN или админ-аккаунт)';
        return false;
      }
      const params = new URLSearchParams({
        sort: $('sortSelect').value,
        limit: '120',
      });
      const q = $('searchInput').value.trim();
      if (q) params.set('search', q);

      try {
        const res = await fetch('/api/admin/stats?' + params.toString(), { headers: adminHeaders() });
        if (res.status === 401) {
          await handleUnauthorized(res);
          return false;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        authOk = true;
        syncAuthUi();
        showError('');
        renderDashboard(data);
        return true;
      } catch (err) {
        showError('Не удалось загрузить статистику: ' + (err && err.message ? err.message : err));
        return false;
      }
    }

    async function loadAll(includeUpdates) {
      const ok = await loadStats();
      if (!ok) return;
      loadEcosystem();
      loadHotspots();
      loadChatMod();
      if (includeUpdates) loadUpdates();
    }

    function renderDashboard(data) {
      const ov = data.overview;
      const retention = ov.totalSessions > 0 ? Math.round((ov.returningSessions / ov.totalSessions) * 100) : 0;
      const recSpecies = ov.topRecordSpeciesId ? (SPECIES_LABELS[ov.topRecordSpeciesId] || ov.topRecordSpeciesId) : '—';

      $('statusLine').textContent = 'Обновлено: ' + fmtDate(data.generatedAt) + ' · БД PostgreSQL подключена';

      $('kpiGrid').innerHTML = [
        { lbl: 'Всего сессий', val: ov.totalSessions, sub: 'Вернулись: ' + ov.returningSessions + ' (' + retention + '%)', cls: 'sky' },
        { lbl: 'Сейчас онлайн (15 мин)', val: ov.activeLast15m, sub: 'За 24ч: ' + ov.activeToday + ' · За 7д: ' + ov.activeLast7d, cls: 'green' },
        { lbl: 'Новых за 24ч', val: ov.newToday, sub: 'Уникальных браузеров', cls: '' },
        { lbl: 'Всего поймано рыб', val: ov.totalFishCaught, sub: 'Средний баланс: ' + ov.avgMoney + ' ₽', cls: 'gold' },
        { lbl: 'Суммарно в игре', val: fmtDuration(ov.totalPlaySeconds), sub: 'По всем сессиям', cls: '' },
        { lbl: 'Рекорд сервера', val: ov.topRecordWeightKg > 0 ? ov.topRecordWeightKg.toFixed(2) + ' кг' : '—', sub: ov.topRecordPlayerName ? (recSpecies + ' · ' + ov.topRecordPlayerName) : 'Пока без улова', cls: 'gold' },
      ].map((k) =>
        '<div class="card"><div class="kpi-lbl">' + esc(k.lbl) + '</div><div class="kpi-val ' + k.cls + '">' + esc(k.val) + '</div><div class="kpi-sub">' + esc(k.sub) + '</div></div>'
      ).join('');

      const maxVal = Math.max(1, ...data.dailyActivity.map((d) => Math.max(d.totalVisits, d.newSessions)));
      $('activityChart').innerHTML = data.dailyActivity.map((d) => {
        const vh = Math.round((d.totalVisits / maxVal) * 95);
        const nh = Math.round((d.newSessions / maxVal) * 95);
        return '<div class="bar-col" title="' + esc(d.day) + ': визитов ' + d.totalVisits + ', новых ' + d.newSessions + '">' +
          '<div class="bar-stack">' +
            '<div class="bar-visits" style="height:' + Math.max(2, vh) + 'px"></div>' +
            '<div class="bar-new" style="height:' + Math.max(d.newSessions ? 4 : 0, nh) + 'px"></div>' +
          '</div>' +
          '<div class="bar-lbl">' + esc(d.day.slice(5)) + '</div>' +
        '</div>';
      }).join('');

      const maxLoc = Math.max(1, ...data.locationBreakdown.map((l) => l.count));
      $('locList').innerHTML = data.locationBreakdown.length
        ? data.locationBreakdown.map((l) => {
            const pct = Math.round((l.count / maxLoc) * 100);
            const label = NODE_LABELS[l.nodeId] || l.nodeId;
            return '<div class="loc-row"><span style="min-width:130px;">' + esc(label) + '</span>' +
              '<div class="loc-bar-bg"><div class="loc-bar-fg" style="width:' + pct + '%"></div></div>' +
              '<b>' + l.count + '</b></div>';
          }).join('')
        : '<div style="color:var(--muted);font-size:13px;">Пока нет данных по локациям</div>';

      $('sessionsBody').innerHTML = data.sessions.length
        ? data.sessions.map((s) => {
            const rec = s.personalBestWeightKg > 0
              ? s.personalBestWeightKg.toFixed(2) + ' кг (' + esc(SPECIES_LABELS[s.personalBestSpeciesId] || s.personalBestSpeciesId || '') + ')'
              : '—';
            const loc = NODE_LABELS[s.currentNodeId] || s.currentNodeId;
            const onlineBadge = isOnline(s.lastSeenAt) ? ' <span class="badge badge-on">online</span>' : '';
            const regBadge = s.isRegistered ? ' <span class="badge badge-src">✓ акк</span>' : '';
            return '<tr>' +
              '<td><b>' + esc(s.playerName) + '</b>' + regBadge + onlineBadge + '</td>' +
              '<td class="mono" title="' + esc(s.sessionId) + '">' + esc(s.sessionId.slice(0, 8)) + ' <span class="badge badge-src">' + esc(s.source) + '</span></td>' +
              '<td>' + s.visitsCount + '</td>' +
              '<td>' + fmtDuration(s.playSeconds) + '</td>' +
              '<td>Д' + s.simDay + '</td>' +
              '<td class="gold">' + s.money + ' ₽</td>' +
              '<td><b>' + s.totalCaughtCount + '</b> <span class="mono">(садок ' + s.keepnetCount + ')</span></td>' +
              '<td>' + rec + '</td>' +
              '<td>' + esc(loc) + '</td>' +
              '<td class="mono">' + fmtDate(s.createdAt) + '</td>' +
              '<td class="mono">' + fmtDate(s.lastSeenAt) + '</td>' +
              '<td style="display:flex;gap:4px;">' +
                '<button type="button" data-mute-sid="' + esc(s.sessionId) + '" data-mute-name="' + esc(s.playerName) + '" style="padding:3px 7px;font-size:11px;">Мут</button>' +
                '<button type="button" class="danger" data-del-sid="' + esc(s.sessionId) + '" data-del-name="' + esc(s.playerName) + '" data-del-reg="' + (s.isRegistered ? '1' : '0') + '" style="padding:3px 7px;font-size:11px;">Удалить</button>' +
              '</td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:24px;">Сессий пока нет — откройте игру в браузере, и первая запись появится здесь автоматически.</td></tr>';
    }

    $('refreshBtn').onclick = () => loadAll(true);
    $('sortSelect').onchange = () => { if (authOk) loadStats(); };
    let searchTimer = null;
    $('searchInput').oninput = () => {
      if (!authOk) return;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadStats, 260);
    };
    $('tokenSaveBtn').onclick = () => {
      const val = $('tokenInput').value.trim();
      if (!val) { showError('Введите ADMIN_TOKEN.'); return; }
      token = val;
      bearerToken = '';
      bearerFromGame = false;
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.removeItem(BEARER_KEY);
      loadAll(true);
    };
    $('tokenInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('tokenSaveBtn').click();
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
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json().catch(() => ({}));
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
        loadAll(true);
      } catch (err) {
        showError('Ошибка сети при входе: ' + (err && err.message ? err.message : err));
      }
    }
    $('accountLoginBtn').onclick = loginByAccount;
    $('adminPassInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loginByAccount();
    });
    $('logoutBtn').onclick = () => {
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

    const UPD_CAT_LABELS = {
      update: '📢 Обновление',
      feature: '✨ Новое',
      balance: '⚖️ Баланс',
      fix: '🛠 Исправление',
      event: '🎉 Событие',
    };
    let cachedUpdates = [];

    function resetUpdateForm() {
      $('updEditId').value = '';
      $('updTitle').value = '';
      $('updVersion').value = '';
      $('updCategory').value = 'update';
      $('updPinned').checked = false;
      $('updBody').value = '';
      $('updSubmitBtn').textContent = 'Опубликовать обновление';
      $('updCancelBtn').style.display = 'none';
    }

    async function loadUpdates() {
      if (!hasAdminAuth()) return;
      try {
        const res = await fetch('/api/admin/updates', { headers: adminHeaders() });
        if (res.status === 401) { await handleUnauthorized(res); return; }
        if (!res.ok) return;
        const data = await res.json();
        cachedUpdates = data.updates || [];
        renderUpdates();
      } catch (err) {
        console.error('updates load error', err);
      }
    }

    function renderUpdates() {
      const list = $('updatesList');
      if (!cachedUpdates.length) {
        list.innerHTML = '<div class="sub" style="padding:10px 0;">Публикаций пока нет — напишите первое объявление для игроков выше.</div>';
        return;
      }
      list.innerHTML = cachedUpdates.map((u) => {
        const cat = UPD_CAT_LABELS[u.category] || u.category;
        const ver = u.version ? ' <span class="badge badge-src">v' + esc(u.version) + '</span>' : '';
        const pin = u.pinned ? ' <span class="badge" style="background:rgba(250,204,21,.16);color:#fde047;border:1px solid rgba(250,204,21,.45);">📌 Закреплено</span>' : '';
        return '<div class="upd-item' + (u.pinned ? ' pinned' : '') + '">' +
          '<div class="upd-item-head">' +
            '<div><b>' + esc(u.title) + '</b> <span class="badge badge-on">' + esc(cat) + '</span>' + ver + pin +
            '<div class="sub" style="margin-top:2px;">' + fmtDate(u.publishedAt) + ' · ' + esc(u.author) + '</div></div>' +
            '<div class="controls">' +
              '<button type="button" data-upd-pin="' + u.id + '" style="padding:4px 9px;font-size:12px;">' + (u.pinned ? 'Открепить' : 'Закрепить') + '</button>' +
              '<button type="button" data-upd-edit="' + u.id + '" style="padding:4px 9px;font-size:12px;">Редактировать</button>' +
              '<button type="button" class="danger" data-upd-del="' + u.id + '" style="padding:4px 9px;font-size:12px;">Удалить</button>' +
            '</div>' +
          '</div>' +
          '<div class="upd-item-body">' + esc(u.body) + '</div>' +
        '</div>';
      }).join('');
    }

    $('updateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('updEditId').value.trim();
      const payload = {
        title: $('updTitle').value.trim(),
        version: $('updVersion').value.trim(),
        category: $('updCategory').value,
        pinned: $('updPinned').checked,
        body: $('updBody').value.trim(),
      };
      const headers = adminHeaders({ 'Content-Type': 'application/json' });
      $('updStatus').textContent = 'Сохранение...';
      try {
        const res = await fetch(editId ? '/api/admin/updates/' + encodeURIComponent(editId) : '/api/admin/updates', {
          method: editId ? 'PATCH' : 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          $('updStatus').textContent = 'Ошибка: ' + (data.error || ('HTTP ' + res.status));
          return;
        }
        resetUpdateForm();
        $('updStatus').textContent = editId ? 'Изменения сохранены.' : 'Обновление опубликовано!';
        await loadUpdates();
      } catch (err) {
        $('updStatus').textContent = 'Ошибка сети: ' + (err && err.message ? err.message : err);
      }
    });

    $('updCancelBtn').onclick = () => { resetUpdateForm(); $('updStatus').textContent = ''; };
    $('refreshUpdatesBtn').onclick = loadUpdates;

    $('updatesList').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('button[data-upd-edit]');
      if (editBtn) {
        const id = Number(editBtn.getAttribute('data-upd-edit'));
        const item = cachedUpdates.find((u) => u.id === id);
        if (!item) return;
        $('updEditId').value = String(item.id);
        $('updTitle').value = item.title;
        $('updVersion').value = item.version || '';
        $('updCategory').value = item.category || 'update';
        $('updPinned').checked = Boolean(item.pinned);
        $('updBody').value = item.body;
        $('updSubmitBtn').textContent = 'Сохранить изменения';
        $('updCancelBtn').style.display = '';
        $('updStatus').textContent = 'Редактирование записи #' + item.id;
        $('updTitle').focus();
        return;
      }
      const pinBtn = e.target.closest('button[data-upd-pin]');
      if (pinBtn) {
        const id = Number(pinBtn.getAttribute('data-upd-pin'));
        const item = cachedUpdates.find((u) => u.id === id);
        if (!item) return;
        const res = await fetch('/api/admin/updates/' + id, {
          method: 'PATCH', headers: adminHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ pinned: !item.pinned }),
        });
        if (res.ok) await loadUpdates();
        return;
      }
      const delBtn = e.target.closest('button[data-upd-del]');
      if (delBtn) {
        const id = Number(delBtn.getAttribute('data-upd-del'));
        if (!confirm('Удалить эту запись с доски обновлений?')) return;
        const res = await fetch('/api/admin/updates/' + id, { method: 'DELETE', headers: adminHeaders() });
        if (res.ok) {
          if ($('updEditId').value === String(id)) resetUpdateForm();
          await loadUpdates();
        }
      }
    });

    async function loadEcosystem() {
      if (!hasAdminAuth()) return;
      try {
        const res = await fetch('/api/admin/ecosystem', { headers: adminHeaders() });
        if (res.status === 401) { await handleUnauthorized(res); return; }
        if (!res.ok) return;
        const data = await res.json();
        renderEcosystem(data);
      } catch (err) {
        console.error('ecosystem load error', err);
      }
    }

    async function tickEco(days) {
      if (!hasAdminAuth()) { syncAuthUi(); return; }
      const res = await fetch('/api/admin/ecosystem/tick', {
        method: 'POST', headers: adminHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ days }),
      });
      if (res.status === 401) { await handleUnauthorized(res); return; }
      if (res.ok) {
        renderEcosystem(await res.json());
        loadHotspots();
      }
    }

    async function resetPool(wbId) {
      if (!hasAdminAuth()) { syncAuthUi(); return; }
      const res = await fetch('/api/admin/ecosystem/' + encodeURIComponent(wbId) + '/reset', {
        method: 'POST', headers: adminHeaders(),
      });
      if (res.status === 401) { await handleUnauthorized(res); return; }
      if (res.ok) {
        renderEcosystem(await res.json());
        loadHotspots();
      }
    }

    function renderEcosystem(data) {
      const WB_LABELS = {
        buzuluk_bridge: 'р. Бузулук (мост)',
        tsaplino_lake: 'оз. Цаплино',
        mokhovets_deep: 'оз. Моховец',
        chiganak: 'Чиганак',
        chiganak_oxbow: 'Старица Чиганак (Затон)',
        ostroluchka_1: 'Остролучка 1',
        ostroluchka_2: 'Остролучка 2 (Пристань)',
      };
      const grid = $('ecoGrid');
      const pools = data.pools || [];
      grid.innerHTML = pools.map((p) => {
        const deltaColor = p.depletionPct < -0.5 ? '#f87171' : p.depletionPct > 0.5 ? '#4ade80' : '#93a7ba';
        const spRows = (p.species || []).map((sp) => {
          const dc = sp.deltaPct < -0.5 ? '#fca5a5' : sp.deltaPct > 0.5 ? '#86efac' : '#93a7ba';
          return '<tr><td>' + esc(sp.name) + (sp.role === 'predator' ? ' 🦷' : '') + '</td>' +
            '<td>' + sp.count + '</td>' +
            '<td>' + sp.biomassKg.toFixed(1) + ' кг</td>' +
            '<td style="color:' + dc + '">' + (sp.deltaPct > 0 ? '+' : '') + sp.deltaPct.toFixed(1) + '%</td></tr>';
        }).join('');
        const trophies = (p.trackedFish || []).map((t) =>
          '<span class="badge" style="margin:2px;' + (t.alive ? 'background:rgba(74,222,128,.14);color:#86efac;border:1px solid rgba(74,222,128,.4);' : 'background:rgba(248,113,113,.14);color:#fca5a5;border:1px solid rgba(248,113,113,.4);text-decoration:line-through;') + '">' +
          esc(t.nickname) + ' ' + Number(t.weightKg).toFixed(2) + 'кг</span>'
        ).join('');
        return '<div class="card" style="background:var(--panel-2);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">' +
            '<div><b style="font-size:15px;">' + esc(WB_LABELS[p.waterbodyId] || p.name) + '</b><div class="sub">День ' + p.simDay.toFixed(1) + ' · ' + p.areaHa + ' га · ' + p.waterbodyId + '</div></div>' +
            '<button data-reset-wb="' + esc(p.waterbodyId) + '" style="padding:4px 9px;font-size:11px;">Сбросить пул</button>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">' +
            '<span>Биомасса: <b>' + p.totalBiomassKg.toFixed(1) + ' / ' + p.capacityKg.toFixed(0) + ' кг</b> (' + p.fillPct.toFixed(1) + '%)</span>' +
            '<span style="color:' + deltaColor + '">Δ ' + (p.depletionPct > 0 ? '+' : '') + p.depletionPct.toFixed(2) + '%</span>' +
          '</div>' +
          '<div class="loc-bar-bg" style="margin-bottom:8px;"><div class="loc-bar-fg" style="width:' + Math.min(100, Math.max(0, p.fillPct)) + '%"></div></div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:var(--muted);margin-bottom:8px;">' +
            '<span>Поймано: <b style="color:var(--gold)">' + p.totalCaughtCount + ' шт (' + p.totalCaughtKg.toFixed(2) + ' кг)</b></span>' +
            '<span>Отпущено: <b style="color:var(--accent)">' + p.totalReleasedCount + '</b></span>' +
            '<span>Хищники: <b>' + p.predatorSharePct.toFixed(1) + '%</b></span>' +
            '<span>Корм: <b>' + p.foodAvail.toFixed(2) + '</b></span>' +
          '</div>' +
          '<div style="max-height:170px;overflow-y:auto;margin-bottom:8px;"><table><thead><tr><th>Вид</th><th>Шт</th><th>Вес</th><th>Δ%</th></tr></thead><tbody>' + spRows + '</tbody></table></div>' +
          '<div style="font-size:11px;color:var(--muted);">Именные трофеи (' + p.aliveTrackedCount + '/' + p.totalTrackedCount + '):<div style="margin-top:4px;">' + (trophies || '—') + '</div></div>' +
        '</div>';
      }).join('');

      const logBody = $('ecoLogBody');
      const logs = data.recentCatchLog || [];
      logBody.innerHTML = logs.length
        ? logs.map((l) => {
            const diff = l.biomassAfterKg - l.biomassBeforeKg;
            const dc = diff < 0 ? '#fca5a5' : diff > 0 ? '#86efac' : '#93a7ba';
            return '<tr>' +
              '<td class="mono">' + fmtDate(l.createdAt) + '</td>' +
              '<td>' + esc(WB_LABELS[l.waterbodyId] || l.waterbodyId) + '</td>' +
              '<td><b>' + esc(l.playerName) + '</b></td>' +
              '<td>' + esc(SPECIES_LABELS[l.speciesId] || l.speciesId) + '</td>' +
              '<td>' + esc(l.outcome) + '</td>' +
              '<td>' + Number(l.weightKg).toFixed(2) + ' кг</td>' +
              '<td class="mono">' + l.biomassBeforeKg.toFixed(1) + ' → ' + l.biomassAfterKg.toFixed(1) + ' кг (<span style="color:' + dc + '">' + (diff > 0 ? '+' : '') + diff.toFixed(2) + '</span>)</td>' +
            '</tr>';
          }).join('')
        : '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:16px;">Событий вылова пока нет.</td></tr>';
    }

    async function loadChatMod() {
      if (!hasAdminAuth()) return;
      try {
        const res = await fetch('/api/admin/chat?limit=60', { headers: adminHeaders() });
        if (res.status === 401) { await handleUnauthorized(res); return; }
        if (!res.ok) return;
        const data = await res.json();
        const mutes = data.mutes || [];
        $('mutesList').innerHTML = mutes.length
          ? '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;"><span class="mono" style="color:var(--gold);">Активные муты:</span>' +
            mutes.map((m) =>
              '<span class="badge" style="background:rgba(248,113,113,0.16);color:#fecaca;border:1px solid rgba(248,113,113,0.4);padding:4px 8px;">' +
              '🔇 ' + esc(m.playerName || m.sessionId.slice(0, 8)) + ' до ' + fmtDate(m.mutedUntil) +
              (m.reason ? ' (' + esc(m.reason) + ')' : '') +
              ' <button type="button" data-unmute-sid="' + esc(m.sessionId) + '" style="margin-left:6px;padding:1px 6px;font-size:11px;">Снять</button></span>'
            ).join('') + '</div>'
          : '<div class="mono" style="color:var(--muted);">Активных мутов нет.</div>';

        const msgs = data.messages || [];
        $('chatModBody').innerHTML = msgs.length
          ? msgs.map((m) => '<tr>' +
              '<td class="mono">' + fmtDate(m.createdAt) + '</td>' +
              '<td>' + esc(NODE_LABELS[m.nodeId] || m.nodeId) + '</td>' +
              '<td><b>' + esc(m.playerName) + '</b></td>' +
              '<td class="mono" title="' + esc(m.sessionId) + '">' + esc(m.sessionId.slice(0, 8)) + '</td>' +
              '<td style="white-space:normal;max-width:440px;">' + esc(m.text) + '</td>' +
              '<td style="display:flex;gap:4px;">' +
                '<button type="button" class="danger" data-del-chat="' + m.id + '" style="padding:3px 7px;font-size:11px;">Удалить</button>' +
                '<button type="button" data-mute-sid="' + esc(m.sessionId) + '" data-mute-name="' + esc(m.playerName) + '" style="padding:3px 7px;font-size:11px;">Мут</button>' +
              '</td>' +
            '</tr>').join('')
          : '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px;">Сообщений в чате пока нет.</td></tr>';
      } catch {}
    }

    async function muteSessionPrompt(sid, name) {
      const minsRaw = prompt('На сколько минут замутить "' + (name || sid.slice(0, 8)) + '" в чате?', '60');
      if (minsRaw === null) return;
      const minutes = Number(minsRaw);
      if (!Number.isFinite(minutes) || minutes < 1) { alert('Укажите число минут >= 1.'); return; }
      const reason = prompt('Причина мута (необязательно):', '') || '';
      const res = await fetch('/api/admin/mute', {
        method: 'POST', headers: adminHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ sessionId: sid, playerName: name, minutes, reason }),
      });
      if (res.status === 401) { await handleUnauthorized(res); return; }
      if (!res.ok) { showError('Не удалось выдать мут (HTTP ' + res.status + ')'); return; }
      loadChatMod();
    }

    $('refreshChatBtn').onclick = loadChatMod;
    $('mutesList').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-unmute-sid]');
      if (!btn) return;
      await fetch('/api/admin/mute/' + encodeURIComponent(btn.getAttribute('data-unmute-sid')), { method: 'DELETE', headers: adminHeaders() });
      loadChatMod();
    });
    $('chatModBody').addEventListener('click', async (e) => {
      const delBtn = e.target.closest('button[data-del-chat]');
      if (delBtn) {
        const id = delBtn.getAttribute('data-del-chat');
        if (!confirm('Удалить сообщение #' + id + ' из чата?')) return;
        await fetch('/api/admin/chat/' + encodeURIComponent(id), { method: 'DELETE', headers: adminHeaders() });
        loadChatMod();
        return;
      }
      const muteBtn = e.target.closest('button[data-mute-sid]');
      if (muteBtn) muteSessionPrompt(muteBtn.getAttribute('data-mute-sid'), muteBtn.getAttribute('data-mute-name') || '');
    });
    $('sessionsBody').addEventListener('click', async (e) => {
      const muteBtn = e.target.closest('button[data-mute-sid]');
      if (muteBtn) {
        muteSessionPrompt(muteBtn.getAttribute('data-mute-sid'), muteBtn.getAttribute('data-mute-name') || '');
        return;
      }
      const delBtn = e.target.closest('button[data-del-sid]');
      if (!delBtn) return;
      const sid = delBtn.getAttribute('data-del-sid');
      const name = delBtn.getAttribute('data-del-name') || sid.slice(0, 8);
      const isReg = delBtn.getAttribute('data-del-reg') === '1';
      const msg = isReg
        ? 'Удалить сессию, чат и зарегистрированный аккаунт «' + name + '» (' + sid.slice(0, 8) + ')? Действие необратимо.'
        : 'Удалить гостевую сессию и её сообщения «' + name + '» (' + sid.slice(0, 8) + ')?';
      if (!confirm(msg)) return;
      const res = await fetch('/api/admin/sessions/' + encodeURIComponent(sid) + '?deleteAccount=true', { method: 'DELETE', headers: adminHeaders() });
      if (res.status === 401) { await handleUnauthorized(res); return; }
      if (!res.ok) { showError('Не удалось удалить сессию (HTTP ' + res.status + ')'); return; }
      loadStats();
      loadChatMod();
    });

    $('ecoGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-reset-wb]');
      if (btn) resetPool(btn.getAttribute('data-reset-wb'));
    });

    ${renderAdminHotspotsScript()}

    syncAuthUi();
    if (hasAdminAuth()) {
      loadAll(true);
    } else {
      $('statusLine').textContent = '🔐 Требуется вход администратора (ADMIN_TOKEN или админ-аккаунт)';
    }
    setInterval(() => {
      if ($('autoRefresh').checked && (!REQUIRES_TOKEN || authOk)) {
        loadAll(false);
      }
    }, 15000);
  </script>
</body>
</html>`;
}
