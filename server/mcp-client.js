// Minimal MCP client over stdio (JSON-RPC 2.0, newline-delimited), no dependencies.
// Starts the MCP server once and reuses it; restarts it after a crash or timeout.
import { spawn } from 'node:child_process';

export class McpError extends Error {}

export class McpStdioClient {
  constructor({ command, args = [], env = process.env, startupTimeoutMs = 120000, log = () => {} }) {
    Object.assign(this, { command, args, env, startupTimeoutMs, log });
    this.child = null;
    this.ready = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  start() {
    if (this.ready) return this.ready;
    const child = spawn(this.command, this.args, { env: this.env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) this.#onMessage(line);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', text => this.log(`[mcp stderr] ${text.trimEnd()}`));
    const fail = error => this.#reset(error instanceof Error ? error : new McpError(String(error)));
    child.on('error', error => fail(new McpError(`Could not start MCP server: ${error.message}`)));
    child.on('exit', code => fail(new McpError(`MCP server exited (code ${code})`)));
    this.ready = this.#request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'nexthour-job-board', version: '1.0.0' }
    }, this.startupTimeoutMs).then(result => {
      this.#send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      return result;
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  async callTool(name, args, timeoutMs) {
    await this.start();
    const result = await this.#request('tools/call', { name, arguments: args }, timeoutMs);
    if (result?.isError) throw new McpError(result.content?.map(item => item.text).join(' ') || 'Tool error');
    if (result?.structuredContent && typeof result.structuredContent === 'object') {
      const data = result.structuredContent;
      return data.result && Object.keys(data).length === 1 ? data.result : data;
    }
    const text = result?.content?.find(item => item.type === 'text')?.text;
    try { return JSON.parse(text); } catch { throw new McpError('MCP tool returned no JSON result'); }
  }

  close() { this.#reset(new McpError('MCP client closed')); }

  #request(method, params, timeoutMs) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new McpError(`MCP ${method} timed out after ${timeoutMs} ms`));
        // A stuck server can block later calls, so start a fresh one next time.
        if (method !== 'initialize') this.#reset(new McpError('MCP server restarted after a timeout'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.#send({ jsonrpc: '2.0', id, method, params });
    });
  }

  #send(message) {
    try { this.child?.stdin.write(JSON.stringify(message) + '\n'); } catch (error) { this.#reset(error); }
  }

  #onMessage(line) {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new McpError(message.error.message || 'MCP error'));
    else entry.resolve(message.result);
  }

  #reset(error) {
    const child = this.child;
    this.child = null;
    this.ready = null;
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(error); }
    this.pending.clear();
    if (child && child.exitCode === null) child.kill();
  }
}
