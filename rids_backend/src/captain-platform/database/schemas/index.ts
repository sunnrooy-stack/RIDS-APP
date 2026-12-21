export * from './01-captain-user.schema';
export * from './02-captain-profile.schema';
export * from './03-captain-session.schema';
export * from './04-captain-device.schema';
export * from './05-captain-vehicle.schema';
export * from './06-captain-document.schema';
export * from './07-captain-verification.schema';
export * from './08-captain-location.schema';
export * from './09-captain-location-history.schema';
export * from './10-captain-availability.schema';
export * from './11-captain-ride-request.schema';
export * from './12-captain-ride-preferences.schema';
export * from './13-captain-auto-accept.schema';
export * from './14-captain-earnings.schema';
export * from './15-captain-wallet.schema';
export * from './16-captain-payout.schema';
export * from './17-captain-subscription.schema';
export * from './18-captain-notification.schema';
export * from './19-captain-support.schema';
export * from './20-captain-consent.schema';
export * from './21-captain-audit-log.schema';
export * from './22-captain-security-log.schema';
export * from './23-financial-ledger.schema';
export * from './24-privacy-consent.schema';
export * from './25-privacy-request.schema';
export * from './26-data-access-log.schema';
export * from './27-data-retention.schema';
export * from './28-deletion-request.schema';
export * from './29-data-processing.schema';
export * from './30-third-party-sharing.schema';
export * from './31-security-incident.schema';

export const CAPTAIN_COLLECTION_NAMES = [
  'captain_users',
  'captain_profiles',
  'captain_sessions',
  'captain_devices',
  'captain_vehicles',
  'captain_documents',
  'captain_verifications',
  'captain_locations',
  'captain_location_history',
  'captain_availability',
  'captain_ride_requests',
  'captain_ride_preferences',
  'captain_auto_accept',
  'captain_earnings',
  'captain_wallets',
  'captain_payouts',
  'captain_subscriptions',
  'captain_notifications',
  'captain_support',
  'captain_consents',
  'captain_audit_logs',
  'captain_security_logs',
  'financial_ledger',
  'privacy_consents',
  'privacy_requests',
  'data_access_logs',
  'data_retention_records',
  'deletion_requests',
  'data_processing_records',
  'third_party_sharing_records',
  'security_incidents',
] as const;
