import React from 'react';
import type { Metadata } from 'next';
import { getHomePageData } from '@/lib/public/homePageData';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import FloatingWhatsApp from '@/components/layout/FloatingWhatsApp';
import AnnouncementPopupModal from '@/components/layout/AnnouncementPopupModal';

// Homepage Sections in approved order (PRD §5)
import HeroSection from '@/components/public/HeroSection';
import FeaturedCourses from '@/components/public/FeaturedCourses';
import CourseCategories from '@/components/public/CourseCategories';
import SpecialOffersCarousel from '@/components/public/SpecialOffersCarousel';
import WhyChooseUs from '@/components/public/WhyChooseUs';
import FacultyCards from '@/components/public/FacultyCards';
import TestimonialsCarousel from '@/components/public/TestimonialsCarousel';
import GeneralFaqs from '@/components/public/GeneralFaqs';
import DynamicCmsSections from '@/components/public/DynamicCmsSections';
import ContactLocation from '@/components/public/ContactLocation';

export const metadata: Metadata = {
  title: 'M KAI² TECH ACADEMY — Online Learning & Coaching Platform',
  description:
    'Give Us Chance To Improve Your Life. Premier coaching for JEE, NEET, Web Development & Graphic Design in Lucknow, Uttar Pradesh.',
};

// Render dynamically per request so offline production builds never require live Neon connectivity.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [
    { featuredCourses, categories, faculty, testimonials, faqs, catalogUnavailable },
    specialOffersCms,
    testimonialsCms,
    faqsCms,
    navbarCms,
    whatsappCms,
  ] = await Promise.all([
    getHomePageData(),
    getPublishedSiteSection('home_special_offers', { isVisible: true }),
    getPublishedSiteSection('home_testimonials', { isVisible: true }),
    getPublishedSiteSection('home_faqs', { isVisible: true }),
    getPublishedSiteSection('global_navbar', {}),
    getPublishedSiteSection('global_whatsapp', { enabled: true }),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900">
      {/* 1. Global Navigation */}
      <Navbar cms={navbarCms} />

      {/* Controlled Announcement Popup Modal (PRD §5 & §14) */}
      <AnnouncementPopupModal />

      {/* Main Content: Sections in Approved Order (PRD §5) */}
      <main className="flex-1">
        {/* Section 1: Hero with headline/copy on left, visual on right, no stats panel */}
        <HeroSection />

        {/* Section 2: Featured Courses (4–6 cards) */}
        <FeaturedCourses courses={featuredCourses as any} isUnavailable={catalogUnavailable} />

        {/* Section 3: Course Categories (The 6 approved categories) */}
        <CourseCategories categories={categories} />

        {/* Section 4: Special Offers carousel (auto-loop 3s, hover pause) */}
        <SpecialOffersCarousel cms={specialOffersCms} />

        {/* Section 5: Why Choose Us (6 substantiated pillars) */}
        <WhyChooseUs />

        {/* Section 6: Faculty cards (cards only, no profile pages) */}
        <FacultyCards faculty={faculty} isUnavailable={catalogUnavailable} />

        {/* Section 7: Testimonials (auto-loop 2.5s, hover pause, genuine only) */}
        <TestimonialsCarousel testimonials={testimonials} cms={testimonialsCms} />

        {/* Section 8: General FAQs near bottom */}
        <GeneralFaqs faqs={faqs} isUnavailable={catalogUnavailable} cms={faqsCms} />

        {/* Dynamic Published CMS Website Sections */}
        <DynamicCmsSections />

        {/* Section 9: Contact & Location with address, map, phone, email, WhatsApp, hours */}
        <ContactLocation />
      </main>

      {/* Floating WhatsApp Action Button */}
      <FloatingWhatsApp cms={whatsappCms} />

      {/* 10. Minimal Footer */}
      <Footer />
    </div>
  );
}
