import Redis from "ioredis";
import { Storage } from "@google-cloud/storage";

export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6399";
export const GCS_ENDPOINT = process.env.GCS_ENDPOINT ?? "http://localhost:4443";
export const GCS_BUCKET = "integration-test-cache";

export function createRedisClient(): Redis {
  return new Redis(REDIS_URL);
}

export function createGcsStorage(): Storage {
  return new Storage({
    apiEndpoint: GCS_ENDPOINT,
    projectId: "integration-test",
    credentials: {
      client_email: "test@test.iam.gserviceaccount.com",
      private_key: "not-a-real-key",
    },
  });
}

export async function ensureBucket(storage: Storage): Promise<void> {
  const bucket = storage.bucket(GCS_BUCKET);
  const [exists] = await bucket.exists();
  if (!exists) await storage.createBucket(GCS_BUCKET);
}

export async function cleanBucket(storage: Storage): Promise<void> {
  const bucket = storage.bucket(GCS_BUCKET);
  const [exists] = await bucket.exists();
  if (exists) {
    const [files] = await bucket.getFiles();
    if (files.length > 0) await Promise.all(files.map((f) => f.delete()));
  }
}

export async function flushRedis(client: Redis): Promise<void> {
  await client.flushdb();
}
