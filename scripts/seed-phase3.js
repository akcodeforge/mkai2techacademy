const { assertSafeDbScriptExecution } = require('./_dbGuard');

assertSafeDbScriptExecution({
  mode: 'mutate',
  scriptName: 'scripts/seed-phase3.js',
});

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('--- SEEDING PHASE 3 CURRICULUM, ENROLLMENTS & STUDENT DATA ---');

  // 1. Get primary student
  const student = await prisma.user.findUnique({
    where: { email: 'amit.verma@example.com' },
    include: { studentProfile: true }
  });

  if (!student) {
    throw new Error('Student amit.verma@example.com not found. Run base seed first.');
  }

  // 2. Fetch courses and batches
  const webCourse = await prisma.course.findUnique({
    where: { slug: 'full-stack-web-development-react-node' }
  });
  const jeeBatch = await prisma.batch.findUnique({
    where: { slug: 'jee-master-batch-2027' }
  });
  const designCourse = await prisma.course.findUnique({
    where: { slug: 'professional-graphic-design-ui-ux' }
  });

  if (!webCourse || !jeeBatch) {
    throw new Error('Required courses/batches not found.');
  }

  // 3. Ensure comprehensive subjects, chapters, topics, lectures for Web Course
  let webSubject = await prisma.subject.findFirst({
    where: { courseId: webCourse.id }
  });
  if (!webSubject) {
    webSubject = await prisma.subject.create({
      data: {
        title: 'Modern Front-End Development',
        order: 1,
        courseId: webCourse.id
      }
    });
  }

  let webChapter = await prisma.chapter.findFirst({
    where: { subjectId: webSubject.id }
  });
  if (!webChapter) {
    webChapter = await prisma.chapter.create({
      data: {
        title: 'React Fundamentals & Component Architecture',
        order: 1,
        subjectId: webSubject.id
      }
    });
  }

  let webTopic = await prisma.topic.findFirst({
    where: { chapterId: webChapter.id }
  });
  if (!webTopic) {
    webTopic = await prisma.topic.create({
      data: {
        title: 'State Management & Custom Hooks',
        order: 1,
        chapterId: webChapter.id
      }
    });
  }

  // Ensure Lecture 1
  let lecture1 = await prisma.lecture.findFirst({
    where: { topicId: webTopic.id, order: 1 }
  });
  if (!lecture1) {
    lecture1 = await prisma.lecture.create({
      data: {
        title: 'Demo Lecture: Building Interactive UI with React 19',
        topicId: webTopic.id,
        order: 1,
        videoProvider: 'YOUTUBE',
        videoId: 'bMknfKXIFA8',
        durationSec: 2700,
        isDemo: true,
        isFreeLearning: false,
        isPublished: true
      }
    });
  }

  // Ensure Materials for Lecture 1
  const existingMat1 = await prisma.material.findFirst({
    where: { lectureId: lecture1.id }
  });
  if (!existingMat1) {
    await prisma.material.create({
      data: {
        title: 'React19_Architecture_Guide.pdf',
        lectureId: lecture1.id,
        fileKey: 'materials/react19_architecture_guide.pdf',
        fileSizeMb: 3.4
      }
    });
  }

  // Ensure Lecture 2
  let lecture2 = await prisma.lecture.findFirst({
    where: { topicId: webTopic.id, order: 2 }
  });
  if (!lecture2) {
    lecture2 = await prisma.lecture.create({
      data: {
        title: 'Deep Dive into useEffect, useMemo & useCallback',
        topicId: webTopic.id,
        order: 2,
        videoProvider: 'YOUTUBE',
        videoId: 'bMknfKXIFA8',
        durationSec: 3600,
        isDemo: false,
        isFreeLearning: false,
        isPublished: true
      }
    });
  }

  const existingMat2 = await prisma.material.findFirst({
    where: { lectureId: lecture2.id }
  });
  if (!existingMat2) {
    await prisma.material.create({
      data: {
        title: 'React_Hooks_Cheatsheet.pdf',
        lectureId: lecture2.id,
        fileKey: 'materials/react_hooks_cheatsheet.pdf',
        fileSizeMb: 2.1
      }
    });
  }

  // Ensure Lecture 3
  let lecture3 = await prisma.lecture.findFirst({
    where: { topicId: webTopic.id, order: 3 }
  });
  if (!lecture3) {
    lecture3 = await prisma.lecture.create({
      data: {
        title: 'Context API and Global State Patterns',
        topicId: webTopic.id,
        order: 3,
        videoProvider: 'YOUTUBE',
        videoId: 'bMknfKXIFA8',
        durationSec: 4200,
        isDemo: false,
        isFreeLearning: false,
        isPublished: true
      }
    });
  }

  // Add Chapter 2 & Topic 2 & Lecture 4 for Web Course
  let webChapter2 = await prisma.chapter.findFirst({
    where: { subjectId: webSubject.id, order: 2 }
  });
  if (!webChapter2) {
    webChapter2 = await prisma.chapter.create({
      data: {
        title: 'Next.js App Router & Server Components',
        order: 2,
        subjectId: webSubject.id
      }
    });
  }

  let webTopic2 = await prisma.topic.findFirst({
    where: { chapterId: webChapter2.id }
  });
  if (!webTopic2) {
    webTopic2 = await prisma.topic.create({
      data: {
        title: 'Server Actions, Data Fetching & Caching',
        order: 1,
        chapterId: webChapter2.id
      }
    });
  }

  let lecture4 = await prisma.lecture.findFirst({
    where: { topicId: webTopic2.id, order: 1 }
  });
  if (!lecture4) {
    lecture4 = await prisma.lecture.create({
      data: {
        title: 'Mastering Server Actions & Streaming in Next.js 14',
        topicId: webTopic2.id,
        order: 1,
        videoProvider: 'YOUTUBE',
        videoId: 'bMknfKXIFA8',
        durationSec: 4500,
        isDemo: false,
        isFreeLearning: false,
        isPublished: true
      }
    });
  }

  // 4. Ensure Subjects, Chapters, Topics, Lectures for JEE Master Batch
  let jeeSubject = await prisma.subject.findFirst({
    where: { batchId: jeeBatch.id }
  });
  if (!jeeSubject) {
    jeeSubject = await prisma.subject.create({
      data: {
        title: 'Mathematics — Differential Calculus',
        order: 1,
        batchId: jeeBatch.id
      }
    });
  }

  let jeeChapter = await prisma.chapter.findFirst({
    where: { subjectId: jeeSubject.id }
  });
  if (!jeeChapter) {
    jeeChapter = await prisma.chapter.create({
      data: {
        title: 'Limits, Continuity & Differentiability',
        order: 1,
        subjectId: jeeSubject.id
      }
    });
  }

  let jeeTopic = await prisma.topic.findFirst({
    where: { chapterId: jeeChapter.id }
  });
  if (!jeeTopic) {
    jeeTopic = await prisma.topic.create({
      data: {
        title: 'Indeterminate Forms & L\'Hôpital\'s Rule',
        order: 1,
        chapterId: jeeChapter.id
      }
    });
  }

  let jeeLecture1 = await prisma.lecture.findFirst({
    where: { topicId: jeeTopic.id, order: 1 }
  });
  if (!jeeLecture1) {
    jeeLecture1 = await prisma.lecture.create({
      data: {
        title: 'Calculus Lecture 1: Limits & High-Order Expansions',
        topicId: jeeTopic.id,
        order: 1,
        videoProvider: 'YOUTUBE',
        videoId: 'bMknfKXIFA8',
        durationSec: 5400,
        isDemo: true,
        isFreeLearning: false,
        isPublished: true
      }
    });
  }

  const existingJeeMat = await prisma.material.findFirst({
    where: { lectureId: jeeLecture1.id }
  });
  if (!existingJeeMat) {
    await prisma.material.create({
      data: {
        title: 'JEE_Calculus_Practice_Sheet_01.pdf',
        lectureId: jeeLecture1.id,
        fileKey: 'materials/jee_calculus_practice_sheet_01.pdf',
        fileSizeMb: 4.8
      }
    });
  }

  // 5. Entitlements for Amit Verma
  let webEntitlement = await prisma.entitlement.findFirst({
    where: { userId: student.id, courseId: webCourse.id }
  });
  if (!webEntitlement) {
    webEntitlement = await prisma.entitlement.create({
      data: {
        userId: student.id,
        productType: 'COURSE',
        courseId: webCourse.id,
        enrolmentSource: 'CASHFREE_ONLINE',
        paymentStatus: 'PAID',
        startsAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000), // 5 days ago
        expiresAt: new Date(Date.now() + 360 * 24 * 60 * 60 * 1000), // 1 year
        isActive: true
      }
    });
    console.log('✓ Created Course Entitlement for Amit Verma');
  }

  let jeeEntitlement = await prisma.entitlement.findFirst({
    where: { userId: student.id, batchId: jeeBatch.id }
  });
  if (!jeeEntitlement) {
    jeeEntitlement = await prisma.entitlement.create({
      data: {
        userId: student.id,
        productType: 'BATCH',
        batchId: jeeBatch.id,
        enrolmentSource: 'CASHFREE_ONLINE',
        paymentStatus: 'PAID',
        startsAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), // 3 days ago
        expiresAt: new Date(Date.now() + 360 * 24 * 60 * 60 * 1000), // 1 year
        isActive: true
      }
    });
    console.log('✓ Created Batch Entitlement for Amit Verma');
  }

  // 6. Orders and Invoices for Amit Verma
  let order1 = await prisma.order.findUnique({
    where: { orderNumber: 'ORD-20261101-0001' }
  });
  if (!order1) {
    order1 = await prisma.order.create({
      data: {
        orderNumber: 'ORD-20261101-0001',
        userId: student.id,
        productType: 'COURSE',
        courseId: webCourse.id,
        originalAmount: 14999.0,
        couponCode: null,
        couponDiscount: 0.0,
        referralDiscount: 0.0,
        taxableAmount: 8473.73,
        cgstAmount: 762.63,
        sgstAmount: 762.63,
        igstAmount: 0.0,
        finalAmount: 9999.0,
        status: 'SUCCESSFUL',
        paymentGateway: 'CASHFREE',
        cashfreeOrderId: 'CF_ORD_20261101_001',
        cashfreePaymentId: 'CF_PAY_20261101_001',
        idempotencyKey: 'IDEMP_20261101_001',
        createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
      }
    });

    await prisma.invoice.create({
      data: {
        invoiceNumber: 'MKAN/2026-27/INV-00001',
        orderId: order1.id,
        recipientName: 'Amit Verma',
        recipientState: 'Uttar Pradesh',
        sacCode: '999293',
        taxableValue: 8473.73,
        cgstRate: 9.0,
        cgstAmount: 762.63,
        sgstRate: 9.0,
        sgstAmount: 762.63,
        igstRate: 0.0,
        igstAmount: 0.0,
        totalAmount: 9999.0,
        pdfKey: 'invoices/MKAN_2026-27_INV-00001.pdf',
        issuedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
      }
    });
    console.log('✓ Created Order 1 and Invoice 1 for Amit Verma');
  }

  let order2 = await prisma.order.findUnique({
    where: { orderNumber: 'ORD-20261105-0002' }
  });
  if (!order2) {
    order2 = await prisma.order.create({
      data: {
        orderNumber: 'ORD-20261105-0002',
        userId: student.id,
        productType: 'BATCH',
        batchId: jeeBatch.id,
        originalAmount: 28999.0,
        couponCode: null,
        couponDiscount: 0.0,
        referralDiscount: 0.0,
        taxableAmount: 18643.22,
        cgstAmount: 1677.89,
        sgstAmount: 1677.89,
        igstAmount: 0.0,
        finalAmount: 21999.0,
        status: 'SUCCESSFUL',
        paymentGateway: 'CASHFREE',
        cashfreeOrderId: 'CF_ORD_20261105_002',
        cashfreePaymentId: 'CF_PAY_20261105_002',
        idempotencyKey: 'IDEMP_20261105_002',
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
      }
    });

    await prisma.invoice.create({
      data: {
        invoiceNumber: 'MKAN/2026-27/INV-00002',
        orderId: order2.id,
        recipientName: 'Amit Verma',
        recipientState: 'Uttar Pradesh',
        sacCode: '999293',
        taxableValue: 18643.22,
        cgstRate: 9.0,
        cgstAmount: 1677.89,
        sgstRate: 9.0,
        sgstAmount: 1677.89,
        igstRate: 0.0,
        igstAmount: 0.0,
        totalAmount: 21999.0,
        pdfKey: 'invoices/MKAN_2026-27_INV-00002.pdf',
        issuedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
      }
    });
    console.log('✓ Created Order 2 and Invoice 2 for Amit Verma');
  }

  // 7. Lecture Progress for Resume Learning (Lecture 1 at 50% watched; Lecture 2 at 95% completed)
  await prisma.lectureProgress.upsert({
    where: {
      userId_lectureId: {
        userId: student.id,
        lectureId: lecture1.id
      }
    },
    create: {
      userId: student.id,
      lectureId: lecture1.id,
      lastPositionSec: 1350,
      maxPositionSec: 1350,
      isCompleted: false,
      completedAt: null
    },
    update: {
      lastPositionSec: 1350,
      maxPositionSec: 1350,
      isCompleted: false
    }
  });

  await prisma.lectureProgress.upsert({
    where: {
      userId_lectureId: {
        userId: student.id,
        lectureId: lecture2.id
      }
    },
    create: {
      userId: student.id,
      lectureId: lecture2.id,
      lastPositionSec: 3420,
      maxPositionSec: 3420,
      isCompleted: true,
      completedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    },
    update: {
      lastPositionSec: 3420,
      maxPositionSec: 3420,
      isCompleted: true
    }
  });
  console.log('✓ Seeded LectureProgress records for Resume Learning');

  // 8. Notifications for Amit Verma
  const notifCount = await prisma.notification.count({
    where: { userId: student.id }
  });
  if (notifCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: student.id,
          title: 'Enrollment Confirmed!',
          message: 'Welcome to Full Stack Web Development (React & Node.js). Your 1-year access has started.',
          link: '/student/dashboard',
          isRead: true,
          createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
        },
        {
          userId: student.id,
          title: 'New Lecture Available',
          message: 'Mastering Server Actions & Streaming in Next.js 14 has just been uploaded to your course curriculum.',
          link: `/lms/lecture/${lecture4.id}`,
          isRead: false,
          createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
        },
        {
          userId: student.id,
          title: 'Live Academic Doubt Session',
          message: 'Doubt clearing session for JEE Mathematics is scheduled for Saturday at 6:00 PM IST.',
          link: '/student/dashboard',
          isRead: false,
          createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000)
        }
      ]
    });
    console.log('✓ Seeded Notifications for Amit Verma');
  }

  // 9. Batch Announcements
  const announcementCount = await prisma.batchAnnouncement.count({
    where: { batchId: jeeBatch.id }
  });
  if (announcementCount === 0) {
    await prisma.batchAnnouncement.createMany({
      data: [
        {
          batchId: jeeBatch.id,
          title: 'Induction & Academic Schedule for JEE 2027',
          content: 'Dear Students, orientation starts this weekend. Please download the Calculus practice sheets before the first interactive session.',
          createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000)
        },
        {
          batchId: jeeBatch.id,
          title: 'Weekly Problem Set 01 Released',
          content: 'Practice questions for Limits & L\'Hôpital\'s Rule are now available in the LMS study materials section.',
          createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000)
        }
      ]
    });
    console.log('✓ Seeded Batch Announcements');
  }

  // 10. Support Tickets
  let ticket = await prisma.ticket.findFirst({
    where: { studentId: student.id }
  });
  if (!ticket) {
    ticket = await prisma.ticket.create({
      data: {
        ticketNumber: 'TIK-1001',
        studentId: student.id,
        category: 'COURSE',
        subject: 'Doubt regarding Lecture 2 practice questions',
        status: 'OPEN',
        lectureId: lecture2.id,
        batchId: null
      }
    });

    const superAdmin = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' }
    });

    await prisma.ticketMessage.createMany({
      data: [
        {
          ticketId: ticket.id,
          senderId: student.id,
          message: 'Hello Sir, in Lecture 2 on custom hooks, how does useCallback prevent re-rendering when the dependency array contains an object reference?'
        },
        {
          ticketId: ticket.id,
          senderId: superAdmin.id,
          message: 'Hi Amit! Great question. When an object reference changes on each render, useCallback will re-compute unless the object itself is memoized with useMemo or defined outside the component. Check Section 2 of the cheatsheet!'
        }
      ]
    });
    console.log('✓ Seeded Support Ticket and Threaded Messages');
  }

  // 11. Wishlist
  if (designCourse) {
    await prisma.wishlist.upsert({
      where: {
        userId_courseId: {
          userId: student.id,
          courseId: designCourse.id
        }
      },
      create: {
        userId: student.id,
        courseId: designCourse.id
      },
      update: {}
    });
    console.log('✓ Seeded Wishlist for Amit Verma');
  }

  console.log('====================================================');
  console.log('PHASE 3 SEEDING COMPLETED SUCCESSFULLY');
  console.log('====================================================');
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
