import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Rubik } from 'next/font/google';
import './globals.css';

// Fetched once at build time and served from our own address, so visitors never contact Google.
const font = Rubik({ subsets: ['hebrew', 'latin'], variable: '--font', display: 'swap' });
// Link previews are public, so they never name the team or anyone in it.
export const metadata: Metadata = { title: 'האימון היומי', description: 'אתגר קצר אחד ביום. בוחרים רמה ומתקדמים בקצב שלכם.', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0f3d31' };
export default ({ children }: { children: ReactNode }) => <html lang="he" dir="rtl" className={font.variable}><body>{children}</body></html>;
