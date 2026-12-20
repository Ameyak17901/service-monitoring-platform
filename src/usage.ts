import { readFile } from 'node:fs/promises';

export const SERVICE_IDS = [
  'auth-api',
  'payments-api',
  'search',
  'notifications',
  'reports',
  'media-resize',
  'web-gateway',
  'ledger',
] as const;

export type ServiceId = (typeof SERVICE_IDS)[number];
export type Period = '7d' | '15d' | '30d';

export interface UsageRecord {
  date: string;
  service: ServiceId;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
}

interface AggregatedUsage {
  requests: number;
  errors: number;
  costUsd: number;
  maxObservedP95Ms: number | null;
}

export interface UsageResponse {
  period: Period;
  window: { startDate: string; endDate: string };
  filter: { service: ServiceId | null };
  services: readonly ServiceId[];
  summary: AggregatedUsage & { errorRate: number };
  byService: Array<AggregatedUsage & { service: ServiceId; errorRate: number }>;
  daily: Array<AggregatedUsage & { date: string; service: ServiceId }>;
}

const periodDays: Record<Period, number> = { '7d': 7, '15d': 15, '30d': 30 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeRecord(value: unknown, index: number): UsageRecord {
  if (!isRecord(value)) throw new Error(`Usage row ${index} must be an object`);
  const { date, service, region, requests, errors, p95_ms, cost_usd } = value;
  const parsedDate = typeof date === 'string' ? Date.parse(`${date}T00:00:00Z`) : Number.NaN;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== date) {
    throw new Error(`Usage row ${index} has an invalid date`);
  }
  if (typeof service !== 'string') throw new Error(`Usage row ${index} has an invalid service`);
  const canonicalService = service.toLowerCase();
  if (!SERVICE_IDS.includes(canonicalService as ServiceId)) throw new Error(`Usage row ${index} has an unknown service`);
  if (typeof region !== 'string' || region.length === 0) throw new Error(`Usage row ${index} has an invalid region`);
  if (!Number.isSafeInteger(requests) || (requests as number) < 0) throw new Error(`Usage row ${index} has invalid requests`);
  if (!Number.isSafeInteger(errors) || (errors as number) < 0) throw new Error(`Usage row ${index} has invalid errors`);
  const requestCount = requests as number;
  const errorCount = errors as number;
  if (errorCount > requestCount) throw new Error(`Usage row ${index} has more errors than requests`);
  if (p95_ms !== null && (typeof p95_ms !== 'number' || !Number.isFinite(p95_ms) || p95_ms < 0)) {
    throw new Error(`Usage row ${index} has an invalid p95_ms`);
  }
  if (typeof cost_usd !== 'number' || !Number.isFinite(cost_usd)) throw new Error(`Usage row ${index} has an invalid cost_usd`);
  return { date, service: canonicalService as ServiceId, region, requests: requestCount, errors: errorCount, p95_ms, cost_usd };
}

export async function loadUsageRecords(filePath: string): Promise<UsageRecord[]> {
  const raw: unknown = JSON.parse(await readFile(filePath, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('Usage data must be a JSON array');
  const seen = new Set<string>();
  const records: UsageRecord[] = [];
  raw.forEach((row, index) => {
    const normalized = normalizeRecord(row, index);
    const key = JSON.stringify(normalized);
    if (seen.has(key)) return;
    seen.add(key);
    records.push(normalized);
  });
  if (records.length === 0) throw new Error('Usage data must contain at least one record');
  return records;
}

function emptyMetrics(): AggregatedUsage {
  return { requests: 0, errors: 0, costUsd: 0, maxObservedP95Ms: null };
}

function addRecord(total: AggregatedUsage, row: UsageRecord): void {
  total.requests += row.requests;
  total.errors += row.errors;
  total.costUsd += row.cost_usd;
  if (row.p95_ms !== null && (total.maxObservedP95Ms === null || row.p95_ms > total.maxObservedP95Ms)) {
    total.maxObservedP95Ms = row.p95_ms;
  }
}

function roundedMetrics(value: AggregatedUsage): AggregatedUsage {
  return { ...value, costUsd: Math.round((value.costUsd + Number.EPSILON) * 100) / 100 };
}

function errorRate(errors: number, requests: number): number {
  return requests === 0 ? 0 : Math.round((errors / requests) * 1_000_000) / 1_000_000;
}

export function buildUsageResponse(
  allRecords: UsageRecord[],
  period: Period,
  service: ServiceId | null,
): UsageResponse {
  const endDate = allRecords.reduce((latest, row) => row.date > latest ? row.date : latest, allRecords[0]!.date);
  const end = new Date(`${endDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - (periodDays[period] - 1));
  const startDate = end.toISOString().slice(0, 10);
  const selected = allRecords.filter(row => row.date >= startDate && row.date <= endDate && (service === null || row.service === service));

  const summary = emptyMetrics();
  const serviceTotals = new Map<ServiceId, AggregatedUsage>();
  const dailyTotals = new Map<string, AggregatedUsage & { date: string; service: ServiceId }>();
  for (const row of selected) {
    addRecord(summary, row);
    const serviceTotal = serviceTotals.get(row.service) ?? emptyMetrics();
    addRecord(serviceTotal, row);
    serviceTotals.set(row.service, serviceTotal);
    const key = `${row.date}\0${row.service}`;
    const daily = dailyTotals.get(key) ?? { date: row.date, service: row.service, ...emptyMetrics() };
    addRecord(daily, row);
    dailyTotals.set(key, daily);
  }

  const serviceIds = service === null ? SERVICE_IDS : [service];
  const byService = serviceIds.map(id => {
    const metrics = roundedMetrics(serviceTotals.get(id) ?? emptyMetrics());
    return { service: id, ...metrics, errorRate: errorRate(metrics.errors, metrics.requests) };
  });
  const roundedSummary = roundedMetrics(summary);

  return {
    period,
    window: { startDate, endDate },
    filter: { service },
    services: SERVICE_IDS,
    summary: { ...roundedSummary, errorRate: errorRate(roundedSummary.errors, roundedSummary.requests) },
    byService,
    daily: [...dailyTotals.values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service))
      .map(row => ({ ...row, costUsd: roundedMetrics(row).costUsd })),
  };
}

export function parsePeriod(value: string | null): Period | null {
  if (value === null || value === '7d') return '7d';
  return value === '15d' || value === '30d' ? value : null;
}

export function parseService(value: string | null): ServiceId | null | undefined {
  if (value === null) return null;
  const canonical = value.toLowerCase();
  return SERVICE_IDS.includes(canonical as ServiceId) ? canonical as ServiceId : undefined;
}
