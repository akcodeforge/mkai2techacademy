import React from 'react';
import Link from 'next/link';
import { getPublishedCustomSections, type PublishedCustomSection } from '@/lib/cms/siteContent';
import { isSafePublicUrl, type SectionButton, type SectionItem } from '@/lib/cms/sectionTypes';

function renderButtons(buttons?: SectionButton[], align: string = 'left') {
  if (!Array.isArray(buttons) || buttons.length === 0) return null;
  const justify =
    align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start';
  return (
    <div className={`flex flex-wrap gap-3 mt-6 ${justify}`}>
      {buttons.map((btn, idx) => {
        if (!btn?.label || !isSafePublicUrl(btn.url)) return null;
        const styleClass =
          btn.style === 'outline'
            ? 'border border-[#0F1E36] text-[#0F1E36] hover:bg-[#0F1E36]/5'
            : btn.style === 'secondary'
            ? 'bg-[#D4AF37] text-[#0F1E36] hover:bg-[#D4AF37]/90'
            : 'bg-[#0F1E36] text-[#FAF7F0] hover:bg-[#0F1E36]/90';
        const isExternal = /^https?:\/\//i.test(btn.url.trim());
        return isExternal ? (
          <a
            key={idx}
            href={btn.url.trim()}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center px-5 py-2.5 rounded-lg text-sm font-semibold transition ${styleClass}`}
          >
            {btn.label}
          </a>
        ) : (
          <Link
            key={idx}
            href={btn.url.trim()}
            className={`inline-flex items-center px-5 py-2.5 rounded-lg text-sm font-semibold transition ${styleClass}`}
          >
            {btn.label}
          </Link>
        );
      })}
    </div>
  );
}

function renderSectionBody(section: PublishedCustomSection) {
  const c = section.content || {};
  const type = c.type || 'rich_text';
  const align = c.textAlign || 'left';
  const alignClass =
    align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
  const items: SectionItem[] = Array.isArray(c.items) ? c.items : [];
  const safeBgImg = isSafePublicUrl(c.backgroundImageUrl) ? c.backgroundImageUrl : null;
  const safeImg = isSafePublicUrl(c.imageUrl) ? c.imageUrl : null;

  return (
    <section
      key={section.id}
      style={{
        backgroundColor: c.backgroundColor || undefined,
        backgroundImage: safeBgImg ? `url(${safeBgImg})` : undefined,
        backgroundSize: safeBgImg ? 'cover' : undefined,
        backgroundPosition: safeBgImg ? 'center' : undefined,
      }}
      className="py-12 px-4 sm:px-6 lg:px-8 border-t border-[#D4AF37]/20"
    >
      <div className={`max-w-6xl mx-auto ${alignClass}`}>
        {c.subtitle ? (
          <p className="text-xs font-semibold uppercase tracking-widest text-[#8A273D] mb-2">
            {c.subtitle}
          </p>
        ) : null}
        {c.heading || section.title ? (
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F1E36]">
            {c.heading || section.title}
          </h2>
        ) : null}
        {c.description ? (
          <p className="mt-3 text-sm sm:text-base text-[#0F1E36]/75 max-w-3xl whitespace-pre-line inline-block">
            {c.description}
          </p>
        ) : null}

        {type === 'image_text' && safeImg ? (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-8 items-center text-left">
            <img
              src={safeImg}
              alt={c.heading || section.title}
              className="w-full rounded-2xl object-cover max-h-80 border border-[#D4AF37]/20"
            />
            <div>
              {c.body ? <p className="text-sm text-[#0F1E36]/80 whitespace-pre-line">{c.body}</p> : null}
              {renderButtons(c.buttons, 'left')}
            </div>
          </div>
        ) : null}

        {type === 'hero' && safeImg ? (
          <img
            src={safeImg}
            alt={c.heading || section.title}
            className="mt-6 w-full rounded-2xl object-cover max-h-96 border border-[#D4AF37]/20"
          />
        ) : null}

        {type === 'statistics' && items.length > 0 ? (
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
            {items.map((item, idx) => (
              <div key={idx} className="rounded-xl bg-white border border-[#D4AF37]/30 p-5 text-center shadow-sm">
                <div className="text-3xl font-bold text-[#0F1E36]">
                  {item.value || '0'}
                  {item.suffix || ''}
                </div>
                <div className="text-xs font-medium text-[#0F1E36]/70 mt-1">{item.label || item.title}</div>
              </div>
            ))}
          </div>
        ) : null}

        {type === 'faq' && items.length > 0 ? (
          <div className="mt-8 space-y-3 text-left max-w-3xl mx-auto">
            {items.map((item, idx) => (
              <div key={idx} className="rounded-xl bg-white border border-[#D4AF37]/30 p-5 shadow-sm">
                <h3 className="text-sm font-bold text-[#0F1E36]">{item.question || item.title}</h3>
                <p className="text-xs text-[#0F1E36]/75 mt-2 whitespace-pre-line">{item.answer || item.description}</p>
              </div>
            ))}
          </div>
        ) : null}

        {type === 'gallery' && items.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item, idx) =>
              isSafePublicUrl(item.imageUrl) ? (
                <figure key={idx} className="rounded-xl overflow-hidden bg-white border border-[#D4AF37]/30 shadow-sm">
                  <img src={item.imageUrl} alt={item.caption || item.title || 'Gallery image'} className="w-full h-48 object-cover" />
                  {item.caption || item.title ? (
                    <figcaption className="p-3 text-xs text-[#0F1E36]/75">{item.caption || item.title}</figcaption>
                  ) : null}
                </figure>
              ) : null
            )}
          </div>
        ) : null}

        {type === 'faculty_showcase' && items.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-left">
            {items.map((item, idx) => (
              <div key={idx} className="rounded-xl bg-white border border-[#D4AF37]/30 p-5 shadow-sm space-y-2">
                {isSafePublicUrl(item.imageUrl) ? (
                  <img src={item.imageUrl} alt={item.name || item.title || 'Faculty'} className="w-16 h-16 rounded-full object-cover" />
                ) : null}
                <h3 className="text-sm font-bold text-[#0F1E36]">{item.name || item.title}</h3>
                {item.designation ? <p className="text-xs font-medium text-[#8A273D]">{item.designation}</p> : null}
                {item.bio || item.description ? (
                  <p className="text-xs text-[#0F1E36]/75">{item.bio || item.description}</p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {type === 'testimonials' && items.length > 0 ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-left">
            {items.map((item, idx) => (
              <div key={idx} className="rounded-xl bg-white border border-[#D4AF37]/30 p-5 shadow-sm space-y-2">
                <p className="text-xs text-[#0F1E36]/80 italic">&ldquo;{item.review || item.description}&rdquo;</p>
                <div className="flex items-center gap-2 pt-2">
                  {isSafePublicUrl(item.imageUrl) ? (
                    <img src={item.imageUrl} alt={item.studentName || item.title || 'Student'} className="w-8 h-8 rounded-full object-cover" />
                  ) : null}
                  <span className="text-xs font-bold text-[#0F1E36]">{item.studentName || item.title}</span>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {['features', 'courses_showcase', 'batches_showcase', 'achievements'].includes(type) && items.length > 0 ? (
          <div className={`mt-8 grid grid-cols-1 sm:grid-cols-2 ${c.layout === 'grid-2' ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} gap-5 text-left`}>
            {items.map((item, idx) => (
              <div key={idx} className="rounded-xl bg-white border border-[#D4AF37]/30 p-5 shadow-sm space-y-2">
                {isSafePublicUrl(item.imageUrl) ? (
                  <img src={item.imageUrl} alt={item.title || 'Item'} className="w-full h-36 object-cover rounded-lg mb-2" />
                ) : null}
                <div className="flex items-center gap-2">
                  {item.badge ? (
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#0F1E36]">
                      {item.badge}
                    </span>
                  ) : null}
                  <h3 className="text-sm font-bold text-[#0F1E36]">{item.title}</h3>
                </div>
                {item.description ? <p className="text-xs text-[#0F1E36]/75">{item.description}</p> : null}
                {isSafePublicUrl(item.link) ? (
                  <Link href={item.link!} className="inline-block text-xs font-semibold text-[#8A273D] hover:underline pt-1">
                    Learn more →
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {type === 'video' && isSafePublicUrl(c.videoUrl) ? (
          <div className="mt-6 max-w-3xl mx-auto rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-white p-4">
            <a
              href={c.videoUrl!.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-sm font-semibold text-[#0F1E36] underline"
            >
              {isSafePublicUrl(c.thumbnailUrl) ? (
                <img src={c.thumbnailUrl} alt={c.heading || section.title} className="w-full rounded-xl mb-3 max-h-80 object-cover" />
              ) : null}
              Watch Video →
            </a>
          </div>
        ) : null}

        {(type === 'contact_info' || type === 'location_map') ? (
          <div className="mt-6 rounded-xl bg-white border border-[#D4AF37]/30 p-6 max-w-2xl mx-auto text-left text-xs space-y-2">
            {c.email ? <p><strong>Email:</strong> {c.email}</p> : null}
            {c.phone ? <p><strong>Phone:</strong> {c.phone}</p> : null}
            {c.address ? <p><strong>Address:</strong> {c.address}</p> : null}
            {c.officeHours ? <p><strong>Office Hours:</strong> {c.officeHours}</p> : null}
            {type === 'location_map' && isSafePublicUrl(c.mapEmbedUrl) ? (
              <a href={c.mapEmbedUrl!.trim()} target="_blank" rel="noopener noreferrer" className="inline-block text-[#8A273D] font-semibold underline pt-1">
                Open Map →
              </a>
            ) : null}
          </div>
        ) : null}

        {type === 'rich_text' && c.body ? (
          <div className="mt-6 text-sm text-[#0F1E36]/80 whitespace-pre-line max-w-4xl mx-auto">
            {c.body}
          </div>
        ) : null}

        {type !== 'image_text' ? renderButtons(c.buttons, align) : null}
      </div>
    </section>
  );
}

export default async function DynamicCmsSections() {
  const sections = await getPublishedCustomSections();
  if (!sections.length) return null;
  return <>{sections.map(renderSectionBody)}</>;
}
