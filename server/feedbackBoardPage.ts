/**
 * Server-rendered Feedback & Co-creation Board (/board).
 * Guests post suggestions/bugs (`new`), while authenticated admins approve (`approved`),
 * copy a structured Antigravity prompt, or advance statuses (`in_progress` -> `deployed`).
 */

export function renderFeedbackBoardHtml(opts: { readonly requiresToken: boolean }): string {
  const requiresTokenJs = opts.requiresToken ? 'true' : 'false';
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Доска идей и правок — Алексеевская рыбалка</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #171f11;
      --panel: #25301a;
      --card: #2c2115;
      --border: #6f522d;
      --accent: #facc15;
      --green: #4ade80;
      --text: #f6f8ec;
      --muted: #cbd5c0;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: radial-gradient(circle at top, #2a391d 0%, var(--bg) 65%);
      color: var(--text);
      min-height: 100vh;
    }
    .wrap { max-width: 960px; margin: 0 auto; padding: 18px 14px 44px; display: flex; flex-direction: column; gap: 14px; }
    header {
      display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
      background: linear-gradient(180deg, #3c5024, #283617);
      border: 2px solid var(--border); border-radius: 10px; padding: 12px 14px;
    }
    h1 { margin: 0; font-size: 19px; color: #fef9c3; }
    .sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    a.btn, button.btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      padding: 6px 11px; border-radius: 6px; border: 1px solid #8a5e32;
      background: linear-gradient(180deg, #694221, #472a12); color: #fef3c7;
      font-size: 12.5px; font-weight: 700; cursor: pointer; text-decoration: none;
    }
    button.btn:hover, a.btn:hover { filter: brightness(1.12); }
    button.btn:disabled { opacity: 0.55; cursor: not-allowed; }
    button.btn.green { background: linear-gradient(180deg, #4e8722, #2d550e); border-color: #1f3c09; color: #f7fee7; }
    button.btn.blue { background: linear-gradient(180deg, #1d4ed8, #1e3a8a); border-color: #60a5fa; color: #eff6ff; }
    button.btn.danger { background: linear-gradient(180deg, #991b1b, #7f1d1d); border-color: #f87171; color: #fee2e2; }
    .panel {
      background: rgba(37, 48, 26, 0.92); border: 2px solid var(--border);
      border-radius: 10px; padding: 13px; display: flex; flex-direction: column; gap: 10px;
    }
    .form-grid { display: grid; grid-template-columns: 1fr 180px; gap: 8px; }
    input, select, textarea {
      width: 100%; padding: 8px 10px; border-radius: 6px;
      border: 1px solid #8a5e32; background: rgba(18, 24, 14, 0.9);
      color: var(--text); font: inherit; font-size: 13.5px;
    }
    textarea { min-height: 78px; resize: vertical; line-height: 1.45; }
    .hint { font-size: 11.5px; color: var(--muted); }
    .toast {
      padding: 8px 11px; border-radius: 7px; font-size: 12.5px; font-weight: 600;
      border: 1px solid #eab308; background: rgba(58, 44, 14, 0.9); color: #fef9c3; display: none;
    }
    .toast.show { display: block; }
    .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
    .tab {
      padding: 5px 10px; border-radius: 99px; border: 1px solid #6f522d;
      background: rgba(24, 19, 12, 0.72); color: var(--muted); font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .tab.active { background: #3f5e1e; border-color: #a3e635; color: #fef9c3; }
    .cards { display: flex; flex-direction: column; gap: 10px; }
    .card {
      background: var(--card); border: 1.5px solid #7c562c; border-radius: 8px;
      padding: 11px 12px; display: flex; flex-direction: column; gap: 8px;
    }
    .card.st-approved { border-color: #38bdf8; }
    .card.st-in_progress { border-color: #f59e0b; }
    .card.st-deployed { border-color: #4ade80; background: rgba(24, 46, 26, 0.85); }
    .card.st-rejected { opacity: 0.72; border-color: #64748b; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pill {
      display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px;
      border-radius: 99px; font-size: 11px; font-weight: 800; white-space: nowrap;
    }
    .pill.st-new { background: rgba(148, 163, 184, 0.22); color: #e2e8f0; border: 1px solid #64748b; }
    .pill.st-approved { background: rgba(14, 165, 233, 0.22); color: #7dd3fc; border: 1px solid #38bdf8; }
    .pill.st-in_progress { background: rgba(245, 158, 11, 0.24); color: #fde047; border: 1px solid #f59e0b; }
    .pill.st-deployed { background: rgba(34, 197, 94, 0.22); color: #86efac; border: 1px solid #4ade80; }
    .pill.st-rejected { background: rgba(127, 29, 29, 0.35); color: #fca5a5; border: 1px solid #ef4444; }
    .pill.cat { background: rgba(0, 0, 0, 0.35); color: #fde68a; border: 1px solid rgba(253, 230, 138, 0.28); }
    .msg { font-size: 14px; line-height: 1.48; white-space: pre-wrap; word-break: break-word; }
    .note {
      font-size: 12.5px; color: #dcfce7; background: rgba(20, 46, 24, 0.75);
      border-left: 3px solid #4ade80; padding: 6px 9px; border-radius: 4px; white-space: pre-wrap;
    }
    .meta { font-size: 11.5px; color: var(--muted); }
    .admin-bar {
      display: none; padding: 10px; border-radius: 8px;
      background: rgba(20, 27, 16, 0.88); border: 1px dashed #eab308; gap: 8px; align-items: center; flex-wrap: wrap;
    }
    .admin-bar.open { display: flex; }
    .card-admin { display: flex; gap: 6px; flex-wrap: wrap; padding-top: 6px; border-top: 1px dashed rgba(255,255,255,0.14); }
    .empty { text-align: center; padding: 24px 12px; color: var(--muted); font-size: 13.5px; }
    @media (max-width: 620px) { .form-grid { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>📋 Доска идей и правок</h1>
        <div class="sub">Предлагайте улучшения игры — после одобрения админом задача уходит в разработку</div>
      </div>
      <div class="row">
        <span id="liveBadge" class="meta">Автообновление: 5с</span>
        <button id="adminToggleBtn" type="button" class="btn">🔐 Админ</button>
        <a href="/" class="btn green">← В игру</a>
      </div>
    </header>

    <div id="adminBar" class="admin-bar">
      <input id="adminTokenInput" type="password" placeholder="ADMIN_TOKEN (или оставьте пустым при входе админом в игре)" style="max-width:340px;" />
      <button id="adminLoginBtn" type="button" class="btn green">Войти как админ</button>
      <button id="adminLogoutBtn" type="button" class="btn" style="display:none;">Выйти</button>
      <span id="adminStatus" class="meta"></span>
    </div>

    <div id="toast" class="toast" role="status"></div>

    <form id="submitForm" class="panel">
      <div class="form-grid">
        <input id="authorInput" type="text" maxlength="40" placeholder="Ваше имя или ник (необязательно)" />
        <select id="categoryInput">
          <option value="idea">💡 Идея</option>
          <option value="ui">🎨 Интерфейс</option>
          <option value="balance">⚖️ Баланс</option>
          <option value="bug">🐛 Баг</option>
        </select>
      </div>
      <textarea id="messageInput" maxlength="1000" required placeholder="Опишите, что добавить или поправить в игре (минимум 3 символа)..."></textarea>
      <div class="row" style="justify-content:space-between;">
        <span class="hint">Заявка появится со статусом «На рассмотрении». В работу уходят только задачи с апрувом админа.</span>
        <button id="submitBtn" type="submit" class="btn green">Отправить идею</button>
      </div>
    </form>

    <div class="panel">
      <div class="row" style="justify-content:space-between;">
        <div id="tabs" class="tabs"></div>
        <button id="refreshBtn" type="button" class="btn">↻ Обновить</button>
      </div>
      <div id="cards" class="cards"></div>
    </div>
  </div>

  <script>
    (function () {
      const REQUIRES_TOKEN = ${requiresTokenJs};
      const TOKEN_KEY = 'af_board_admin_token';
      const GAME_SESSION_KEY = 'alekseevskaya_fishing_session_v1';
      const AUTHOR_KEY = 'af_board_author';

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
      const STATUS_META = {
        new: { label: '🕒 На рассмотрении' },
        approved: { label: '✅ Одобрено' },
        in_progress: { label: '⚙️ В работе' },
        deployed: { label: '🚀 На стенде' },
        rejected: { label: '✕ Отклонено' },
      };
      const CAT_META = {
        idea: '💡 Идея',
        ui: '🎨 Интерфейс',
        balance: '⚖️ Баланс',
        bug: '🐛 Баг',
      };

      let activeFilter = 'all';
      let isAdmin = false;
      let adminAuthor = '';
      let cachedItems = [];
      let cachedCounts = { all: 0, new: 0, approved: 0, in_progress: 0, deployed: 0, rejected: 0 };

      const toastEl = document.getElementById('toast');
      const adminBar = document.getElementById('adminBar');
      const adminToggleBtn = document.getElementById('adminToggleBtn');
      const adminTokenInput = document.getElementById('adminTokenInput');
      const adminLoginBtn = document.getElementById('adminLoginBtn');
      const adminLogoutBtn = document.getElementById('adminLogoutBtn');
      const adminStatus = document.getElementById('adminStatus');
      const authorInput = document.getElementById('authorInput');
      const categoryInput = document.getElementById('categoryInput');
      const messageInput = document.getElementById('messageInput');
      const submitForm = document.getElementById('submitForm');
      const submitBtn = document.getElementById('submitBtn');
      const tabsEl = document.getElementById('tabs');
      const cardsEl = document.getElementById('cards');
      const refreshBtn = document.getElementById('refreshBtn');

      const savedAuthor = localStorage.getItem(AUTHOR_KEY);
      if (savedAuthor) authorInput.value = savedAuthor;

      let toastTimer = null;
      function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4000);
      }

      function adminHeaders() {
        const h = { 'Content-Type': 'application/json' };
        const tok = sessionStorage.getItem(TOKEN_KEY) || '';
        if (tok) h['X-Admin-Token'] = tok;
        else {
          const bearer = readGameAdminBearer();
          if (bearer) h['Authorization'] = 'Bearer ' + bearer;
        }
        return h;
      }

      function formatTime(iso) {
        try {
          return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        } catch {
          return '';
        }
      }

      function buildPromptText(item) {
        return [
          'Выполни одобренную задачу с доски фидбека #' + item.id + ' (' + (CAT_META[item.category] || item.category) + ').',
          'Автор: ' + item.author,
          'Запрос пользователя: «' + item.message + '»',
          'После проверки (typecheck + test + build) задеплой на стенд и обнови статус задачи #' + item.id + ' на deployed с кратким комментарием.',
        ].join('\\n');
      }

      function renderAdminState() {
        adminLoginBtn.style.display = isAdmin ? 'none' : '';
        adminTokenInput.style.display = isAdmin ? 'none' : '';
        adminLogoutBtn.style.display = isAdmin ? '' : 'none';
        adminStatus.textContent = isAdmin ? ('Режим админа: ' + (adminAuthor || 'OK')) : '';
        adminToggleBtn.textContent = isAdmin ? '🔓 Админ (вкл)' : '🔐 Админ';
      }

      async function verifyAdmin(silent) {
        const res = await fetch('/api/admin/board/me', { headers: adminHeaders() });
        if (res.ok) {
          const data = await res.json();
          isAdmin = true;
          adminAuthor = data.author || 'Админ';
          renderAdminState();
          renderCards();
          if (!silent) showToast('Вход выполнен: ' + adminAuthor);
          return true;
        }
        isAdmin = false;
        adminAuthor = '';
        renderAdminState();
        if (!silent) showToast('Не удалось войти: проверьте ADMIN_TOKEN');
        return false;
      }

      function renderTabs() {
        const defs = [
          ['all', 'Все'],
          ['new', '🕒 На рассмотрении'],
          ['approved', '✅ Одобрено'],
          ['in_progress', '⚙️ В работе'],
          ['deployed', '🚀 На стенде'],
          ['rejected', '✕ Отклонено'],
        ];
        tabsEl.innerHTML = '';
        for (const [key, label] of defs) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = activeFilter === key ? 'tab active' : 'tab';
          b.textContent = label + ' (' + (cachedCounts[key] || 0) + ')';
          b.onclick = () => { activeFilter = key; renderTabs(); renderCards(); };
          tabsEl.appendChild(b);
        }
      }

      async function patchItem(id, payload, okMsg) {
        const res = await fetch('/api/admin/board/' + id, {
          method: 'PATCH',
          headers: adminHeaders(),
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          showToast('Ошибка обновления (статус ' + res.status + ')');
          return;
        }
        showToast(okMsg);
        await loadBoard();
      }

      async function deleteItem(id) {
        if (!confirm('Удалить заявку #' + id + '?')) return;
        const res = await fetch('/api/admin/board/' + id, {
          method: 'DELETE',
          headers: adminHeaders(),
        });
        if (!res.ok) {
          showToast('Не удалось удалить заявку');
          return;
        }
        showToast('Заявка #' + id + ' удалена');
        await loadBoard();
      }

      function renderCards() {
        cardsEl.innerHTML = '';
        const list = activeFilter === 'all'
          ? cachedItems
          : cachedItems.filter((i) => i.status === activeFilter);
        if (list.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'Пока нет заявок в этой категории. Будьте первым!';
          cardsEl.appendChild(empty);
          return;
        }
        for (const item of list) {
          const el = document.createElement('article');
          el.className = 'card st-' + item.status;

          const head = document.createElement('div');
          head.className = 'card-head';
          const left = document.createElement('div');
          left.className = 'row';
          const stPill = document.createElement('span');
          stPill.className = 'pill st-' + item.status;
          stPill.textContent = (STATUS_META[item.status] && STATUS_META[item.status].label) || item.status;
          const catPill = document.createElement('span');
          catPill.className = 'pill cat';
          catPill.textContent = CAT_META[item.category] || item.category;
          left.append(stPill, catPill);

          const meta = document.createElement('span');
          meta.className = 'meta';
          meta.textContent = '#' + item.id + ' · ' + item.author + ' · ' + formatTime(item.createdAt);
          head.append(left, meta);

          const msg = document.createElement('div');
          msg.className = 'msg';
          msg.textContent = item.message;

          el.append(head, msg);

          if (item.adminNote) {
            const note = document.createElement('div');
            note.className = 'note';
            note.textContent = '💬 Ответ: ' + item.adminNote;
            el.appendChild(note);
          }

          if (isAdmin) {
            const bar = document.createElement('div');
            bar.className = 'card-admin';

            const mkBtn = (label, cls, fn) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'btn ' + cls;
              b.textContent = label;
              b.onclick = fn;
              return b;
            };

            if (item.status !== 'approved') {
              bar.appendChild(mkBtn('✓ Одобрить', 'blue', () => patchItem(item.id, { status: 'approved' }, 'Заявка #' + item.id + ' одобрена')));
            }
            if (item.status !== 'in_progress') {
              bar.appendChild(mkBtn('⚙ В работу', '', () => patchItem(item.id, { status: 'in_progress' }, 'Заявка #' + item.id + ' взята в работу')));
            }
            if (item.status !== 'deployed') {
              bar.appendChild(mkBtn('🚀 На стенде', 'green', () => {
                const note = prompt('Комментарий к релизу (необязательно):', item.adminNote || 'Готово, можно обновлять страницу!');
                if (note === null) return;
                patchItem(item.id, { status: 'deployed', adminNote: note }, 'Заявка #' + item.id + ' отмечена как выкаченная');
              }));
            }
            bar.appendChild(mkBtn('💬 Комментарий', '', () => {
              const note = prompt('Комментарий админа:', item.adminNote || '');
              if (note === null) return;
              patchItem(item.id, { adminNote: note }, 'Комментарий сохранён');
            }));
            bar.appendChild(mkBtn('📋 Промпт', '', async () => {
              const txt = buildPromptText(item);
              try {
                await navigator.clipboard.writeText(txt);
                showToast('Промпт для #' + item.id + ' скопирован в буфер');
              } catch {
                prompt('Скопируйте промпт:', txt);
              }
            }));
            if (item.status !== 'rejected') {
              bar.appendChild(mkBtn('✕ Отклонить', 'danger', () => {
                const note = prompt('Причина отклонения (необязательно):', item.adminNote || '');
                if (note === null) return;
                patchItem(item.id, { status: 'rejected', adminNote: note }, 'Заявка #' + item.id + ' отклонена');
              }));
            }
            bar.appendChild(mkBtn('🗑', 'danger', () => deleteItem(item.id)));
            el.appendChild(bar);
          }

          cardsEl.appendChild(el);
        }
      }

      async function loadBoard() {
        try {
          const res = await fetch('/api/board');
          if (!res.ok) return;
          const data = await res.json();
          if (!data.ok) return;
          cachedItems = data.items || [];
          cachedCounts = data.counts || cachedCounts;
          renderTabs();
          renderCards();
        } catch {
          // Ignore transient network blips
        }
      }

      adminToggleBtn.onclick = () => adminBar.classList.toggle('open');
      adminLoginBtn.onclick = async () => {
        const val = adminTokenInput.value.trim();
        if (val) sessionStorage.setItem(TOKEN_KEY, val);
        else sessionStorage.removeItem(TOKEN_KEY);
        await verifyAdmin(false);
      };
      adminLogoutBtn.onclick = () => {
        sessionStorage.removeItem(TOKEN_KEY);
        isAdmin = false;
        adminAuthor = '';
        renderAdminState();
        renderCards();
        showToast('Вы вышли из режима админа');
      };

      submitForm.onsubmit = async (e) => {
        e.preventDefault();
        const message = messageInput.value.trim();
        if (message.length < 3) {
          showToast('Напишите чуть подробнее (минимум 3 символа)');
          return;
        }
        const author = authorInput.value.trim() || 'Гость';
        localStorage.setItem(AUTHOR_KEY, author);
        submitBtn.disabled = true;
        try {
          const res = await fetch('/api/board', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ author, category: categoryInput.value, message }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            showToast(res.status === 429 ? 'Слишком часто — подождите немного перед новой заявкой' : 'Ошибка отправки');
            return;
          }
          messageInput.value = '';
          showToast('Заявка #' + (data.item && data.item.id ? data.item.id : '') + ' отправлена на рассмотрение!');
          await loadBoard();
        } finally {
          submitBtn.disabled = false;
        }
      };

      refreshBtn.onclick = () => loadBoard();

      if (sessionStorage.getItem(TOKEN_KEY) || readGameAdminBearer() || !REQUIRES_TOKEN) {
        void verifyAdmin(true);
      } else {
        renderAdminState();
      }
      void loadBoard();
      setInterval(() => { if (!document.hidden) void loadBoard(); }, 5000);
    })();
  </script>
</body>
</html>`;
}
