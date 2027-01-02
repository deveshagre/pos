import type { ReactNode } from 'react';
import { AuthProvider } from '../lib/auth';
import './globals.css';

export const metadata = {
  title: 'POS Admin',
  description: 'Restaurant POS administration dashboard',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
