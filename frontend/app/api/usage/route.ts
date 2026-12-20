import { auth } from '@clerk/nextjs/server';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const apiUrl = process.env.USAGE_API_URL;
  const token = process.env.USAGE_API_TOKEN;
  if (!apiUrl || !token) {
    return NextResponse.json({ error: 'Usage service is not configured.' }, { status: 503 });
  }

  try {
    const target = new URL('/api/usage', apiUrl);
    for (const key of ['period', 'service']) {
      const value = request.nextUrl.searchParams.get(key);
      if (value !== null) target.searchParams.set(key, value);
    }
    const upstream = await fetch(target, {
      headers: { authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    const body = await upstream.text();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Usage service is temporarily unavailable.' }, { status: 503 });
  }
}
