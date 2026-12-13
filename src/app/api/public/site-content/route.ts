import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [sections, settings] = await Promise.all([
      prisma.siteContentSection.findMany({
        where: { isPublished: true },
        select: { key: true, title: true, content: true, updatedAt: true },
      }),
      prisma.platformSetting.findUnique({
        where: { id: 'default' },
        select: {
          academyName: true,
          logoUrl: true,
          admissionsEmail: true,
          supportEmail: true,
          phoneWhatsApp: true,
          campusAddress: true,
          officeHours: true,
          socialLinks: true,
          featureFlags: true,
        },
      }),
    ]);

    return NextResponse.json({ success: true, sections, settings });
  } catch (error) {
    console.error('Public site-content fetch error:', error);
    return NextResponse.json({ success: false, sections: [], settings: null }, { status: 500 });
  }
}
