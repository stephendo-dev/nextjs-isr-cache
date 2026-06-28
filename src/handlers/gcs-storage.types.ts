import type { Bucket } from "@google-cloud/storage";

export interface GcsStorageHandlerOptions {
  /** GCS bucket name. */
  bucketName: string;
  /** GCP project ID. Optional if running on GKE with Workload Identity. */
  projectId?: string;
  /** Service account credentials object. Optional if using ADC. */
  credentials?: { client_email: string; private_key: string; [key: string]: unknown };
  /** Custom API endpoint (e.g., for local emulators like fake-gcs-server). */
  apiEndpoint?: string;
  /** Object key prefix. Default: 'cache' */
  prefix?: string;
  /** Timeout in ms for GCS operations. Default: 10000 */
  timeoutMs?: number;
}

/** Revalidation marker stored in GCS */
export interface GcsRevalidationMarker {
  revalidatedAt: number;
}
