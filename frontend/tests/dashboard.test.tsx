import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@clerk/nextjs', () => ({ UserButton: () => <div aria-label="User menu" /> }));
vi.mock('recharts', () => {
  const Container = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
  const Shape = () => null;
  return {
    Bar: Shape, BarChart: Container, CartesianGrid: Shape, Legend: Shape,
    ResponsiveContainer: Container, Tooltip: Shape, XAxis: Shape, YAxis: Shape,
  };
});

import Dashboard from '@/components/dashboard';

const usageData = {
  period: '7d',
  window: { startDate: '2026-10-24', endDate: '2026-10-30' },
  filter: { service: null },
  services: ['auth-api', 'payments-api', 'search', 'notifications', 'reports', 'media-resize', 'web-gateway', 'ledger'],
  summary: { requests: 3_001_000, errors: 30_010, errorRate: 0.01, costUsd: 532.25, maxObservedP95Ms: 431 },
  byService: [{ service: 'auth-api', requests: 3_001_000, errors: 30_010, errorRate: 0.01, costUsd: 532.25, maxObservedP95Ms: 431 }],
  daily: [{ date: '2026-10-30', service: 'auth-api', requests: 3_001_000, errors: 30_010, costUsd: 532.25, maxObservedP95Ms: 431 }],
};

function successfulResponse() {
  return new Response(JSON.stringify(usageData), { status: 200, headers: { 'content-type': 'application/json' } });
}

describe('usage dashboard', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(successfulResponse())));
  });

  it('renders summary values and service breakdown after loading', async () => {
    render(<Dashboard />);
    expect((await screen.findAllByText('3,001,000')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('1%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('$532.25').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('431 ms').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Service breakdown' })).toBeInTheDocument();
    expect(screen.getAllByText('Auth API').length).toBeGreaterThanOrEqual(1);
  });

  it('requests new data when period and service filters change', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.mocked(fetch);
    render(<Dashboard />);
    await screen.findAllByText('$532.25');

    await user.click(screen.getByRole('button', { name: '15 days' }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/usage?period=15d', expect.objectContaining({ cache: 'no-store' })));

    await user.selectOptions(screen.getByLabelText('Service'), 'search');
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/usage?period=15d&service=search', expect.objectContaining({ cache: 'no-store' })));
  });

  it('shows backend errors and allows retry', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Usage service is temporarily unavailable.' }), { status: 503 }));
    const user = userEvent.setup();
    render(<Dashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Usage service is temporarily unavailable.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect((await screen.findAllByText('$532.25')).length).toBeGreaterThanOrEqual(1);
  });
});
