import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/lib/db';
import { at, freshDb, join, newTeam, Person, plusSeconds } from './helpers';

let db: Db;
beforeAll(async () => { db = await freshDb(); });

describe('sign-in codes', () => {
  it('expire, can be replaced after a minute, and stop after five wrong tries', async () => {
    at('2027-03-02T09:00:00Z');
    const p = new Person(); p.email = 'Mixed.Case@Example.test';
    const lower = () => { p.email = p.email.toLowerCase(); return p.code(); };
    await p.post('auth/code', { email: p.email });
    const first = lower();
    expect((await p.post('auth/code', { email: p.email })).data.error).toMatchObject({ code: 'wait', wait: 60 });
    plusSeconds(61);
    await p.post('auth/code', { email: p.email });
    const second = p.code();
    if (first !== second) expect((await p.post('auth/verify', { email: p.email, code: first })).data.error.code).toBe('bad_code');
    plusSeconds(600);
    expect((await p.post('auth/verify', { email: p.email, code: second })).data.error.code).toBe('code_expired');
    await p.post('auth/code', { email: p.email });
    const good = p.code(), wrong = good === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect((await p.post('auth/verify', { email: p.email, code: wrong })).data.error.code).toBe('bad_code');
    expect((await p.post('auth/verify', { email: p.email, code: good })).data.error.code).toBe('code_expired');
    plusSeconds(61); await p.post('auth/code', { email: p.email });
    expect((await p.post('auth/verify', { email: p.email, code: `${p.code().slice(0, 3)} ${p.code().slice(3)}` })).status).toBe(200);
    expect((await db.query('select code_hash from login_codes')).every((r) => !r.code_hash.includes(good))).toBe(true);
  });
  it('limits how many codes one address can request', async () => {
    at('2027-03-02T12:00:00Z');
    const p = new Person(); let last;
    for (let i = 0; i < 9; i++) { last = await p.post('auth/code', { email: p.email }); plusSeconds(61); }
    expect(last!.data.error.code).toBe('too_many');
  });
  it('asks for a fresh code before closing, handing over or deleting, and can end every session', async () => {
    at('2027-03-02T09:00:00Z');
    const { captain, invite, pid } = await newTeam(), p = await join(invite, 'Pat'); plusSeconds(3600);
    const id = (await captain.get(`t/${pid}/team`)).data.captain.members.find((m: any) => m.nickname === 'Pat').id;
    for (const [path, body] of [[`t/${pid}/close`, {}], [`t/${pid}/transfer`, { member: id }], ['account/delete', {}]] as const) expect((await captain.post(path, body)).data.error.code).toBe('confirm_needed');
    expect((await captain.post('auth/confirm-code')).data.email).toBe(captain.email);
    expect((await captain.post('auth/confirm', { code: captain.code() === '000000' ? '000001' : '000000' })).data.error.code).toBe('bad_code');
    expect((await captain.post('auth/confirm', { code: captain.code() })).status).toBe(200);
    expect((await captain.post(`t/${pid}/transfer`, { member: id })).status).toBe(200);
    const other = new Person(); other.email = p.email; plusSeconds(61); await other.signIn(); await p.post('auth/signout-all');
    expect((await other.get(`t/${pid}/team`)).status).toBe(401);
  });
  it('ends a session nobody has used for two months, but not one in use', async () => {
    at('2027-03-02T09:00:00Z'); const { captain, pid } = await newTeam(), day = 86_400;
    for (let i = 0; i < 3; i++) { plusSeconds(40 * day); expect((await captain.get(`t/${pid}/me`)).status).toBe(200); }
    plusSeconds(61 * day - 1); expect((await captain.get(`t/${pid}/me`)).status).toBe(401);
  });
  it('refuses requests from other sites', async () => {
    const p = new Person();
    expect((await p.call('POST', 'auth/signout', {}, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });
});

describe('joining', () => {
  it('suggests a free nickname and keeps the invitation usable', async () => {
    at('2027-03-02T09:00:00Z');
    const { invite, pid } = await newTeam(), p = new Person(); await p.signIn();
    const r = await p.post('join', { token: invite, nickname: ' SAM ' });
    expect(r.data.error).toMatchObject({ code: 'name_taken', suggestion: 'SAM 2' });
    expect((await p.post('join', { token: invite, nickname: 'SAM 2' })).status).toBe(200);
    expect((await p.post('join', { token: invite, nickname: 'Else' })).data).toMatchObject({ pid, already: true });
  });
  it('gives the same name to only one of two simultaneous joiners', async () => {
    const { invite } = await newTeam(), a = new Person(), b = new Person(); await a.signIn(); await b.signIn();
    const r = await Promise.all([a, b].map((p) => p.post('join', { token: invite, nickname: 'Twin' })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });
  it('rejects expired, revoked and unknown links', async () => {
    at('2027-03-02T09:00:00Z');
    const { captain, invite, pid } = await newTeam(), p = new Person(); await p.signIn();
    expect((await p.post('join', { token: 'nope', nickname: 'Pat' })).status).toBe(404);
    const fresh = (await captain.post(`t/${pid}/invite`, { revokeOthers: true })).data.url.split('/join/')[1];
    expect((await p.post('join', { token: invite, nickname: 'Pat' })).status).toBe(410);
    plusSeconds(7 * 86400);
    expect((await p.post('join', { token: fresh, nickname: 'Pat' })).status).toBe(410);
    expect((await db.query('select token_digest from invitations')).some((r) => r.token_digest === fresh)).toBe(false);
  });
  it('blocks a removed person from the old link but allows a new one', async () => {
    at('2027-03-02T09:00:00Z');
    const { captain, invite, pid } = await newTeam(), p = await join(invite, 'Pat');
    const id = (await captain.get(`t/${pid}/team`)).data.captain.members.find((m: any) => m.nickname === 'Pat').id;
    plusSeconds(60); await captain.post(`t/${pid}/remove`, { member: id });
    expect((await p.get(`t/${pid}/team`)).status).toBe(403);
    expect((await p.post('join', { token: invite, nickname: 'Pat' })).status).toBe(403);
    plusSeconds(60); const fresh = (await captain.post(`t/${pid}/invite`)).data.url.split('/join/')[1];
    expect((await p.post('join', { token: fresh, nickname: 'Pat' })).status).toBe(200);
  });
});

describe('privacy', () => {
  it('shows outsiders today’s workout and nothing else', async () => {
    at('2027-03-02T09:00:00Z');
    const { captain, pid } = await newTeam(); await captain.finish(pid);
    for (const p of [new Person(), await (async () => { const x = new Person(); await x.signIn(); return x; })()]) {
      const t = (await p.get(`t/${pid}/today`)).data;
      expect(t.member).toBeNull(); expect(JSON.stringify(t)).not.toContain('Sam'); expect(t).not.toHaveProperty('goal');
      for (const path of ['team', 'progress', 'me', 'share']) expect([401, 403]).toContain((await p.get(`t/${pid}/${path}`)).status);
      expect([401, 403]).toContain((await p.finish(pid)).status);
    }
  });
  it('counts hidden members in the goal and nowhere else', async () => {
    at('2027-03-02T09:00:00Z');
    const { invite, pid } = await newTeam(), open = await join(invite, 'Open', true), shy = await join(invite, 'Shy');
    await open.finish(pid); await shy.finish(pid);
    const seen = (await open.get(`t/${pid}/team`)).data;
    expect(seen.goal.done).toBe(2); expect(JSON.stringify(seen)).not.toContain('Shy'); expect(JSON.stringify(seen)).not.toContain('@'); expect(seen.captain).toBeNull();
    const own = (await shy.get(`t/${pid}/team`)).data;
    expect(own.me).toMatchObject({ visible: false, week: 1 }); expect(own.boards.week.map((r: any) => r.nickname)).toEqual(['Open']);
  });
  it('keeps captain tools for captains', async () => {
    const { invite, pid } = await newTeam(), m = await join(invite, 'Mem');
    for (const [path, body] of [['invite', {}], ['target', { target: 5 }], ['close', {}], ['reminder', { purpose: 'captain', enabled: true, days: [1], time: '08:00' }], ['shared', {}]] as const) expect((await m.post(`t/${pid}/${path}`, body)).data.error.code).toBe('captain_only');
  });
});

describe('weekly goal', () => {
  it('is set after the first day, scaled, then frozen', async () => {
    at('2027-03-04T09:00:00Z'); // Thursday
    const { captain, invite, pid } = await newTeam(); await join(invite, 'Two'); await captain.finish(pid);
    const goal = async () => (await captain.get(`t/${pid}/today`)).data.member.goal;
    expect(await goal()).toMatchObject({ target: null, done: 1 });
    at('2027-03-05T09:00:00Z'); await join(invite, 'Three');
    expect(await goal()).toMatchObject({ target: 3, done: 1 }); // 3 × 2 people × 3 of 7 days, rounded up
    at('2027-03-08T09:00:00Z'); expect(await goal()).toMatchObject({ target: 9, done: 0 });
    await join(invite, 'Four'); expect((await goal()).target).toBe(9);
    await captain.post(`t/${pid}/target`, { target: 20 }); expect((await goal()).target).toBe(9);
    at('2027-03-15T09:00:00Z'); expect((await goal()).target).toBe(20);
    at('2027-03-22T09:00:00Z'); expect((await goal()).target).toBe(12);
    expect((await captain.get(`t/${pid}/team`)).data.past.map((p: any) => [p.target, p.done])).toEqual([[20, 0], [9, 0], [3, 1]]);
    expect((await captain.post(`t/${pid}/target`, { target: 0 })).status).toBe(400);
  });
});

describe('leaving', () => {
  it('keeps the team total, and the captain must hand over first', async () => {
    at('2027-03-02T09:00:00Z');
    const { captain, invite, pid } = await newTeam(), p = await join(invite, 'Pat', true); await p.finish(pid);
    expect((await captain.post(`t/${pid}/leave`)).data.error.code).toBe('captain_must_transfer');
    expect((await captain.post('account/delete')).data.error.code).toBe('captain_must_transfer');
    plusSeconds(60); await p.post(`t/${pid}/leave`);
    let t = (await captain.get(`t/${pid}/team`)).data;
    expect(t.goal.done).toBe(1); expect(t.boards.week).toEqual([]);
    plusSeconds(60); await p.post('join', { token: invite, nickname: 'Pat' });
    expect((await p.finish(pid)).data.totals.all).toBe(1); // rejoining can't earn the same day twice
    const id = (await captain.get(`t/${pid}/team`)).data.captain.members.find((m: any) => m.nickname === 'Pat').id;
    await captain.post(`t/${pid}/transfer`, { member: id });
    expect((await p.get(`t/${pid}/team`)).data.me.role).toBe('captain');
    await captain.finish(pid); expect((await captain.post('account/delete')).status).toBe(200);
    t = (await p.get(`t/${pid}/team`)).data; expect(t.goal.done).toBe(2);
    expect(await db.query('select 1 from accounts where email=$1', [captain.email])).toEqual([]);
    expect((await captain.get(`t/${pid}/team`)).status).toBe(401);
  });
  it('closing ends access', async () => {
    const { captain, pid } = await newTeam(); await captain.post(`t/${pid}/close`);
    expect((await captain.get(`t/${pid}/today`)).status).toBe(410);
  });
});
