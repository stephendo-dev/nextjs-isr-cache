// Idempotently ensures the GCS bucket exists before the app starts.
//
// Against a real GCS project the bucket is normally created out-of-band (and
// GCS_API_ENDPOINT is unset), so this script no-ops. Against the local
// fake-gcs-server emulator it creates the bucket if missing, retrying while the
// emulator finishes booting.
import { Storage } from "@google-cloud/storage";

const endpoint = process.env.GCS_API_ENDPOINT;
const bucketName = process.env.GCS_BUCKET ?? "isr-cache";
const projectId = process.env.GCS_PROJECT_ID ?? "example-project";

if (!endpoint) {
  console.log(
    "[ensure-bucket] GCS_API_ENDPOINT unset; assuming real GCS — nothing to do.",
  );
  process.exit(0);
}

const storage = new Storage({
  projectId,
  apiEndpoint: endpoint,
  credentials: {
    client_email: "example@example.iam.gserviceaccount.com",
    private_key: "not-a-real-key",
  },
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensure() {
  const bucket = storage.bucket(bucketName);
  const [exists] = await bucket.exists();
  if (exists) {
    console.log(`[ensure-bucket] bucket "${bucketName}" already exists.`);
    return;
  }
  try {
    await storage.createBucket(bucketName);
    console.log(`[ensure-bucket] created bucket "${bucketName}".`);
  } catch (err) {
    // Another replica may have created it concurrently.
    if (err?.code === 409) {
      console.log(`[ensure-bucket] bucket "${bucketName}" created concurrently.`);
      return;
    }
    throw err;
  }
}

const MAX_ATTEMPTS = 20;
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  try {
    await ensure();
    process.exit(0);
  } catch (err) {
    if (attempt === MAX_ATTEMPTS) {
      console.error(
        `[ensure-bucket] giving up after ${MAX_ATTEMPTS} attempts:`,
        err?.message ?? err,
      );
      process.exit(1);
    }
    console.log(
      `[ensure-bucket] attempt ${attempt} failed (${err?.message ?? err}); retrying…`,
    );
    await sleep(1000);
  }
}
