import { IsrCacheHandler } from "../cache-handler";
import type { CacheHandlerContext } from "next/dist/server/lib/incremental-cache";
import type { GetIncrementalResponseCacheContext, IncrementalCacheKind } from "next/dist/server/response-cache";

// Helper to create a minimal CacheHandlerContext for tests
function createTestContext(overrides?: Partial<CacheHandlerContext>): CacheHandlerContext {
  return {
    revalidatedTags: [],
    _requestHeaders: {},
    ...overrides,
  };
}

// Mock the handlers
jest.mock("../handlers/redis", () => ({
  createRedisHandler: jest.fn(() => ({
    name: "redis",
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    revalidateTag: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    prepare: jest.fn().mockResolvedValue(undefined),
    shutdown: jest.fn().mockResolvedValue(undefined),
  })),
}));

jest.mock("../handlers/gcs-storage", () => ({
  createGcsHandler: jest.fn(() => ({
    name: "gcs",
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    revalidateTag: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    prepare: jest.fn().mockResolvedValue(undefined),
  })),
}));

describe("IsrCacheHandler", () => {
  beforeEach(() => {
    // Reset static state between tests
    (IsrCacheHandler as any)._config = null;
    (IsrCacheHandler as any)._handler = null;
    (IsrCacheHandler as any)._initPromise = null;
  });

  describe("configure", () => {
    it("returns the class itself", () => {
      const result = IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      expect(result).toBe(IsrCacheHandler);
    });
  });

  describe("constructor", () => {
    it("throws if configure was not called", () => {
      expect(() => new IsrCacheHandler(createTestContext())).toThrow(
        /configure\(\) must be called/,
      );
    });

    it("does not throw when properly configured", () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      expect(() => new IsrCacheHandler(createTestContext())).not.toThrow();
    });
  });

  describe("get", () => {
    it("returns null for cache miss", async () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      const handler = new IsrCacheHandler(createTestContext());
      const result = await handler.get("nonexistent", {
        kind: "APP_PAGE" as unknown as Exclude<IncrementalCacheKind, IncrementalCacheKind.FETCH>,
        isFallback: false,
      } as GetIncrementalResponseCacheContext);
      expect(result).toBeNull();
    });
  });

  describe("set", () => {
    it("does not throw when data is null", async () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      const handler = new IsrCacheHandler(createTestContext());
      await expect(handler.set("key", null, { fetchCache: true })).resolves.toBeUndefined();
    });
  });

  describe("revalidateTag", () => {
    it("handles string tags", async () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      const handler = new IsrCacheHandler(createTestContext());
      await expect(handler.revalidateTag("my-tag")).resolves.toBeUndefined();
    });

    it("handles array tags", async () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      const handler = new IsrCacheHandler(createTestContext());
      await expect(handler.revalidateTag(["tag1", "tag2"])).resolves.toBeUndefined();
    });
  });

  describe("resetRequestCache", () => {
    it("is a no-op", () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      const handler = new IsrCacheHandler(createTestContext());
      expect(() => handler.resetRequestCache()).not.toThrow();
    });
  });
});
