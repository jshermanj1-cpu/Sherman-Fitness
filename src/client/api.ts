export class ApiError extends Error {
  constructor(public code: string, message: string, public extra: Record<string, any>) { super(message); }
}
/** No answer from the server. The change may or may not have been saved. */
export class OfflineError extends Error { constructor() { super('You seem to be offline. Reconnect and try again.'); } }

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  let res: Response, data: any;
  try {
    res = await fetch(`/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal: AbortSignal.timeout(20_000),
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    data = await res.json();
  } catch { throw new OfflineError(); }
  if (res.status >= 500) throw data?.error?.code === 'mail_failed' ? new ApiError('mail_failed', data.error.message, {}) : new OfflineError();
  if (!res.ok) { const { code, message, ...extra } = data.error; throw new ApiError(code, message, extra); }
  return data;
}
export const words = (e: unknown) => (e instanceof ApiError || e instanceof OfflineError ? e.message : 'Something went wrong. Please try again.');

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    (document.querySelector('dialog[open]') ?? document.body).append(t);
    t.select();
    try { return document.execCommand('copy'); } catch { return false; } finally { t.remove(); }
  }
}
