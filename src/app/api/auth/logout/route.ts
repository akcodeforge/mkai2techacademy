import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, getSessionUser } from '@/lib/auth/session';
import prisma from '@/lib/prisma';

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    let deviceFingerprint: string | null = null;

    try {
      const body = await req.json();
      deviceFingerprint = body.deviceFingerprint || null;
    } catch {
      // Body may be empty on simple logout
    }

    if (user) {
      await prisma.user.update({
        where: { id: user.id },
        data: { tokenVersion: { increment: 1 } },
      });

      if (deviceFingerprint) {
        // Specifically release the video lease held by this calling device
        await prisma.sessionLease.updateMany({
          where: {
            userId: user.id,
            deviceFingerprint,
            isActive: true,
          },
          data: {
            isActive: false,
          },
        });
      } else {
        // Release active video lease held by the logging out user
        await prisma.sessionLease.updateMany({
          where: {
            userId: user.id,
            isActive: true,
          },
          data: {
            isActive: false,
          },
        });
      }
    }

    // Clear session cookie on the calling device only
    const cookieData = clearSessionCookie();
    const response = NextResponse.json(
      {
        success: true,
        message: 'Logged out successfully.',
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache',
        },
      }
    );
    response.cookies.set(cookieData.name, cookieData.value, cookieData.options);
    return response;
  } catch {
    return NextResponse.json(
      { error: 'Logout failed.' },
      {
        status: 500,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache',
        },
      }
    );
  }
}
