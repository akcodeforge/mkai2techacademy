import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'M KAI² TECH ACADEMY — Online Learning & Coaching Platform',
  description: 'Give Us Chance To Improve Your Life. Premier coaching for JEE, NEET, Web Development & Graphic Design in Lucknow, Uttar Pradesh.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-cream-100 text-navy-900 antialiased">
        {children}
      </body>
    </html>
  );
}
