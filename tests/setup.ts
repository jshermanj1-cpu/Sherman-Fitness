import { afterEach } from 'vitest';
import { setClock } from '@/lib/clock';
import { setMailer } from '@/lib/mail';
process.env.CONTENT_MODE = 'preview';
process.env.APP_URL = 'https://team.test';
afterEach(() => { setClock(null); setMailer(); });
