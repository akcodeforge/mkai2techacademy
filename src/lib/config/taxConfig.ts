/**
 * Centralized Tax & GST Configuration — M KAI² TECH ACADEMY
 *
 * Applicable taxes should only be displayed after explicit confirmation
 * from the academy's chartered accountant. In the interim, public pages and
 * invoice modals must display transparent tuition fees and clearly state that
 * statutory tax rates, SAC classifications, and GST itemization are pending
 * formal accountant determination.
 */

export interface TaxConfig {
  isTaxConfirmed: boolean;
  provisionalNotice: string;
  checkoutNotice: string;
  invoiceNotice: string;
  defaultSacCode: string;
  provisionalInvoiceTitle: string;
  provisionalInvoiceNotice: string;
}

export const TAX_CONFIG: TaxConfig = {
  // Flag indicating whether the academy's accountant has confirmed the exact tax classification
  isTaxConfirmed: false,

  // Default placeholder for SAC code pending written determination by accountant
  defaultSacCode: '[Pending SAC Confirmation]',

  // Public tuition pricing notice shown on course and batch detail cards
  provisionalNotice: '* Tuition fees shown. Applicable statutory taxes (GST/SAC), if determined applicable by the Academy\'s chartered accountant, will be itemized upon confirmed billing.',

  // Notice displayed at checkout
  checkoutNotice: 'Tuition billing. Statutory taxes (CGST/SGST/IGST), if applicable, are determined and itemized based on verified student place of supply only after formal accountant sign-off.',

  // Notice for legal & policy pages
  invoiceNotice: 'Official invoices and credit notes will reflect applicable statutory taxes as determined by the Academy’s confirmed tax accounting rules.',

  // Title for invoice modal while pending accountant confirmation
  provisionalInvoiceTitle: 'PROVISIONAL TUITION RECEIPT / INVOICE',

  // Mandatory legal disclaimer on invoice receipts
  provisionalInvoiceNotice: 'Provisional Tuition Receipt: Statutory tax classification (GST rates and SAC codes) is pending formal written determination by the Academy\'s chartered accountant. No unconfirmed statutory tax assessment is claimed.',
};
