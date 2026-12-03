import { Category, Product } from '../types/api';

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

export function formatCurrencyNPR(
  value: string | number | null | undefined,
  prefix = 'Rs.',
): string {
  if (value === null || value === undefined || value === '') {
    return `${prefix} 0`;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return `${prefix} ${String(value)}`;
  }
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '');
  return `${prefix} ${formatted}`;
}
