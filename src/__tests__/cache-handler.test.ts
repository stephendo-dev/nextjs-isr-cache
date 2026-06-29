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

    it("stores tags from the x-next-cache-tags header for APP_PAGE entries", async () => {
      IsrCacheHandler.configure({
        redis: { url: "redis://localhost" },
        gcs: { bucketName: "test" },
      });
      const handler = new IsrCacheHandler(createTestContext());

      await handler.set(
        "/posts/1",
        {
          kind: "APP_PAGE",
          html: "<html></html>",
          rscData: Buffer.from(""),
          segmentData: undefined,
          status: 200,
          headers: { "x-next-cache-tags": "_N_T_/posts/1,posts,post:1" },
          postponed: undefined,
        } as any,
        { cacheControl: { revalidate: 60 } } as any,
      );

      const { createRedisHandler } = require("../handlers/redis");
      const redisHandler = createRedisHandler.mock.results.at(-1).value;
      expect(redisHandler.set).toHaveBeenCalledTimes(1);
      const [, entry] = redisHandler.set.mock.calls[0];
      expect(entry.tags).toEqual(
        expect.arrayContaining(["_N_T_/posts/1", "posts", "post:1"]),
      );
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
