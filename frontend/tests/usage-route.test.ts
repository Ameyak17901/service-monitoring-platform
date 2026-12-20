import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@clerk/nextjs/server', () => ({ auth: authMock }));

import { GET } from '@/app/api/usage/route';

describe('usage proxy route', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('rejects requests without a signed-in Clerk user', async () => {
    authMock.mockResolvedValueOnce({ userId: null });
    const response = await GET(new NextRequest('http://localhost/api/usage?period=7d'));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
  });

  it('forwards only filters to the backend and keeps the token server-side', async () => {
    authMock.mockResolvedValueOnce({ userId: 'user_123' });
    vi.stubEnv('USAGE_API_URL', 'https://usage.example.com');
    vi.stubEnv('USAGE_API_TOKEN', 'server-secret-token');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(new NextRequest('http://localhost/api/usage?period=15d&service=search&ignored=secret'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      new URL('https://usage.example.com/api/usage?period=15d&service=search'),
      expect.objectContaining({ headers: { authorization: 'Bearer server-secret-token' }, cache: 'no-store' }),
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns a safe unavailable response when the backend cannot be reached', async () => {
    authMock.mockResolvedValueOnce({ userId: 'user_123' });
    vi.stubEnv('USAGE_API_URL', 'https://usage.example.com');
    vi.stubEnv('USAGE_API_TOKEN', 'server-secret-token');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network failure')));

    const response = await GET(new NextRequest('http://localhost/api/usage'));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Usage service is temporarily unavailable.' });
  });
});
