import prisma from '@/lib/prisma';

export async function getPublishedSiteSection<T extends Record<string, any>>(
  key: string,
  fallback: T
): Promise<T> {
  try {
    const row = await prisma.siteContentSection.findFirst({
      where: { key, isPublished: true },
      select: { content: true },
    });
    if (!row || !row.content || typeof row.content !== 'object') {
      return fallback;
    }
    return { ...fallback, ...(row.content as Partial<T>) };
  } catch {
    return fallback;
  }
}
