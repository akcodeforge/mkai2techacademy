import React from 'react';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getActiveSessionUser } from '@/lib/auth/rbac';
import { getPostAuthDestination } from '@/lib/auth/redirects';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import StudentAuthCard from '@/components/auth/StudentAuthCard';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Student Sign Up — M KAI² TECH ACADEMY',
  description: 'Create your M KAI² TECH ACADEMY student account using Google OAuth to access courses, batches, and free learning resources.',
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams?: { error?: string };
}) {
  const user = await getActiveSessionUser({ allowUnverifiedAdmin: true });
  const destination = getPostAuthDestination(user);
  if (destination) redirect(destination);

  return (
    <div className="min-h-screen flex flex-col bg-cream-50">
      <GlobalNavbar user={null} />
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <StudentAuthCard mode="register" error={searchParams?.error} />
      </main>
      <Footer />
    </div>
  );
}
