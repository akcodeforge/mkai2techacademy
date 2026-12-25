import React from 'react';
import Navbar from './Navbar';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

interface GlobalNavbarProps {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    twoFactorVerified?: boolean;
  } | null;
}

export default async function GlobalNavbar({ user }: GlobalNavbarProps) {
  const cms = await getPublishedSiteSection('global_navbar', {});
  return <Navbar user={user} cms={cms} />;
}
