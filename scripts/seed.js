const { assertSafeDbScriptExecution } = require('./_dbGuard');
const {
  assertSeedAdminProvisioningReady,
  buildSeededAdminAccountPayloads,
} = require('./_seedAdminProvisioning');

assertSafeDbScriptExecution({
  mode: 'wipe-seed',
  scriptName: 'scripts/seed.js',
});

const seedAdminProvisioningConfig = assertSeedAdminProvisioningReady(process.env);

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding M KAI² TECH ACADEMY Database for Phase 1 & 2...');

  // 1. Cleanup
  await prisma.announcementPopup.deleteMany();
  await prisma.fAQ.deleteMany();
  await prisma.testimonial.deleteMany();
  await prisma.faculty.deleteMany();
  await prisma.review.deleteMany();
  await prisma.wishlist.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.policyAcceptance.deleteMany();
  await prisma.material.deleteMany();
  await prisma.lecture.deleteMany();
  await prisma.topic.deleteMany();
  await prisma.chapter.deleteMany();
  await prisma.subjectTeacherAssignment.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.batchAnnouncement.deleteMany();
  await prisma.adminBatchAssignment.deleteMany();
  await prisma.entitlement.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.creditNote.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.order.deleteMany();
  await prisma.couponRedemption.deleteMany();
  await prisma.coupon.deleteMany();
  await prisma.rewardLedger.deleteMany();
  await prisma.course.deleteMany();
  await prisma.batch.deleteMany();
  await prisma.category.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.sessionLease.deleteMany();
  await prisma.ticketMessage.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.adminProfile.deleteMany();
  await prisma.user.deleteMany();

  // 2. Admins (externally provisioned initial passwords; mandatory enc:v1 2FA + recovery enrollment on first login)
  const adminPayloads = await buildSeededAdminAccountPayloads(seedAdminProvisioningConfig);

  const superAdmin = await prisma.user.create({
    data: adminPayloads.superAdmin,
  });

  const teacherSharma = await prisma.user.create({
    data: adminPayloads.teacherSharma,
    include: { adminProfile: true },
  });

  const teacherVerma = await prisma.user.create({
    data: adminPayloads.teacherVerma,
    include: { adminProfile: true },
  });

  // 3. Categories (Approved 6 in PRD §5)
  const catComputer = await prisma.category.create({
    data: {
      name: 'Computer Courses',
      slug: 'computer-courses',
      description: 'Fundamental to advanced computer science and digital productivity.',
      order: 1,
    },
  });

  const catWeb = await prisma.category.create({
    data: {
      name: 'Web Development & Designing',
      slug: 'web-development-designing',
      description: 'Modern front-end, back-end, React, Next.js and full-stack engineering.',
      order: 2,
    },
  });

  const catGraphic = await prisma.category.create({
    data: {
      name: 'Graphic Designing',
      slug: 'graphic-designing',
      description: 'Visual identity, UI/UX design, Figma, Photoshop, and digital media.',
      order: 3,
    },
  });

  const catJee = await prisma.category.create({
    data: {
      name: 'JEE Preparation',
      slug: 'jee-preparation',
      description: 'Rigorous engineering entrance coaching for JEE Main and Advanced.',
      order: 4,
    },
  });

  const catNeet = await prisma.category.create({
    data: {
      name: 'NEET Preparation',
      slug: 'neet-preparation',
      description: 'Targeted medical entrance coaching for NEET UG with senior doctors and educators.',
      order: 5,
    },
  });

  const catAcademic = await prisma.category.create({
    data: {
      name: 'Academic Courses',
      slug: 'academic-courses',
      description: 'Class 9–12 foundation programs aligned with CBSE, ICSE, and UP State boards.',
      order: 6,
    },
  });

  // 4. Featured Courses (4-6 cards per PRD §5)
  const c1 = await prisma.course.create({
    data: {
      title: 'Full Stack Web Development (React & Node.js)',
      slug: 'full-stack-web-development-react-node',
      description: 'Master HTML5, CSS3, JavaScript ES6+, React 19, Next.js, Node.js, Express, and PostgreSQL with real-world deployments.',
      categoryId: catWeb.id,
      isFeatured: true,
      isPublished: true,
      basePrice: 14999.0,
      discountedPrice: 9999.0,
      validityType: 'YEAR_1',
      learningOutcomes: [
        'Build production-ready web apps with React and Next.js',
        'Design secure REST APIs with Node.js and PostgreSQL',
        'Implement authentication, payments, and cloud deployments',
      ],
    },
  });

  const c2 = await prisma.course.create({
    data: {
      title: 'Professional Graphic Design & UI/UX Masterclass',
      slug: 'professional-graphic-design-ui-ux',
      description: 'Hands-on design mastery covering Figma design systems, wireframing, Adobe Photoshop, Illustrator, and typography.',
      categoryId: catGraphic.id,
      isFeatured: true,
      isPublished: true,
      basePrice: 11999.0,
      discountedPrice: 7999.0,
      validityType: 'MONTHS_6',
      learningOutcomes: [
        'Design responsive mobile and web interfaces in Figma',
        'Master photo editing and vector graphics production',
        'Create professional brand identity guidelines and portfolios',
      ],
    },
  });

  const c3 = await prisma.course.create({
    data: {
      title: 'Advanced Computer Applications & Programming',
      slug: 'advanced-computer-applications-programming',
      description: 'Core computing concepts, Python programming, database management, and office automation tools.',
      categoryId: catComputer.id,
      isFeatured: true,
      isPublished: true,
      basePrice: 7999.0,
      discountedPrice: 4999.0,
      validityType: 'MONTHS_6',
      learningOutcomes: [
        'Understand computer architectures and operating systems',
        'Write efficient Python scripts for automation and data analysis',
        'Manage relational databases and write structured SQL queries',
      ],
    },
  });

  const c4 = await prisma.course.create({
    data: {
      title: 'JEE Mathematics Crash Course',
      slug: 'jee-mathematics-crash-course',
      description: 'Intensive problem-solving, calculus, algebra, and coordinate geometry shortcuts designed for JEE Main & Advanced aspirants.',
      categoryId: catJee.id,
      isFeatured: true,
      isPublished: true,
      basePrice: 9999.0,
      discountedPrice: 6999.0,
      validityType: 'MONTHS_3',
      learningOutcomes: [
        'Solve complex calculus and trigonometry problems in under 2 minutes',
        'Master coordinate geometry and vector algebra concepts',
        'Learn time-management strategies for JEE examination hall',
      ],
    },
  });

  const c5 = await prisma.course.create({
    data: {
      title: 'NEET Biology High-Yield Masterclass',
      slug: 'neet-biology-high-yield-masterclass',
      description: 'Complete NCERT line-by-line breakdown for Botany and Zoology with diagrammatic mnemonics.',
      categoryId: catNeet.id,
      isFeatured: true,
      isPublished: true,
      basePrice: 9999.0,
      discountedPrice: 6499.0,
      validityType: 'MONTHS_6',
      learningOutcomes: [
        'Master 100% of NCERT Botany and Zoology concepts',
        'Solve 350+ mark biology mock question papers',
        'Understand genetics, biotechnology, and human physiology deeply',
      ],
    },
  });

  const c6 = await prisma.course.create({
    data: {
      title: 'Class 10 Board Exam Foundation Series',
      slug: 'class-10-board-exam-foundation-series',
      description: 'Mathematics, Science, and English mastery for CBSE and UP Board Class 10 students.',
      categoryId: catAcademic.id,
      isFeatured: true,
      isPublished: true,
      basePrice: 6999.0,
      discountedPrice: 4499.0,
      validityType: 'YEAR_1',
      learningOutcomes: [
        'Comprehensive NCERT syllabus coverage for Class 10 boards',
        'Previous 10 years question paper analysis and answer writing',
        'Concept clarity in Physics, Chemistry, and Mathematics',
      ],
    },
  });

  // 5. Batches
  const batchJee = await prisma.batch.create({
    data: {
      name: 'JEE Master Batch 2027',
      slug: 'jee-master-batch-2027',
      description: 'Structured 2-year classroom coaching digitized for online aspirants. Full syllabus coverage of Physics, Chemistry, and Mathematics.',
      targetExam: 'JEE Advanced 2027',
      categoryId: catJee.id,
      isPublished: true,
      basePrice: 28999.0,
      discountedPrice: 21999.0,
      validityType: 'YEAR_1',
      startDate: new Date('2026-11-15'),
      endDate: new Date('2027-11-15'),
    },
  });

  const batchNeet = await prisma.batch.create({
    data: {
      name: 'NEET Achievers 2027',
      slug: 'neet-achievers-2027',
      description: 'Focused academic coaching covering Botany, Zoology, Physics, and Chemistry with regular doubt clarification.',
      targetExam: 'NEET UG 2027',
      categoryId: catNeet.id,
      isPublished: true,
      basePrice: 26999.0,
      discountedPrice: 19999.0,
      validityType: 'YEAR_1',
      startDate: new Date('2026-11-20'),
      endDate: new Date('2027-11-20'),
    },
  });

  const batchWeb = await prisma.batch.create({
    data: {
      name: 'Full Stack Web Engineering Cohort 2026',
      slug: 'full-stack-web-engineering-cohort-2026',
      description: 'Guided batch with weekly milestone reviews, structured assignments, and portfolio building.',
      targetExam: 'Industry Career Placement',
      categoryId: catWeb.id,
      isPublished: true,
      basePrice: 19999.0,
      discountedPrice: 14999.0,
      validityType: 'MONTHS_6',
      startDate: new Date('2026-12-01'),
      endDate: new Date('2027-06-01'),
    },
  });

  // Assign teachers
  await prisma.adminBatchAssignment.create({
    data: {
      adminProfileId: teacherSharma.adminProfile.id,
      batchId: batchJee.id,
    },
  });

  await prisma.adminBatchAssignment.create({
    data: {
      adminProfileId: teacherVerma.adminProfile.id,
      batchId: batchNeet.id,
    },
  });

  // Seed Foundation Student (Amit Verma)
  const studentAmit = await prisma.user.create({
    data: {
      email: 'amit.verma@example.com',
      name: 'Amit Verma',
      role: 'STUDENT',
      studentProfile: {
        create: {
          mobile: '9876543210',
          city: 'Lucknow',
          state: 'Uttar Pradesh',
          pincode: '226001',
          addressLine: 'Hazratganj, Lucknow',
          referralCode: 'AMIT9921',
          isVerified: true,
        },
      },
      preferences: {
        create: {},
      },
      policyAcceptances: {
        create: {
          policyVersion: 'v1.0-2026-11',
          ipAddress: '127.0.0.1',
        },
      },
    },
  });

  // 6. Curriculum for Course 1
  const subWeb = await prisma.subject.create({
    data: {
      title: 'Modern Front-End Development',
      courseId: c1.id,
      order: 1,
    },
  });

  const chapReact = await prisma.chapter.create({
    data: {
      title: 'React Fundamentals & Component Architecture',
      subjectId: subWeb.id,
      order: 1,
    },
  });

  const topicHooks = await prisma.topic.create({
    data: {
      title: 'State Management & Custom Hooks',
      chapterId: chapReact.id,
      order: 1,
    },
  });

  const lecDemo = await prisma.lecture.create({
    data: {
      title: 'Demo Lecture: Building Interactive UI with React 19',
      topicId: topicHooks.id,
      order: 1,
      videoProvider: 'YOUTUBE',
      videoId: 'bMknfKXIFA8',
      durationSec: 2700,
      isDemo: true,
      isPublished: true,
    },
  });

  await prisma.material.create({
    data: {
      title: 'React 19 Hooks Quick Reference (View-Only PDF)',
      lectureId: lecDemo.id,
      fileKey: 'materials/web/react-hooks-reference.pdf',
      fileSizeMb: 3.2,
    },
  });

  // 7. Faculty Cards (PRD §5: photo/initials, name, qualifications, experience years, expertise tags; no profile pages)
  await prisma.faculty.createMany({
    data: [
      {
        name: 'Prof. Rajesh Sharma',
        qualifications: 'M.Sc. Mathematics, B.Tech IIT Roorkee',
        experienceYears: 12,
        expertiseTags: ['JEE Advanced', 'Calculus', 'Coordinate Geometry'],
        photoUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
        order: 1,
        isActive: true,
      },
      {
        name: 'Dr. Sunita Verma',
        qualifications: 'MBBS, MD, Senior NEET Educator',
        experienceYears: 15,
        expertiseTags: ['Human Physiology', 'Genetics', 'NEET Biology Lead'],
        photoUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80',
        order: 2,
        isActive: true,
      },
      {
        name: 'Er. Alok Srivastava',
        qualifications: 'B.Tech Computer Science, Senior Full Stack Architect',
        experienceYears: 9,
        expertiseTags: ['React & Next.js', 'PostgreSQL', 'Cloud Infrastructure'],
        photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
        order: 3,
        isActive: true,
      },
      {
        name: 'Pooja Pandey',
        qualifications: 'Master of Fine Arts (MFA), UI/UX Specialist',
        experienceYears: 8,
        expertiseTags: ['Figma Design Systems', 'Visual Branding', 'Typography'],
        photoUrl: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=400&q=80',
        order: 4,
        isActive: true,
      },
    ],
  });

  // 8. Genuine Testimonials (PRD §5: photo, name, course/batch, feedback, optional rating; genuine only)
  await prisma.testimonial.createMany({
    data: [
      {
        studentName: 'Rohan Tripathi',
        courseOrBatch: 'JEE Master Batch 2026',
        feedback: 'Prof. Rajesh Sharma’s calculus lectures made complex integration problems crystal clear. The structured LMS notes and timely batch announcements helped me stay disciplined.',
        rating: 5,
        photoUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=200&q=80',
        order: 1,
        isActive: false, // Pending formal written student consent
      },
      {
        studentName: 'Ananya Gupta',
        courseOrBatch: 'Full Stack Web Development',
        feedback: 'The practical approach with modern tools like Next.js and Tailwind CSS gave me the exact skills needed to build complete portfolio projects. Highly recommended!',
        rating: 5,
        photoUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80',
        order: 2,
        isActive: false, // Pending formal written student consent
      },
      {
        studentName: 'Vivek Mishra',
        courseOrBatch: 'NEET Achievers Batch',
        feedback: 'Dr. Sunita Verma’s biology lectures with diagrammatic notes were instrumental in strengthening my NCERT retention. The recorded LMS view-only notes are concise and accurate.',
        rating: 5,
        photoUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
        order: 3,
        isActive: false, // Pending formal written student consent
      },
    ],
  });

  // 9. General FAQs (PRD §5 & §14)
  await prisma.fAQ.createMany({
    data: [
      {
        category: 'General',
        question: 'What is M KAI² TECH ACADEMY and where is it located?',
        answer: 'M KAI² TECH ACADEMY is an established coaching institute in Lucknow, Uttar Pradesh, offering expert-led offline and online programs in Web Development, Graphic Design, Computer Science, JEE, and NEET preparation. Tagline: “Give Us Chance To Improve Your Life”.',
        order: 1,
      },
      {
        category: 'Courses',
        question: 'Are lectures live or recorded?',
        answer: 'At launch, courses and batches feature high-quality recorded video lectures and view-only study notes delivered through our secure LMS player, allowing you to learn anytime at your own pace.',
        order: 2,
      },
      {
        category: 'Payment',
        question: 'What payment methods are supported?',
        answer: 'We accept payments through Cashfree Payments, supporting UPI (Google Pay, PhonePe, Paytm, BHIM), all major Credit/Debit Cards, and Net Banking. Official GST tax invoices are generated automatically upon successful payment.',
        order: 3,
      },
      {
        category: 'General',
        question: 'Can I watch lectures on multiple devices simultaneously?',
        answer: 'To protect student accounts and content integrity, one active video viewing session is allowed per student account. Opening a stream on a second device requires closing the earlier session.',
        order: 4,
      },
      {
        category: 'Payment',
        question: 'What is the refund and cancellation policy?',
        answer: 'We provide a 14-day refund evaluation window for students who have watched less than 20% of unique course lectures. Requests can be submitted directly from the student dashboard.',
        order: 5,
      },
    ],
  });

  // 10. Announcement Popup (PRD §14: controlled popups, not homepage feed)
  await prisma.announcementPopup.create({
    data: {
      title: 'Admissions Open for 2026–27 Academic Batches',
      content: 'Early enrollment is now open for JEE Master Batch and NEET Achievers Batch. Avail up to 30% inaugural discount on verified online admissions.',
      ctaText: 'Explore Batches',
      ctaLink: '/batches',
      placement: 'SITEWIDE',
      targetAudience: 'ALL',
      startDate: new Date('2026-11-01'),
      endDate: new Date('2026-12-31'),
      isActive: true,
    },
  });

  // 11. Promotional & Discount Coupons (PRD §11)
  const designCourse = await prisma.course.findUnique({
    where: { slug: 'professional-graphic-design-ui-ux' },
  });

  await prisma.coupon.createMany({
    data: [
      {
        code: 'WELCOME10',
        discountType: 'PERCENTAGE',
        discountValue: 10,
        minPurchase: 2000,
        maxTotalUses: 500,
        validFrom: new Date('2026-01-01'),
        validUntil: new Date('2027-12-31'),
        isActive: true,
      },
      {
        code: 'MKAN500',
        discountType: 'FIXED_AMOUNT',
        discountValue: 500,
        minPurchase: 3000,
        maxTotalUses: 500,
        validFrom: new Date('2026-01-01'),
        validUntil: new Date('2027-12-31'),
        isActive: true,
      },
      {
        code: 'EXPIRED2025',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        minPurchase: 1000,
        maxTotalUses: 100,
        validFrom: new Date('2025-01-01'),
        validUntil: new Date('2025-12-31'),
        isActive: true,
      },
      {
        code: 'HIGHMIN20K',
        discountType: 'FIXED_AMOUNT',
        discountValue: 2000,
        minPurchase: 20000,
        maxTotalUses: 100,
        validFrom: new Date('2026-01-01'),
        validUntil: new Date('2027-12-31'),
        isActive: true,
      },
      {
        code: 'DESIGNONLY',
        discountType: 'PERCENTAGE',
        discountValue: 15,
        minPurchase: 2000,
        maxTotalUses: 100,
        validFrom: new Date('2026-01-01'),
        validUntil: new Date('2027-12-31'),
        isActive: true,
        applicableCourseId: designCourse ? designCourse.id : null,
      },
    ],
  });

  console.log('✓ Phase 2 & 4 Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
