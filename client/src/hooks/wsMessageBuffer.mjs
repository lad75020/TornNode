const DEFAULT_MAX_MESSAGES = 800;

export function appendBoundedMessage(messages, message, maxMessages = DEFAULT_MAX_MESSAGES) {
  const requestedMax = Number(maxMessages);
  const max = Number.isInteger(requestedMax) && requestedMax > 0
    ? requestedMax
    : DEFAULT_MAX_MESSAGES;
  const retainedCount = max - 1;
  const start = Math.max(0, messages.length - retainedCount);

  return [...messages.slice(start), message];
}
