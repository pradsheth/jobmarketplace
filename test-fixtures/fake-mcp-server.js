// A stand-in MCP server for tests. MODE: ok | hang | crash | tool-error
import { createInterface } from 'node:readline';
const mode = process.argv[2] || 'ok';
if (mode === 'crash') process.exit(3);
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
createInterface({ input: process.stdin }).on('line', line => {
  const message = JSON.parse(line);
  if (message.method === 'initialize') reply(message.id, { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '0' } });
  if (message.method !== 'tools/call') return;
  if (mode === 'hang') return;
  if (mode === 'tool-error') return reply(message.id, { isError: true, content: [{ type: 'text', text: 'Overpass is down' }] });
  const data = { source: 'openstreetmap', restaurants: [{ name: 'Fake Diner', distance_miles: 0.1, osm_url: 'https://www.openstreetmap.org/node/2' }], echo: message.params };
  reply(message.id, { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
});
