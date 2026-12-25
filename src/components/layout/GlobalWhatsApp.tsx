import React from 'react';
import FloatingWhatsApp from './FloatingWhatsApp';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export default async function GlobalWhatsApp() {
  const cms = await getPublishedSiteSection('global_whatsapp', { enabled: true });
  return <FloatingWhatsApp cms={cms} />;
}
