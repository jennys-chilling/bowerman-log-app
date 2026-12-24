import { assertSupabaseConfigured } from '@/lib/supabase';

const isMissingTableError = (error) => {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('device_connections') && (
      message.includes('does not exist') ||
      message.includes('could not find the table') ||
      message.includes('schema cache')
    )
  );
};

const getSessionAccessToken = async () => {
  const supabase = assertSupabaseConfigured();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.access_token) {
    throw new Error('Sign in again to manage Strava.');
  }
  return data.session.access_token;
};

const callStravaApi = async (path, { method = 'GET', body } = {}) => {
  const headers = {};
  if (method !== 'GET') {
    const token = await getSessionAccessToken();
    headers.Authorization = `Bearer ${token}`;
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.missing = payload?.missing;
    throw err;
  }

  return payload;
};

export const getStravaServerStatus = () => callStravaApi('/api/strava/status');

export const fetchStravaConnection = async (athleteId) => {
  if (!athleteId) {
    return { connection: null, schemaMissing: false };
  }

  const supabase = assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('device_connections')
    .select('*')
    .eq('athlete_id', athleteId)
    .eq('provider', 'strava')
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { connection: null, schemaMissing: true };
    }
    throw new Error(error.message || 'Could not load Strava connection.');
  }

  return { connection: data || null, schemaMissing: false };
};

export const requestStravaAuthUrl = (returnTo = '/Account') => (
  callStravaApi('/api/strava/auth-url', {
    method: 'POST',
    body: { returnTo },
  })
);

export const syncStravaActivities = ({ days = 7, athleteId } = {}) => (
  callStravaApi('/api/strava/sync', {
    method: 'POST',
    body: { days, athleteId },
  })
);

export const disconnectStrava = ({ athleteId } = {}) => (
  callStravaApi('/api/strava/disconnect', {
    method: 'POST',
    body: { athleteId },
  })
);
