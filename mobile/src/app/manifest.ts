import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RMS-BMC Waiter Tablet',
    short_name: 'RMS Waiter',
    description:
      'Waiter tablet POS workspace connected to the RMS-BMC Restaurant Management System.',
    start_url: process.env.NEXT_PUBLIC_BASE_PATH || '/',
    display: 'fullscreen',
    orientation: 'landscape',
    background_color: '#F4F4F2',
    theme_color: '#064E3B',
    icons: [192, 512].map((size) => ({
      src: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
    })),
  };
}
