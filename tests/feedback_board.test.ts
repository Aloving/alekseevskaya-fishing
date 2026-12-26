import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { InMemorySessionStore } from '../server/inMemorySessionStore';
import { createAppHandler } from '../server/router';

interface Box {
  readonly baseUrl: string;
  readonly close: () => Promise<void>;
}

const ADMIN_TOKEN = 'test-feedback-board-admin-secret-token-2026';
const openBoxes: Box[] = [];

async function startBox(): Promise<Box> {
  const store = new InMemorySessionStore();
  const handler = createAppHandler(store, {
    adminToken: ADMIN_TOKEN,
    failClosedAdmin: true,
    corsOrigin: '*',
    authGuard: false,
  });
  const server: Server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const box: Box = {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  openBoxes.push(box);
  return box;
}

afterEach(async () => {
  while (openBoxes.length > 0) {
    await openBoxes.pop()!.close();
  }
});

describe('Co-creation Feedback Board (/board & /api/board)', () => {
  it('serves the /board HTML page with CSP headers and guest + admin UI', async () => {
    const { baseUrl } = await startBox();
    const res = await fetch(`${baseUrl}/board`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    const html = await res.text();
    expect(html).toContain('Доска идей и правок');
    expect(html).toContain('/api/board');
    expect(html).toContain('/api/admin/board/');
  });

  it('allows guests to submit ideas strictly in `new` status and enforces admin approval workflow', async () => {
    const { baseUrl } = await startBox();

    // Guest submits a suggestion (even trying to inject status: 'approved' must stay 'new')
    const subRes = await fetch(`${baseUrl}/api/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        author: 'Тестер Иван',
        category: 'ui',
        message: 'Сделайте кнопку быстрого сброса приманки в инвентаре',
        status: 'approved',
      }),
    });
    expect(subRes.status).toBe(201);
    const subData = (await subRes.json()) as { ok: boolean; item: { id: number; status: string; author: string; category: string } };
    expect(subData.ok).toBe(true);
    expect(subData.item.status).toBe('new');
    expect(subData.item.author).toBe('Тестер Иван');
    expect(subData.item.category).toBe('ui');

    // Unauthenticated approval must be rejected with 401
    const unauthPatch = await fetch(`${baseUrl}/api/admin/board/${subData.item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved' }),
    });
    expect(unauthPatch.status).toBe(401);

    // Public list has 1 item in `new`, 0 in `approved`
    const listNew = await (await fetch(`${baseUrl}/api/board?status=approved`)).json() as {
      ok: boolean;
      items: unknown[];
      counts: Record<string, number>;
    };
    expect(listNew.ok).toBe(true);
    expect(listNew.items.length).toBe(0);
    expect(listNew.counts['new']).toBe(1);

    // Admin approves the task
    const approveRes = await fetch(`${baseUrl}/api/admin/board/${subData.item.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': ADMIN_TOKEN,
      },
      body: JSON.stringify({ status: 'approved' }),
    });
    expect(approveRes.status).toBe(200);
    const approvedData = (await approveRes.json()) as {
      ok: boolean;
      item: { status: string; approvedBy: string };
    };
    expect(approvedData.item.status).toBe('approved');
    expect(approvedData.item.approvedBy.length).toBeGreaterThan(0);

    // Polling ?status=approved (ready for future /schedule) now returns the approved item
    const approvedFeed = await (await fetch(`${baseUrl}/api/board?status=approved`)).json() as {
      ok: boolean;
      items: Array<{ id: number; status: string }>;
      counts: Record<string, number>;
    };
    expect(approvedFeed.items.length).toBe(1);
    expect(approvedFeed.items[0]!.id).toBe(subData.item.id);
    expect(approvedFeed.counts['approved']).toBe(1);

    // Admin transitions to deployed with a release note
    const deployRes = await fetch(`${baseUrl}/api/admin/board/${subData.item.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': ADMIN_TOKEN,
      },
      body: JSON.stringify({ status: 'deployed', adminNote: 'Добавили кнопку, обновите страницу!' }),
    });
    expect(deployRes.status).toBe(200);
    const deployedData = (await deployRes.json()) as {
      ok: boolean;
      item: { status: string; adminNote: string };
    };
    expect(deployedData.item.status).toBe('deployed');
    expect(deployedData.item.adminNote).toContain('обновите страницу');

    // Admin can delete test items
    const delRes = await fetch(`${baseUrl}/api/admin/board/${subData.item.id}`, {
      method: 'DELETE',
      headers: { 'X-Admin-Token': ADMIN_TOKEN },
    });
    expect(delRes.status).toBe(200);
    const afterDel = await (await fetch(`${baseUrl}/api/board`)).json() as { items: unknown[] };
    expect(afterDel.items.length).toBe(0);
  });

  it('rate-limits rapid guest submissions from the same IP', async () => {
    const { baseUrl } = await startBox();
    let got429 = false;
    for (let i = 0; i < 12; i++) {
      const r = await fetch(`${baseUrl}/api/board`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `Тестовая идея номер ${i + 1}` }),
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
      expect(r.status).toBe(201);
    }
    expect(got429).toBe(true);
  });
});
