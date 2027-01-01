import { randomUUID } from 'node:crypto';
import { setClock } from '@/lib/clock';
import { openLocal, openPostgres, setDb, type Db } from '@/lib/db';
import { outbox } from '@/lib/mail';
import { SCHEMA } from '@/lib/schema';
import { handle } from '@/server/api';

/** In-memory database by default; a private schema on real PostgreSQL when TEST_DATABASE_URL is set. */
export async function freshDb(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  let db: Db;
  if (url) {
    const schema = `t_${randomUUID().replace(/-/g, '')}`, admin = await openPostgres(url);
    await admin.query(`create schema ${schema}`);
    await admin.close();
    db = await openPostgres(url, schema);
    await db.query(SCHEMA);
  } else db = await openLocal();
  setDb(db);
  return db;
}
let current = new Date();
export const at = (iso: string) => { current = new Date(iso); setClock(() => current); };
export const plusSeconds = (n: number) => { current = new Date(current.getTime() + n * 1000); setClock(() => current); };

let people = 0;
export class Person {
  cookie = '';
  email = `person${++people}-${randomUUID().slice(0, 6)}@example.test`;
  ip = `10.0.${people >> 8}.${people & 255}`;
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await handle(new Request(`https://team.test/api/${path}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { cookie: this.cookie, 'x-forwarded-for': this.ip, 'sec-fetch-site': 'same-origin', ...headers },
    }));
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    return { status: res.status, data: (await res.json()) as any };
  }
  get(path: string) { return this.call('GET', path); }
  post(path: string, body: unknown = {}) { return this.call('POST', path, body); }
  code() { return outbox().find((m) => m.to === this.email)!.text.match(/\d{6}/)![0]; }
  async signIn() {
    const r = await this.post('auth/code', { email: this.email });
    if (r.status !== 200) throw new Error(JSON.stringify(r.data));
    return this.post('auth/verify', { email: this.email, code: this.code() });
  }
  /** The request body a finished checklist sends. */
  async finishBody(pid: string, level: 1 | 2 | 3 = 1, useEasier = false) {
    const t = (await this.get(`t/${pid}/today`)).data;
    return {
      day: t.day, version: t.challenge.version, level, revision: t.member?.result.revision ?? 0, key: randomUUID(),
      items: t.challenge.snapshot.levels[level - 1].map((i: any) => ({ exerciseId: i.exerciseId, alt: useEasier ? i.alternatives[0].exerciseId : null, done: true })),
    };
  }
  async finish(pid: string, level: 1 | 2 | 3 = 1, useEasier = false) { return this.post(`t/${pid}/finish`, await this.finishBody(pid, level, useEasier)); }
}
export async function newTeam(zone = 'Europe/London', nickname = 'Sam') {
  const captain = new Person();
  await captain.signIn();
  const r = await captain.post('teams', { name: 'Northside Crew', zone, nickname, visible: false });
  if (r.status !== 200) throw new Error(JSON.stringify(r.data));
  return { captain, pid: r.data.pid as string, invite: (r.data.invite.url as string).split('/join/')[1] };
}
export async function join(invite: string, nickname: string, visible = false) {
  const p = new Person();
  await p.signIn();
  const r = await p.post('join', { token: invite, nickname, visible });
  if (r.status !== 200) throw new Error(JSON.stringify(r.data));
  return p;
}
