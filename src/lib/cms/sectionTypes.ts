export type SectionType =
  | 'hero'
  | 'image_text'
  | 'features'
  | 'courses_showcase'
  | 'batches_showcase'
  | 'faculty_showcase'
  | 'statistics'
  | 'achievements'
  | 'testimonials'
  | 'gallery'
  | 'faq'
  | 'video'
  | 'cta'
  | 'contact_info'
  | 'location_map'
  | 'rich_text';

export interface SectionButton {
  label: string;
  url: string;
  style?: 'primary' | 'secondary' | 'outline';
}

export interface SectionItem {
  title?: string;
  description?: string;
  imageUrl?: string;
  icon?: string;
  link?: string;
  badge?: string;
  // Statistics
  label?: string;
  value?: string;
  suffix?: string;
  // FAQ
  question?: string;
  answer?: string;
  // Faculty
  name?: string;
  designation?: string;
  bio?: string;
  // Testimonials
  studentName?: string;
  review?: string;
  // Gallery
  caption?: string;
}

export interface SectionContent {
  type?: SectionType;
  order?: number;
  heading?: string;
  subtitle?: string;
  description?: string;
  imageUrl?: string;
  backgroundColor?: string;
  backgroundImageUrl?: string;
  textAlign?: 'left' | 'center' | 'right';
  layout?: 'default' | 'split-left' | 'split-right' | 'grid-2' | 'grid-3' | 'centered';
  buttons?: SectionButton[];
  items?: SectionItem[];
  // Specialized
  ctaLabel?: string;
  ctaHref?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  email?: string;
  phone?: string;
  address?: string;
  officeHours?: string;
  mapEmbedUrl?: string;
  body?: string;
  intro?: string;
  mission?: string;
  vision?: string;
  copyright?: string;
  contactEmail?: string;
  socialYouTube?: string;
  socialInstagram?: string;
  [key: string]: any;
}

export const CORE_SECTION_KEYS = new Set([
  'home_hero',
  'about_page',
  'contact_page',
  'footer',
  'policy_privacy',
  'policy_refund',
  'policy_terms',
]);

export interface SectionTypeOption {
  value: SectionType;
  label: string;
  description: string;
  hasItems?: boolean;
  itemMode?: 'generic' | 'statistics' | 'faq' | 'faculty' | 'testimonials' | 'gallery';
  hasButtons?: boolean;
  hasVideo?: boolean;
  hasContact?: boolean;
  hasMap?: boolean;
  hasBody?: boolean;
}

export const SECTION_TYPE_OPTIONS: SectionTypeOption[] = [
  { value: 'hero', label: 'Hero Section', description: 'Large headline banner with optional image and buttons', hasButtons: true },
  { value: 'image_text', label: 'Image + Text', description: 'Split media and content block', hasButtons: true },
  { value: 'features', label: 'Features / Highlights', description: 'Grid of key benefits or highlights', hasItems: true, itemMode: 'generic' },
  { value: 'courses_showcase', label: 'Courses Showcase', description: 'Highlight featured courses with cards', hasItems: true, itemMode: 'generic', hasButtons: true },
  { value: 'batches_showcase', label: 'Batches Showcase', description: 'Highlight upcoming batches/cohorts', hasItems: true, itemMode: 'generic', hasButtons: true },
  { value: 'faculty_showcase', label: 'Faculty Showcase', description: 'Faculty profiles with photos and bios', hasItems: true, itemMode: 'faculty' },
  { value: 'statistics', label: 'Statistics / Counters', description: 'Key numbers with labels and suffixes', hasItems: true, itemMode: 'statistics' },
  { value: 'achievements', label: 'Achievements / Results', description: 'Student results and academy milestones', hasItems: true, itemMode: 'generic' },
  { value: 'testimonials', label: 'Testimonials', description: 'Student reviews and feedback cards', hasItems: true, itemMode: 'testimonials' },
  { value: 'gallery', label: 'Gallery', description: 'Image grid with captions', hasItems: true, itemMode: 'gallery' },
  { value: 'faq', label: 'FAQ', description: 'Frequently asked questions and answers', hasItems: true, itemMode: 'faq' },
  { value: 'video', label: 'Video Section', description: 'Embedded video URL with optional thumbnail', hasVideo: true, hasButtons: true },
  { value: 'cta', label: 'Call to Action', description: 'Conversion banner with multiple buttons', hasButtons: true },
  { value: 'contact_info', label: 'Contact Information', description: 'Email, phone, address and office hours', hasContact: true },
  { value: 'location_map', label: 'Location / Map', description: 'Address and safe map embed link', hasContact: true, hasMap: true },
  { value: 'rich_text', label: 'Rich Text / Custom Content', description: 'Safe plain-text / paragraph custom section', hasBody: true, hasButtons: true },
];

export function isSafePublicUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const val = raw.trim();
  if (!val) return false;
  if (val.startsWith('//')) return false;
  if (val.startsWith('/')) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function slugifySectionKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}
