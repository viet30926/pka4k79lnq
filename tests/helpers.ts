import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { app } from '../worker/index';
import type { Env } from '../worker/env';

export interface TestContext {
  dispose: () => Promise<void>;
  env: Env;
  db: D1Database;
}

function splitSql(sql: string): string[] {
  return sql
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function createContext(setupToken: string | undefined = 'test-setup-token-123'): Promise<TestContext> {
  const proxy = await getPlatformProxy<{ DB: D1Database; UPLOADS: R2Bucket }>({
    configPath: join(process.cwd(), 'wrangler.jsonc'),
    persist: false,
  });
  const db = proxy.env.DB;
  const uploads = proxy.env.UPLOADS;
  const dir = join(process.cwd(), 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of splitSql(readFileSync(join(dir, file), 'utf8'))) {
      await db.prepare(stmt).run();
    }
  }
  const env = { DB: db, UPLOADS: uploads, SETUP_TOKEN: setupToken } as Env;
  return { dispose: proxy.dispose, env, db };
}

let ipCounter = 1;

/** A tiny cookie-aware API client that talks directly to the Hono app. */
export class Client {
  cookie = '';
  csrf = '';
  readonly ip = `203.0.113.${ipCounter++}`;
  constructor(private ctx: TestContext) {}

  async call(
    method: string,
    path: string,
    body?: unknown,
    opts: { csrf?: boolean; headers?: Record<string, string> } = {},
  ) {
    const headers: Record<string, string> = { 'CF-Connecting-IP': this.ip, ...(opts.headers ?? {}) };
    if (this.cookie) headers.Cookie = this.cookie;
    if (this.csrf && opts.csrf !== false) headers['X-CSRF-Token'] = this.csrf;
    let init: RequestInit = { method, headers };
    if (body instanceof FormData) init = { ...init, body };
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init = { ...init, body: JSON.stringify(body) };
    }
    const res = await app.fetch(new Request(`https://pka4lnq.eu.cc${path}`, init), this.ctx.env);
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const first = setCookie.split(';')[0]!;
      this.cookie = first.endsWith('=') ? '' : first;
    }
    const ct = res.headers.get('content-type') ?? '';
    const data = ct.includes('json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, data: data as any, headers: res.headers };
  }

  get(path: string) {
    return this.call('GET', path);
  }
  post(path: string, body?: unknown, opts?: { csrf?: boolean }) {
    return this.call('POST', path, body ?? {}, opts);
  }

  async login(username: string, password: string) {
    const res = await this.call('POST', '/api/auth/login', { username, password });
    if (res.status === 200) this.csrf = res.data.csrfToken;
    return res;
  }
}

export const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);

export function proofForm(payload: unknown, file?: { bytes?: Uint8Array; type?: string; name?: string }) {
  const form = new FormData();
  form.set('payload', JSON.stringify(payload));
  if (file) form.set('proof', new File([file.bytes ?? PNG_BYTES], file.name ?? 'proof.png', { type: file.type ?? 'image/png' }));
  return form;
}
