import type { Metadata } from 'next';
import { I18nProvider } from '../lib/i18n';
import { ThemePreferencesProvider } from '../lib/themePreferences';
import './globals.css';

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--pos-bg)] text-zinc-950 antialiased selection:bg-emerald-900 selection:text-white"
      >
        <I18nProvider>
          <ThemePreferencesProvider>{children}</ThemePreferencesProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
