import 'jsr:@supabase/functions-js@2.89.0/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2.89.0';
import { customerIdentity } from '../_shared/customer-session.ts';
import { createCustomerBookingHandler } from './handler.ts';
import { confirmGooglePhone, startGoogleTestPhone } from './google-phone.ts';
import { bookingMonth } from './statistics.ts';
import { bookingRPC, recoveredServiceNames } from './native-compatibility.ts';
import { paymentControlsFromEnv, sandboxApi } from '../_shared/payment-controls.ts';
import { bookingBackground, myfatoorahBooking, websiteBookingPayments } from './myfatoorah.ts';
import { paymentMethodCatalog } from '../_shared/myfatoorah-methods.ts';
import { withErrorReporting } from '../_shared/error-reporting.ts';

const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const admin = createClient(Deno.env.get('SUPABASE_URL') || '', secret, { auth: { persistSession: false, autoRefreshToken: false } });
const projectId = Deno.env.get('CHECKOUT_GOOGLE_PROJECT') || '';
const apiKey = Deno.env.get('CHECKOUT_GOOGLE_API_KEY') || '';
const appId = Deno.env.get('CHECKOUT_GOOGLE_APP_ID') || '';
const testPhones = (Deno.env.get('CHECKOUT_GOOGLE_TEST_PHONES') || '').split(',').filter(value => /^\+[1-9]\d{7,14}$/.test(value));
const cloudTest = Deno.env.get('APP_ENV') === 'cloud-test';
const enabled = Deno.env.get('CHECKOUT_GOOGLE_PHONE_ENABLED') === 'true';
const phone = enabled && /^[a-z][a-z0-9-]{4,29}$/.test(projectId) && apiKey && appId && (!cloudTest || testPhones.length)
  ? { projectId, apiKey, appId, ...(cloudTest ? { testPhones } : {}) } : undefined;
if (enabled && !phone) throw Error('Checkout phone verification is enabled but not configured');

// Service-only lookup; called only after a successful book or validated recovery.
async function bookingShareUrl(id: string) {
  const result = await admin.rpc('customer_booking_share', { p_action: 'receipt', p_data: { booking_id: id } });
  if (result.error || !/^[0-9a-f]{64}$/.test(result.data?.publicId)) throw Error('Share link unavailable');
  return new URL('/booking/share#' + result.data.publicId, Deno.env.get('APP_URL') || '').href;
}

type RecoveryRow = {
  id: string; date: string; time: string; duration: number; price: number; status: string;
  service_ids: string[]; service_snapshot: unknown; package_snapshot: unknown; created_at: string;
  customers: { email: string | null } | null;
  branches: { name: string; name_ar: string | null; address: string | null; location_url: string | null };
  barbers: { name: string; name_ar: string | null };
};
const payments = paymentControlsFromEnv();
const bootedAt = new Date().toISOString();
// Only the hosted Test sandbox has shop payment methods; Live books as before.
const shopPaymentPolicy = cloudTest && payments.sandbox;
const bookingRpc = async (action: string, id: string | null, data: Record<string, unknown>) => {
  const result = await admin.rpc('test_shop_booking', { p_action: action, p_id: id, p_data: data });
  if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
  return result.data;
};
const myfatoorahToken = Deno.env.get('MYFATOORAH_SANDBOX_TOKEN') || '';
const myfatoorah = shopPaymentPolicy && myfatoorahToken ? myfatoorahBooking({
  token: myfatoorahToken,
  methods: paymentMethodCatalog({ api: sandboxApi, token: myfatoorahToken }),
  rpc: async (action, id, data) => {
    const result = await admin.rpc('myfatoorah_test_booking', { p_action: action, p_id: id, p_data: data });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
    return result.data;
  },
}) : undefined;
const web = createCustomerBookingHandler({
  environment: Deno.env.get('APP_ENV') || '',
  productionEnabled: Deno.env.get('CUSTOMER_ACCOUNTS_ENABLED') === 'true',
  cloudTestProjectRef: Deno.env.get('CLOUD_TEST_PROJECT_REF'),
  cloudAccessKey: Deno.env.get('CLOUD_TEST_ACCESS_KEY'),
  appUrl: Deno.env.get('APP_URL') || '',
  publicUrl: Deno.env.get('CUSTOMER_PUBLIC_API_URL') || Deno.env.get('CUSTOMER_BOOKING_TEST_API_URL') || '',
  secret,
  phone,
  shopPaymentPolicy,
  websitePaymentPilot: myfatoorah ? websiteBookingPayments(myfatoorah, data => bookingRpc('slots', null, data), payments.acceptsCustomer) : undefined,
  checkoutPolicy: async () => {
    const result = await admin.rpc('customer_checkout_policy');
    if (result.error || !['standard', 'email_only'].includes(result.data)) throw Error('Checkout policy unavailable');
    return result.data;
  },
  limitGuest: async (email, ip) => {
    const buckets: [string,string,number][] = [['email',email,12]];
    // An unavailable proxy address must not create one shared limit for every guest.
    if (ip !== 'unknown' && /^[a-fA-F0-9:.]{3,64}$/.test(ip)) buckets.push(['ip',ip,30]);
    for (const [scope, value, max] of buckets) {
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('guest-email:'+scope+':'+value))),x=>x.toString(16).padStart(2,'0')).join('');
      const result = await admin.rpc('customer_account_api',{p_action:'limit',p_data:{key:hash,max}});
      if(result.error)throw Error('UNAVAILABLE');
      if(result.data!==true)return false;
    }
    return true;
  },
  startTestPhone: number => phone && cloudTest ? startGoogleTestPhone(phone, number) : Promise.reject(Error('PHONE_UNAVAILABLE')),
  confirmPhone: (session, code, number) => phone ? confirmGooglePhone(phone, session, code, number) : Promise.resolve(false),
  accountPhone: async (customerId, country, number, verified) => {
    const result = await admin.rpc('customer_checkout_phone', { p_customer: customerId, p_country: country, p_phone: number, p_verified: verified });
    if (result.error) throw Error(result.error.message);
    return result.data === true;
  },
  statistics: async () => {
    const month = bookingMonth();
    // Return counts only; no staff contacts, customer identities or booking rows.
    const [shops, barbers, bookings] = await Promise.all([
      admin.from('branches').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('publication_state', 'published'),
      admin.from('barbers').select('id,branches!inner(status,publication_state)', { count: 'exact', head: true }).eq('status', 'active').eq('branches.status', 'active').eq('branches.publication_state', 'published'),
      admin.from('bookings').select('id', { count: 'exact', head: true }).gte('date', month.start).lt('date', month.end).not('status', 'in', '(cancelled,no_show)'),
    ]);
    if ([shops, barbers, bookings].some(result => result.error || result.count === null)) throw Error('Statistics unavailable');
    return { shops: shops.count!, monthlyBookings: bookings.count!, barbers: barbers.count! };
  },
  customer: async token => {
    const identity = await customerIdentity(admin, token);
    if (!identity) return null;
    const result = await admin.rpc('customer_account_api', {p_action:'profile',p_data:identity});
    if (result.error || !result.data) return null;
    // The canonical account address, rather than client contact metadata, is the
    // email-only checkout identity. A phone-confirmed login alone is insufficient.
    const auth = await admin.auth.admin.getUserById(result.data.id);
    if (auth.error) throw Error('Account unavailable');
    return {...result.data,email:auth.data.user?.email_confirmed_at ? auth.data.user.email : undefined,session_id:identity.session_id};
  },
  discovery: async (action, data) => {
    const result = await admin.rpc('customer_booking_discovery', { p_action: action, p_data: data });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
    return result.data;
  },
  packages: async (shop, barber, date) => {
    const result = await admin.rpc('customer_package_catalog', { p_shop: shop, p_barber: barber, p_date: date });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
    return result.data;
  },
  catalog: async () => {
    // Explicit projections: no customer records, staff contacts or booking data.
    const [branches, barbers, services, ratingResult, accessResult, barberAccessResult] = await Promise.all([
      admin.from('branches').select('id,name,name_ar,city,address,image_url,location_url,working_hours,governorates:governorate_id(id,name_en,name_ar),areas:area_id(id,name_en,name_ar,governorates:governorate_id(id,name_en,name_ar))').eq('status', 'active').eq('publication_state', 'published').order('name'),
      admin.from('barbers').select('id,branch_id,name,name_ar,avatar_url,service_ids,service_durations,max_booking_days,availability').eq('status', 'active').order('name'),
      admin.from('services').select('id,branch_id,name,name_ar,description,duration,price').eq('status', 'active').order('name'),
      admin.rpc('customer_catalog_ratings'),
      admin.rpc('customer_bookable_shops'),
      admin.rpc('customer_bookable_barbers'),
    ]);
    if (branches.error || barbers.error || services.error || accessResult.error || !Array.isArray(accessResult.data) || barberAccessResult.error || !Array.isArray(barberAccessResult.data)) throw Error('Catalog unavailable');
    const eligibleShops = new Set<string>(accessResult.data);
    const eligibleBarbers = new Set<string>(barberAccessResult.data);
    const serviceIds = new Set(services.data.map(service => service.id));
    const readyBarbers = barbers.data.filter(barber => {
      const shop = branches.data.find(shop => shop.id === barber.branch_id);
      const offered = services.data.filter(service => service.branch_id === barber.branch_id && barber.service_ids?.includes(service.id) && serviceIds.has(service.id));
      if (!shop || !eligibleShops.has(shop.id) || !eligibleBarbers.has(barber.id) || !offered.length) return false;
      const schedule = (barber.availability || {}) as Record<string, { enabled?: boolean; available?: boolean; start?: string; end?: string }>;
      const shopHours = (shop.working_hours || {}) as Record<string, { open?: string; close?: string }>;
      const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
      return Object.entries(schedule).some(([day, hours]) => {
        const opening = shopHours[day];
        if (!(hours.enabled ?? hours.available) || !hours.start || !hours.end || !opening?.open || !opening.close) return false;
        const available = Math.min(minutes(hours.end), minutes(opening.close)) - Math.max(minutes(hours.start), minutes(opening.open));
        return offered.some(service => Number((barber.service_durations as Record<string, number>)?.[service.id] ?? service.duration) <= available);
      });
    });
    const readyShopIds = new Set(readyBarbers.map(barber => barber.branch_id));
    const readyBranches = branches.data.filter(branch => readyShopIds.has(branch.id));
    const branchIds = new Set(readyBranches.map(branch => branch.id));
    if (ratingResult.error) console.warn('Catalog ratings unavailable', ratingResult.error.code);
    const ratings = ratingResult.error ? undefined : ratingResult.data;
    return {
      branches: readyBranches.map(({ working_hours: _hours, ...branch }) => {
        const area = Array.isArray(branch.areas) ? branch.areas[0] : branch.areas;
        return { ...branch, city: area?.name_en || branch.city?.trim() || '', city_ar: area?.name_ar ?? null,
          area_id: area?.id ?? null, governorates: area?.governorates || branch.governorates,
          rating: ratings ? ratings.shops[branch.id] ?? null : undefined };
      }),
      barbers: readyBarbers.filter(barber => branchIds.has(barber.branch_id))
        .map(({ availability: _hours, ...barber }) => ({ ...barber, rating: ratings ? ratings.barbers[barber.id] ?? null : undefined })),
      services: services.data.filter(service => branchIds.has(service.branch_id)),
    };
  },
  claim: async data => {
    const result = await admin.rpc('customer_claim_booking', { p_booking: data.booking_id, p_account: data.account_user_id, p_session: data.session_id });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
    return result.data;
  },
  ...{
  close: async (id: string) => {
    const result = await admin.rpc('native_close_booking_attempt', { p_booking: id });
    if (result.error) throw Error('Resolution unavailable');
    return result.data;
  },
  recover: async (proof: { id: string }) => {
    const { data: b, error } = await admin.from('bookings')
      .select('id,date,time,duration,price,status,service_ids,service_snapshot,package_snapshot,created_at,branches!inner(name,name_ar,address,location_url),barbers!inner(name,name_ar),customers(email)')
      .eq('id', proof.id).returns<RecoveryRow[]>().maybeSingle();
    if (error) throw Error('Recovery unavailable');
    // The signed random ID is the receipt capability. Later canonical contact
    // edits must not hide an already committed result from its original holder.
    if (!b) return null;
    const serviceNames = await recoveredServiceNames(b.service_snapshot, b.service_ids, async ids => {
      const services = await admin.from('services').select('id,name,name_ar').in('id', ids);
      if (services.error) throw Error('Recovery unavailable');
      return services.data;
    });
    return { id: b.id, reference: b.id.replaceAll('-', '').slice(0, 10).toUpperCase(),
      date: b.date, time: b.time.slice(0, 5), duration: b.duration, price: b.price, status: b.status,
      branch_name: b.branches.name, branch_name_ar: b.branches.name_ar, address: b.branches.address,
      location_url: b.branches.location_url, barber_name: b.barbers.name, barber_name_ar: b.barbers.name_ar,
      service_names: serviceNames, package: b.package_snapshot, created_at: b.created_at, receiptEmail: b.customers?.email, shareUrl: await bookingShareUrl(b.id) };
  },
  },
  groupBooking: async (action, data) => {
    const result = await admin.rpc('customer_group_booking', { p_action: action, p_data: data });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
    if (action !== 'book') return result.data;
    return { ...result.data, bookings: await Promise.all(result.data.bookings.map(async (item: Record<string, unknown>) => ({ ...item, shareUrl: await bookingShareUrl(String(item.id)) }))) };
  },
  booking: async (action, data) => {
    const shopPayment = ['book-at-shop', 'shop-payment-slots'].includes(action);
    const result = await admin.rpc(shopPayment ? 'test_shop_booking' : bookingRPC(action), {
      p_action: action === 'shop-payment-slots' ? 'slots' : action,
      p_data: data, ...(shopPayment ? { p_id: data.id ?? null } : {}),
    });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
    return ['book', 'book-at-shop'].includes(action) ? { ...result.data, shareUrl: await bookingShareUrl(result.data.id) } : result.data;
  },
});
const background = bookingBackground({
  myfatoorah,
  web,
  // Reports a pause start only, with this copy's boot time; the database
  // ignores a report from a copy that booted before the operator ended the
  // pause (docs/payments-live-readiness.md).
  syncPause: shopPaymentPolicy && !payments.acceptsCustomer ? async () => {
    const result = await admin.rpc('payments_test_sync_customer_pause', { p_paused: true, p_reported_from: bootedAt });
    if (result.error) throw Error(`${result.error.code} ${result.error.message}`);
  } : undefined,
});
Deno.serve(withErrorReporting('customer-booking', background));
