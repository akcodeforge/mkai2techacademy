export enum UserRole {
  STUDENT = 'STUDENT',
  BATCH_ADMIN = 'BATCH_ADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum TwoFactorMethod {
  AUTHENTICATOR_APP = 'AUTHENTICATOR_APP',
  EMAIL_OTP = 'EMAIL_OTP',
}

export enum ProductType {
  COURSE = 'COURSE',
  BATCH = 'BATCH',
}

export enum ValidityType {
  DAYS_30 = 'DAYS_30',
  MONTHS_3 = 'MONTHS_3',
  MONTHS_6 = 'MONTHS_6',
  YEAR_1 = 'YEAR_1',
  LIFETIME = 'LIFETIME',
  CUSTOM_DAYS = 'CUSTOM_DAYS',
}

export enum VideoProvider {
  YOUTUBE = 'YOUTUBE',
  MUX = 'MUX',
  CLOUDINARY = 'CLOUDINARY',
  ANT_MEDIA = 'ANT_MEDIA',
}

export enum OrderStatus {
  PENDING = 'PENDING',
  VERIFICATION_PENDING = 'VERIFICATION_PENDING',
  SUCCESSFUL = 'SUCCESSFUL',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
}

export enum PaymentGateway {
  CASHFREE = 'CASHFREE',
  MANUAL_ADMIN = 'MANUAL_ADMIN',
  MANUAL_UPI = 'MANUAL_UPI',
}

export enum RefundStatus {
  REQUESTED = 'REQUESTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PROCESSING = 'PROCESSING',
  REFUNDED = 'REFUNDED',
}

export enum TicketStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
}

export enum TicketCategory {
  PAYMENT = 'PAYMENT',
  COURSE = 'COURSE',
  VIDEO = 'VIDEO',
  ACCOUNT = 'ACCOUNT',
  OTHER = 'OTHER',
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl?: string | null;
  twoFactorVerified?: boolean;
  lastActiveTimestamp?: number;
  tokenVersion?: number;
}
