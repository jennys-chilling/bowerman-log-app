import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  mapStravaActivity,
  mergeStravaIntoDayPlan,
  removeStravaFromDayPlan,
} from '../../src/lib/strava/mapStravaActivity.js';

const STRAVA_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize';
const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
const STRAVA_DEAUTHORIZE_URL = 'https://www.strava.com/oauth/deauthorize';
const STRAVA_API_BASE = 'https://www.strava.com/api/v3';
const STRAVA_SCOPES = 'read,activity:read_all';
const STATE_TTL_MS = 15 * 60 * 1000;
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const pad2 = (n) => String(n).padStart(2, '0');

const addUtcDays = (yyyyMmDd, offset) => {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
};

export const getStravaEnvStatus = () => {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const clientId = (process.env.STRAVA_CLIENT_ID || '').trim();
  const clientSecret = (process.env.STRAVA_CLIENT_SECRET || '').trim();
  const webhookVerifyToken = (process.env.STRAVA_WEBHOOK_VERIFY_TOKEN || '').trim();

  const missing = [
    !supabaseUrl && 'VITE_SUPABASE_URL',
    !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY',
    !clientId && 'STRAVA_CLIENT_ID',
    !clientSecret && 'STRAVA_CLIENT_SECRET',
  ].filter(Boolean);

  return {
    configured: missing.length === 0,
    webhookConfigured: Boolean(webhookVerifyToken),
    missing,
    supabaseUrl,
    serviceRoleKey,
    clientId,
    clientSecret,
    webhookVerifyToken,
  };
};

export const assertStravaServerConfigured = () => {
  const env = getStravaEnvStatus();
  if (!env.configured) {
    const error = new Error(
      `Strava server integration is missing environment variables: ${env.missing.join(', ')}`
    );
    error.statusCode = 503;
    error.missing = env.missing;
    throw error;
  }
  return env;
};

export const createSupabaseServiceClient = () => {
  const env = assertStravaServerConfigured();
  return createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
};

export const authenticateRequestUser = async (supabaseAdmin, bearerToken) => {
  if (!bearerToken) {
    const error = new Error('Missing Authorization bearer token.');
    error.statusCode = 401;
    throw error;
  }

  const { data, error } = await supabaseAdmin.auth.getUser(bearerToken);
  if (error || !data?.user) {
    const authError = new Error('Invalid or expired session.');
    authError.statusCode = 401;
    throw authError;
  }

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, role, email, first_name, last_name')
    .eq('id', data.user.id)
    .maybeSingle();

  return {
    authUser: data.user,
    profile: profile || { id: data.user.id, role: 'athlete', email: data.user.email },
  };
};

const getStateSigningSecret = () => {
  const env = assertStravaServerConfigured();
  return `${env.clientSecret}:${env.serviceRoleKey}`;
};

export const signOAuthState = ({ userId, returnTo = '/Account' }) => {
  const payload = {
    uid: userId,
    ret: typeof returnTo === 'string' && returnTo.startsWith('/') ? returnTo : '/Account',
    exp: Date.now() + STATE_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getStateSigningSecret())
    .update(encoded)
    .digest('base64url');

  return `${encoded}.${signature}`;
};

export const verifyOAuthState = (stateToken = '') => {
  const [encoded, signature] = String(stateToken || '').split('.');
  if (!encoded || !signature) {
    throw new Error('Invalid OAuth state.');
  }

  const expected = crypto
    .createHmac('sha256', getStateSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error('OAuth state signature mismatch.');
  }

  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  if (!payload?.uid || !payload?.exp || Date.now() > Number(payload.exp)) {
    throw new Error('OAuth state expired. Try connecting again.');
  }

  return {
    userId: payload.uid,
    returnTo: typeof payload.ret === 'string' && payload.ret.startsWith('/') ? payload.ret : '/Account',
  };
};

export const buildStravaAuthorizeUrl = ({ redirectUri, state }) => {
  const env = assertStravaServerConfigured();
  const params = new URLSearchParams({
    client_id: env.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    approval_prompt: 'auto',
    scope: STRAVA_SCOPES,
    state,
  });

  return `${STRAVA_AUTHORIZE_URL}?${params.toString()}`;
};

export const exchangeStravaCode = async (code) => {
  const env = assertStravaServerConfigured();
  const response = await fetch(STRAVA_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      code,
      grant_type: 'authorization_code',
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.access_token) {
    const message = payload?.message || 'Failed to exchange Strava authorization code.';
    throw new Error(message);
  }

  return payload;
};

export const saveStravaConnection = async (supabaseAdmin, { userId, tokenPayload, scopes }) => {
  const stravaAthlete = tokenPayload.athlete || {};
  const externalAthleteId = String(stravaAthlete.id || '');
  if (!externalAthleteId) {
    throw new Error('Strava did not return an athlete profile.');
  }

  const displayName = [stravaAthlete.firstname, stravaAthlete.lastname]
    .filter(Boolean)
    .join(' ')
    .trim() || null;

  // Detach if this Strava account was previously linked to another profile
  await supabaseAdmin
    .from('device_connections')
    .delete()
    .eq('provider', 'strava')
    .eq('external_athlete_id', externalAthleteId)
    .neq('athlete_id', userId);

  const nowIso = new Date().toISOString();
  const { data: connection, error: connectionError } = await supabaseAdmin
    .from('device_connections')
    .upsert(
      {
        athlete_id: userId,
        provider: 'strava',
        external_athlete_id: externalAthleteId,
        external_username: stravaAthlete.username || null,
        external_display_name: displayName,
        scopes: scopes || STRAVA_SCOPES,
        connected_at: nowIso,
        last_error: null,
      },
      { onConflict: 'athlete_id,provider' }
    )
    .select('*')
    .single();

  if (connectionError) {
    throw new Error(connectionError.message || 'Failed to save Strava connection.');
  }

  const expiresAtIso = new Date(Number(tokenPayload.expires_at) * 1000).toISOString();
  const { error: secretError } = await supabaseAdmin
    .from('device_connection_secrets')
    .upsert(
      {
        connection_id: connection.id,
        access_token: tokenPayload.access_token,
        refresh_token: tokenPayload.refresh_token,
        expires_at: expiresAtIso,
      },
      { onConflict: 'connection_id' }
    );

  if (secretError) {
    throw new Error(secretError.message || 'Failed to store Strava credentials.');
  }

  return connection;
};

export const getValidStravaAccessToken = async (supabaseAdmin, connectionId) => {
  const env = assertStravaServerConfigured();
  const { data: secret, error } = await supabaseAdmin
    .from('device_connection_secrets')
    .select('*')
    .eq('connection_id', connectionId)
    .maybeSingle();

  if (error || !secret) {
    throw new Error('Strava credentials not found. Reconnect Strava from Account.');
  }

  const expiresMs = new Date(secret.expires_at).getTime();
  if (Number.isFinite(expiresMs) && expiresMs > Date.now() + TOKEN_REFRESH_BUFFER_MS) {
    return secret.access_token;
  }

  const response = await fetch(STRAVA_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: secret.refresh_token,
    }),
  });

  const refreshed = await response.json().catch(() => ({}));
  if (!response.ok || !refreshed?.access_token) {
    await supabaseAdmin
      .from('device_connections')
      .update({ last_error: 'Strava authorization expired. Reconnect Strava.' })
      .eq('id', connectionId);
    throw new Error(refreshed?.message || 'Could not refresh Strava token.');
  }

  const nextExpiresIso = new Date(Number(refreshed.expires_at) * 1000).toISOString();
  await supabaseAdmin
    .from('device_connection_secrets')
    .update({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token || secret.refresh_token,
      expires_at: nextExpiresIso,
    })
    .eq('connection_id', connectionId);

  return refreshed.access_token;
};

const fetchStravaJson = async (accessToken, path) => {
  const response = await fetch(`${STRAVA_API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.status === 404) {
    return null;
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload?.message || `Strava API error (${response.status})`);
    err.statusCode = response.status;
    throw err;
  }

  return payload;
};

const ensureDayPlanForAthleteDate = async (supabaseAdmin, athleteId, mapped) => {
  const { weekStartDate, date } = mapped;

  let { data: week, error: weekSelectError } = await supabaseAdmin
    .from('training_weeks')
    .select('*')
    .eq('athlete_id', athleteId)
    .eq('week_start_date', weekStartDate)
    .maybeSingle();

  if (weekSelectError) {
    throw new Error(weekSelectError.message);
  }

  if (!week) {
    const { data: insertedWeek, error: weekInsertError } = await supabaseAdmin
      .from('training_weeks')
      .upsert(
        {
          athlete_id: athleteId,
          week_start_date: weekStartDate,
          coach_feedback: '',
          athlete_reflection: '',
        },
        { onConflict: 'athlete_id,week_start_date' }
      )
      .select('*')
      .single();

    if (weekInsertError) {
      throw new Error(weekInsertError.message);
    }
    week = insertedWeek;
  }

  const { data: existingDays, error: daysError } = await supabaseAdmin
    .from('day_plans')
    .select('*')
    .eq('training_week_id', week.id);

  if (daysError) {
    throw new Error(daysError.message);
  }

  const byDate = new Map((existingDays || []).map((row) => [row.date, row]));
  const missingRows = DAYS_OF_WEEK
    .map((dayLabel, index) => {
      const rowDate = addUtcDays(weekStartDate, index);
      if (byDate.has(rowDate)) return null;
      return {
        training_week_id: week.id,
        date: rowDate,
        day_of_week: dayLabel,
      };
    })
    .filter(Boolean);

  if (missingRows.length > 0) {
    const { data: createdDays, error: createDaysError } = await supabaseAdmin
      .from('day_plans')
      .upsert(missingRows, { onConflict: 'training_week_id,date' })
      .select('*');

    if (createDaysError) {
      throw new Error(createDaysError.message);
    }

    (createdDays || []).forEach((row) => byDate.set(row.date, row));
  }

  const targetDay = byDate.get(date);
  if (!targetDay) {
    throw new Error(`Could not resolve day_plan for ${date}`);
  }

  return targetDay;
};

export const ingestStravaActivityForAthlete = async (supabaseAdmin, athleteId, rawActivity) => {
  const mapped = mapStravaActivity(rawActivity);
  if (!mapped) {
    return { action: 'skipped_unsupported' };
  }

  const dayPlan = await ensureDayPlanForAthleteDate(supabaseAdmin, athleteId, mapped);
  const mergeResult = mergeStravaIntoDayPlan(dayPlan, mapped);

  if (mergeResult.patch) {
    const { error: updateError } = await supabaseAdmin
      .from('day_plans')
      .update(mergeResult.patch)
      .eq('id', dayPlan.id);

    if (updateError) {
      throw new Error(updateError.message);
    }
  }

  const recordStatus = mergeResult.action === 'skipped_duplicate_manual' ? 'skipped' : 'imported';
  await supabaseAdmin
    .from('imported_activities')
    .upsert(
      {
        athlete_id: athleteId,
        provider: 'strava',
        external_activity_id: mapped.externalActivityId,
        day_plan_id: dayPlan.id,
        activity_date: mapped.date,
        slot: mapped.slot,
        sport_type: mapped.sportType,
        start_date_local: mapped.startDateLocal,
        duration_minutes: mapped.durationMinutes,
        mileage: mapped.mileage,
        status: recordStatus,
        raw_summary: {
          id: rawActivity.id,
          sport_type: rawActivity.sport_type || rawActivity.type || null,
          workout_type: rawActivity.workout_type ?? null,
          start_date: rawActivity.start_date || null,
          start_date_local: rawActivity.start_date_local || null,
          distance: rawActivity.distance ?? null,
          moving_time: rawActivity.moving_time ?? null,
          elapsed_time: rawActivity.elapsed_time ?? null,
        },
      },
      { onConflict: 'provider,external_activity_id' }
    );

  return {
    action: mergeResult.action,
    date: mapped.date,
    slot: mapped.slot,
  };
};

export const deleteStravaActivityForAthlete = async (supabaseAdmin, athleteId, externalActivityId) => {
  const externalId = String(externalActivityId || '');
  const { data: existingImport } = await supabaseAdmin
    .from('imported_activities')
    .select('*')
    .eq('provider', 'strava')
    .eq('external_activity_id', externalId)
    .eq('athlete_id', athleteId)
    .maybeSingle();

  if (existingImport?.day_plan_id) {
    const { data: dayPlan } = await supabaseAdmin
      .from('day_plans')
      .select('*')
      .eq('id', existingImport.day_plan_id)
      .maybeSingle();

    if (dayPlan) {
      const removal = removeStravaFromDayPlan(dayPlan, externalId);
      if (removal.patch) {
        await supabaseAdmin
          .from('day_plans')
          .update(removal.patch)
          .eq('id', dayPlan.id);
      }
    }
  }

  if (existingImport?.id) {
    await supabaseAdmin
      .from('imported_activities')
      .update({ status: 'deleted' })
      .eq('id', existingImport.id);
  }

  return { action: 'deleted' };
};

export const syncRecentStravaActivities = async (supabaseAdmin, { athleteId, days = 7 }) => {
  const clampedDays = Math.min(60, Math.max(1, Number(days) || 7));

  const { data: connection, error: connError } = await supabaseAdmin
    .from('device_connections')
    .select('*')
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .maybeSingle();

  if (connError || !connection) {
    const err = new Error('Strava is not connected for this account.');
    err.statusCode = 404;
    throw err;
  }

  const accessToken = await getValidStravaAccessToken(supabaseAdmin, connection.id);
  const afterEpochSeconds = Math.floor((Date.now() - clampedDays * 24 * 60 * 60 * 1000) / 1000);

  const allActivities = [];
  for (let page = 1; page <= 2; page += 1) {
    const batch = await fetchStravaJson(
      accessToken,
      `/athlete/activities?after=${afterEpochSeconds}&per_page=100&page=${page}`
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    allActivities.push(...batch);
    if (batch.length < 100) break;
  }

  // Oldest first so multi-activity sessions preserve chronological order
  allActivities.sort((a, b) => (
    String(a.start_date || '').localeCompare(String(b.start_date || ''))
  ));

  let imported = 0;
  let updated = 0;
  let skipped = 0;

  for (const activity of allActivities) {
    const outcome = await ingestStravaActivityForAthlete(supabaseAdmin, athleteId, activity);
    if (outcome.action === 'imported') {
      imported += 1;
    } else if (outcome.action === 'updated') {
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  const syncedAt = new Date().toISOString();
  await supabaseAdmin
    .from('device_connections')
    .update({
      last_synced_at: syncedAt,
      last_error: null,
    })
    .eq('id', connection.id);

  return {
    imported,
    updated,
    skipped,
    totalFetched: allActivities.length,
    days: clampedDays,
    syncedAt,
  };
};

export const disconnectStravaForAthlete = async (supabaseAdmin, athleteId) => {
  const { data: connection } = await supabaseAdmin
    .from('device_connections')
    .select('*')
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .maybeSingle();

  if (!connection) {
    return { disconnected: true };
  }

  try {
    const accessToken = await getValidStravaAccessToken(supabaseAdmin, connection.id);
    await fetch(STRAVA_DEAUTHORIZE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    // Best-effort revoke on Strava; always delete local connection + tokens.
  }

  await supabaseAdmin
    .from('device_connections')
    .delete()
    .eq('id', connection.id);

  return { disconnected: true };
};

export const handleStravaWebhookEvent = async (supabaseAdmin, event = {}) => {
  const objectType = event.object_type;
  const aspectType = event.aspect_type;
  const ownerId = event.owner_id !== undefined && event.owner_id !== null ? String(event.owner_id) : null;
  const objectId = event.object_id !== undefined && event.object_id !== null ? String(event.object_id) : null;

  if (!ownerId) {
    return { ok: true, ignored: 'missing_owner' };
  }

  const { data: connection } = await supabaseAdmin
    .from('device_connections')
    .select('*')
    .eq('provider', 'strava')
    .eq('external_athlete_id', ownerId)
    .maybeSingle();

  if (!connection) {
    return { ok: true, ignored: 'unlinked_athlete' };
  }

  // Athlete deauthorized app from Strava settings
  if (objectType === 'athlete' && (event.updates?.authorized === 'false' || aspectType === 'delete')) {
    await supabaseAdmin
      .from('device_connections')
      .delete()
      .eq('id', connection.id);
    return { ok: true, action: 'deauthorized' };
  }

  if (objectType !== 'activity' || !objectId) {
    return { ok: true, ignored: 'non_activity_event' };
  }

  if (aspectType === 'delete') {
    return deleteStravaActivityForAthlete(supabaseAdmin, connection.athlete_id, objectId);
  }

  if (aspectType !== 'create' && aspectType !== 'update') {
    return { ok: true, ignored: 'unknown_aspect' };
  }

  try {
    const accessToken = await getValidStravaAccessToken(supabaseAdmin, connection.id);
    const activity = await fetchStravaJson(accessToken, `/activities/${encodeURIComponent(objectId)}`);
    if (!activity) {
      return { ok: true, ignored: 'activity_not_found' };
    }

    // Respect live-only behavior: ignore edits to historical activities that predate connection
    // unless that activity was already imported earlier (e.g., via manual sync).
    const connectedAtMs = connection.connected_at ? new Date(connection.connected_at).getTime() : 0;
    const activityStartMs = activity.start_date ? new Date(activity.start_date).getTime() : Date.now();

    if (connectedAtMs && activityStartMs < connectedAtMs - 60 * 1000) {
      const { data: alreadyImported } = await supabaseAdmin
        .from('imported_activities')
        .select('id')
        .eq('provider', 'strava')
        .eq('external_activity_id', objectId)
        .maybeSingle();

      if (!alreadyImported) {
        return { ok: true, ignored: 'before_connected_at' };
      }
    }

    const result = await ingestStravaActivityForAthlete(supabaseAdmin, connection.athlete_id, activity);
    await supabaseAdmin
      .from('device_connections')
      .update({
        last_synced_at: new Date().toISOString(),
        last_error: null,
      })
      .eq('id', connection.id);

    return { ok: true, ...result };
  } catch (error) {
    await supabaseAdmin
      .from('device_connections')
      .update({ last_error: error.message || 'Webhook sync failed.' })
      .eq('id', connection.id);
    throw error;
  }
};
