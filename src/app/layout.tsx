import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { MarsStoreProvider } from '@/lib/mars-store';
import { HubStoreProvider } from '@/lib/hub-store';
import { AppShell } from '@/components/AppShell';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
});

export const metadata: Metadata = {
  title: 'Mars Hub — Jadwal, Stok Opname & Gudang Mars Coffee',
  description:
    'Portal operasional terintegrasi Mars Coffee: Jadwal Shift Bar & Kitchen, Stok Opname, dan Gudang & Belanja.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" data-theme="light" className={`${plusJakarta.variable} h-full antialiased`}>
      <body className="min-h-full">
        <MarsStoreProvider>
          <HubStoreProvider>
            <AppShell>{children}</AppShell>
          </HubStoreProvider>
        </MarsStoreProvider>
      </body>
    </html>
  );
}
