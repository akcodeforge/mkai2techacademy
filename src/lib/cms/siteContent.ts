import prisma from '@/lib/prisma';
import { CORE_SECTION_KEYS, type SectionContent } from './sectionTypes';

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

export interface PublishedCustomSection {
  id: string;
  key: string;
  title: string;
  content: SectionContent;
}

export async function getPublishedCustomSections(): Promise<PublishedCustomSection[]> {
  try {
    const rows = await prisma.siteContentSection.findMany({
      where: {
        isPublished: true,
        key: { notIn: Array.from(CORE_SECTION_KEYS) },
      },
      select: { id: true, key: true, title: true, content: true },
    });

    return rows
      .filter((r) => r.content && typeof r.content === 'object')
      .map((r) => ({
        id: r.id,
        key: r.key,
        title: r.title,
        content: r.content as SectionContent,
      }))
      .sort((a, b) => {
        const orderA = typeof a.content.order === 'number' ? a.content.order : 999;
        const orderB = typeof b.content.order === 'number' ? b.content.order : 999;
        if (orderA !== orderB) return orderA - orderB;
        return a.key.localeCompare(b.key);
      });
  } catch {
    return [];
  }
}
