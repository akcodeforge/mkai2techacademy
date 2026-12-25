import React from 'react';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getActiveSessionUser } from '@/lib/auth/rbac';
import { getPostAuthDestination } from '@/lib/auth/redirects';
import { UserRole } from '@/lib/types';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import StudentAuthCard from '@/components/auth/StudentAuthCard';
import { AdminSessionSwitchCard } from '@/components/auth/AdminSessionSwitchCard';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Student Login — M KAI² TECH ACADEMY',
  description: 'Sign in to your M KAI² TECH ACADEMY student account using Google OAuth.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: { error?: string };
}) {
  const user = await getActiveSessionUser({ allowUnverifiedAdmin: true });
  const destination = getPostAuthDestination(user);
  if (user?.role === UserRole.STUDENT && destination) {
    redirect(destination);
  }

  const isAdminSession =
    user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.BATCH_ADMIN;

  return (
    <div className="min-h-screen flex flex-col bg-cream-50">
      <GlobalNavbar user={null} />
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        {isAdminSession && user ? (
          <AdminSessionSwitchCard
            role={user.role}
            adminHref={destination || '/admin/analytics'}
          />
        ) : (
          <StudentAuthCard mode="login" error={searchParams?.error} />
        )}
      </main>
      <Footer />
    </div>
  );
}
