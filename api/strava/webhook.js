import {
  getQueryParams,
  readJsonBody,
  sendJson,
} from '../_lib/http.js';
import {
  createSupabaseServiceClient,
  getStravaEnvStatus,
  handleStravaWebhookEvent,
} from '../_lib/stravaServer.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const query = getQueryParams(req);
    const mode = query['hub.mode'];
    const verifyToken = query['hub.verify_token'];
    const challenge = query['hub.challenge'];
    const { webhookVerifyToken } = getStravaEnvStatus();

    if (!webhookVerifyToken) {
      return sendJson(res, 503, { error: 'STRAVA_WEBHOOK_VERIFY_TOKEN is not configured.' });
    }

    if (mode === 'subscribe' && challenge && verifyToken === webhookVerifyToken) {
      return sendJson(res, 200, { 'hub.challenge': challenge });
    }

    return sendJson(res, 403, { error: 'Webhook verification failed.' });
  }

  if (req.method === 'POST') {
    try {
      const event = await readJsonBody(req);
      const supabaseAdmin = createSupabaseServiceClient();
      const result = await handleStravaWebhookEvent(supabaseAdmin, event);
      return sendJson(res, 200, result);
    } catch (error) {
      // Return 200 for per-athlete processing errors so Strava does not disable the subscription,
      // while logging the failure for Vercel function logs.
      console.error('[strava-webhook]', error);
      return sendJson(res, 200, { ok: false, error: error.message || 'Webhook event failed' });
    }
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
}
