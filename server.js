// NextHour dev server: serves the app and /api/restaurants, which calls the
// nearby-restaurants MCP server and falls back to a built-in list if it fails.
// No dependencies. Run with `npm start` (Node.js 18 or newer).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpStdioClient } from './server/mcp-client.js';
import { searchRestaurants } from './restaurants.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const timeoutMs = Number(process.env.NEARBY_RESTAURANTS_TIMEOUT_MS || 8000);
const defaultCommand = 'uvx --from git+https://github.com/pradsheth/mcp-servers#subdirectory=nearby-restaurants nearby-restaurants-mcp';
const command = (process.env.NEARBY_RESTAURANTS_MCP_COMMAND ?? defaultCommand).trim();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
const served = new Set(['index.html', 'app.js', 'core.js', 'restaurants.js', 'styles.css']);

// Keep the last good results for up to 200 searches in memory only (never Google Places results).
class BoundedCache extends Map {
  constructor(max) { super(); this.max = max; }
  set(key, value) {
    this.delete(key);
    super.set(key, value);
    if (this.size > this.max) this.delete(this.keys().next().value);
    return this;
  }
}
const cache = new BoundedCache(200);

const log = message => console.log(message);
let client = null;
if (command && command !== 'off') {
  const [bin, ...args] = command.split(/\s+/);
  client = new McpStdioClient({ command: bin, args, log });
  // Start early so the first search does not wait for uvx to download the server.
  client.start().then(() => log('nearby-restaurants MCP server ready'), error => log(`nearby-restaurants MCP server not available yet: ${error.message}`));
}
const callTool = client ? (name, args) => client.callTool(name, args, timeoutMs) : undefined;

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/restaurants' && req.method === 'GET') {
    const location = (url.searchParams.get('location') || '').slice(0, 200);
    const brand = (url.searchParams.get('brand') || '').slice(0, 100);
    send(res, 200, await searchRestaurants({ location, brand }, { callTool, timeoutMs, cache, log }));
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, { error: 'Method not allowed' }); return; }
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!served.has(name)) { send(res, 404, 'Not found', 'text/plain'); return; }
  try { send(res, 200, await readFile(join(root, name)), types[extname(name)] || 'application/octet-stream'); }
  catch { send(res, 404, 'Not found', 'text/plain'); }
});

server.listen(port, host, () => log(`NextHour running at http://${host === '127.0.0.1' ? 'localhost' : host}:${port}`));
const stop = () => { client?.close(); server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
