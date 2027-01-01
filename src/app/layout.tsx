import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
// Link previews are public, so they never name the team or anyone in it.
export const metadata: Metadata = { title: 'האימון היומי', description: 'אתגר קצר אחד ביום. בוחרים רמה ומתקדמים בקצב שלכם.', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f3f6fc' };
export default ({ children }: { children: ReactNode }) => <html lang="he" dir="rtl"><body>{children}</body></html>;
