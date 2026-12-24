#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const loadDotEnvFile = (filePath) => {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawVal = trimmed.slice(eqIndex + 1).trim().replace(/^['"]|['"]$/g, '');
    if (process.env[key] === undefined) {
      process.env[key] = rawVal;
    }
  }
};

loadDotEnvFile(path.resolve(process.cwd(), '.env.local'));
loadDotEnvFile(path.resolve(process.cwd(), '.env'));

const clientId = (process.env.STRAVA_CLIENT_ID || '').trim();
const clientSecret = (process.env.STRAVA_CLIENT_SECRET || '').trim();
const verifyToken = (process.env.STRAVA_WEBHOOK_VERIFY_TOKEN || '').trim();
const baseUrlArg = (process.argv[2] || process.env.VITE_APP_BASE_URL || '').trim().replace(/\/+$/, '');

if (!clientId || !clientSecret || !verifyToken) {
  console.error(
    'Missing STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, or STRAVA_WEBHOOK_VERIFY_TOKEN in .env.local or environment.'
  );
  process.exit(1);
}

const listUrl = new URL('https://www.strava.com/api/v3/push_subscriptions');
listUrl.searchParams.set('client_id', clientId);
listUrl.searchParams.set('client_secret', clientSecret);

const existingRes = await fetch(listUrl);
const existing = await existingRes.json();

if (!existingRes.ok) {
  console.error('Failed to check existing Strava webhook subscriptions:', existing);
  process.exit(1);
}

if (Array.isArray(existing) && existing.length > 0) {
  console.log('Existing Strava webhook subscription(s):');
  console.log(JSON.stringify(existing, null, 2));
  process.exit(0);
}

if (!baseUrlArg || /^http:\/\/(localhost|127\.0\.0\.1)/i.test(baseUrlArg)) {
  console.error(
    'Pass your public HTTPS deployment URL to register the webhook, e.g.:\n  npm run strava:webhook -- https://your-app.vercel.app'
  );
  process.exit(1);
}

const callbackUrl = `${baseUrlArg}/api/strava/webhook`;
const form = new URLSearchParams({
  client_id: clientId,
  client_secret: clientSecret,
  callback_url: callbackUrl,
  verify_token: verifyToken,
});

const createRes = await fetch('https://www.strava.com/api/v3/push_subscriptions', {
  method: 'POST',
  body: form,
});
const created = await createRes.json();

if (!createRes.ok) {
  console.error('Failed to create Strava webhook subscription:', created);
  process.exit(1);
}

console.log('Registered Strava webhook subscription:');
console.log(JSON.stringify(created, null, 2));
