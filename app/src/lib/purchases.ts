// Purchases through RevenueCat. A build without this phone's RevenueCat key runs in "test mode":
// the paywall works the same but no money moves and nothing is sent to the store.
import { Alert, Linking } from 'react-native';
import Purchases, { INTRO_ELIGIBILITY_STATUS, PURCHASES_ERROR_CODE, type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';

import { ANDROID } from '@/theme';
import { accessFrom, MONTHLY_ID, PASS_ID, pretendAccess, productId, type Access } from './access';
import { plural } from './plan';

// Only the public store keys ("appl_" and "goog_") may ship inside the app. Anything else is ignored.
const KEY = ANDROID ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY : process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const API_KEY = KEY?.startsWith(ANDROID ? 'goog_' : 'appl_') ? KEY : undefined;
export const testMode = !API_KEY;

export type Product = {
  id: 'monthly' | 'pass';
  title: string;
  price: string;
  detail: string;
  /** 0 when there's no free trial, or this store account has already used it. */
  trialDays: number;
  pkg?: PurchasesPackage;
};

const PRETEND: Product[] = [
  { id: 'monthly', title: 'Monthly', price: '$7.99 / month', detail: '7 days free, then $7.99 a month. Renews automatically until you cancel.', trialDays: 7 },
  { id: 'pass', title: 'Recovery Pass', price: '$29.99', detail: '6 months of guided sessions for one payment. Doesn’t renew.', trialDays: 0 },
];

/** Starts RevenueCat and reports every change (a renewal, a refund, a purchase on another device). Call once. */
export function startPurchases(onChange: (a: Access) => void) {
  if (testMode) return;
  // No user id here: RevenueCat remembers the last one, and signing in below carries over anything bought before the account.
  Purchases.configure({ apiKey: API_KEY! });
  Purchases.addCustomerInfoUpdateListener((info) => onChange(accessFrom(info)));
}

/** Anonymous until the patient makes an account; then purchases move to that account. */
export async function identify(userId: string): Promise<Access | null> {
  if (testMode) return null;
  const before = (await Purchases.isAnonymous()) ? accessFrom(await Purchases.getCustomerInfo()).kind : 'none';
  const after = accessFrom((await Purchases.logIn(userId)).customerInfo);
  // An account that was used on another phone before doesn't take over a plan bought here without an account. Restoring moves it.
  return ANDROID && before !== 'none' && after.kind === 'none' ? restore() : after;
}

/** Back to an anonymous customer. What was bought stays with the account. */
export async function forgetUser() {
  if (testMode || (await Purchases.isAnonymous())) return;
  await Purchases.logOut();
}

/** What the patient has now, or null when purchases are pretend. */
export async function checkAccess(): Promise<Access | null> {
  return testMode ? null : accessFrom(await Purchases.getCustomerInfo());
}

const UNIT_DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30 };

/** The free days this patient would get now. */
async function freeDays({ product }: PurchasesPackage) {
  if (ANDROID) {
    // Google only lists offers this account can still use. This is the one purchasePackage() buys.
    const free = product.defaultOption?.freePhase?.billingPeriod;
    return free ? free.value * (UNIT_DAYS[free.unit] ?? 1) : 0;
  }
  const intro = product.introPrice;
  if (intro?.price !== 0 || !(await trialAllowed())) return 0;
  return intro.periodNumberOfUnits * (UNIT_DAYS[intro.periodUnit] ?? 1);
}

async function trialAllowed() {
  const all = await Purchases.checkTrialOrIntroductoryPriceEligibility([MONTHLY_ID]).catch(() => null);
  // When Apple can't say, show the full price: better than promising a free week that isn't there.
  return all?.[MONTHLY_ID]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
}

/** The plans on sale. Throws when none could be loaded, so nothing can be "bought" without the store. */
export async function loadProducts(): Promise<Product[]> {
  if (testMode) return PRETEND;
  const pkgs = (await Purchases.getOfferings()).current?.availablePackages ?? [];
  const find = (id: string) => pkgs.find((p) => productId(p.product.identifier) === id);
  const monthly = find(MONTHLY_ID);
  const pass = find(PASS_ID);
  const products: Product[] = [];
  if (monthly) {
    const { priceString } = monthly.product;
    const trialDays = await freeDays(monthly);
    products.push({
      id: 'monthly',
      title: 'Monthly',
      price: `${priceString} / month`,
      detail: `${trialDays ? `${plural(trialDays, 'day')} free, then ` : ''}${priceString} a month. Renews automatically until you cancel.`,
      trialDays,
      pkg: monthly,
    });
  }
  if (pass) {
    products.push({
      id: 'pass',
      title: 'Recovery Pass',
      price: pass.product.priceString,
      detail: '6 months of guided sessions for one payment. Doesn’t renew.',
      trialDays: 0,
      pkg: pass,
    });
  }
  if (!products.length) throw new Error('No plans available');
  return products;
}

/** waiting: a parent or the bank still has to approve. unconfirmed: the store took the purchase but access isn't showing yet. */
export type Bought = { status: 'active'; access: Access } | { status: 'cancelled' | 'waiting' | 'unconfirmed' };

/** `before` is what the patient had until now. A pass bought next to a running plan only counts once the pass itself shows up. */
export async function buy(p: Product, before: Access): Promise<Bought> {
  if (testMode) return { status: 'active', access: pretendAccess(p.id === 'pass' ? 'pass' : p.trialDays ? 'trial' : 'monthly', Date.now(), before) };
  if (!p.pkg) throw new Error('This plan isn’t available right now.');
  let info: CustomerInfo;
  try {
    info = (await Purchases.purchasePackage(p.pkg)).customerInfo;
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return { status: 'cancelled' };
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { status: 'waiting' };
    throw e;
  }
  const missing = (a: Access) => (p.id === 'pass' ? a.kind !== 'pass' : a.kind === 'none');
  let access = accessFrom(info);
  if (missing(access)) {
    // Ask once more, past the saved copy, before telling the patient something is wrong.
    access = await Purchases.invalidateCustomerInfoCache()
      .then(() => Purchases.getCustomerInfo())
      .then((fresh) => accessFrom(fresh))
      .catch(() => access);
  }
  return missing(access) ? { status: 'unconfirmed' } : { status: 'active', access };
}

/** The store's list of subscriptions: the only place where a plan can be cancelled. */
export function openSubscriptions() {
  if (testMode) Alert.alert('Test build', `In the real app this opens your ${ANDROID ? 'Google Play' : 'Apple'} subscriptions, where you can cancel.`);
  else Linking.openURL(ANDROID ? 'https://play.google.com/store/account/subscriptions?package=app.mendpace.patient' : 'https://apps.apple.com/account/subscriptions');
}

/** Throws when the store can't be reached; kind 'none' means there was nothing to restore. */
export async function restore(): Promise<Access> {
  return testMode ? { kind: 'none' } : accessFrom(await Purchases.restorePurchases());
}
