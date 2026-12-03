import { Category, Product } from '../types/api';
import { toNepaliDigits } from './bsCalendar';

const CITY_MAP_NE: Record<string, string> = {
  damak: 'दमक',
  birtamod: 'बिर्तामोड',
  itahari: 'इटहरी',
  'koshi province': 'कोशी प्रदेश',
};

const QUANTITY_UNIT_RULES: Array<[RegExp, string]> = [
  [/\bpackets?\b/gi, 'प्याकेट'],
  [/\bpacks?\b/gi, 'प्याक'],
  [/\bbundles?\b/gi, 'मुठा'],
  [/\bbunches?\b/gi, 'मुठा'],
  [/\bbottles?\b/gi, 'बोतल'],
  [/\bpieces?\b|\bpcs\b/gi, 'थान'],
  [/\bboxes?\b/gi, 'बक्स'],
  [/\bsets?\b/gi, 'सेट'],
  [/\bgarlands?\b/gi, 'माला'],
  [/\bsticks?\b/gi, 'सिन्का'],
  [/\bplates?\b/gi, 'प्लेट'],
  [/\brolls?\b/gi, 'रोल'],
  [/\bcopies\b|\bcopy\b/gi, 'प्रति'],
  [/\bpairs?\b/gi, 'जोडी'],
  [/\bdozens?\b/gi, 'दर्जन'],
  [/\bliters?\b|\blitres?\b/gi, 'लिटर'],
  [/\bkg\b/gi, 'केजी'],
  [/(\d|\s)grams?\b/gi, '$1ग्राम'],
  [/(\d|\s)gm\b/gi, '$1ग्राम'],
  [/(\d|\s)g\b/gi, '$1ग्राम'],
  [/(\d|\s)ml\b/gi, '$1मि.लि.'],
  [/\bgrams?\b|\bgm\b/gi, 'ग्राम'],
];

export function localizeCity(
  city: string | null | undefined,
  language: string,
): string {
  const trimmed = city?.trim() || '';
  if (!trimmed || language !== 'ne') {
    return trimmed;
  }
  return CITY_MAP_NE[trimmed.toLowerCase()] || trimmed;
}

export function formatQuantity(
  quantity: string | null | undefined,
  language: string,
): string {
  const trimmed = quantity?.trim() || '';
  if (!trimmed || language !== 'ne') {
    return trimmed;
  }
  let localized = trimmed;
  for (const [pattern, replacement] of QUANTITY_UNIT_RULES) {
    localized = localized.replace(pattern, replacement);
  }
  return toNepaliDigits(localized);
}

export function getLocalizedProductName(
  product: Pick<Product, 'name_en' | 'name_ne'>,
  language: string,
): string {
  const ne = product.name_ne?.trim();
  const en = product.name_en?.trim() || '';
  if (language === 'ne' && ne) {
    return ne;
  }
  return en || ne || '';
}

export function getLocalizedProductDescription(
  product: Pick<Product, 'description_en' | 'description_ne'>,
  language: string,
): string {
  const ne = product.description_ne?.trim();
  const en = product.description_en?.trim() || '';
  if (language === 'ne' && ne) {
    return ne;
  }
  return en || ne || '';
}

export function getLocalizedCategoryName(
  category: Pick<Category, 'name_en' | 'name_ne'>,
  language: string,
): string {
  const ne = category.name_ne?.trim();
  const en = category.name_en?.trim() || '';
  if (language === 'ne' && ne) {
    return ne;
  }
  return en || ne || '';
}

export function formatPrice(
  value: string | number | null | undefined,
  prefix = 'Rs.',
  language = 'en',
): string {
  if (value === null || value === undefined || value === '') {
    return `${prefix} ${language === 'ne' ? toNepaliDigits(0) : '0'}`;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    const raw = String(value);
    return `${prefix} ${language === 'ne' ? toNepaliDigits(raw) : raw}`;
  }
  const formatted = Number.isInteger(num)
    ? String(num)
    : num.toFixed(2).replace(/\.00$/, '');
  return `${prefix} ${language === 'ne' ? toNepaliDigits(formatted) : formatted}`;
}

export const formatCurrencyNPR = formatPrice;
