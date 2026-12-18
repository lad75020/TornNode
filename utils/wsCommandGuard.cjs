'use strict';

const ADMIN_COMMANDS = new Set(['dailyPriceAverage', 'deduplicate', 'updatePrice']);
const DEFAULT_POLICY = { max: 180, windowMs: 60_000 };
const COMMAND_POLICIES = new Map([
  ['checkSession', { max: 30, windowMs: 60_000 }],
  ['torn', { max: 2, windowMs: 15 * 60_000 }],
  ['tornAttacks', { max: 2, windowMs: 15 * 60_000 }],
  ['networth', { max: 4, windowMs: 60 * 60_000 }],
  ['stats', { max: 4, windowMs: 10 * 60_000 }],
  ['deduplicate', { max: 1, windowMs: 60 * 60_000 }],
  ['dailyPriceAverage', { max: 1, windowMs: 60 * 60_000 }],
  ['updatePrice', { max: 30, windowMs: 60_000 }],
  ['getAllTornLogs', { max: 8, windowMs: 60_000 }],
  ['getTornAttacks', { max: 600, windowMs: 60_000 }],
  ['wsTornTest', { max: 5, windowMs: 60_000 }],
  ['wsStatsTest', { max: 5, windowMs: 60_000 }],
  ['companyStock', { max: 12, windowMs: 60_000 }],
  ['companyProfile', { max: 12, windowMs: 60_000 }],
  ['companyDetails', { max: 12, windowMs: 60_000 }]
]);

const buckets = new Map();

function getCommandType(message) {
  if (typeof message !== 'string') return 'unknown';
  const trimmed = message.trim();
  if (!trimmed) return 'unknown';
  if (trimmed[0] !== '{') return trimmed;
  try {
    const parsed = JSON.parse(trimmed);
    return typeof parsed?.type === 'string' && parsed.type ? parsed.type : 'unknown';
  } catch {
    return 'invalid-json';
  }
}

function isAdmin(session) {
  return String(session?.userType || '').toLowerCase() === 'admin';
}

function isAdminCommand(commandType) {
  return ADMIN_COMMANDS.has(commandType);
}

function consumeCommand(userId, commandType, now = Date.now()) {
  const identity = String(userId ?? '').trim();
  if (!identity) return { allowed: false, retryAfterMs: 0 };

  const policy = COMMAND_POLICIES.get(commandType) || DEFAULT_POLICY;
  const key = `${identity}:${commandType}`;
  const current = buckets.get(key);
  if (!current || now - current.startedAt >= policy.windowMs) {
    buckets.set(key, { count: 1, startedAt: now });
    return { allowed: true, retryAfterMs: 0 };
  }

  if (current.count >= policy.max) {
    return {
      allowed: false,
      retryAfterMs: Math.max(1, policy.windowMs - (now - current.startedAt))
    };
  }

  current.count += 1;
  return { allowed: true, retryAfterMs: 0 };
}

function resetCommandLimits() {
  buckets.clear();
}

module.exports = {
  consumeCommand,
  getCommandType,
  isAdmin,
  isAdminCommand,
  resetCommandLimits
};
