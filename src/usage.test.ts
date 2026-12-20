import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildUsageResponse, loadUsageRecords, parsePeriod, parseService, SERVICE_IDS, type UsageRecord } from './usage.js';
import { createUsageServer } from './server.js';

const fixturePath = fileURLToPath(new URL('../service-usage.json', import.meta.url));
const fixtureRecords = await loadUsageRecords(fixturePath);

test('loads all services, normalizes service casing, and removes exact duplicate rows', async () => {
  const text = await readFile(fixturePath, 'utf8');
  const raw = JSON.parse(text) as unknown[];
  assert.equal(raw.length, 241);
  assert.equal(fixtureRecords.length, 240);
  assert.deepEqual(new Set(fixtureRecords.map(row => row.service)), new Set(SERVICE_IDS));
  assert.equal(fixtureRecords.filter(row => row.date === '2026-10-19' && row.service === 'payments-api').length, 2);
});

test('builds inclusive 7, 15, and 30 day windows ending at the latest data date', () => {
  for (const [period, start] of [['7d', '2026-10-24'], ['15d', '2026-10-16'], ['30d', '2026-10-01']] as const) {
    const result = buildUsageResponse(fixtureRecords, period, null);
    assert.deepEqual(result.window, { startDate: start, endDate: '2026-10-30' });
    assert.equal(result.byService.length, 8);
  }
});

test('combines normalized service/day collisions and labels latency as maximum observed', () => {
  const result = buildUsageResponse(fixtureRecords, '30d', 'payments-api');
  const collision = result.daily.find(row => row.date === '2026-10-19' && row.service === 'payments-api');
  assert.ok(collision);
  assert.equal(collision.requests, 683433);
  assert.equal(collision.errors, 1182);
  assert.equal(collision.costUsd, 244.01);
  assert.equal(collision.maxObservedP95Ms, 183);
  assert.equal(result.byService.length, 1);
});

test('returns zero totals for an empty service window and preserves null latency', () => {
  const records: UsageRecord[] = [{
    date: '2026-10-30', service: 'auth-api', region: 'ap-south-1', requests: 0, errors: 0, p95_ms: null, cost_usd: 0,
  }];
  const result = buildUsageResponse(records, '7d', null);
  assert.equal(result.summary.errorRate, 0);
  assert.equal(result.summary.maxObservedP95Ms, null);
  assert.equal(result.daily[0]?.maxObservedP95Ms, null);

  const empty = buildUsageResponse(records, '7d', 'ledger');
  assert.equal(empty.summary.requests, 0);
  assert.equal(empty.summary.errorRate, 0);
  assert.deepEqual(empty.daily, []);
});

test('validates period and service filters', () => {
  assert.equal(parsePeriod(null), '7d');
  assert.equal(parsePeriod('15d'), '15d');
  assert.equal(parsePeriod('30d'), '30d');
  assert.equal(parsePeriod('month'), null);
  assert.equal(parseService('PAYMENTS-API'), 'payments-api');
  assert.equal(parseService('unknown'), undefined);
});

test('requires bearer auth and rejects invalid query values', async t => {
  const token = 'a'.repeat(40);
  const server = createUsageServer(token, fixtureRecords);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api/usage`;

  const unauthorized = await fetch(base);
  assert.equal(unauthorized.status, 401);
  assert.deepEqual(await unauthorized.json(), { error: 'Unauthorized' });

  const invalidToken = await fetch(base, { headers: { authorization: `Bearer ${'b'.repeat(40)}` } });
  assert.equal(invalidToken.status, 401);

  const invalidPeriod = await fetch(`${base}?period=90d`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(invalidPeriod.status, 400);

  const invalidService = await fetch(`${base}?service=unknown`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(invalidService.status, 400);

  const filtered = await fetch(`${base}?period=7d&service=search`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(filtered.status, 200);
  const body = await filtered.json() as { filter: { service: string }; byService: Array<{ service: string }> };
  assert.equal(body.filter.service, 'search');
  assert.deepEqual(body.byService.map(row => row.service), ['search']);
});

test('serves an unauthenticated minimal health check for hosting probes', async t => {
  const server = createUsageServer('a'.repeat(40), fixtureRecords);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const response = await fetch(`http://127.0.0.1:${address.port}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});
