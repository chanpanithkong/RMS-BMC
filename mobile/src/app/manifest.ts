import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RMS-BMC Waiter Tablet',
    short_name: 'RMS Waiter',
    description:
      'Waiter tablet POS workspace connected to the RMS-BMC Restaurant Management System.',
    start_url: '/',
    display: 'fullscreen',
    orientation: 'landscape',
    background_color: '#F4F4F2',
    theme_color: '#064E3B',
  };
}
