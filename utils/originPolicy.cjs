'use strict';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function getConfiguredOrigins(env = process.env) {
  const values = [
    env.CORS_ALLOWED_ORIGINS,
    env.WEBAUTHN_ORIGIN
  ]
    .filter(Boolean)
    .flatMap((value) => String(value).split(','));

  return new Set(values.map(normalizeOrigin).filter(Boolean));
}

function getRequestHost(request) {
  const host = request?.headers?.host || request?.host || request?.hostname;
  return typeof host === 'string' ? host.trim().toLowerCase() : '';
}

function isAllowedOrigin(origin, request, configuredOrigins = getConfiguredOrigins()) {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (configuredOrigins.has(normalized)) return true;

  try {
    return new URL(normalized).host.toLowerCase() === getRequestHost(request);
  } catch {
    return false;
  }
}

function enforceCsrfOrigin(request, reply, done, configuredOrigins = getConfiguredOrigins()) {
  if (SAFE_METHODS.has(String(request.method || '').toUpperCase())) return done();

  const origin = request.headers?.origin;
  const fetchSite = String(request.headers?.['sec-fetch-site'] || '').toLowerCase();
  if ((origin && !isAllowedOrigin(origin, request, configuredOrigins)) || (!origin && fetchSite === 'cross-site')) {
    reply.code(403).send({ success: false, message: 'Cross-site request rejected' });
    return;
  }

  done();
}

module.exports = {
  enforceCsrfOrigin,
  getConfiguredOrigins,
  isAllowedOrigin,
  normalizeOrigin
};
