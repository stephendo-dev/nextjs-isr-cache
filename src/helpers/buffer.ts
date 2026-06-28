/**
 * Converts Buffer fields in IncrementalCacheValue to base64 strings for JSON storage.
 * Returns a new object (does not mutate original).
 */
export function serializeBuffers(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;

  const obj = value as Record<string, unknown>;
  const kind = obj.kind as string | undefined;

  if (kind === "APP_ROUTE") {
    // body: Buffer → base64 string
    const result = { ...obj };
    if (obj.body && Buffer.isBuffer(obj.body)) {
      result.body = (obj.body).toString("base64");
      result.__buffers = [...((result.__buffers as string[]) || []), "body"];
    }
    return result;
  }

  if (kind === "APP_PAGE") {
    const result = { ...obj };
    // rscData: Buffer → base64 string
    if (obj.rscData && Buffer.isBuffer(obj.rscData)) {
      result.rscData = obj.rscData.toString("base64");
      result.__buffers = [...((result.__buffers as string[]) || []), "rscData"];
    }
    // segmentData: Map<string, Buffer> → Record<string, base64 string>
    if (obj.segmentData && obj.segmentData instanceof Map) {
      const serialized: Record<string, string> = {};
      for (const [key, buf] of obj.segmentData as Map<string, Buffer>) {
        serialized[key] = Buffer.isBuffer(buf) ? buf.toString("base64") : String(buf);
      }
      result.segmentData = serialized;
      result.__segmentDataWasMap = true;
    }
    return result;
  }

  if (kind === "IMAGE") {
    // buffer: Buffer → base64 string
    const result = { ...obj };
    if (obj.buffer && Buffer.isBuffer(obj.buffer)) {
      result.buffer = (obj.buffer).toString("base64");
      result.__buffers = [...((result.__buffers as string[]) || []), "buffer"];
    }
    return result;
  }

  // FETCH, PAGES, REDIRECT — no Buffers, return as-is
  return value;
}

/**
 * Converts base64 strings back to Buffers after JSON deserialization.
 * Modifies in-place and returns the same object.
 */
export function deserializeBuffers(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;

  const obj = value as Record<string, unknown>;
  const kind = obj.kind as string | undefined;

  if (kind === "APP_ROUTE") {
    const bufferFields = obj.__buffers as string[] | undefined;
    if (bufferFields?.includes("body") && typeof obj.body === "string") {
      obj.body = Buffer.from(obj.body, "base64");
    }
    delete obj.__buffers;
    return obj;
  }

  if (kind === "APP_PAGE") {
    const bufferFields = obj.__buffers as string[] | undefined;
    if (bufferFields?.includes("rscData") && typeof obj.rscData === "string") {
      obj.rscData = Buffer.from(obj.rscData, "base64");
    }
    if (obj.__segmentDataWasMap && obj.segmentData && typeof obj.segmentData === "object") {
      const map = new Map<string, Buffer>();
      for (const [key, val] of Object.entries(obj.segmentData as Record<string, string>)) {
        map.set(key, Buffer.from(val, "base64"));
      }
      obj.segmentData = map;
    }
    delete obj.__buffers;
    delete obj.__segmentDataWasMap;
    return obj;
  }

  if (kind === "IMAGE") {
    const bufferFields = obj.__buffers as string[] | undefined;
    if (bufferFields?.includes("buffer") && typeof obj.buffer === "string") {
      obj.buffer = Buffer.from(obj.buffer, "base64");
    }
    delete obj.__buffers;
    return obj;
  }

  return value;
}
