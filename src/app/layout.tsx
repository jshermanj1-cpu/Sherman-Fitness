import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
// Link previews are public, so they never name the team or anyone in it.
export const metadata: Metadata = { title: 'Today’s workout · Team Daily', description: 'One short challenge a day. Pick any level and go at your own pace.', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#fbf8f2' };
export default ({ children }: { children: ReactNode }) => <html lang="en"><body>{children}</body></html>;
