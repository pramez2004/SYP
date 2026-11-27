export interface DateBS {
  en: string;
  ne: string;
}

export interface FestivalSummary {
  id: number;
  slug: string;
  name_en: string;
  name_ne: string;
  date_start: string;
  date_end: string | null;
  bs_year: number;
  bs_month: number;
  bs_day: number;
  bs_end_year: number | null;
  bs_end_month: number | null;
  bs_end_day: number | null;
  date_ad: string;
  date_bs: DateBS;
  image: string | null;
  is_national_holiday: boolean;
  is_featured: boolean;
  days_until: number;
}

export interface RitualStep {
  id: number;
  festival: number;
  order: number;
  title_en: string;
  title_ne: string;
  description_en: string;
  description_ne: string;
  image: string | null;
}

export interface PujaItem {
  id: number;
  festival: number;
  name_en: string;
  name_ne: string;
  quantity: string;
  is_essential: boolean;
}

export interface FestivalDetail extends FestivalSummary {
  description_en: string;
  description_ne: string;
  significance_en: string;
  significance_ne: string;
  banner: string | null;
  ritual_steps: RitualStep[];
  puja_items: PujaItem[];
  created_at: string;
  updated_at: string;
}

export interface FestivalChecklistResponse {
  essential: PujaItem[];
  optional: PujaItem[];
}
