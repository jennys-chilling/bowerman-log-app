/**
 * Minimal HTTP helpers that work in both Vercel Node Serverless Functions
 * (`req.body` / `req.query` pre-populated) and plain Node `http` (Vite dev middleware).
 */

export const sendJson = (res, statusCode, payload) => {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
};

export const sendRedirect = (res, locationUrl, statusCode = 302) => {
  res.statusCode = statusCode;
  res.setHeader('Location', locationUrl);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
};

export const getQueryParams = (req) => {
  if (req.query && typeof req.query === 'object' && Object.keys(req.query).length > 0) {
    return req.query;
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  return Object.fromEntries(parsedUrl.searchParams.entries());
};

export const readJsonBody = async (req) => {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString('utf8').trim();
      return text ? JSON.parse(text) : {};
    }
    return req.body || {};
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }

  return JSON.parse(raw);
};

export const getBearerToken = (req) => {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const match = String(header).match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
};

export const resolveAppOrigin = (req) => {
  const configured = (process.env.APP_BASE_URL || process.env.VITE_APP_BASE_URL || '').trim().replace(/\/+$/, '');
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const forwardedHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();

  if (forwardedHost) {
    const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(forwardedHost);
    const proto = forwardedProto || (isLocalHost ? 'http' : 'https');
    return `${proto}://${forwardedHost}`;
  }

  return configured || 'http://localhost:5173';
};
