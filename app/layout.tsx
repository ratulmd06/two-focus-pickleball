import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Two Focus · Pickleball',
  description: 'Less thinking. Better drilling. Your private pickleball practice.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Two Focus', statusBarStyle: 'default' },
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
};
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f7f8f2',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
