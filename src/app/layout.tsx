import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nominet Drop Catcher',
  description: 'Professional .UK domain drop catching service',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-dark-950 text-dark-100 antialiased">
        <div className="grid-pattern fixed inset-0 pointer-events-none opacity-50" />
        <div className="relative z-10">
          {children}
        </div>
      </body>
    </html>
  );
}
