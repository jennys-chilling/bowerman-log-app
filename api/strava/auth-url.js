import {
  getBearerToken,
  readJsonBody,
  resolveAppOrigin,
  sendJson,
} from '../_lib/http.js';
import {
  authenticateRequestUser,
  buildStravaAuthorizeUrl,
  createSupabaseServiceClient,
  signOAuthState,
} from '../_lib/stravaServer.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const supabaseAdmin = createSupabaseServiceClient();
    const { authUser } = await authenticateRequestUser(supabaseAdmin, getBearerToken(req));
    const body = await readJsonBody(req);
    const origin = resolveAppOrigin(req);
    const redirectUri = `${origin}/api/strava/callback`;
    const state = signOAuthState({
      userId: authUser.id,
      returnTo: body?.returnTo || '/Account',
    });

    const url = buildStravaAuthorizeUrl({ redirectUri, state });
    return sendJson(res, 200, { url });
  } catch (error) {
    return sendJson(res, error.statusCode || 500, {
      error: error.message || 'Could not start Strava authorization.',
      missing: error.missing || undefined,
    });
  }
}
