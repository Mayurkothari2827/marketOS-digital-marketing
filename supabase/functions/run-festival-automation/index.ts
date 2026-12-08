import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { generateFestivalCreativePng } from '../_shared/pngCreative.ts';
import { getAuthenticatedUser, getServiceClient, timingSafeEqual } from '../_shared/supabase.ts';

const GRAPH_VERSION = 'v21.0';

interface BusinessRow {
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
  logo_url: string | null;
  product_images: string[];
  brand_colors: { primary?: string; secondary?: string; accent?: string };
  preferred_language: 'English' | 'Hindi' | 'Hinglish';
  auto_publish_enabled: boolean;
}

interface FestivalRow {
  id: string;
  slug: string;
  name: string;
  date: string;
  category: string;
  lead_days: number;
  theme_colors: { primary?: string; accent?: string; bg?: string };
  default_hook: string;
}

function buildPersonalizedFestivalCampaign(biz: BusinessRow, fest: FestivalRow) {
  const city = biz.location.split(',')[0]?.trim() || biz.location;
  const heroProduct = biz.products.split(/[,;\n]+/)[0]?.trim() || biz.products.slice(0, 48);
  const offerText =
    biz.offers?.trim() || `Special ${fest.name} Privileges & Bonus Benefits`;
  const uspText =
    biz.usp?.trim() || `100% genuine quality & trusted local support in ${city}`;
  const cleanName = biz.business_name.replace(/[^a-zA-Z0-9]/g, '');
  const cleanCity = city.replace(/\s+/g, '');
  const cleanFest = fest.name.replace(/[^a-zA-Z0-9]/g, '');

  const isHindi = biz.preferred_language === 'Hindi';
  const isEnglish = biz.preferred_language === 'English';

  const title = `${fest.name} Special — ${biz.business_name}`;

  const caption_instagram = isHindi
    ? `✨ ${fest.name} की हार्दिक शुभकामनाएँ! ✨\n\nइस ${fest.name} पर ${biz.business_name}, ${city} के साथ अपनी खुशियों को दोगुना करें।\n\n${fest.default_hook}\n\n🎁 खास पेशकश: ${offerText}\n⭐ प्रमुख उत्पाद/सेवा: ${heroProduct}\n✓ ${uspText}\n\n📍 आज ही हमारे ${city} स्टोर पर पधारें या WhatsApp करें${biz.phone ? ` (${biz.phone})` : ''}।`
    : isEnglish
    ? `✨ Warm ${fest.name} Wishes from ${biz.business_name}! ✨\n\n${fest.default_hook}\n\nThis ${fest.name}, discover ${heroProduct} right here in ${city} with:\n• ${offerText}\n• ${uspText}\n\n📍 Visit ${biz.business_name} in ${biz.location} or message us${biz.phone ? ` at ${biz.phone}` : ''} to reserve your festive privilege.`
    : `✨ Shubh ${fest.name} from ${biz.business_name}, ${city}! ✨\n\n${fest.default_hook}\n\nIs ${fest.name}, apni celebrations ko banayein aur bhi special with ${heroProduct}:\n🔥 ${offerText}\n✓ ${uspText}\n\n📍 Visit ${biz.business_name} (${biz.location}) ya WhatsApp karein${biz.phone ? ` ${biz.phone} par` : ''} aaj hi!`;

  const caption_facebook = `${fest.name} Greetings from ${biz.business_name}, ${city}!\n\n${fest.default_hook}\n\nFeatured Offering: ${heroProduct}\nSpecial Festive Offer: ${offerText}\nWhy local families choose us: ${uspText}\n\nVisit us at ${biz.location}${biz.phone ? ` or call/WhatsApp ${biz.phone}` : ''}.`;

  const whatsapp_copy = `*${biz.business_name} — ${fest.name} Special (${city})* 🎉\n\nNamaste! 🙏\n${fest.default_hook}\n\n🏷️ *Offer:* ${offerText}\n📦 *Featured:* ${heroProduct}\n⭐ *Promise:* ${uspText}\n📍 *Location:* ${biz.location}\n\nReply *FESTIVE* to reserve your offer before ${fest.date}!`;

  const hashtags = [
    `#${cleanFest}`,
    `#${cleanName}`,
    `#${cleanCity}`,
    `#${cleanCity}Business`,
    '#FestiveOffersIndia',
    '#ShopLocalIndia',
  ];

  const creative_payload = {
    headline: `${fest.name} Special`,
    subheadline: `${heroProduct} · ${city}`,
    offerBadge: offerText.slice(0, 56),
    ctaText: biz.phone ? `WhatsApp ${biz.phone}` : `Visit ${city} Today`,
    bgGradient:
      fest.theme_colors?.bg ||
      'linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #0f172a 100%)',
    accentColor: biz.brand_colors?.accent || fest.theme_colors?.accent || '#edb83e',
    primaryColor: biz.brand_colors?.primary || fest.theme_colors?.primary || '#2947b3',
    productImage: biz.product_images?.[0] || null,
    showLogo: Boolean(biz.logo_url),
  };

  return {
    title,
    caption_instagram,
    caption_facebook,
    whatsapp_copy,
    hashtags,
    creative_payload,
  };
}

async function generateWithGeminiIfConfigured(biz: BusinessRow, fest: FestivalRow) {
  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const base = buildPersonalizedFestivalCampaign(biz, fest);
  if (!geminiKey) return base;

  try {
    const prompt = `Create a culturally authentic ${biz.preferred_language} Indian festival marketing campaign for "${fest.name}" (${fest.date}).
Business: ${biz.business_name} (${biz.category}) in ${biz.location}.
Products/Services: ${biz.products}.
USP: ${biz.usp || 'Trusted local quality'}.
Current Offer: ${biz.offers || 'Festive special benefits'}.
Return strict JSON with keys: title, caption_instagram, caption_facebook, whatsapp_copy, hashtags (array of 6 hashtags), headline (max 6 words), subheadline (max 9 words), offerBadge (max 7 words).`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!res.ok) return base;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return base;
    const parsed = JSON.parse(text);

    return {
      title: parsed.title || base.title,
      caption_instagram: parsed.caption_instagram || base.caption_instagram,
      caption_facebook: parsed.caption_facebook || base.caption_facebook,
      whatsapp_copy: parsed.whatsapp_copy || base.whatsapp_copy,
      hashtags:
        Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
          ? parsed.hashtags
          : base.hashtags,
      creative_payload: {
        ...base.creative_payload,
        headline: parsed.headline || base.creative_payload.headline,
        subheadline: parsed.subheadline || base.creative_payload.subheadline,
        offerBadge: parsed.offerBadge || base.creative_payload.offerBadge,
      },
    };
  } catch {
    return base;
  }
}

async function ensurePublicCreativeUrl(
  supabase: ReturnType<typeof getServiceClient>,
  campaign: {
    id: string;
    user_id: string;
    festival_name: string;
    creative_image_url?: string | null;
    creative_payload: Record<string, any>;
  },
  business: { business_name: string; location: string }
): Promise<string | null> {
  if (
    campaign.creative_image_url &&
    String(campaign.creative_image_url).startsWith('https://')
  ) {
    return campaign.creative_image_url;
  }

  try {
    const city = business.location.split(',')[0]?.trim() || business.location;
    const pngBytes = await generateFestivalCreativePng({
      businessName: business.business_name,
      city,
      festivalName: campaign.festival_name,
      headline: campaign.creative_payload?.headline || campaign.festival_name,
      subheadline: campaign.creative_payload?.subheadline || city,
      offerBadge: campaign.creative_payload?.offerBadge || 'Festive Special',
      ctaText: campaign.creative_payload?.ctaText || 'Visit Today',
      primaryColor: campaign.creative_payload?.primaryColor,
      accentColor: campaign.creative_payload?.accentColor,
    });

    const path = `${campaign.user_id}/${campaign.id}.png`;
    const { error: uploadErr } = await supabase.storage
      .from('campaign-creatives')
      .upload(path, pngBytes, {
        contentType: 'image/png',
        upsert: true,
      });

    if (uploadErr) {
      console.error('Failed uploading generated creative PNG:', uploadErr);
      return null;
    }

    const { data } = supabase.storage.from('campaign-creatives').getPublicUrl(path);
    const publicUrl = data?.publicUrl || null;
    if (publicUrl) {
      await supabase
        .from('automated_campaigns')
        .update({ creative_image_url: publicUrl, updated_at: new Date().toISOString() })
        .eq('id', campaign.id);
    }
    return publicUrl;
  } catch (err) {
    console.error('ensurePublicCreativeUrl error:', err);
    return null;
  }
}

async function pollInstagramContainerReady(
  creationId: string,
  accessToken: string
): Promise<{ ready: boolean; error?: string }> {
  const maxAttempts = 8;
  const delayMs = 1500;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const statusRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(creationId)}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`
    );
    const statusData = await statusRes.json().catch(() => ({}));

    if (!statusRes.ok || statusData?.error) {
      return {
        ready: false,
        error: statusData?.error?.message || `Container status HTTP ${statusRes.status}`,
      };
    }

    const code = statusData.status_code;
    if (code === 'FINISHED' || code === 'PUBLISHED') {
      return { ready: true };
    }
    if (code === 'ERROR' || code === 'EXPIRED') {
      return {
        ready: false,
        error: `Instagram media container ${code}: ${statusData.status || 'Processing error'}`,
      };
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return {
    ready: false,
    error: 'Instagram media container timed out while processing image.',
  };
}

async function publishToMeta(
  supabase: ReturnType<typeof getServiceClient>,
  campaign: Record<string, any>,
  integrations: Array<Record<string, any>>,
  businessInfo: { business_name: string; location: string }
) {
  const prevResults: Record<string, any> =
    campaign.publish_results && typeof campaign.publish_results === 'object'
      ? campaign.publish_results
      : {};
  const nextResults: Record<string, any> = { ...prevResults };
  const errors: string[] = [];

  const fbConn = integrations.find(
    (i) => i.provider === 'meta_facebook' && i.status === 'connected' && i.page_id && i.access_token
  );
  const igConn = integrations.find(
    (i) =>
      i.provider === 'meta_instagram' &&
      i.status === 'connected' &&
      i.ig_business_account_id &&
      i.access_token
  );

  if (!fbConn && !igConn) {
    return {
      allSucceeded: false,
      anySucceeded: false,
      skippedNoIntegration: true,
      results: nextResults,
      errors: ['No connected Meta Facebook Page or Instagram Business account for this business.'],
    };
  }

  // Ensure public HTTPS PNG exists (automatically generates & uploads PNG if missing)
  let publicImageUrl = await ensurePublicCreativeUrl(supabase, campaign, businessInfo);
  if (
    !publicImageUrl &&
    campaign.creative_payload?.productImage &&
    String(campaign.creative_payload.productImage).startsWith('https://')
  ) {
    publicImageUrl = campaign.creative_payload.productImage;
  }

  // 1. Facebook Page publishing (independent; skip if already published)
  if (fbConn) {
    if (prevResults.facebook?.status === 'published' && prevResults.facebook?.id) {
      nextResults.facebook = prevResults.facebook;
    } else {
      try {
        const endpoint = publicImageUrl
          ? `https://graph.facebook.com/${GRAPH_VERSION}/${fbConn.page_id}/photos`
          : `https://graph.facebook.com/${GRAPH_VERSION}/${fbConn.page_id}/feed`;

        const payload = publicImageUrl
          ? {
              url: publicImageUrl,
              caption: `${campaign.caption_facebook}\n\n${(campaign.hashtags || []).join(' ')}`,
              access_token: fbConn.access_token,
            }
          : {
              message: `${campaign.caption_facebook}\n\n${(campaign.hashtags || []).join(' ')}`,
              access_token: fbConn.access_token,
            };

        const fbRes = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const fbData = await fbRes.json();

        if (!fbRes.ok || fbData.error) {
          const msg = `Facebook: ${fbData?.error?.message || fbRes.statusText}`;
          errors.push(msg);
          nextResults.facebook = {
            status: 'failed',
            error: msg,
            failedAt: new Date().toISOString(),
          };
          await supabase
            .from('publishing_integrations')
            .update({ last_error: msg, updated_at: new Date().toISOString() })
            .eq('id', fbConn.id);
        } else {
          nextResults.facebook = {
            status: 'published',
            id: fbData.id || fbData.post_id,
            publishedAt: new Date().toISOString(),
          };
          await supabase
            .from('publishing_integrations')
            .update({ last_error: null, updated_at: new Date().toISOString() })
            .eq('id', fbConn.id);
        }
      } catch (e) {
        const msg = `Facebook exception: ${e instanceof Error ? e.message : String(e)}`;
        errors.push(msg);
        nextResults.facebook = {
          status: 'failed',
          error: msg,
          failedAt: new Date().toISOString(),
        };
      }
    }
  }

  // 2. Instagram Business Account publishing (independent; skip if already published)
  if (igConn) {
    if (prevResults.instagram?.status === 'published' && prevResults.instagram?.id) {
      nextResults.instagram = prevResults.instagram;
    } else if (!publicImageUrl) {
      const msg =
        'Instagram: Failed to generate or retrieve a public HTTPS PNG creative image URL.';
      errors.push(msg);
      nextResults.instagram = {
        status: 'failed',
        error: msg,
        failedAt: new Date().toISOString(),
      };
    } else {
      try {
        const containerRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${igConn.ig_business_account_id}/media`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              image_url: publicImageUrl,
              caption: `${campaign.caption_instagram}\n\n${(campaign.hashtags || []).join(' ')}`,
              access_token: igConn.access_token,
            }),
          }
        );
        const containerData = await containerRes.json();

        if (!containerRes.ok || !containerData.id) {
          const msg = `Instagram container: ${containerData?.error?.message || containerRes.statusText}`;
          errors.push(msg);
          nextResults.instagram = {
            status: 'failed',
            error: msg,
            failedAt: new Date().toISOString(),
          };
        } else {
          // Poll container status until FINISHED before calling media_publish
          const readyCheck = await pollInstagramContainerReady(
            containerData.id,
            igConn.access_token
          );

          if (!readyCheck.ready) {
            const msg = readyCheck.error || 'Instagram container not ready';
            errors.push(msg);
            nextResults.instagram = {
              status: 'failed',
              error: msg,
              failedAt: new Date().toISOString(),
            };
          } else {
            const pubRes = await fetch(
              `https://graph.facebook.com/${GRAPH_VERSION}/${igConn.ig_business_account_id}/media_publish`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  creation_id: containerData.id,
                  access_token: igConn.access_token,
                }),
              }
            );
            const pubData = await pubRes.json();
            if (!pubRes.ok || !pubData.id) {
              const msg = `Instagram publish: ${pubData?.error?.message || pubRes.statusText}`;
              errors.push(msg);
              nextResults.instagram = {
                status: 'failed',
                error: msg,
                failedAt: new Date().toISOString(),
              };
            } else {
              nextResults.instagram = {
                status: 'published',
                id: pubData.id,
                publishedAt: new Date().toISOString(),
              };
            }
          }
        }
      } catch (e) {
        const msg = `Instagram exception: ${e instanceof Error ? e.message : String(e)}`;
        errors.push(msg);
        nextResults.instagram = {
          status: 'failed',
          error: msg,
          failedAt: new Date().toISOString(),
        };
      }

      if (nextResults.instagram?.status === 'failed') {
        await supabase
          .from('publishing_integrations')
          .update({
            last_error: nextResults.instagram.error,
            updated_at: new Date().toISOString(),
          })
          .eq('id', igConn.id);
      } else if (nextResults.instagram?.status === 'published') {
        await supabase
          .from('publishing_integrations')
          .update({ last_error: null, updated_at: new Date().toISOString() })
          .eq('id', igConn.id);
      }
    }
  }

  const fbOk = !fbConn || nextResults.facebook?.status === 'published';
  const igOk = !igConn || nextResults.instagram?.status === 'published';
  const anySucceeded =
    nextResults.facebook?.status === 'published' ||
    nextResults.instagram?.status === 'published';

  return {
    allSucceeded: fbOk && igOk && errors.length === 0,
    anySucceeded,
    skippedNoIntegration: false,
    results: nextResults,
    errors,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = getServiceClient();
    const cronSecret = Deno.env.get('CRON_SECRET');
    const providedCronSecret = req.headers.get('x-cron-secret') || '';

    const authorizedViaCron = Boolean(
      cronSecret && providedCronSecret && timingSafeEqual(cronSecret, providedCronSecret)
    );

    let body: Record<string, any> = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    let isAdminOrCron = authorizedViaCron;
    let scopedUserId: string | null = body.userId || null;
    const onlyCampaignId: string | null = body.campaignId || null;

    if (!authorizedViaCron) {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        return errorResponse('Unauthorized: valid Bearer JWT or x-cron-secret required.', 401);
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();

      if (profile?.role === 'admin') {
        isAdminOrCron = true;
      } else {
        if (body.userId && body.userId !== user.id) {
          return errorResponse('Forbidden: cannot trigger automation for another user.', 403);
        }
        scopedUserId = user.id;
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // 1. Expire overdue active subscriptions automatically
    await supabase
      .from('subscriptions')
      .update({ status: 'expired', updated_at: nowIso })
      .eq('status', 'active')
      .lt('current_end', nowIso);

    // 2. If retrying/publishing a specific campaign ID
    if (onlyCampaignId) {
      const { data: camp } = await supabase
        .from('automated_campaigns')
        .select('*, business_profiles(business_name, location)')
        .eq('id', onlyCampaignId)
        .single();

      if (!camp) return errorResponse('Campaign not found', 404);
      if (!isAdminOrCron && scopedUserId && camp.user_id !== scopedUserId) {
        return errorResponse('Forbidden', 403);
      }

      const { data: integrations } = await supabase
        .from('publishing_integrations')
        .select('*')
        .eq('business_profile_id', camp.business_profile_id);

      const pubOutcome = await publishToMeta(
        supabase,
        camp,
        integrations || [],
        camp.business_profiles || { business_name: 'MarketOS Business', location: 'India' }
      );

      const nextStatus = pubOutcome.allSucceeded
        ? 'published'
        : pubOutcome.skippedNoIntegration
        ? 'scheduled'
        : 'failed';

      const { data: updatedCamp } = await supabase
        .from('automated_campaigns')
        .update({
          status: nextStatus,
          published_at: pubOutcome.allSucceeded ? nowIso : camp.published_at,
          publish_results: pubOutcome.results,
          error_log: pubOutcome.errors.length ? pubOutcome.errors.join(' | ') : null,
          retry_count: (camp.retry_count || 0) + (pubOutcome.allSucceeded ? 0 : 1),
          updated_at: nowIso,
        })
        .eq('id', camp.id)
        .select()
        .single();

      await supabase.from('automation_logs').insert({
        job_type: 'campaign_publish_retry',
        user_id: camp.user_id,
        campaign_id: camp.id,
        level: pubOutcome.allSucceeded ? 'info' : 'error',
        message: pubOutcome.allSucceeded
          ? `Published "${camp.title}" to all connected Meta channels`
          : `Publish attempt result (${nextStatus}): ${pubOutcome.errors.join(' | ')}`,
      });

      return jsonResponse({ campaign: updatedCamp, outcome: pubOutcome });
    }

    // 3. Fetch active subscriptions (optionally scoped to one user)
    let subQuery = supabase
      .from('subscriptions')
      .select('*, subscription_plans(*)')
      .eq('status', 'active')
      .gte('current_end', nowIso);

    if (scopedUserId) {
      subQuery = subQuery.eq('user_id', scopedUserId);
    }

    const { data: activeSubs, error: subErr } = await subQuery;
    if (subErr) return errorResponse('Failed to query subscriptions', 500, subErr);

    // 4. Fetch upcoming festivals within next 30 days
    const futureLimit = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const todayStr = now.toISOString().slice(0, 10);

    const { data: upcomingFestivals } = await supabase
      .from('festivals')
      .select('*')
      .eq('is_active', true)
      .gte('date', todayStr)
      .lte('date', futureLimit)
      .order('date', { ascending: true });

    let generatedCount = 0;
    let publishedCount = 0;
    let failedCount = 0;

    for (const sub of activeSubs || []) {
      const plan = sub.subscription_plans;
      const maxBusinesses = plan?.max_businesses || 1;
      const maxPerMonth = plan?.max_auto_campaigns_per_month || 4;
      const leadWindow = plan?.lead_days_window || 10;

      const { data: businesses } = await supabase
        .from('business_profiles')
        .select('*')
        .eq('user_id', sub.user_id)
        .limit(maxBusinesses);

      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { count: existingMonthCount } = await supabase
        .from('automated_campaigns')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', sub.user_id)
        .gte('created_at', monthAgo);

      let remainingQuota = Math.max(0, maxPerMonth - (existingMonthCount || 0));

      for (const biz of (businesses || []) as BusinessRow[]) {
        for (const fest of (upcomingFestivals || []) as FestivalRow[]) {
          if (remainingQuota <= 0) break;

          const festDate = new Date(`${fest.date}T09:00:00+05:30`);
          const daysUntil = Math.ceil((festDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          if (daysUntil > leadWindow) continue;

          const { data: existing } = await supabase
            .from('automated_campaigns')
            .select('id')
            .eq('business_profile_id', biz.id)
            .eq('festival_id', fest.id)
            .maybeSingle();

          if (existing) continue;

          const generated = await generateWithGeminiIfConfigured(biz, fest);
          const scheduleTime = new Date(
            festDate.getTime() - Math.min(fest.lead_days, 2) * 24 * 60 * 60 * 1000
          );
          const scheduledFor = scheduleTime < now ? now : scheduleTime;

          const { data: inserted, error: insErr } = await supabase
            .from('automated_campaigns')
            .insert({
              user_id: sub.user_id,
              business_profile_id: biz.id,
              festival_id: fest.id,
              festival_name: fest.name,
              festival_date: fest.date,
              title: generated.title,
              caption_instagram: generated.caption_instagram,
              caption_facebook: generated.caption_facebook,
              whatsapp_copy: generated.whatsapp_copy,
              hashtags: generated.hashtags,
              creative_payload: generated.creative_payload,
              channels: plan?.auto_publish_enabled
                ? ['Instagram', 'Facebook', 'WhatsApp']
                : ['Instagram', 'WhatsApp'],
              scheduled_for: scheduledFor.toISOString(),
              status: 'scheduled',
            })
            .select()
            .single();

          if (insErr) {
            await supabase.from('automation_logs').insert({
              job_type: 'campaign_generation_error',
              user_id: sub.user_id,
              level: 'error',
              message: `Failed generating "${fest.name}" for ${biz.business_name}: ${insErr.message}`,
            });
            continue;
          }

          if (inserted) {
            // Immediately render & store public HTTPS PNG in Supabase Storage for offline Meta IG/FB publishing
            await ensurePublicCreativeUrl(supabase, inserted, biz);

            generatedCount++;
            remainingQuota--;
            await supabase.from('automation_logs').insert({
              job_type: 'campaign_auto_generated',
              user_id: sub.user_id,
              campaign_id: inserted.id,
              level: 'info',
              message: `Auto-generated "${inserted.title}" with public creative PNG for ${fest.name} (${fest.date})`,
            });
          }
        }
      }
    }

    // 5. Auto-publish scheduled due campaigns + safely retry failed campaigns (retry_count < 3, cooldown 30 min)
    const retryCutoff = new Date(now.getTime() - 30 * 60 * 1000).toISOString();

    let dueScheduledQuery = supabase
      .from('automated_campaigns')
      .select('*, business_profiles!inner(business_name, location, auto_publish_enabled)')
      .eq('status', 'scheduled')
      .lte('scheduled_for', nowIso);

    let retryFailedQuery = supabase
      .from('automated_campaigns')
      .select('*, business_profiles!inner(business_name, location, auto_publish_enabled)')
      .eq('status', 'failed')
      .lt('retry_count', 3)
      .lte('updated_at', retryCutoff);

    if (scopedUserId) {
      dueScheduledQuery = dueScheduledQuery.eq('user_id', scopedUserId);
      retryFailedQuery = retryFailedQuery.eq('user_id', scopedUserId);
    }

    const [{ data: dueScheduled }, { data: retryFailed }] = await Promise.all([
      dueScheduledQuery,
      retryFailedQuery,
    ]);

    const campaignsToProcess = [...(dueScheduled || []), ...(retryFailed || [])];

    for (const camp of campaignsToProcess) {
      const bizAutoPublish = camp.business_profiles?.auto_publish_enabled;
      if (!bizAutoPublish) continue;

      const { data: userSub } = await supabase
        .from('subscriptions')
        .select('*, subscription_plans(auto_publish_enabled)')
        .eq('user_id', camp.user_id)
        .eq('status', 'active')
        .gte('current_end', nowIso)
        .maybeSingle();

      if (!userSub?.subscription_plans?.auto_publish_enabled) continue;

      const { data: integrations } = await supabase
        .from('publishing_integrations')
        .select('*')
        .eq('business_profile_id', camp.business_profile_id);

      if (!integrations || integrations.length === 0) {
        continue;
      }

      const pubOutcome = await publishToMeta(
        supabase,
        camp,
        integrations,
        camp.business_profiles
      );

      if (pubOutcome.allSucceeded) {
        publishedCount++;
        await supabase
          .from('automated_campaigns')
          .update({
            status: 'published',
            published_at: nowIso,
            publish_results: pubOutcome.results,
            error_log: null,
            updated_at: nowIso,
          })
          .eq('id', camp.id);

        await supabase.from('automation_logs').insert({
          job_type: 'campaign_auto_published',
          user_id: camp.user_id,
          campaign_id: camp.id,
          level: 'info',
          message: `Auto-published "${camp.title}" to all connected Meta channels.`,
        });
      } else if (!pubOutcome.skippedNoIntegration) {
        failedCount++;
        await supabase
          .from('automated_campaigns')
          .update({
            status: 'failed',
            publish_results: pubOutcome.results,
            error_log: pubOutcome.errors.join(' | '),
            retry_count: (camp.retry_count || 0) + 1,
            updated_at: nowIso,
          })
          .eq('id', camp.id);

        await supabase.from('automation_logs').insert({
          job_type: 'campaign_auto_publish_failed',
          user_id: camp.user_id,
          campaign_id: camp.id,
          level: 'error',
          message: `Publish issue for "${camp.title}" (partial=${pubOutcome.anySucceeded}): ${pubOutcome.errors.join(' | ')}`,
        });
      }
    }

    return jsonResponse({
      ranAt: nowIso,
      activeSubscribersProcessed: (activeSubs || []).length,
      generatedCount,
      publishedCount,
      failedCount,
    });
  } catch (err) {
    console.error('run-festival-automation error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Automation error', 500);
  }
});
