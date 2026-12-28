import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { I18nProvider } from '../lib/i18n';
import { ThemePreferencesProvider } from '../lib/themePreferences';
import './globals.css';

// The same fonts as the back office (SIL Open Font License), kept here so a build needs no internet.
const geist = localFont({
  src: './fonts/geist-latin.woff2',
  variable: '--font-geist-sans',
  weight: '100 900',
  display: 'swap',
});
const geistMono = localFont({
  src: './fonts/geist-mono-latin.woff2',
  variable: '--font-geist-mono',
  weight: '100 900',
  display: 'swap',
});
const notoKhmer = localFont({
  src: './fonts/noto-sans-khmer.woff2',
  variable: '--font-khmer',
  weight: '100 900',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'RMS-BMC Waiter Tablet',
  description:
    'Waiter tablet POS workspace connected to the RMS-BMC Restaurant Management System.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'RMS Waiter',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#134E4A',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable} ${notoKhmer.variable}`}
      suppressHydrationWarning
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--pos-bg)] text-zinc-950 antialiased selection:bg-brand-900 selection:text-white"
      >
        <I18nProvider>
          <ThemePreferencesProvider>{children}</ThemePreferencesProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
