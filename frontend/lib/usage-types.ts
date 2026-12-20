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

export interface UsageMetrics {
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
  summary: UsageMetrics & { errorRate: number };
  byService: Array<UsageMetrics & { service: ServiceId; errorRate: number }>;
  daily: Array<UsageMetrics & { date: string; service: ServiceId }>;
}
