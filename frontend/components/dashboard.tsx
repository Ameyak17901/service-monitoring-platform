'use client';

import { useEffect, useMemo, useState } from 'react';
import { UserButton } from '@clerk/nextjs';
import { Activity, CircleDollarSign, Clock3, TriangleAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SERVICE_IDS, type Period, type ServiceId, type UsageResponse } from '@/lib/usage-types';

const serviceColors = ['#5965e8', '#18a999', '#e6a83a', '#e17769', '#8f67c9', '#3989c9', '#d36a9e', '#6eaa58'];
const periodOptions: Array<{ value: Period; label: string }> = [
  { value: '7d', label: '7 days' },
  { value: '15d', label: '15 days' },
  { value: '30d', label: '30 days' },
];
const numberFormat = new Intl.NumberFormat('en-US');
const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });

function formatDate(value: string, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options ?? { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`));
}

function titleCase(value: string): string {
  return value.split('-').map(part => part === 'api' ? 'API' : part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

export default function Dashboard() {
  const [period, setPeriod] = useState<Period>('7d');
  const [service, setService] = useState<ServiceId | 'all'>('all');
  const [data, setData] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadUsage() {
      setLoading(true);
      setError(null);
      setData(null);
      const params = new URLSearchParams({ period });
      if (service !== 'all') params.set('service', service);
      try {
        const response = await fetch(`/api/usage?${params}`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) {
          const body = await response.json().catch(() => null) as { error?: string } | null;
          throw new Error(body?.error ?? `Unable to load usage data (${response.status}).`);
        }
        setData(await response.json() as UsageResponse);
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setError(cause instanceof Error ? cause.message : 'Unable to load usage data.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadUsage();
    return () => controller.abort();
  }, [period, service, reload]);

  const chartData = useMemo(() => {
    if (!data) return [];
    const byDate = new Map<string, Record<string, string | number>>();
    for (const point of data.daily) {
      const row = byDate.get(point.date) ?? { date: point.date };
      row[point.service] = point.requests;
      byDate.set(point.date, row);
    }
    return [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [data]);

  const selectedServices = service === 'all' ? SERVICE_IDS : [service];
  const summary = data?.summary;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Signal Operations home">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span className="brand-name">Signal<span>/</span><small>OPERATIONS</small></span>
        </a>
        <div className="nav-label">WORKSPACE</div>
        <a className="nav-link active" href="#overview"><Activity size={17} /> Usage overview</a>
        <div className="sidebar-bottom">
          <div className="live-indicator"><span /> Data snapshot</div>
          <p>Reporting through<br /><strong>{data ? formatDate(data.window.endDate, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—'}</strong></p>
        </div>
      </aside>

      <section className="main-column" id="overview">
        <header className="topbar">
          <div className="breadcrumb">Operations <span>/</span> Usage</div>
          <div className="user-area"><span>Operations lead</span><UserButton /></div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <p className="eyebrow">SERVICE INTELLIGENCE</p>
              <h1>Usage overview</h1>
              <p className="subtitle">Track activity, reliability, and spend across your services.</p>
            </div>
            <div className="filters" aria-label="Usage filters">
              <label className="service-select-label" htmlFor="service-filter">Service</label>
              <select id="service-filter" value={service} onChange={event => setService(event.target.value as ServiceId | 'all')}>
                <option value="all">All services</option>
                {SERVICE_IDS.map(id => <option value={id} key={id}>{titleCase(id)}</option>)}
              </select>
              <div className="period-picker" role="group" aria-label="Time period">
                {periodOptions.map(option => (
                  <button key={option.value} type="button" className={period === option.value ? 'selected' : ''}
                    aria-pressed={period === option.value} onClick={() => setPeriod(option.value)}>
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {data && <p className="date-range">{formatDate(data.window.startDate, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} — {formatDate(data.window.endDate, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} <span>· Inclusive dates</span></p>}

          {error && <div className="notice error-notice" role="alert"><TriangleAlert size={18} />{error}<button type="button" onClick={() => setReload(value => value + 1)}>Retry</button></div>}

          <section className={`metric-grid ${loading ? 'is-loading' : ''}`} aria-label="Usage summary" aria-busy={loading}>
            <MetricCard label="Total requests" value={summary ? numberFormat.format(summary.requests) : '—'} detail="Across selected services" icon={<Activity size={17} />} tone="indigo" />
            <MetricCard label="Total errors" value={summary ? numberFormat.format(summary.errors) : '—'} detail="Failed requests in window" icon={<TriangleAlert size={17} />} tone="coral" />
            <MetricCard label="Error rate" value={summary ? percentFormat.format(summary.errorRate) : '—'} detail="Errors divided by requests" icon={<TriangleAlert size={17} />} tone="coral" />
            <MetricCard label="Total spend" value={summary ? currencyFormat.format(summary.costUsd) : '—'} detail="USD for selected window" icon={<CircleDollarSign size={17} />} tone="mint" />
            <MetricCard label="Max observed p95" value={summary?.maxObservedP95Ms === null || summary?.maxObservedP95Ms === undefined ? '—' : `${numberFormat.format(summary.maxObservedP95Ms)} ms`} detail="Highest reported daily p95" icon={<Clock3 size={17} />} tone="amber" />
          </section>

          <section className="panel chart-panel" aria-labelledby="usage-chart-title" aria-busy={loading}>
            <div className="panel-heading">
              <div><h2 id="usage-chart-title">Daily request volume</h2><p>Request activity by service</p></div>
              <span className="panel-period">Last {periodOptions.find(item => item.value === period)?.label.toLowerCase()}</span>
            </div>
            {loading ? <div className="chart-placeholder" aria-label="Loading chart" /> : chartData.length === 0 ? <EmptyState /> : (
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }} barCategoryGap="24%">
                    <CartesianGrid stroke="#edf0f5" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={(date: string) => formatDate(date)} tickLine={false} axisLine={false} tick={{ fill: '#8790a2', fontSize: 11 }} minTickGap={22} />
                    <YAxis tickFormatter={(value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}m` : value >= 1_000 ? `${Math.round(value / 1_000)}k` : String(value)} tickLine={false} axisLine={false} tick={{ fill: '#8790a2', fontSize: 11 }} width={48} />
                    <Tooltip labelFormatter={label => typeof label === 'string' ? formatDate(label, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : label} formatter={(value, name) => [numberFormat.format(Number(value ?? 0)), titleCase(String(name))]} cursor={{ fill: '#f4f5fa' }} contentStyle={{ border: '1px solid #e7eaf1', borderRadius: 10, boxShadow: '0 8px 24px #1b244014' }} />
                    {selectedServices.length > 1 && <Legend formatter={(value: string) => titleCase(value)} verticalAlign="top" align="right" height={34} iconType="circle" iconSize={7} />}
                    {selectedServices.map(id => <Bar key={id} dataKey={id} name={id} stackId="requests" fill={serviceColors[SERVICE_IDS.indexOf(id)]} radius={selectedServices.length === 1 ? [4, 4, 0, 0] : undefined} maxBarSize={28} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="panel table-panel" aria-labelledby="service-table-title" aria-busy={loading}>
            <div className="panel-heading table-heading"><div><h2 id="service-table-title">Service breakdown</h2><p>Performance and cost for this period</p></div><span className="service-count">{data?.byService.length ?? 0} services</span></div>
            {loading ? <div className="table-placeholder" aria-label="Loading service breakdown" /> : !data || data.byService.length === 0 ? <EmptyState /> : (
              <div className="table-scroll">
                <table>
                  <thead><tr><th>Service</th><th>Requests</th><th>Errors</th><th>Error rate</th><th>Max p95</th><th className="align-right">Spend</th></tr></thead>
                  <tbody>{data.byService.map(row => (
                    <tr key={row.service}>
                      <td><span className="service-name"><span className="service-dot" style={{ backgroundColor: serviceColors[SERVICE_IDS.indexOf(row.service)] }} />{titleCase(row.service)}</span></td>
                      <td>{numberFormat.format(row.requests)}</td>
                      <td>{numberFormat.format(row.errors)}</td>
                      <td><span className={`rate-pill ${row.errorRate > 0.01 ? 'rate-high' : 'rate-ok'}`}>{percentFormat.format(row.errorRate)}</span></td>
                      <td>{row.maxObservedP95Ms === null ? '—' : `${numberFormat.format(row.maxObservedP95Ms)} ms`}</td>
                      <td className="align-right">{currencyFormat.format(row.costUsd)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {!loading && data && data.daily.length > 0 && <p className="latency-note"><span><Clock3 size={14} /> p95 figures show the maximum supplied daily p95 within the period.</span><span>Missing latency values are shown as —.</span></p>}
          </section>
          <footer className="page-footer">Usage reporting <span>·</span> Values reflect the available data snapshot.</footer>
        </div>
      </section>
    </main>
  );
}

function MetricCard({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: React.ReactNode; tone: string }) {
  return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><p>{label}</p><strong>{value}</strong><span>{detail}</span></article>;
}

function EmptyState() {
  return <div className="empty-state"><div className="empty-icon"><Activity size={20} /></div><strong>No usage data for this selection</strong><span>Try another time period or service.</span></div>;
}
