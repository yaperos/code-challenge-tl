const BASE_TOPICS = {
  PAYMENT_CREATED: 'payments.payment.created.v1',
  FRAUD_COMPLETED: 'payments.fraud.completed.v1',
  LEDGER_POSTED: 'payments.ledger.posted.v1',
  PAYMENT_SETTLED: 'payments.payment.settled.v1',
  PAYMENT_FAILED: 'payments.payment.failed.v1',
} as const;

export function topic(base: keyof typeof BASE_TOPICS, country: string): string {
  return `${country.toLowerCase()}.${BASE_TOPICS[base]}`;
}

/**
 * Extracts the base topic name (without country prefix) from a namespaced topic.
 * e.g. "pe.payments.fraud.completed.v1" → "payments.fraud.completed.v1"
 */
export function baseTopicOf(namespacedTopic: string): string {
  const dotIndex = namespacedTopic.indexOf('.');
  return namespacedTopic.substring(dotIndex + 1);
}

/**
 * Returns a regex pattern that matches all country variants of a base topic.
 * Useful for subscribing to all countries at once.
 * e.g. PAYMENT_CREATED → /^[a-z]{2}\.payments\.payment\.created\.v1$/
 */
export function topicPattern(base: keyof typeof BASE_TOPICS): RegExp {
  return new RegExp(`^[a-z]{2}\\.${BASE_TOPICS[base].replace(/\./g, '\\.')}$`);
}

export { BASE_TOPICS };
