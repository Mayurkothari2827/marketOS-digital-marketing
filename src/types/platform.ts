export type UserRole = 'customer' | 'admin';
export type BillingCycle = 'monthly' | 'quarterly' | 'annual';
export type PlanTier = 'starter' | 'growth' | 'pro';
export type SubscriptionStatus = 'pending' | 'active' | 'past_due' | 'cancelled' | 'expired';
export type AutomatedCampaignStatus =
  | 'upcoming'
  | 'generated'
  | 'scheduled'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'skipped';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface BusinessProfileRecord {
  id: string;
  user_id: string;
  business_name: string;
  category: string;
  location: string;
  products: string;
  usp: string | null;
  offers: string | null;
  target_customers: string | null;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  logo_url: string | null;
  product_images: string[];
  brand_colors: {
    primary: string;
    secondary: string;
    accent: string;
  };
  preferred_language: 'English' | 'Hindi' | 'Hinglish';
  auto_publish_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  tier: PlanTier;
  name: string;
  billing_cycle: BillingCycle;
  duration_days: number;
  amount_inr: number;
  amount_paise: number;
  max_businesses: number;
  max_auto_campaigns_per_month: number;
  auto_publish_enabled: boolean;
  lead_days_window: number;
  features: string[];
  is_active: boolean;
}

export interface SubscriptionRecord {
  id: string;
  user_id: string;
  plan_id: string;
  plan_code: string;
  tier: PlanTier;
  billing_cycle: BillingCycle;
  status: SubscriptionStatus;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  current_start: string | null;
  current_end: string | null;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  subscription_plans?: SubscriptionPlan;
  profiles?: { email: string; full_name: string | null };
}

export interface PaymentTransaction {
  id: string;
  user_id: string;
  subscription_id: string | null;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  amount_paise: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  method: string | null;
  failure_reason: string | null;
  created_at: string;
  profiles?: { email: string; full_name: string | null };
}

export interface FestivalRecord {
  id: string;
  slug: string;
  name: string;
  date: string;
  category: 'Major Festival' | 'National Day' | 'Regional Festival' | 'Shopping Event' | 'Seasonal';
  regions: string[];
  lead_days: number;
  theme_colors: {
    primary?: string;
    accent?: string;
    bg?: string;
  };
  default_hook: string;
  is_active: boolean;
}

export interface AutomatedCampaign {
  id: string;
  user_id: string;
  business_profile_id: string;
  festival_id: string;
  festival_name: string;
  festival_date: string;
  title: string;
  caption_instagram: string;
  caption_facebook: string;
  whatsapp_copy: string;
  hashtags: string[];
  creative_payload: {
    headline: string;
    subheadline: string;
    offerBadge: string;
    ctaText: string;
    bgGradient: string;
    accentColor: string;
    primaryColor?: string;
    productImage?: string | null;
    showLogo?: boolean;
  };
  creative_image_url: string | null;
  channels: string[];
  scheduled_for: string;
  published_at: string | null;
  status: AutomatedCampaignStatus;
  publish_results: Record<string, any> | null;
  error_log: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
  profiles?: { email: string; full_name: string | null };
  business_profiles?: { business_name: string };
}

export interface PublishingIntegrationSafe {
  id: string;
  user_id: string;
  business_profile_id: string | null;
  provider: 'meta_facebook' | 'meta_instagram';
  page_id: string | null;
  page_name: string | null;
  ig_business_account_id: string | null;
  ig_username: string | null;
  token_expires_at: string | null;
  status: 'connected' | 'expired' | 'disconnected' | 'error';
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationLog {
  id: string;
  job_type: string;
  user_id: string | null;
  campaign_id: string | null;
  level: 'info' | 'warn' | 'error';
  message: string;
  metadata: Record<string, any>;
  created_at: string;
}

export const SUBSCRIPTION_CATALOG: Omit<SubscriptionPlan, 'id' | 'is_active'>[] = [
  {
    code: 'starter_monthly',
    tier: 'starter',
    name: 'Starter',
    billing_cycle: 'monthly',
    duration_days: 30,
    amount_inr: 499,
    amount_paise: 49900,
    max_businesses: 1,
    max_auto_campaigns_per_month: 4,
    auto_publish_enabled: false,
    lead_days_window: 7,
    features: [
      '1 Business Profile',
      'Up to 4 Automated Festival Campaigns / month',
      'Ready Instagram, Facebook & WhatsApp Copy',
      'Branded Festival Creative Cards & ZIP Export',
      '500 MB Cloud Storage for Brand Assets',
    ],
  },
  {
    code: 'starter_quarterly',
    tier: 'starter',
    name: 'Starter',
    billing_cycle: 'quarterly',
    duration_days: 90,
    amount_inr: 1349,
    amount_paise: 134900,
    max_businesses: 1,
    max_auto_campaigns_per_month: 4,
    auto_publish_enabled: false,
    lead_days_window: 7,
    features: [
      '1 Business Profile',
      'Up to 4 Automated Festival Campaigns / month',
      'Save 10% with Quarterly Billing',
      'Ready Instagram, Facebook & WhatsApp Copy',
      'Branded Festival Creative Cards & ZIP Export',
    ],
  },
  {
    code: 'starter_annual',
    tier: 'starter',
    name: 'Starter',
    billing_cycle: 'annual',
    duration_days: 365,
    amount_inr: 4790,
    amount_paise: 479000,
    max_businesses: 1,
    max_auto_campaigns_per_month: 4,
    auto_publish_enabled: false,
    lead_days_window: 10,
    features: [
      '1 Business Profile',
      'Up to 4 Automated Festival Campaigns / month',
      'Save 20% with Annual Billing (2+ Months Free)',
      'Ready Instagram, Facebook & WhatsApp Copy',
      'Branded Festival Creative Cards & ZIP Export',
    ],
  },
  {
    code: 'growth_monthly',
    tier: 'growth',
    name: 'Growth',
    billing_cycle: 'monthly',
    duration_days: 30,
    amount_inr: 1199,
    amount_paise: 119900,
    max_businesses: 3,
    max_auto_campaigns_per_month: 12,
    auto_publish_enabled: true,
    lead_days_window: 14,
    features: [
      'Up to 3 Business Profiles',
      'Up to 12 Automated Festival Campaigns / month',
      'Auto-Publish to Instagram & Facebook (Meta Graph API)',
      'Hindi, Hinglish & English Localized Copy + Reel Scripts',
      'Custom Brand Colors, Logo & Product Photo Creatives',
    ],
  },
  {
    code: 'growth_quarterly',
    tier: 'growth',
    name: 'Growth',
    billing_cycle: 'quarterly',
    duration_days: 90,
    amount_inr: 3249,
    amount_paise: 324900,
    max_businesses: 3,
    max_auto_campaigns_per_month: 12,
    auto_publish_enabled: true,
    lead_days_window: 14,
    features: [
      'Up to 3 Business Profiles',
      'Up to 12 Automated Festival Campaigns / month',
      'Save 10% with Quarterly Billing',
      'Auto-Publish to Instagram & Facebook (Meta Graph API)',
      'Hindi, Hinglish & English Localized Copy + Reel Scripts',
    ],
  },
  {
    code: 'growth_annual',
    tier: 'growth',
    name: 'Growth',
    billing_cycle: 'annual',
    duration_days: 365,
    amount_inr: 11490,
    amount_paise: 1149000,
    max_businesses: 3,
    max_auto_campaigns_per_month: 12,
    auto_publish_enabled: true,
    lead_days_window: 14,
    features: [
      'Up to 3 Business Profiles',
      'Up to 12 Automated Festival Campaigns / month',
      'Save 20% with Annual Billing',
      'Auto-Publish to Instagram & Facebook (Meta Graph API)',
      'Priority Automated Retry & Cloud Asset Backup',
    ],
  },
  {
    code: 'pro_monthly',
    tier: 'pro',
    name: 'Pro Studio',
    billing_cycle: 'monthly',
    duration_days: 30,
    amount_inr: 2499,
    amount_paise: 249900,
    max_businesses: 10,
    max_auto_campaigns_per_month: 999,
    auto_publish_enabled: true,
    lead_days_window: 21,
    features: [
      'Up to 10 Business Profiles / Branches',
      'Unlimited Automated Festival & Event Campaigns',
      'Multi-Account Meta Auto-Publishing (IG + FB)',
      'AI-Enhanced Personalized Campaign Copy (Gemini + Local)',
      '21-Day Early Festival Prep & Priority Automation Queue',
    ],
  },
  {
    code: 'pro_quarterly',
    tier: 'pro',
    name: 'Pro Studio',
    billing_cycle: 'quarterly',
    duration_days: 90,
    amount_inr: 6749,
    amount_paise: 674900,
    max_businesses: 10,
    max_auto_campaigns_per_month: 999,
    auto_publish_enabled: true,
    lead_days_window: 21,
    features: [
      'Up to 10 Business Profiles / Branches',
      'Unlimited Automated Festival & Event Campaigns',
      'Save 10% with Quarterly Billing',
      'Multi-Account Meta Auto-Publishing (IG + FB)',
      '21-Day Early Festival Prep & Priority Automation Queue',
    ],
  },
  {
    code: 'pro_annual',
    tier: 'pro',
    name: 'Pro Studio',
    billing_cycle: 'annual',
    duration_days: 365,
    amount_inr: 23990,
    amount_paise: 2399000,
    max_businesses: 10,
    max_auto_campaigns_per_month: 999,
    auto_publish_enabled: true,
    lead_days_window: 21,
    features: [
      'Up to 10 Business Profiles / Branches',
      'Unlimited Automated Festival & Event Campaigns',
      'Save 20% with Annual Billing',
      'Multi-Account Meta Auto-Publishing (IG + FB)',
      'Dedicated Audit Logs & Full Data Export',
    ],
  },
];
