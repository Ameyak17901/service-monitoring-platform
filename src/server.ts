import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildUsageResponse, loadUsageRecords, parsePeriod, parseService, type UsageRecord } from './usage.js';

const defaultDataPath = resolve(fileURLToPath(new URL('../service-usage.json', import.meta.url)));

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(body));
}

function hasValidToken(request: IncomingMessage, expectedToken: string): boolean {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(authorization.slice('Bearer '.length));
  const expected = Buffer.from(expectedToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function createUsageServer(token: string, records: UsageRecord[]): Server {
  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/health') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }
    if (request.method !== 'GET' || url.pathname !== '/api/usage') {
      sendJson(response, 404, { error: 'Not found' });
      return;
    }
    if (!hasValidToken(request, token)) {
      response.setHeader('www-authenticate', 'Bearer');
      sendJson(response, 401, { error: 'Unauthorized' });
      return;
    }

    const period = parsePeriod(url.searchParams.get('period'));
    if (period === null) {
      sendJson(response, 400, { error: 'Invalid period. Use 7d, 15d, or 30d.' });
      return;
    }
    const service = parseService(url.searchParams.get('service'));
    if (service === undefined) {
      sendJson(response, 400, { error: 'Invalid service. Use one of the supported service IDs.' });
      return;
    }
    sendJson(response, 200, buildUsageResponse(records, period, service));
  });
}

async function main(): Promise<void> {
  const token = process.env.USAGE_API_TOKEN;
  if (!token || token.length < 32) throw new Error('USAGE_API_TOKEN must be set to a random value of at least 32 characters');
  const dataPath = process.env.USAGE_DATA_PATH ?? defaultDataPath;
  const records = await loadUsageRecords(dataPath);
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535');
  const server = createUsageServer(token, records);
  server.listen(port, '0.0.0.0', () => console.log(`Service usage API listening on port ${port}`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`Failed to start service usage API: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exitCode = 1;
  });
}
