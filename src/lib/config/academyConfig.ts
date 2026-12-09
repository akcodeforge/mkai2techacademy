/**
 * Academy Institutional & Contact Configuration — M KAI² TECH ACADEMY
 *
 * All contact details are managed through this central configuration.
 * To ensure complete integrity, unverified details are explicitly tagged as
 * [Pending Academy Confirmation] until formally confirmed by academy administrators.
 */

export interface AcademyContactConfig {
  isConfirmed: boolean;
  campusAddress: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
    displayAddress: string;
    statusLabel: string;
  };
  emails: {
    admissions: string;
    support: string;
    statusLabel: string;
  };
  phoneWhatsApp: {
    displayNumber: string;
    rawNumber: string;
    statusLabel: string;
    isConfigured: boolean;
  };
  officeHours: {
    weekdays: string;
    sunday: string;
    holidays: string;
    statusLabel: string;
  };
  mapLocation: {
    isConfigured: boolean;
    embedUrl: string | null;
    statusLabel: string;
  };
}

export const ACADEMY_CONFIG: AcademyContactConfig = {
  isConfirmed: false,
  campusAddress: {
    line1: '[Campus Street Address Pending Official Confirmation]',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    pincode: '[PIN Code Pending]',
    displayAddress: 'M KAI² TECH ACADEMY, Lucknow, Uttar Pradesh [Physical Address Pending Confirmation]',
    statusLabel: 'Provisional (Pending Official Registration Documentation)',
  },
  emails: {
    admissions: 'contact@mkan2techacademy.com [Provisional]',
    support: 'support@mkan2techacademy.com [Provisional]',
    statusLabel: 'Domain Mail Routing in Setup',
  },
  phoneWhatsApp: {
    displayNumber: '[Official WhatsApp Desk: Pending SIM Registration]',
    rawNumber: '',
    statusLabel: 'Dedicated Academic Desk Number Pending Activation',
    isConfigured: false,
  },
  officeHours: {
    weekdays: 'Mon – Sat: 9:00 AM – 7:00 PM IST [Provisional]',
    sunday: 'Sunday: 10:00 AM – 2:00 PM IST [Provisional]',
    holidays: 'Closed on National Gazetted Holidays',
    statusLabel: 'Provisional Academic Counseling Timings',
  },
  mapLocation: {
    isConfigured: false,
    embedUrl: null,
    statusLabel: 'Campus location map will be embedded upon verified physical geocode confirmation in Lucknow, UP',
  },
};
