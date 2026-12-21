// MongoDB Atlas Sharded Cluster Configuration for rids_captain_db (M60+ Sharded)
// Run against mongos router:
//   mongosh "mongodb+srv://<adminUser>:<adminPass>@<sharded-cluster>.mongodb.net/" scripts/atlas-sharding-setup.js

sh.enableSharding('rids_captain_db');

// 1. Uniform distribution by captainUuid (avoids monotonic ObjectId / timestamp hot-shards)
sh.shardCollection('rids_captain_db.captain_users', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.captain_profiles', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.captain_wallets', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.captain_earnings', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.financial_ledger', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.captain_payouts', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.captain_sessions', { captainUuid: 'hashed' });

// 2. City-localized compound shard key for operational GPS queries & zone sharding (South/West/North India)
sh.shardCollection('rids_captain_db.captain_locations', { workingCity: 1, captainUuid: 1 });
sh.shardCollection('rids_captain_db.captain_availability', { serviceCity: 1, captainUuid: 1 });

// 3. High-throughput GPS history & audit logs distributed uniformly by captainUuid/actorUuid
sh.shardCollection('rids_captain_db.captain_location_history', { captainUuid: 'hashed' });
sh.shardCollection('rids_captain_db.captain_audit_logs', { actorUuid: 'hashed' });

// 4. Ride requests uniformly distributed by bookingUuid to prevent dispatch hotspots
sh.shardCollection('rids_captain_db.captain_ride_requests', { bookingUuid: 'hashed' });

print('Sharded rids_captain_db collections configured cleanly to eliminate hot shards.');
