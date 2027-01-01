import type { MetadataRoute } from 'next';
/** No start_url on purpose: the icon then opens the page it was added from, which is the group's own workout. */
export default (): MetadataRoute.Manifest => ({
  name: 'האימון היומי', short_name: 'האימון היומי', lang: 'he', dir: 'rtl', display: 'browser', background_color: '#f3f6fc', theme_color: '#1f4fd1',
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
});
