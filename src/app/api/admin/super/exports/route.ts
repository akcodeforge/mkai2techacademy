import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

function escapeCsvCell(cell: any): string {
  if (cell === null || cell === undefined) return '""';
  const str = String(cell).replace(/"/g, '""');
  return `"${str}"`;
}

function arrayToCsv(headers: string[], rows: any[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const rowLines = rows.map((r) => r.map(escapeCsvCell).join(','));
  return '\uFEFF' + [headerLine, ...rowLines].join('\r\n');
}

function escapeXml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function arrayToExcelXml(sheetName: string, headers: string[], rows: any[][]): string {
  const headerCells = headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');
  const headerRow = `<Row>${headerCells}</Row>`;

  const dataRows = rows
    .map((row) => {
      const cells = row
        .map((val) => {
          const isNum = typeof val === 'number' && !isNaN(val);
          const type = isNum ? 'Number' : 'String';
          return `<Cell><Data ss:Type="${type}">${escapeXml(val)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Worksheet ss:Name="${escapeXml(sheetName)}">
  <Table>
   ${headerRow}
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const exportType = searchParams.get('type') || 'students';
    const format = (searchParams.get('format') || 'csv').toLowerCase(); // 'csv' or 'excel' / 'xlsx'

    let headers: string[] = [];
    let rows: any[][] = [];
    let recordCount = 0;
    let sheetName = exportType.toUpperCase();

    switch (exportType) {
      // 1. Students Roster
      case 'students': {
        const students = await prisma.user.findMany({
          where: { role: UserRole.STUDENT },
          include: { studentProfile: true },
          orderBy: { createdAt: 'desc' },
        });
        recordCount = students.length;
        sheetName = 'Students';
        headers = ['User ID', 'Name', 'Email', 'Mobile', 'City', 'State', 'Referral Code', 'Joined Date'];
        rows = students.map((s) => [
          s.id,
          s.name,
          s.email,
          s.studentProfile?.mobile || '',
          s.studentProfile?.city || '',
          s.studentProfile?.state || '',
          s.studentProfile?.referralCode || '',
          s.createdAt.toISOString(),
        ]);
        break;
      }

      // 2. Courses & Batches Catalogue
      case 'courses-batches': {
        const [courses, batches] = await Promise.all([
          prisma.course.findMany({ orderBy: { createdAt: 'desc' } }),
          prisma.batch.findMany({ orderBy: { createdAt: 'desc' } }),
        ]);
        recordCount = courses.length + batches.length;
        sheetName = 'Catalogue';
        headers = ['Entity Type', 'ID', 'Title / Name', 'Slug', 'Category ID', 'Base Fee', 'Discounted Fee', 'Validity Type', 'Published', 'Created At'];
        const courseRows = courses.map((c) => [
          'COURSE',
          c.id,
          c.title,
          c.slug,
          c.categoryId,
          c.basePrice,
          c.discountedPrice ?? c.basePrice,
          c.validityType,
          c.isPublished ? 'YES' : 'NO',
          c.createdAt.toISOString(),
        ]);
        const batchRows = batches.map((b) => [
          'BATCH',
          b.id,
          b.name,
          b.slug,
          b.categoryId,
          b.basePrice,
          b.discountedPrice ?? b.basePrice,
          b.validityType,
          b.isPublished ? 'YES' : 'NO',
          b.createdAt.toISOString(),
        ]);
        rows = [...courseRows, ...batchRows];
        break;
      }

      // 3. Course & Batch Enrolments
      case 'enrollments': {
        const entitlements = await prisma.entitlement.findMany({
          include: {
            user: { select: { name: true, email: true } },
            course: { select: { title: true } },
            batch: { select: { name: true } },
          },
          orderBy: { createdAt: 'desc' },
        });
        recordCount = entitlements.length;
        sheetName = 'Enrolments';
        headers = ['Entitlement ID', 'Student Name', 'Student Email', 'Product Type', 'Title', 'Status', 'Start Date', 'Expires At'];
        rows = entitlements.map((e: any) => [
          e.id,
          e.user?.name || '',
          e.user?.email || '',
          e.courseId ? 'COURSE' : 'BATCH',
          e.course?.title || e.batch?.name || '',
          e.isActive ? 'ACTIVE' : 'INACTIVE',
          e.startsAt.toISOString(),
          e.expiresAt ? e.expiresAt.toISOString() : 'LIFETIME',
        ]);
        break;
      }

      // 4. Consolidated Orders, Payments & Refunds
      case 'orders':
      case 'orders-payments-refunds': {
        const orders = await prisma.order.findMany({
          include: {
            user: { select: { name: true, email: true } },
            course: { select: { title: true } },
            batch: { select: { name: true } },
            payments: true,
            refund: true,
          },
          orderBy: { createdAt: 'desc' },
        });
        recordCount = orders.length;
        sheetName = 'Transactions';
        headers = [
          'Order ID',
          'Order Number',
          'Student Name',
          'Student Email',
          'Product Title',
          'Original Amount',
          'Total Discount',
          'Final Amount',
          'Order Status',
          'Gateway',
          'Gateway Payment ID',
          'Refund Status',
          'Created At',
        ];
        rows = orders.map((o: any) => [
          o.id,
          o.orderNumber,
          o.user?.name || '',
          o.user?.email || '',
          o.course?.title || o.batch?.name || '',
          o.originalAmount,
          (o.couponDiscount || 0) + (o.referralDiscount || 0),
          o.finalAmount,
          o.status,
          o.paymentGateway,
          o.payments && o.payments.length > 0 ? o.payments[0].cashfreePaymentId : '',
          o.refund ? o.refund.status : 'NONE',
          o.createdAt.toISOString(),
        ]);
        break;
      }

      // 5. Tuition Invoices & Receipts
      case 'invoices': {
        const invoices = await prisma.invoice.findMany({
          include: {
            order: {
              include: { user: { select: { name: true, email: true } } },
            },
          },
          orderBy: { issuedAt: 'desc' },
        });
        recordCount = invoices.length;
        sheetName = 'Invoices';
        headers = ['Invoice ID', 'Invoice Number', 'Order Number', 'Student Name', 'Total Amount', 'Place of Supply', 'Tax Status', 'Issued Date'];
        rows = invoices.map((i: any) => [
          i.id,
          i.invoiceNumber,
          i.order?.orderNumber || '',
          i.recipientName || i.order?.user?.name || '',
          i.totalAmount,
          i.recipientState || 'Uttar Pradesh',
          'PROVISIONAL_TUITION_RECEIPT',
          i.issuedAt.toISOString(),
        ]);
        break;
      }

      // 6. Coupons & Referral Rewards
      case 'coupons':
      case 'coupons-referrals': {
        const [coupons, rewards] = await Promise.all([
          prisma.coupon.findMany({
            include: { redemptions: { select: { id: true } } },
            orderBy: { validFrom: 'desc' },
          }),
          prisma.rewardLedger.findMany({
            include: { user: { select: { name: true, email: true } } },
            orderBy: { createdAt: 'desc' },
            take: 200,
          }),
        ]);
        recordCount = coupons.length + rewards.length;
        sheetName = 'Promotions';
        headers = ['Type', 'Identifier / Code', 'User / Account', 'Reward / Discount Type', 'Value / Amount', 'Times Redeemed / Reference', 'Active / Valid Until'];
        const couponRows = coupons.map((c: any) => [
          'COUPON',
          c.code,
          'ALL_STUDENTS',
          c.discountType,
          c.discountValue,
          c.redemptions.length,
          c.isActive ? `ACTIVE (Until ${c.validUntil.toISOString()})` : 'INACTIVE',
        ]);
        const rewardRows = rewards.map((r: any) => [
          'REFERRAL_REWARD',
          r.id,
          `${r.user?.name || ''} (${r.user?.email || ''})`,
          r.rewardType,
          r.amount,
          r.referenceId || 'N/A',
          r.createdAt.toISOString(),
        ]);
        rows = [...couponRows, ...rewardRows];
        break;
      }

      // 7. Academic Certificates Ledger
      case 'certificates': {
        const certs = await prisma.certificate.findMany({
          include: { user: { select: { name: true, email: true } } },
          orderBy: { issuedAt: 'desc' },
        });
        recordCount = certs.length;
        sheetName = 'Certificates';
        headers = ['Certificate ID', 'Certificate Number', 'Student Name', 'Student Email', 'Course / Programme Title', 'Completion Date', 'Issued At'];
        rows = certs.map((c) => [
          c.id,
          c.certificateNumber,
          c.user?.name || '',
          c.user?.email || '',
          c.courseOrBatchTitle,
          c.completionDate.toISOString(),
          c.issuedAt.toISOString(),
        ]);
        break;
      }

      // 8. Support & Doubts Tickets
      case 'tickets': {
        const tickets = await prisma.ticket.findMany({
          include: {
            student: { select: { name: true, email: true } },
            messages: { select: { id: true } },
          },
          orderBy: { updatedAt: 'desc' },
        });
        recordCount = tickets.length;
        sheetName = 'SupportTickets';
        headers = ['Ticket ID', 'Ticket Number', 'Student Name', 'Student Email', 'Category', 'Subject', 'Status', 'Messages Count', 'Created At', 'Updated At'];
        rows = tickets.map((t: any) => [
          t.id,
          t.ticketNumber,
          t.student?.name || '',
          t.student?.email || '',
          t.category,
          t.subject,
          t.status,
          t.messages.length,
          t.createdAt.toISOString(),
          t.updatedAt.toISOString(),
        ]);
        break;
      }

      // 9. Revenue & Financial Summary
      case 'revenue': {
        const payments = await prisma.payment.findMany({
          where: { status: 'SUCCESS' },
          include: { order: { include: { course: true, batch: true } } },
        });
        const refunds = await prisma.refund.findMany({
          where: { status: 'APPROVED' },
          include: { order: true },
        });

        recordCount = payments.length;
        sheetName = 'Revenue';
        headers = ['Transaction Type', 'Order Number', 'Item Title', 'Gross Amount', 'Payment Gateway', 'Date'];
        const paymentRows = payments.map((p: any) => [
          'PAYMENT_RECEIPT',
          p.order?.orderNumber || '',
          p.order?.course?.title || p.order?.batch?.name || 'General Tuition',
          p.amount,
          p.paymentGateway,
          p.createdAt.toISOString(),
        ]);
        const refundRows = refunds.map((r: any) => [
          'REFUND_DEDUCTION',
          r.order?.orderNumber || '',
          'Approved Student Refund',
          -(r.order?.finalAmount || 0),
          'CASHFREE',
          r.processedAt ? r.processedAt.toISOString() : r.createdAt.toISOString(),
        ]);
        rows = [...paymentRows, ...refundRows];
        break;
      }

      // 10. Administrative Audit Logs
      case 'audit-logs': {
        const logs = await prisma.auditEvent.findMany({
          include: { admin: { select: { name: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          take: 1000,
        });
        recordCount = logs.length;
        sheetName = 'AuditLogs';
        headers = ['Log ID', 'Admin Name', 'Admin Email', 'Action', 'Entity Type', 'Entity ID', 'IP Address', 'Timestamp'];
        rows = logs.map((l) => [
          l.id,
          l.admin?.name || '',
          l.admin?.email || '',
          l.action,
          l.entityType,
          l.entityId,
          l.ipAddress || 'Unknown',
          l.createdAt.toISOString(),
        ]);
        break;
      }

      default:
        return NextResponse.json(
          {
            error: `Invalid export type: ${exportType}. Allowed types: students, courses-batches, enrollments, orders, invoices, coupons, certificates, tickets, revenue, audit-logs.`,
          },
          { status: 400 }
        );
    }

    // Record immutable AuditEvent
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'DATA_EXPORT_GENERATED',
      entityType: 'Export',
      entityId: `${exportType}_${format}`,
      newValues: { exportType, format, recordCount },
      ipAddress: resolveClientIp(req).auditIp,
      userAgent: req.headers.get('user-agent') || 'AdminPortal',
    });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    if (format === 'excel' || format === 'xlsx') {
      const xmlContent = arrayToExcelXml(sheetName, headers, rows);
      const filename = `mkan2_export_${exportType}_${timestamp}.xls`;
      return new NextResponse(xmlContent, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    }

    // Default to CSV with UTF-8 BOM
    const csvContent = arrayToCsv(headers, rows);
    const filename = `mkan2_export_${exportType}_${timestamp}.csv`;
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error: any) {
    console.error('Data export error:', error);
    return NextResponse.json(
      { error: 'Failed to generate data export', details: error.message },
      { status: 500 }
    );
  }
}
