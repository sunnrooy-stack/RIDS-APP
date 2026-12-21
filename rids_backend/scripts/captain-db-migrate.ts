import mongoose from 'mongoose';
import { loadCaptainPlatformConfig } from '../src/captain-platform/config/captain-db.config';
import { CAPTAIN_MONGOOSE_MODELS } from '../src/captain-platform/database/captain-mongo.module';
import { CAPTAIN_COLLECTION_NAMES } from '../src/captain-platform/database/schemas';

export async function runCaptainDbMigrations(connection: mongoose.Connection) {
  const existing = await connection.db!.listCollections().toArray();
  const existingNames = new Set(existing.map((c) => c.name));

  for (const colName of CAPTAIN_COLLECTION_NAMES) {
    if (!existingNames.has(colName)) {
      await connection.db!.createCollection(colName);
    }
  }

  for (const entry of CAPTAIN_MONGOOSE_MODELS) {
    const model =
      connection.models[entry.name] || connection.model(entry.name, entry.schema);
    await model.createCollection();
    await model.syncIndexes();
  }

  return {
    database: connection.name,
    collectionsEnsured: CAPTAIN_COLLECTION_NAMES.length,
  };
}

async function main() {
  const cfg = loadCaptainPlatformConfig();
  if (!cfg.mongodbUri) {
    throw new Error('CAPTAIN_MONGODB_URI must be set in .env before migrating.');
  }

  const conn = await mongoose
    .createConnection(cfg.mongodbUri, {
      dbName: cfg.dbName,
      serverSelectionTimeoutMS: 10000,
    })
    .asPromise();

  try {
    const res = await runCaptainDbMigrations(conn);
    console.log(
      `[rids_captain_db migrate] Ensured ${res.collectionsEnsured} collections & synced all indexes on "${res.database}".`,
    );
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[rids_captain_db migrate] Failed:', err);
    process.exit(1);
  });
}
