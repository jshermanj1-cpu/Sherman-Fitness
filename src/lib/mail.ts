import { now } from './clock';

export interface Mail { to: string; subject: string; text: string; html?: string; unsubscribe?: string }
/** `retry` is true only when the message certainly was not accepted. */
export class MailError extends Error { constructor(message: string, public retry: boolean) { super(message); } }

const holder = globalThis as unknown as { __outbox?: (Mail & { at: string })[]; __mailer?: (m: Mail) => Promise<void> };
/** Messages "sent" in development, readable at /dev/outbox. */
export const outbox = () => (holder.__outbox ??= []);
export function setMailer(fn?: (m: Mail) => Promise<void>) { holder.__mailer = fn; }

export async function sendMail(mail: Mail) {
  if (holder.__mailer) return holder.__mailer(mail);
  const url = process.env.SMTP_URL;
  if (!url) {
    if (process.env.NODE_ENV === 'production') throw new MailError('Email is not configured', true);
    outbox().unshift({ ...mail, at: now().toISOString() });
    outbox().length = Math.min(outbox().length, 50);
    return;
  }
  const { createTransport } = await import('nodemailer');
  const transport = createTransport(url, { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 } as any);
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html,
      headers: mail.unsubscribe ? { 'List-Unsubscribe': `<${mail.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined,
    });
  } catch (e) {
    const x = e as { code?: string; command?: string; responseCode?: number };
    // A failure while the message body was in flight may still have been delivered. Never risk a duplicate.
    const unclear = x.command === 'DATA' && !x.responseCode;
    const permanent = (x.responseCode ?? 0) >= 500 || x.code === 'EAUTH';
    throw new MailError(`smtp ${x.responseCode ?? x.code ?? 'error'}`, !unclear && !permanent);
  } finally { transport.close(); }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
/** Mail apps default to left-to-right, so every message states its direction. */
export const rtl = (html: string) => `<div dir="rtl" lang="he" style="font-family:sans-serif;font-size:18px;line-height:1.5;color:#10241d;max-width:520px;margin:auto;padding:24px;text-align:right">${html}</div>`;
export function buttonMail(lines: string[], button: string, href: string, footer: [string, string]) {
  return {
    text: `${lines.join('\n')}\n\n${button}: ${href}\n\n${footer[0]}: ${footer[1]}\n`,
    html: rtl(`${lines.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join('')}<p style="margin:24px 0"><a href="${esc(href)}" style="background:#0f3d31;color:#fff;padding:14px 24px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">${esc(button)}</a></p><p style="font-size:14px"><a href="${esc(footer[1])}" style="color:#10241d">${esc(footer[0])}</a></p>`),
  };
}
