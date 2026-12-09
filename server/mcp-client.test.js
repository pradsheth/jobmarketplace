import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { McpStdioClient } from './mcp-client.js';
import { searchRestaurants } from '../restaurants.js';

const fake = fileURLToPath(new URL('../test-fixtures/fake-mcp-server.js', import.meta.url));
const client = mode => new McpStdioClient({ command: process.execPath, args: [fake, mode], startupTimeoutMs: 5000 });

test('calls a tool over stdio and returns its structured result', async t => {
  const mcp = client('ok');
  t.after(() => mcp.close());
  const data = await mcp.callTool('search_nearby_restaurants', { location: '78701' }, 5000);
  assert.equal(data.restaurants[0].name, 'Fake Diner');
  assert.deepEqual(data.echo, { name: 'search_nearby_restaurants', arguments: { location: '78701' } });
});

for (const mode of ['hang', 'crash', 'tool-error']) {
  test(`search still returns results when the MCP server is ${mode === 'hang' ? 'stuck' : mode === 'crash' ? 'crashing' : 'returning a tool error'}`, async t => {
    const mcp = client(mode);
    t.after(() => mcp.close());
    const result = await searchRestaurants({ location: 'Austin, TX' }, { callTool: (name, args) => mcp.callTool(name, args, 300), timeoutMs: 1000 });
    assert.equal(result.fallback, true);
    assert.ok(result.restaurants.length > 0);
  });
}

test('reports a missing MCP command as a fallback, not a crash', async t => {
  const mcp = new McpStdioClient({ command: 'definitely-not-a-real-command-xyz', startupTimeoutMs: 2000 });
  t.after(() => mcp.close());
  const result = await searchRestaurants({ location: 'Austin, TX' }, { callTool: (name, args) => mcp.callTool(name, args, 500) });
  assert.equal(result.fallback, true);
  assert.match(result.reason, /Could not start MCP server/);
});
