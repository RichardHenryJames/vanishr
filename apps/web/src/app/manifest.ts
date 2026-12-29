import { light } from '@irl/shared/tokens';
import type { MetadataRoute } from 'next';
import { en } from '@/i18n/messages/en';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: en.app.name,
    short_name: en.app.name,
    description: en.app.description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: light.background,
    theme_color: light.background,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
