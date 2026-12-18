'use strict';

const { isAllowedOrigin } = require('./originPolicy.cjs');

function getPathname(url) {
  try {
    return new URL(url || '/', 'http://localhost').pathname;
  } catch {
    return '/';
  }
}

function getToken(url) {
  try {
    return new URL(url || '/', 'http://localhost').searchParams.get('token');
  } catch {
    return null;
  }
}

function createWebSocketVerifier({ jwt, jwtSecret, configuredOrigins, anonymousPaths = new Set(['/wsb']) }) {
  return function verifyClient(info, done) {
    const request = info.req;
    const origin = info.origin || request?.headers?.origin;
    if (!isAllowedOrigin(origin, request, configuredOrigins)) {
      request.authError = 'Origin not allowed';
      return done(false, 403, 'Forbidden');
    }

    const pathname = getPathname(request?.url);
    const allowsAnonymous = anonymousPaths.has(pathname);
    const token = getToken(request?.url);
    if (!token) {
      request.user = null;
      request.authError = 'Missing JWT';
      return allowsAnonymous ? done(true) : done(false, 401, 'Unauthorized');
    }

    return jwt.verify(token, jwtSecret, (error, decoded) => {
      if (error) {
        request.user = null;
        request.authError = 'Invalid JWT';
        return allowsAnonymous ? done(true) : done(false, 401, 'Unauthorized');
      }
      request.user = decoded;
      request.authError = null;
      return done(true);
    });
  };
}

module.exports = {
  createWebSocketVerifier,
  getPathname,
  getToken
};
