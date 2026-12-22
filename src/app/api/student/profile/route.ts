import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { resolveClientIp } from '@/lib/auth/clientIp';

/**
 * GET: Retrieve student profile
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  const user = await prisma.user.findUnique({
    where: { id: auth.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      role: true,
      createdAt: true,
      studentProfile: true,
      preferences: true,
      policyAcceptances: {
        orderBy: { acceptedAt: 'desc' },
        take: 1,
      },
    },
  });

  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, profile: user });
}

/**
 * PATCH: Update student profile
 * PRD §6: Student can edit permitted fields EXCEPT email and mobile!
 */
export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const {
      name,
      dob,
      classOrQualification,
      city,
      state,
      pincode,
      addressLine,
      courseInterests,
      policyAccepted,
      policyVersion,
    } = body;

    // Check if student attempted to alter protected email
    if (body.email !== undefined) {
      return NextResponse.json(
        { error: 'Security Violation: Registered email cannot be altered directly. Contact support for assistance.' },
        { status: 400 }
      );
    }

    // Check existing profile to enforce PRD §6: mobile can only be set once during initial profile completion
    const existingProfile = await prisma.studentProfile.findUnique({
      where: { userId: auth.user.id },
      select: { mobile: true },
    });

    let normalizedMobile: string | undefined = undefined;
    if (body.mobile !== undefined) {
      const raw = String(body.mobile || '').trim().replace(/[\s-]/g, '');
      const digits = raw.startsWith('+91') ? raw.slice(3) : raw.startsWith('91') && raw.length === 12 ? raw.slice(2) : raw;
      if (!/^[6-9]\d{9}$/.test(digits)) {
        return NextResponse.json(
          { error: 'Please enter a valid 10-digit Indian mobile number (with or without +91).' },
          { status: 400 }
        );
      }
      const candidate = `+91${digits}`;
      if (existingProfile?.mobile && existingProfile.mobile !== candidate) {
        return NextResponse.json(
          { error: 'Registered mobile number cannot be altered directly. Contact support for assistance.' },
          { status: 400 }
        );
      }
      if (!existingProfile?.mobile) {
        normalizedMobile = candidate;
      }
    }

    // Update user display name if provided
    if (name) {
      await prisma.user.update({
        where: { id: auth.user.id },
        data: { name },
      });
    }

    // Update StudentProfile permitted fields
    const updatedProfile = await prisma.studentProfile.upsert({
      where: { userId: auth.user.id },
      create: {
        userId: auth.user.id,
        ...(normalizedMobile !== undefined ? { mobile: normalizedMobile } : {}),
        dob: dob ? new Date(dob) : null,
        classOrQualification: classOrQualification || null,
        city: city || null,
        state: state || null,
        pincode: pincode || null,
        addressLine: addressLine || null,
        courseInterests: Array.isArray(courseInterests)
          ? courseInterests
          : typeof courseInterests === 'string' && courseInterests
            ? JSON.parse(courseInterests)
            : [],
        referralCode: `MKAN${Math.floor(1000 + Math.random() * 9000)}`,
        isVerified: true,
      },
      update: {
        ...(normalizedMobile !== undefined ? { mobile: normalizedMobile } : {}),
        dob: dob ? new Date(dob) : undefined,
        classOrQualification: classOrQualification !== undefined ? classOrQualification : undefined,
        city: city !== undefined ? city : undefined,
        state: state !== undefined ? state : undefined,
        pincode: pincode !== undefined ? pincode : undefined,
        addressLine: addressLine !== undefined ? addressLine : undefined,
        courseInterests:
          courseInterests !== undefined
            ? Array.isArray(courseInterests)
              ? courseInterests
              : typeof courseInterests === 'string' && courseInterests
                ? JSON.parse(courseInterests)
                : []
            : undefined,
      },
    });

    // Record Terms and Policy Acceptance if provided
    if (policyAccepted && policyVersion) {
      await prisma.policyAcceptance.create({
        data: {
          userId: auth.user.id,
          policyVersion,
          ipAddress: resolveClientIp(req).auditIp,
        },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully.',
      profile: updatedProfile,
    });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { error: 'This mobile number is already registered with another account.' },
        { status: 409 }
      );
    }
    console.error('Profile update error:', error);
    return NextResponse.json({ error: 'Failed to update profile', details: error.message }, { status: 500 });
  }
}
