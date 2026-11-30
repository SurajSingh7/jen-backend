/*
 * Copies every collection from the local database to the live one. The local database is only read.
 *
 *   $env:LIVE_MONGODB_URI="<atlas connection string>"; node scripts/copy-local-to-live.js
 *
 * Stops without writing if the live database already has entries, tests, doctors or patients.
 * The single settings document the live app creates on first use is replaced by the local one.
 */
import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config({ quiet: true });

const LOCAL_HOST = /^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1)[:/]/;
const MUST_BE_EMPTY = ["reports", "tests", "doctors", "patients", "commissionpayments"];
const REPLACE = ["settings"];
const BATCH = 500;

const sourceUri = process.env.MONGODB_URI;
const targetUri = process.env.LIVE_MONGODB_URI;

if (!targetUri) {
  console.error("Set LIVE_MONGODB_URI to the Atlas connection string first.");
  process.exit(1);
}
if (!LOCAL_HOST.test(sourceUri ?? "")) {
  console.error("MONGODB_URI in .env must be the local database.");
  process.exit(1);
}
if (LOCAL_HOST.test(targetUri)) {
  console.error("LIVE_MONGODB_URI is a local database. Use the Atlas connection string.");
  process.exit(1);
}

const source = await mongoose.createConnection(sourceUri, { serverSelectionTimeoutMS: 8000 }).asPromise();
const target = await mongoose.createConnection(targetUri, { serverSelectionTimeoutMS: 15000 }).asPromise();

try {
  console.log(`From local "${source.name}" to live "${target.name}"`);

  for (const name of MUST_BE_EMPTY) {
    const count = await target.db.collection(name).countDocuments();
    if (count) {
      console.error(`Stopped, nothing was copied: the live database already has ${count} documents in "${name}".`);
      process.exitCode = 1;
      throw new Error("TARGET_NOT_EMPTY");
    }
  }

  const collections = (await source.db.listCollections().toArray()).map((c) => c.name).filter((name) => !name.startsWith("system."));

  for (const name of collections) {
    const from = source.db.collection(name);
    const to = target.db.collection(name);
    if (REPLACE.includes(name)) await to.deleteMany({});

    // Lists such as titles may already hold a few rows on live: keep them and skip duplicates
    const existing = new Set((await to.find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
    let copied = 0;
    let skipped = 0;
    let batch = [];

    const flush = async () => {
      if (!batch.length) return;
      try {
        const result = await to.insertMany(batch, { ordered: false });
        copied += result.insertedCount;
      } catch (err) {
        if (err.code !== 11000 && !err.writeErrors) throw err;
        copied += err.result?.insertedCount ?? err.insertedCount ?? 0;
        skipped += err.writeErrors?.length ?? 0;
      }
      batch = [];
    };

    for await (const doc of from.find()) {
      if (existing.has(String(doc._id))) {
        skipped += 1;
        continue;
      }
      batch.push(doc);
      if (batch.length >= BATCH) await flush();
    }
    await flush();
    console.log(`${name}: ${copied} copied${skipped ? `, ${skipped} skipped` : ""}`);
  }
  console.log("Done.");
} catch (err) {
  if (err.message !== "TARGET_NOT_EMPTY") {
    console.error(`Copy failed: ${err.message}`);
    process.exitCode = 1;
  }
} finally {
  await Promise.all([source.close(), target.close()]);
}
