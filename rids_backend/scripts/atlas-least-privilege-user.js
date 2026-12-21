// Run inside mongosh on MongoDB Atlas admin session:
//   mongosh "mongodb+srv://<adminUser>:<adminPass>@<cluster>.mongodb.net/" scripts/atlas-least-privilege-user.js

const captainDb = db.getSiblingDB('rids_captain_db');
const adminDb = db.getSiblingDB('admin');

captainDb.createUser({
  user: 'rids_captain_svc',
  pwd: process.env.CAPTAIN_SVC_PASSWORD || 'REPLACE_WITH_PROD_32_CHAR_SECRET',
  roles: [{ role: 'readWrite', db: 'rids_captain_db' }],
});

captainDb.createUser({
  user: 'rids_captain_auditor',
  pwd: process.env.CAPTAIN_AUDITOR_PASSWORD || 'REPLACE_WITH_AUDITOR_32_CHAR_SECRET',
  roles: [{ role: 'read', db: 'rids_captain_db' }],
});

adminDb.createUser({
  user: 'rids_captain_backup',
  pwd: process.env.CAPTAIN_BACKUP_USER_PASSWORD || 'REPLACE_WITH_BACKUP_32_CHAR_SECRET',
  roles: [{ role: 'backup', db: 'admin' }],
});

print('Created least-privilege service, auditor, and backup users scoped to rids_captain_db.');
