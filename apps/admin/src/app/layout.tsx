import type { ReactNode } from 'react';

export const metadata = {
  title: 'POS Admin',
  description: 'Restaurant POS administration dashboard',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
