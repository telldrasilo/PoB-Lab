import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {isolatedUpstreamEnvironment} from './child-env.mjs';

export class UpstreamClient {
  constructor({entry, env={}, timeoutMs=45000}) {
    if (!entry) throw new Error('UPSTREAM_NOT_CONFIGURED');
    this.entry = entry; this.env = env; this.timeoutMs = timeoutMs; this.seq = 0; this.pending = new Map();
  }
  async connect() {
    this.child = spawn(process.execPath, [this.entry], {env: isolatedUpstreamEnvironment(this.env), shell:false, windowsHide:true, stdio:['pipe','pipe','pipe']});
    this.child.stderr.on('data', () => {}); // Do not echo upstream diagnostics or sensitive paths.
    createInterface({input:this.child.stdout}).on('line', line => {
      let msg; try { msg = JSON.parse(line); } catch { return; }
      if (msg.id === undefined) return;
      const pending = this.pending.get(String(msg.id)); if (!pending) return;
      this.pending.delete(String(msg.id)); clearTimeout(pending.timer);
      msg.error ? pending.reject(new Error('UPSTREAM_RPC_ERROR')) : pending.resolve(msg.result);
    });
    this.child.on('error', () => this.rejectAll('UPSTREAM_SPAWN_ERROR'));
    this.child.on('exit', () => this.rejectAll('UPSTREAM_EXITED'));
    await this.request('initialize', {protocolVersion:'2025-03-26', capabilities:{}, clientInfo:{name:'pob-lab-gateway',version:'0.1.0'}});
    this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  }
  rejectAll(message) { for (const p of this.pending.values()) {clearTimeout(p.timer);p.reject(new Error(message));} this.pending.clear(); }
  request(method, params={}) {
    if (!this.child || this.child.exitCode !== null || !this.child.stdin.writable) return Promise.reject(new Error('UPSTREAM_UNAVAILABLE'));
    const id = ++this.seq;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => {this.pending.delete(String(id));reject(new Error('UPSTREAM_TIMEOUT'));this.child.kill();}, this.timeoutMs);
      this.pending.set(String(id), {resolve,reject,timer});
      this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n', (e) => {if(e){clearTimeout(timer);this.pending.delete(String(id));reject(new Error('UPSTREAM_WRITE_FAILED'));}});
    });
  }
  async tool(name, args={}) {
    const result = await this.request('tools/call',{name,arguments:args});
    if (result?.isError) throw new Error('UPSTREAM_TOOL_FAILED:'+name);
    return result;
  }
  async close() { this.rejectAll('UPSTREAM_CLOSED'); if(this.child && this.child.exitCode===null) this.child.kill(); }
}
