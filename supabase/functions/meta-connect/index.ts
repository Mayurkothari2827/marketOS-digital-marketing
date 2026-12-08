import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts';

const GRAPH_VERSION = 'v21.0';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return errorResponse('Authentication required.', 401);
    }

    const { action, businessProfileId, accessToken, pageId, igAccountId } = await req.json();
    const supabase = getServiceClient();

    if (action === 'disconnect') {
      if (!businessProfileId) {
        return errorResponse('businessProfileId is required', 400);
      }
      await supabase
        .from('publishing_integrations')
        .delete()
        .eq('user_id', user.id)
        .eq('business_profile_id', businessProfileId);

      return jsonResponse({ disconnected: true });
    }

    if (!businessProfileId || !accessToken) {
      return errorResponse('businessProfileId and Meta accessToken are required', 400);
    }

    // Verify business profile belongs to user
    const { data: biz, error: bizErr } = await supabase
      .from('business_profiles')
      .select('id')
      .eq('id', businessProfileId)
      .eq('user_id', user.id)
      .single();

    if (bizErr || !biz) {
      return errorResponse('Business profile not found for this user.', 404);
    }

    // Optionally exchange short-lived token for long-lived user token if META_APP_ID & META_APP_SECRET are set
    let effectiveToken = accessToken.trim();
    let expiresAt: string | null = null;
    const metaAppId = Deno.env.get('META_APP_ID');
    const metaAppSecret = Deno.env.get('META_APP_SECRET');

    if (metaAppId && metaAppSecret) {
      const exchangeUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
      exchangeUrl.searchParams.set('grant_type', 'fb_exchange_token');
      exchangeUrl.searchParams.set('client_id', metaAppId);
      exchangeUrl.searchParams.set('client_secret', metaAppSecret);
      exchangeUrl.searchParams.set('fb_exchange_token', effectiveToken);

      const exRes = await fetch(exchangeUrl.toString());
      if (exRes.ok) {
        const exData = await exRes.json();
        if (exData.access_token) {
          effectiveToken = exData.access_token;
          if (exData.expires_in) {
            expiresAt = new Date(Date.now() + Number(exData.expires_in) * 1000).toISOString();
          }
        }
      }
    }

    // Fetch managed Facebook Pages + linked Instagram Business Accounts from Meta Graph API
    const accountsRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(effectiveToken)}`
    );
    const accountsData = await accountsRes.json();

    if (!accountsRes.ok || accountsData.error) {
      return errorResponse(
        accountsData?.error?.message || 'Meta Graph API rejected the access token.',
        400,
        accountsData
      );
    }

    const pages: Array<{
      id: string;
      name: string;
      access_token?: string;
      instagram_business_account?: { id: string; username?: string };
    }> = accountsData.data || [];

    if (action === 'list_pages') {
      return jsonResponse({
        pages: pages.map((p) => ({
          id: p.id,
          name: p.name,
          igId: p.instagram_business_account?.id || null,
          igUsername: p.instagram_business_account?.username || null,
        })),
      });
    }

    const selectedPage = pageId ? pages.find((p) => p.id === pageId) : pages[0];
    if (!selectedPage) {
      return errorResponse(
        'No Facebook Page found on this Meta token. Ensure pages_manage_posts & instagram_content_publish permissions are granted.',
        400
      );
    }

    const pageAccessToken = selectedPage.access_token || effectiveToken;
    const resolvedIgId = igAccountId || selectedPage.instagram_business_account?.id || null;
    const resolvedIgUser = selectedPage.instagram_business_account?.username || null;

    // Store Facebook Page connection
    await supabase.from('publishing_integrations').upsert(
      {
        user_id: user.id,
        business_profile_id: businessProfileId,
        provider: 'meta_facebook',
        page_id: selectedPage.id,
        page_name: selectedPage.name,
        access_token: pageAccessToken,
        token_expires_at: expiresAt,
        status: 'connected',
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,business_profile_id,provider' }
    );

    // Store Instagram Business connection if linked
    if (resolvedIgId) {
      await supabase.from('publishing_integrations').upsert(
        {
          user_id: user.id,
          business_profile_id: businessProfileId,
          provider: 'meta_instagram',
          page_id: selectedPage.id,
          page_name: selectedPage.name,
          ig_business_account_id: resolvedIgId,
          ig_username: resolvedIgUser,
          access_token: pageAccessToken,
          token_expires_at: expiresAt,
          status: 'connected',
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,business_profile_id,provider' }
      );
    }

    await supabase.from('automation_logs').insert({
      job_type: 'meta_connected',
      user_id: user.id,
      level: 'info',
      message: `Connected Meta Page "${selectedPage.name}"${resolvedIgUser ? ` & IG @${resolvedIgUser}` : ''}`,
    });

    return jsonResponse({
      connected: true,
      pageId: selectedPage.id,
      pageName: selectedPage.name,
      igAccountId: resolvedIgId,
      igUsername: resolvedIgUser,
    });
  } catch (err) {
    console.error('meta-connect error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Meta connection failed', 500);
  }
});
