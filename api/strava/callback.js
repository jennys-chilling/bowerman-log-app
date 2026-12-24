import {
  getQueryParams,
  resolveAppOrigin,
  sendRedirect,
} from '../_lib/http.js';
import {
  createSupabaseServiceClient,
  exchangeStravaCode,
  saveStravaConnection,
  verifyOAuthState,
} from '../_lib/stravaServer.js';

const appendStatusParam = (origin, returnTo, status, message = '') => {
  const safePath = typeof returnTo === 'string' && returnTo.startsWith('/') ? returnTo : '/Account';
  const target = new URL(safePath, origin);
  target.searchParams.set('strava', status);
  if (message) {
    target.searchParams.set('strava_msg', message);
  }
  return target.toString();
};

export default async function handler(req, res) {
  const origin = resolveAppOrigin(req);
  const query = getQueryParams(req);

  let returnTo = '/Account';
  let userId = null;

  try {
    const verified = verifyOAuthState(query.state);
    userId = verified.userId;
    returnTo = verified.returnTo;
  } catch (stateError) {
    return sendRedirect(res, appendStatusParam(origin, '/Account', 'error', stateError.message));
  }

  if (query.error) {
    const cancelled = query.error === 'access_denied';
    return sendRedirect(
      res,
      appendStatusParam(origin, returnTo, cancelled ? 'cancelled' : 'error', cancelled ? '' : String(query.error))
    );
  }

  const grantedScope = String(query.scope || '');
  if (!grantedScope.includes('activity:read')) {
    return sendRedirect(
      res,
      appendStatusParam(
        origin,
        returnTo,
        'missing_scope',
        'Enable activity permissions on Strava so runs and workouts can sync.'
      )
    );
  }

  if (!query.code) {
    return sendRedirect(res, appendStatusParam(origin, returnTo, 'error', 'Missing authorization code from Strava.'));
  }

  try {
    const supabaseAdmin = createSupabaseServiceClient();
    const tokenPayload = await exchangeStravaCode(String(query.code));
    await saveStravaConnection(supabaseAdmin, {
      userId,
      tokenPayload,
      scopes: grantedScope,
    });

    return sendRedirect(res, appendStatusParam(origin, returnTo, 'connected'));
  } catch (error) {
    return sendRedirect(
      res,
      appendStatusParam(origin, returnTo, 'error', error.message || 'Could not complete Strava connection.')
    );
  }
}
