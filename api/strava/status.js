import { sendJson } from '../_lib/http.js';
import { getStravaEnvStatus } from '../_lib/stravaServer.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const status = getStravaEnvStatus();
  return sendJson(res, 200, {
    configured: status.configured,
    webhookConfigured: status.webhookConfigured,
    missing: status.missing,
  });
}
