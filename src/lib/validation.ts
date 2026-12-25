import type { SellerDraft } from '../types/marketplace';

export const VALIDATION_PATTERNS = {
  id: /^[a-zA-Z0-9_\-]+$/,
  shopSlug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  ugPhone: /^(\+256|0)7[0-9]{8}$/,
  idNumber: /^[A-Za-z0-9\-/]*$/,
  payoutAccount: /^[A-Za-z0-9+\-\s]+$/,
  paymentRef: /^[A-Za-z0-9_\-\s]+$/,
  orderNumber: /^[A-Z0-9\-]+$/,
} as const;

export const LIMITS = {
  shopName: { min: 2, max: 80 },
  shopSlug: { min: 2, max: 60 },
  description: { max: 500 },
  district: { min: 2, max: 60 },
  town: { min: 2, max: 80 },
  legalName: { min: 2, max: 120 },
  phone: { min: 9, max: 20 },
  whatsapp: { max: 20 },
  businessRegNo: { max: 60 },
  physicalAddress: { min: 4, max: 200 },
  idNumber: { max: 40 },
  idDocumentLabel: { max: 120 },
  payoutAccount: { min: 6, max: 40 },
  payoutName: { min: 2, max: 120 },
  bankName: { max: 80 },
  paymentRef: { min: 3, max: 60 },
  secondaryCategories: 4,
  fulfillmentOptions: 3,
  productTitle: { min: 2, max: 100 },
  productDescription: { max: 800 },
  reviewNote: { max: 400 },
  buyerName: { min: 2, max: 120 },
  deliveryAddress: { min: 4, max: 200 },
  itemsSummary: { min: 2, max: 1000 },
  sellerNames: { min: 2, max: 300 },
} as const;

export function slugifyShopName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, LIMITS.shopSlug.max);
}

export function normalizeUgPhone(raw: string): string {
  return raw.replace(/[\s\-()]/g, '');
}

export function validateStep(step: number, draft: SellerDraft): Record<string, string> {
  const errors: Record<string, string> = {};

  if (step === 1 || step === 5) {
    const legalName = draft.legalName.trim();
    if (legalName.length < LIMITS.legalName.min || legalName.length > LIMITS.legalName.max) {
      errors.legalName = 'Enter your full legal name.';
    }
    const phone = normalizeUgPhone(draft.phone);
    if (!VALIDATION_PATTERNS.ugPhone.test(phone)) {
      errors.phone = 'Use a valid Ugandan mobile number (e.g. 0772123456 or +256772123456).';
    }
    if (draft.whatsapp.trim().length > LIMITS.whatsapp.max) {
      errors.whatsapp = 'WhatsApp number is too long.';
    }
  }

  if (step === 2 || step === 5) {
    const shopName = draft.shopName.trim();
    if (shopName.length < LIMITS.shopName.min || shopName.length > LIMITS.shopName.max) {
      errors.shopName = 'Shop name must be between 2 and 80 characters.';
    }
    const shopSlug = draft.shopSlug.trim().toLowerCase();
    if (
      shopSlug.length < LIMITS.shopSlug.min ||
      shopSlug.length > LIMITS.shopSlug.max ||
      !VALIDATION_PATTERNS.shopSlug.test(shopSlug)
    ) {
      errors.shopSlug = 'Store handle must use lowercase letters, numbers, and hyphens only.';
    }
    if (draft.description.trim().length > LIMITS.description.max) {
      errors.description = 'Description must be 500 characters or fewer.';
    }
    const physicalAddress = draft.physicalAddress.trim();
    if (
      physicalAddress.length < LIMITS.physicalAddress.min ||
      physicalAddress.length > LIMITS.physicalAddress.max
    ) {
      errors.physicalAddress = 'Provide your street, arcade, building, or stall location.';
    }
    if (draft.businessRegNo.trim().length > LIMITS.businessRegNo.max) {
      errors.businessRegNo = 'Registration or TIN number is too long.';
    }
  }

  if (step === 3 || step === 5) {
    const district = draft.district.trim();
    if (district.length < LIMITS.district.min || district.length > LIMITS.district.max) {
      errors.district = 'Select or enter your district.';
    }
    const town = draft.town.trim();
    if (town.length < LIMITS.town.min || town.length > LIMITS.town.max) {
      errors.town = 'Enter your town, division, or trading center.';
    }
    if (draft.fulfillmentOptions.length === 0) {
      errors.fulfillmentOptions = 'Select at least one delivery or pickup option.';
    }
  }

  if (step === 4 || step === 5) {
    const idNumber = draft.idNumber.trim();
    if (
      idNumber.length > 0 &&
      (idNumber.length > LIMITS.idNumber.max || !VALIDATION_PATTERNS.idNumber.test(idNumber))
    ) {
      errors.idNumber = 'ID number can only contain letters, numbers, hyphens, or slashes.';
    }
    const payoutAccount = draft.payoutAccount.trim();
    if (
      payoutAccount.length < LIMITS.payoutAccount.min ||
      payoutAccount.length > LIMITS.payoutAccount.max ||
      !VALIDATION_PATTERNS.payoutAccount.test(payoutAccount)
    ) {
      errors.payoutAccount =
        draft.payoutMethod === 'bank_transfer'
          ? 'Enter a valid bank account number.'
          : 'Enter a valid Mobile Money number.';
    }
    const payoutName = draft.payoutName.trim();
    if (payoutName.length < LIMITS.payoutName.min || payoutName.length > LIMITS.payoutName.max) {
      errors.payoutName = 'Enter the registered name on your payout account.';
    }
    if (draft.payoutMethod === 'bank_transfer' && draft.bankName.trim().length < 2) {
      errors.bankName = 'Select your bank name.';
    }
    if (!draft.agreedToTerms) {
      errors.agreedToTerms = 'Please accept the Kisakye Digital Gadgets Seller Terms to submit.';
    }
  }

  return errors;
}

export function validateProductForm(input: {
  title: string;
  description: string;
  priceUgx: string;
  compareAtUgx: string;
  minOrderQty: string;
  stockQty: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  if (title.length < LIMITS.productTitle.min || title.length > LIMITS.productTitle.max) {
    errors.title = 'Product title must be 2–100 characters.';
  }
  if (input.description.trim().length > LIMITS.productDescription.max) {
    errors.description = 'Description must be 800 characters or fewer.';
  }
  const price = Number(input.priceUgx);
  if (!Number.isFinite(price) || price < 100 || price > 500000000) {
    errors.priceUgx = 'Enter a price between UGX 100 and UGX 500,000,000.';
  }
  const compare = Number(input.compareAtUgx || 0);
  if (!Number.isFinite(compare) || compare < 0 || compare > 500000000) {
    errors.compareAtUgx = 'Original price must be 0 or greater.';
  }
  const moq = Number(input.minOrderQty || 1);
  if (!Number.isInteger(moq) || moq < 1 || moq > 10000) {
    errors.minOrderQty = 'Minimum order quantity must be at least 1.';
  }
  const stock = Number(input.stockQty || 0);
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) {
    errors.stockQty = 'Stock quantity must be a whole number (0 or more).';
  }
  return errors;
}
