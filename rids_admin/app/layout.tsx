import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RIDS ADMIN PANEL — Control Your Rides. Grow Your Business.',
  description:
    'Enterprise SaaS Administration Platform for RIDS Bike, Auto, and Cab Mobility in India.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-rids-bg text-rids-softWhite antialiased min-h-screen selection:bg-rids-blue/30 selection:text-rids-softWhite">
        {children}
      </body>
    </html>
  );
}
