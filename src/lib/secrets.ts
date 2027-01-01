import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const key = (name: 'AUTH_SECRET' | 'CRON_SECRET') => {
  const v = process.env[name];
  if (v && v.length >= 16) return v;
  if (process.env.NODE_ENV === 'production') throw new Error(`${name} must be set to at least 16 characters in production`);
  return `development-only-${name}`;
};
export const token = (bytes = 24) => randomBytes(bytes).toString('base64url');
export const digest = (v: string) => createHash('sha256').update(v).digest('hex');
export const sign = (purpose: string, v: string) => createHmac('sha256', key('AUTH_SECRET')).update(`${purpose}\0${v}`).digest('base64url');
export const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export const cronSecret = () => key('CRON_SECRET');
export const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
