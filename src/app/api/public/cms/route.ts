import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const now = new Date();

    // 1. Fetch active faculty
    const faculty = await prisma.faculty.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
    });

    // 2. Fetch active testimonials
    const testimonials = await prisma.testimonial.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
    });

    // 3. Fetch general FAQs (batchId is null)
    const faqs = await prisma.fAQ.findMany({
      where: { batchId: null },
      orderBy: { order: 'asc' },
    });

    // 4. Fetch active announcement popups within current date window
    const popups = await prisma.announcementPopup.findMany({
      where: {
        isActive: true,
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: { startDate: 'desc' },
    });

    return NextResponse.json({
      success: true,
      popups,
      faculty,
      testimonials,
      faqs,
      data: {
        faculty: faculty.map((f) => ({
          ...f,
          expertiseTags: (() => {
            try {
              return Array.isArray(f.expertiseTags)
                ? f.expertiseTags
                : JSON.parse(f.expertiseTags || '[]');
            } catch {
              return [];
            }
          })(),
        })),
        testimonials,
        faqs,
        popups,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch CMS content.' },
      { status: 500 }
    );
  }
}
