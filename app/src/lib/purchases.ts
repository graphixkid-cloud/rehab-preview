// Subscriptions through RevenueCat. Until the App Store or Google Play products and that store's RevenueCat key exist,
// the app runs in "test mode": the paywall works the same but no money moves and nothing is sent to the store.
import { Platform } from 'react-native';
import Purchases, { type PurchasesPackage } from 'react-native-purchases';

const KEY = Platform.select({ ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY, android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY });
export const ENTITLEMENT = 'mendpace';
export const testMode = !KEY;

export type Product = {
  id: 'monthly' | 'pass';
  title: string;
  price: string;
  detail: string;
  trialDays: number;
  pkg?: PurchasesPackage;
};

const FALLBACK: Product[] = [
  { id: 'monthly', title: 'Monthly', price: '$7.99 / month', detail: '7 days free, then $7.99 a month. Renews automatically until you cancel.', trialDays: 7 },
  { id: 'pass', title: 'Recovery Pass', price: '$29.99', detail: '6 months of guided sessions for one payment. Doesn’t renew.', trialDays: 0 },
];

let configured = false;

/** Anonymous until the patient makes an account; then purchases move to that account. */
export function configure(userId: string | null) {
  if (testMode) return;
  if (!configured) {
    Purchases.configure({ apiKey: KEY!, appUserID: userId ?? undefined });
    configured = true;
  } else if (userId) {
    Purchases.logIn(userId).catch(() => {});
  }
}

export async function loadProducts(): Promise<Product[]> {
  if (testMode) return FALLBACK;
  const offerings = await Purchases.getOfferings();
  const pkgs = offerings.current?.availablePackages ?? [];
  if (!pkgs.length) return FALLBACK;
  return pkgs.map((pkg) => {
    const monthly = pkg.packageType === 'MONTHLY';
    const intro = pkg.product.introPrice;
    // Google Play keeps the free days in the plan's default offer, not in introPrice.
    const free = pkg.product.defaultOption?.freePhase?.billingPeriod;
    const unitDays: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30 };
    const trial = free
      ? free.value * (unitDays[free.unit] ?? 1)
      : intro?.price === 0
        ? intro.periodNumberOfUnits * (unitDays[intro.periodUnit] ?? 1)
        : 0;
    return {
      id: monthly ? 'monthly' : 'pass',
      title: monthly ? 'Monthly' : 'Recovery Pass',
      price: monthly ? `${pkg.product.priceString} / month` : pkg.product.priceString,
      detail: monthly
        ? `${trial ? `${trial} days free, then ` : ''}${pkg.product.priceString} a month. Renews automatically until you cancel.`
        : '6 months of guided sessions for one payment. Doesn’t renew.',
      trialDays: trial,
      pkg,
    } satisfies Product;
  });
}

/** Returns true when the patient now has access, false when they cancelled the store's sheet. */
export async function buy(p: Product): Promise<boolean> {
  if (testMode || !p.pkg) return true;
  try {
    const { customerInfo } = await Purchases.purchasePackage(p.pkg);
    return !!customerInfo.entitlements.active[ENTITLEMENT];
  } catch (e) {
    if ((e as { userCancelled?: boolean }).userCancelled) return false;
    throw e;
  }
}

export async function restore(): Promise<boolean> {
  if (testMode) return false;
  const info = await Purchases.restorePurchases();
  return !!info.entitlements.active[ENTITLEMENT];
}

export async function hasAccess(): Promise<boolean | null> {
  if (testMode || !configured) return null;
  const info = await Purchases.getCustomerInfo();
  return !!info.entitlements.active[ENTITLEMENT];
}
