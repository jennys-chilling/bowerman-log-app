import {
  getBearerToken,
  readJsonBody,
  sendJson,
} from '../_lib/http.js';
import {
  authenticateRequestUser,
  createSupabaseServiceClient,
  syncRecentStravaActivities,
} from '../_lib/stravaServer.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const supabaseAdmin = createSupabaseServiceClient();
    const { authUser, profile } = await authenticateRequestUser(supabaseAdmin, getBearerToken(req));
    const body = await readJsonBody(req);

    const requestedAthleteId = body?.athleteId || authUser.id;
    if (requestedAthleteId !== authUser.id && profile?.role !== 'admin') {
      return sendJson(res, 403, { error: 'Not authorized to sync another athlete.' });
    }

    const result = await syncRecentStravaActivities(supabaseAdmin, {
      athleteId: requestedAthleteId,
      days: body?.days ?? 7,
    });

    return sendJson(res, 200, result);
  } catch (error) {
    return sendJson(res, error.statusCode || 500, {
      error: error.message || 'Failed to sync Strava activities.',
    });
  }
}
