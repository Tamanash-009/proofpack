import './globals.css';
import type { ReactNode } from 'react';

export const metadata = {
  title: 'ProofPack — evidence packs for real work',
  description:
    'ProofPack turns project claims into an evidence pack: claims, attached proof, missing-proof checks, and a Markdown report plus ZIP you can hand to anyone. Everything runs in your browser.',
  manifest: '/manifest.webmanifest',
  applicationName: 'ProofPack',
  icons: { icon: '/icon.svg', apple: '/icons/icon-192.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#14150f',
};

const CSP = [
  "default-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta httpEquiv="Content-Security-Policy" content={CSP} />
      </head>
      <body>{children}</body>
    </html>
  );
}
