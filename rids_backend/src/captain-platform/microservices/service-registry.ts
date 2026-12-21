export const CAPTAIN_MICROSERVICES = [
  { id: 'auth-service', name: 'Authentication Service', scaleDimension: 'OTP/JWT bursts + Login Security' },
  { id: 'profile-service', name: 'Captain Profile Service', scaleDimension: 'Read-heavy cached profile lookups' },
  { id: 'verification-service', name: 'Driver Verification Service', scaleDimension: 'KYC & Compliance workflows' },
  { id: 'vehicle-service', name: 'Vehicle Service', scaleDimension: 'Fleet category & plate validation' },
  { id: 'gps-ingestion-service', name: 'GPS Location Ingestion Service', scaleDimension: 'WS/HTTP -> Redis GEO + Kafka batching' },
  { id: 'availability-service', name: 'Driver Availability Service', scaleDimension: 'Online/offline city capacity state' },
  { id: 'ride-request-service', name: 'Ride Request Service', scaleDimension: 'Minimal reference ingestion & TTL expiry' },
  { id: 'dispatch-engine-service', name: 'Dispatch Engine', scaleDimension: 'Geo ranking + Kafka + atomic assignment' },
  { id: 'auto-accept-service', name: 'Auto Accept Service', scaleDimension: 'Opt-in preference rule evaluation' },
  { id: 'earnings-service', name: 'Earnings Service', scaleDimension: 'Completed trip Decimal128 calculations' },
  { id: 'wallet-service', name: 'Wallet Service', scaleDimension: 'MongoDB ACID transactional balances' },
  { id: 'subscription-service', name: 'Subscription Service', scaleDimension: 'Pro plan verification & billing' },
  { id: 'payment-service', name: 'Payment Service', scaleDimension: 'Webhook verification & payout processing' },
  { id: 'notification-service', name: 'Notification Service', scaleDimension: 'Kafka-driven FCM push dispatch' },
  { id: 'privacy-service', name: 'Privacy Service', scaleDimension: 'DPDP consents, ROPA, erasure, portability' },
  { id: 'security-monitoring-service', name: 'Security Monitoring Service', scaleDimension: 'IDS, anomaly alerts, CERT-In workflows' },
  { id: 'audit-logging-service', name: 'Audit Logging Service', scaleDimension: 'Append-only 180d+ immutable ICT logs' },
] as const;

export type CaptainServiceGroupId =
  | (typeof CAPTAIN_MICROSERVICES)[number]['id']
  | 'all';

export function validateServiceGroup(group: string): CaptainServiceGroupId {
  if (group === 'all') return 'all';
  const match = CAPTAIN_MICROSERVICES.find((s) => s.id === group);
  if (!match) {
    throw new Error(`Unknown CAPTAIN_SERVICE_GROUP="${group}".`);
  }
  return match.id;
}
