/**
 * Store settings (wp-admin → Prakriti → Store settings). Every key the storefront reads is filled in, so no
 * "[X to Y]" placeholder ever shows. Tests read these values instead of repeating them.
 */
export const SETTINGS = {
  dispatch_time: '1 to 2 business days',
  delivery_time: '3 to 6 business days',
  returns_days: '7',
  refund_days: '5',
  report_days: '2',
  return_postage: 'We pay return postage for damaged, missing or wrong items.',
  reply_days: '1',
  bulk_reply_days: '2',
  contact_email: 'hello@example.test',
  support_phone: '+91 98765 43210',
  support_hours: 'Monday to Saturday, 10:00 to 18:00 IST',
  business_address: '12 Test Lane, Thane, Maharashtra 400601',
  seller_name: 'Prakriti Store',
  seller_location: 'Thane, Maharashtra',
  country_of_origin: 'Nepal',
  courts_city: 'Thane',
  grievance_name: 'Test Officer',
  grievance_contact: 'grievance@example.test',
  instagram_url: 'https://instagram.example.test/prakriti',
  facebook_url: 'https://facebook.example.test/prakriti',
  linkedin_url: '',
  whatsapp_url: 'https://wa.example.test/919876543210',
  pinterest_url: '',
} as const;

/** WordPress's site title: Razorpay's window and email subjects use it. */
export const SITE_TITLE = 'Prakriti';
