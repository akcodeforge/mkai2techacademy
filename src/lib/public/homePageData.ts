import { prisma } from '@/lib/prisma';

export interface HomePageData {
  featuredCourses: any[];
  categories: any[];
  faculty: any[];
  testimonials: any[];
  faqs: any[];
  catalogUnavailable: boolean;
}

type HomePageDbClient = Pick<typeof prisma, 'course' | 'category' | 'faculty' | 'testimonial' | 'fAQ'>;

/**
 * Fetches public homepage catalog/CMS slices with isolated per-query fallback so
 * temporary database outages or empty datasets degrade gracefully without failing page render.
 */
export async function getHomePageData(db: HomePageDbClient = prisma): Promise<HomePageData> {
  try {
    const [coursesRes, categoriesRes, facultyRes, testimonialsRes, faqsRes] =
      await Promise.allSettled([
        db.course.findMany({
          where: { isPublished: true, isFeatured: true },
          take: 6,
          include: { category: true },
          orderBy: { createdAt: 'desc' },
        }),
        db.category.findMany({
          orderBy: { order: 'asc' },
        }),
        db.faculty.findMany({
          where: { isActive: true },
          orderBy: { order: 'asc' },
        }),
        db.testimonial.findMany({
          where: { isActive: true },
          orderBy: { order: 'asc' },
        }),
        db.fAQ.findMany({
          where: { batchId: null },
          orderBy: { order: 'asc' },
        }),
      ]);

    const results = [coursesRes, categoriesRes, facultyRes, testimonialsRes, faqsRes];
    const hasFailure = results.some((r) => r.status === 'rejected');

    if (hasFailure && process.env.NODE_ENV !== 'test') {
      console.error('Homepage data fetch degraded cleanly; serving empty fallback slices.');
    }

    return {
      featuredCourses:
        coursesRes.status === 'fulfilled' && Array.isArray(coursesRes.value)
          ? coursesRes.value
          : [],
      categories:
        categoriesRes.status === 'fulfilled' && Array.isArray(categoriesRes.value)
          ? categoriesRes.value
          : [],
      faculty:
        facultyRes.status === 'fulfilled' && Array.isArray(facultyRes.value)
          ? facultyRes.value
          : [],
      testimonials:
        testimonialsRes.status === 'fulfilled' && Array.isArray(testimonialsRes.value)
          ? testimonialsRes.value
          : [],
      faqs:
        faqsRes.status === 'fulfilled' && Array.isArray(faqsRes.value)
          ? faqsRes.value
          : [],
      catalogUnavailable: hasFailure,
    };
  } catch {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Homepage data loader caught unexpected failure; serving fallback.');
    }
    return {
      featuredCourses: [],
      categories: [],
      faculty: [],
      testimonials: [],
      faqs: [],
      catalogUnavailable: true,
    };
  }
}
