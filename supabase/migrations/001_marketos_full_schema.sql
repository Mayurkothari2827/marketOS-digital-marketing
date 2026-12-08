-- ============================================================================
-- MarketOS Automated Subscription Festival Marketing Platform
-- Complete PostgreSQL + Row-Level Security Schema for Supabase
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_cron";
CREATE EXTENSION IF NOT EXISTS "pg_net";

-- ----------------------------------------------------------------------------
-- 1. PROFILES & ROLE-BASED ACCESS CONTROL
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_count INT;
BEGIN
  SELECT COUNT(*) INTO user_count FROM public.profiles;
  INSERT INTO public.profiles (id, email, full_name, avatar_url, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', ''),
    CASE WHEN user_count = 0 THEN 'admin' ELSE 'customer' END
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    avatar_url = COALESCE(NULLIF(EXCLUDED.avatar_url, ''), public.profiles.avatar_url),
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. BUSINESS PROFILES (ISOLATED PER USER)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  category TEXT NOT NULL,
  location TEXT NOT NULL,
  products TEXT NOT NULL,
  usp TEXT,
  offers TEXT,
  target_customers TEXT,
  phone TEXT,
  website TEXT,
  instagram TEXT,
  facebook TEXT,
  logo_url TEXT,
  product_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  brand_colors JSONB NOT NULL DEFAULT '{"primary":"#2947b3","secondary":"#db583b","accent":"#edb83e"}'::jsonb,
  preferred_language TEXT NOT NULL DEFAULT 'Hinglish' CHECK (preferred_language IN ('English', 'Hindi', 'Hinglish')),
  auto_publish_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_business_profiles_user_id ON public.business_profiles(user_id);

-- ----------------------------------------------------------------------------
-- 3. MARKETING PLANS (SAVED MANUAL PLANS ISOLATED PER USER)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketing_plans (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_profile_id UUID REFERENCES public.business_profiles(id) ON DELETE SET NULL,
  business_input JSONB NOT NULL,
  strategy JSONB NOT NULL,
  campaigns JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_plans_user_id ON public.marketing_plans(user_id);

-- ----------------------------------------------------------------------------
-- 4. SUBSCRIPTION PLANS, SUBSCRIPTIONS & PAYMENT TRANSACTIONS (RAZORPAY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('starter', 'growth', 'pro')),
  name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual')),
  duration_days INT NOT NULL,
  amount_inr INT NOT NULL,
  amount_paise INT NOT NULL,
  razorpay_plan_id TEXT,
  max_businesses INT NOT NULL DEFAULT 1,
  max_auto_campaigns_per_month INT NOT NULL DEFAULT 4,
  auto_publish_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  lead_days_window INT NOT NULL DEFAULT 10,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id),
  plan_code TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('starter', 'growth', 'pro')),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'annual')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'past_due', 'cancelled', 'expired')),
  razorpay_subscription_id TEXT,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  current_start TIMESTAMPTZ,
  current_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status_end ON public.subscriptions(status, current_end);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  razorpay_order_id TEXT NOT NULL,
  razorpay_payment_id TEXT,
  razorpay_signature TEXT,
  amount_paise INT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded')),
  method TEXT,
  failure_reason TEXT,
  raw_event JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_user_id ON public.payment_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_id ON public.payment_transactions(razorpay_order_id);

-- ----------------------------------------------------------------------------
-- 5. INDIAN FESTIVAL & PROMOTIONAL EVENT CALENDAR
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.festivals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  date DATE NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Major Festival', 'National Day', 'Regional Festival', 'Shopping Event', 'Seasonal')),
  regions TEXT[] NOT NULL DEFAULT ARRAY['All India'],
  lead_days INT NOT NULL DEFAULT 5,
  theme_colors JSONB NOT NULL DEFAULT '{"primary":"#2947b3","accent":"#edb83e","bg":"linear-gradient(135deg,#1e1b4b 0%,#312e81 60%,#0f172a 100%)"}'::jsonb,
  default_hook TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_festivals_date ON public.festivals(date);

-- ----------------------------------------------------------------------------
-- 6. PUBLISHING INTEGRATIONS (META GRAPH API - INSTAGRAM & FACEBOOK)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.publishing_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_profile_id UUID REFERENCES public.business_profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('meta_facebook', 'meta_instagram')),
  page_id TEXT,
  page_name TEXT,
  ig_business_account_id TEXT,
  ig_username TEXT,
  access_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'expired', 'disconnected', 'error')),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, business_profile_id, provider)
);

-- Safe view without raw access_token for frontend reads
CREATE OR REPLACE VIEW public.publishing_integrations_safe AS
SELECT
  id,
  user_id,
  business_profile_id,
  provider,
  page_id,
  page_name,
  ig_business_account_id,
  ig_username,
  token_expires_at,
  status,
  last_error,
  created_at,
  updated_at
FROM public.publishing_integrations;

-- ----------------------------------------------------------------------------
-- 7. AUTOMATED FESTIVAL CAMPAIGNS & EXECUTION LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.automated_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_profile_id UUID NOT NULL REFERENCES public.business_profiles(id) ON DELETE CASCADE,
  festival_id UUID NOT NULL REFERENCES public.festivals(id) ON DELETE CASCADE,
  festival_name TEXT NOT NULL,
  festival_date DATE NOT NULL,
  title TEXT NOT NULL,
  caption_instagram TEXT NOT NULL,
  caption_facebook TEXT NOT NULL,
  whatsapp_copy TEXT NOT NULL,
  hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  creative_payload JSONB NOT NULL,
  creative_image_url TEXT,
  channels TEXT[] NOT NULL DEFAULT ARRAY['Instagram', 'Facebook', 'WhatsApp'],
  scheduled_for TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('upcoming', 'generated', 'scheduled', 'publishing', 'published', 'failed', 'skipped')),
  publish_results JSONB DEFAULT '{}'::jsonb,
  error_log TEXT,
  retry_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(business_profile_id, festival_id)
);

CREATE INDEX IF NOT EXISTS idx_automated_campaigns_user_id ON public.automated_campaigns(user_id);
CREATE INDEX IF NOT EXISTS idx_automated_campaigns_status_sched ON public.automated_campaigns(status, scheduled_for);

CREATE TABLE IF NOT EXISTS public.automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.automated_campaigns(id) ON DELETE SET NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warn', 'error')),
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. ROW-LEVEL SECURITY (STRICT TENANT ISOLATION)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.festivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publishing_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automated_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (
    (auth.uid() = id AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()))
    OR public.is_admin()
  );

-- Business Profiles
DROP POLICY IF EXISTS "business_profiles_isolation" ON public.business_profiles;
CREATE POLICY "business_profiles_isolation" ON public.business_profiles
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

-- Marketing Plans
DROP POLICY IF EXISTS "marketing_plans_isolation" ON public.marketing_plans;
CREATE POLICY "marketing_plans_isolation" ON public.marketing_plans
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

-- Subscription Plans (public catalog read, admin write)
DROP POLICY IF EXISTS "subscription_plans_read" ON public.subscription_plans;
CREATE POLICY "subscription_plans_read" ON public.subscription_plans
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "subscription_plans_admin_write" ON public.subscription_plans;
CREATE POLICY "subscription_plans_admin_write" ON public.subscription_plans
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Subscriptions (read own or admin; mutations done via verified Edge Functions/service role)
DROP POLICY IF EXISTS "subscriptions_read" ON public.subscriptions;
CREATE POLICY "subscriptions_read" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "subscriptions_admin_write" ON public.subscriptions;
CREATE POLICY "subscriptions_admin_write" ON public.subscriptions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Payment Transactions
DROP POLICY IF EXISTS "payments_read" ON public.payment_transactions;
CREATE POLICY "payments_read" ON public.payment_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Festivals (everyone reads active festivals, admin writes)
DROP POLICY IF EXISTS "festivals_read" ON public.festivals;
CREATE POLICY "festivals_read" ON public.festivals
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "festivals_admin_write" ON public.festivals;
CREATE POLICY "festivals_admin_write" ON public.festivals
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Publishing Integrations (deny direct SELECT from anon/customer on raw token table; only admin or service role, customer uses view or Edge Function)
DROP POLICY IF EXISTS "integrations_owner_delete" ON public.publishing_integrations;
CREATE POLICY "integrations_owner_delete" ON public.publishing_integrations
  FOR DELETE USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "integrations_owner_select_via_view" ON public.publishing_integrations;
CREATE POLICY "integrations_owner_select_via_view" ON public.publishing_integrations
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

REVOKE SELECT (access_token) ON public.publishing_integrations FROM anon, authenticated;
ALTER VIEW public.publishing_integrations_safe SET (security_invoker = true);
GRANT SELECT ON public.publishing_integrations_safe TO authenticated;

-- Automated Campaigns
DROP POLICY IF EXISTS "automated_campaigns_isolation" ON public.automated_campaigns;
CREATE POLICY "automated_campaigns_isolation" ON public.automated_campaigns
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "automated_campaigns_owner_update" ON public.automated_campaigns;
CREATE POLICY "automated_campaigns_owner_update" ON public.automated_campaigns
  FOR UPDATE USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

-- Automation Logs
DROP POLICY IF EXISTS "automation_logs_read" ON public.automation_logs;
CREATE POLICY "automation_logs_read" ON public.automation_logs
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 9. STORAGE BUCKET FOR PUBLIC CAMPAIGN CREATIVES (REQUIRED FOR META IG API)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('campaign-creatives', 'campaign-creatives', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "campaign_creatives_public_read" ON storage.objects;
CREATE POLICY "campaign_creatives_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-creatives');

DROP POLICY IF EXISTS "campaign_creatives_user_upload" ON storage.objects;
CREATE POLICY "campaign_creatives_user_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'campaign-creatives'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- ----------------------------------------------------------------------------
-- 10. SEED SUBSCRIPTION PLANS (INDIAN SMB PRICING STRATEGY)
-- ----------------------------------------------------------------------------
INSERT INTO public.subscription_plans
  (code, tier, name, billing_cycle, duration_days, amount_inr, amount_paise, max_businesses, max_auto_campaigns_per_month, auto_publish_enabled, lead_days_window, features)
VALUES
  ('starter_monthly', 'starter', 'Starter', 'monthly', 30, 499, 49900, 1, 4, FALSE, 7,
    '["1 Business Profile","Up to 4 Automated Festival Campaigns / month","Ready Instagram, Facebook & WhatsApp Copy","Branded Festival Creative Cards & ZIP Export","500 MB Cloud Storage for Brand Assets"]'::jsonb),
  ('starter_quarterly', 'starter', 'Starter', 'quarterly', 90, 1349, 134900, 1, 4, FALSE, 7,
    '["1 Business Profile","Up to 4 Automated Festival Campaigns / month","Save 10% with Quarterly Billing","Ready Instagram, Facebook & WhatsApp Copy","Branded Festival Creative Cards & ZIP Export"]'::jsonb),
  ('starter_annual', 'starter', 'Starter', 'annual', 365, 4790, 479000, 1, 4, FALSE, 10,
    '["1 Business Profile","Up to 4 Automated Festival Campaigns / month","Save 20% with Annual Billing (2+ Months Free)","Ready Instagram, Facebook & WhatsApp Copy","Branded Festival Creative Cards & ZIP Export"]'::jsonb),

  ('growth_monthly', 'growth', 'Growth', 'monthly', 30, 1199, 119900, 3, 12, TRUE, 14,
    '["Up to 3 Business Profiles","Up to 12 Automated Festival Campaigns / month","Auto-Publish to Instagram & Facebook (Meta Graph API)","Hindi, Hinglish & English Localized Copy + Reel Scripts","Custom Brand Colors, Logo & Product Photo Creatives"]'::jsonb),
  ('growth_quarterly', 'growth', 'Growth', 'quarterly', 90, 3249, 324900, 3, 12, TRUE, 14,
    '["Up to 3 Business Profiles","Up to 12 Automated Festival Campaigns / month","Save 10% with Quarterly Billing","Auto-Publish to Instagram & Facebook (Meta Graph API)","Hindi, Hinglish & English Localized Copy + Reel Scripts"]'::jsonb),
  ('growth_annual', 'growth', 'Growth', 'annual', 365, 11490, 1149000, 3, 12, TRUE, 14,
    '["Up to 3 Business Profiles","Up to 12 Automated Festival Campaigns / month","Save 20% with Annual Billing","Auto-Publish to Instagram & Facebook (Meta Graph API)","Priority Automated Retry & Cloud Asset Backup"]'::jsonb),

  ('pro_monthly', 'pro', 'Pro Studio', 'monthly', 30, 2499, 249900, 10, 999, TRUE, 21,
    '["Up to 10 Business Profiles / Branches","Unlimited Automated Festival & Event Campaigns","Multi-Account Meta Auto-Publishing (IG + FB)","AI-Enhanced Personalized Campaign Copy (Gemini + Local)","21-Day Early Festival Prep & Priority Automation Queue"]'::jsonb),
  ('pro_quarterly', 'pro', 'Pro Studio', 'quarterly', 90, 6749, 674900, 10, 999, TRUE, 21,
    '["Up to 10 Business Profiles / Branches","Unlimited Automated Festival & Event Campaigns","Save 10% with Quarterly Billing","Multi-Account Meta Auto-Publishing (IG + FB)","21-Day Early Festival Prep & Priority Automation Queue"]'::jsonb),
  ('pro_annual', 'pro', 'Pro Studio', 'annual', 365, 23990, 2399000, 10, 999, TRUE, 21,
    '["Up to 10 Business Profiles / Branches","Unlimited Automated Festival & Event Campaigns","Save 20% with Annual Billing","Multi-Account Meta Auto-Publishing (IG + FB)","Dedicated Audit Logs & Full Data Export"]'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  amount_inr = EXCLUDED.amount_inr,
  amount_paise = EXCLUDED.amount_paise,
  max_businesses = EXCLUDED.max_businesses,
  max_auto_campaigns_per_month = EXCLUDED.max_auto_campaigns_per_month,
  auto_publish_enabled = EXCLUDED.auto_publish_enabled,
  lead_days_window = EXCLUDED.lead_days_window,
  features = EXCLUDED.features;

-- ----------------------------------------------------------------------------
-- 11. SEED INDIAN FESTIVAL & PROMOTIONAL EVENT CALENDAR (2026 - 2027)
-- ----------------------------------------------------------------------------
INSERT INTO public.festivals (slug, name, date, category, regions, lead_days, theme_colors, default_hook)
VALUES
  ('christmas-2026', 'Christmas Celebration', '2026-12-25', 'Major Festival', ARRAY['All India'], 7, '{"primary":"#881337","accent":"#edb83e","bg":"linear-gradient(135deg,#881337 0%,#4c0519 60%,#1c1917 100%)"}', 'Unwrap festive cheer and special year-end privileges in your neighborhood!'),
  ('new-year-eve-2026', 'New Year Mega Countdown', '2026-12-31', 'Shopping Event', ARRAY['All India'], 5, '{"primary":"#1e1b4b","accent":"#edb83e","bg":"linear-gradient(135deg,#1e1b4b 0%,#312e81 50%,#0f172a 100%)"}', 'Ring in 2027 with celebratory offers crafted for loyal local families.'),
  ('new-year-day-2027', 'New Year 2027 Kickoff', '2027-01-01', 'Shopping Event', ARRAY['All India'], 4, '{"primary":"#2947b3","accent":"#edb83e","bg":"linear-gradient(135deg,#0f172a 0%,#1e293b 50%,#020617 100%)"}', 'Start 2027 fresh with exclusive New Year welcome privileges.'),
  ('lohri-2027', 'Lohri Harvest Celebration', '2027-01-13', 'Regional Festival', ARRAY['North India', 'Punjab', 'Delhi NCR', 'Haryana'], 5, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#7c2d12 0%,#431407 60%,#1c1917 100%)"}', 'Warm Lohri wishes and festive warmth for every home.'),
  ('makar-sankranti-pongal-2027', 'Makar Sankranti & Pongal', '2027-01-14', 'Major Festival', ARRAY['All India'], 5, '{"primary":"#2947b3","accent":"#edb83e","bg":"linear-gradient(135deg,#064e3b 0%,#022c22 65%,#09090b 100%)"}', 'Soar high this Makar Sankranti & Pongal with sweet harvest savings!'),
  ('republic-day-2027', 'Republic Day Pride Sale', '2027-01-26', 'National Day', ARRAY['All India'], 6, '{"primary":"#2947b3","accent":"#db583b","bg":"linear-gradient(135deg,#0f172a 0%,#1e293b 50%,#020617 100%)"}', 'Celebrating 78th Republic Day with proud Indian craftsmanship & special savings.'),
  ('vasant-panchami-2027', 'Vasant Panchami', '2027-02-11', 'Regional Festival', ARRAY['North India', 'East India', 'West India'], 4, '{"primary":"#edb83e","accent":"#2947b3","bg":"linear-gradient(135deg,#422006 0%,#713f12 55%,#1c1917 100%)"}', 'Welcome spring and auspicious beginnings with Vasant Panchami specials.'),
  ('valentines-week-2027', 'Valentine Gift & Treat Week', '2027-02-14', 'Shopping Event', ARRAY['All India'], 5, '{"primary":"#881337","accent":"#f2c6a0","bg":"linear-gradient(135deg,#881337 0%,#4c0519 60%,#1c1917 100%)"}', 'Thoughtful gifts, curated experiences, and couple privileges in town.'),
  ('maha-shivratri-2027', 'Maha Shivratri', '2027-03-06', 'Major Festival', ARRAY['All India'], 4, '{"primary":"#1e1b4b","accent":"#edb83e","bg":"linear-gradient(135deg,#1e1b4b 0%,#312e81 50%,#0f172a 100%)"}', 'Auspicious Maha Shivratri blessings and serene community specials.'),
  ('womens-day-2027', 'International Women''s Day', '2027-03-08', 'Shopping Event', ARRAY['All India'], 5, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#881337 0%,#4c0519 60%,#1c1917 100%)"}', 'Celebrating the women who power our homes and neighborhoods with exclusive perks.'),
  ('eid-ul-fitr-2027', 'Eid-ul-Fitr Mubarak', '2027-03-10', 'Major Festival', ARRAY['All India'], 6, '{"primary":"#064e3b","accent":"#edb83e","bg":"linear-gradient(135deg,#064e3b 0%,#022c22 65%,#09090b 100%)"}', 'Eid Mubarak! Celebrate togetherness with festive gifting and joyous deals.'),
  ('holi-2027', 'Holi Rangotsav Dhamaka', '2027-03-22', 'Major Festival', ARRAY['All India'], 7, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#881337 0%,#4c0519 60%,#1c1917 100%)"}', 'Add vibrant colors to your celebrations with Holi Dhamaka privileges!'),
  ('gudi-padwa-ugadi-2027', 'Gudi Padwa & Ugadi', '2027-04-07', 'Regional Festival', ARRAY['Maharashtra', 'Karnataka', 'Andhra Pradesh', 'Telangana'], 5, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#7c2d12 0%,#431407 60%,#1c1917 100%)"}', 'Auspicious Hindu New Year brings fresh prosperity and celebratory upgrades.'),
  ('baisakhi-2027', 'Baisakhi Celebration', '2027-04-14', 'Regional Festival', ARRAY['Punjab', 'North India'], 5, '{"primary":"#edb83e","accent":"#2947b3","bg":"linear-gradient(135deg,#422006 0%,#713f12 55%,#1c1917 100%)"}', 'Happy Baisakhi! Celebrate harvest abundance with joyful community offers.'),
  ('akshaya-tritiya-2027', 'Akshaya Tritiya Shubh Muhurat', '2027-05-09', 'Major Festival', ARRAY['All India'], 6, '{"primary":"#edb83e","accent":"#881337","bg":"linear-gradient(135deg,#422006 0%,#713f12 55%,#1c1917 100%)"}', 'Bring home lasting prosperity on the auspicious day of Akshaya Tritiya.'),
  ('independence-day-2027', 'Independence Day Freedom Sale', '2027-08-15', 'National Day', ARRAY['All India'], 6, '{"primary":"#2947b3","accent":"#db583b","bg":"linear-gradient(135deg,#0f172a 0%,#1e293b 50%,#020617 100%)"}', 'Azadi Ka Mahotsav: Celebrating local pride with special Freedom Sale savings.'),
  ('raksha-bandhan-2027', 'Raksha Bandhan Gifting Special', '2027-08-17', 'Major Festival', ARRAY['All India'], 6, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#881337 0%,#4c0519 60%,#1c1917 100%)"}', 'Celebrate the bond of Rakhi with thoughtful gifts and sibling specials.'),
  ('ganesh-chaturthi-2027', 'Ganesh Chaturthi Utsav', '2027-09-04', 'Major Festival', ARRAY['All India', 'Maharashtra', 'Gujarat', 'Karnataka'], 6, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#7c2d12 0%,#431407 60%,#1c1917 100%)"}', 'Ganpati Bappa Morya! Auspicious festive offers for welcoming Bappa home.'),
  ('navratri-2027', 'Sharad Navratri 9-Nights Utsav', '2027-09-30', 'Major Festival', ARRAY['All India'], 7, '{"primary":"#db583b","accent":"#edb83e","bg":"linear-gradient(135deg,#881337 0%,#4c0519 60%,#1c1917 100%)"}', 'Nine nights of devotion, garba energy, and dazzling festive specials.'),
  ('dussehra-2027', 'Dussehra Vijayadashami', '2027-10-09', 'Major Festival', ARRAY['All India'], 5, '{"primary":"#edb83e","accent":"#db583b","bg":"linear-gradient(135deg,#422006 0%,#713f12 55%,#1c1917 100%)"}', 'Vijayadashami celebrations: auspicious new purchases and festive savings.'),
  ('dhanteras-2027', 'Dhanteras Shubh Shopping', '2027-10-27', 'Major Festival', ARRAY['All India'], 7, '{"primary":"#edb83e","accent":"#881337","bg":"linear-gradient(135deg,#422006 0%,#713f12 55%,#1c1917 100%)"}', 'Celebrate Dhanteras with auspicious deals and bonus festive gifts!'),
  ('diwali-2027', 'Diwali Maha Festival Dhamaka', '2027-10-29', 'Major Festival', ARRAY['All India'], 10, '{"primary":"#edb83e","accent":"#db583b","bg":"linear-gradient(135deg,#7c2d12 0%,#431407 60%,#1c1917 100%)"}', 'Shubh Deepavali! Light up your home and savings with our biggest festive offers.')
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  date = EXCLUDED.date,
  category = EXCLUDED.category,
  lead_days = EXCLUDED.lead_days,
  theme_colors = EXCLUDED.theme_colors,
  default_hook = EXCLUDED.default_hook;
