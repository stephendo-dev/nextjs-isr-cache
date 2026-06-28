import Redis from "ioredis";
import { Storage } from "@google-cloud/storage";
import { IsrCacheHandler } from "../src/cache-handler";
import {
  REDIS_URL,
  GCS_ENDPOINT,
  GCS_BUCKET,
  createRedisClient,
  createGcsStorage,
  ensureBucket,
  cleanBucket,
  flushRedis,
} from "./setup";

describe("nextjs-isr-cache Integration", () => {
  let redisClient: Redis;
  let storage: Storage;
  let handler: IsrCacheHandler;

  beforeAll(async () => {
    redisClient = createRedisClient();
    storage = createGcsStorage();
    await ensureBucket(storage);

    // Configure the handler pointing at test services
    IsrCacheHandler.configure({
      redis: {
        url: REDIS_URL,
        keyPrefix: "test:",
        timeoutMs: 5000,
      },
      gcs: {
        bucketName: GCS_BUCKET,
        projectId: "integration-test",
        apiEndpoint: GCS_ENDPOINT,
        credentials: {
          client_email: "test@test.iam.gserviceaccount.com",
          private_key: "not-a-real-key",
        },
        prefix: "isr-cache",
        timeoutMs: 10000,
      },
      tiered: {
        backfill: true,
        backfillBlocksResponse: true,
      },
    });

    handler = new IsrCacheHandler({ revalidatedTags: [] });
  });

  afterAll(async () => {
    await redisClient.quit();
    // Reset static state
    (IsrCacheHandler as any)._config = null;
    (IsrCacheHandler as any)._handler = null;
    (IsrCacheHandler as any)._initPromise = null;
  });

  beforeEach(async () => {
    await flushRedis(redisClient);
    await cleanBucket(storage);
  });

  describe("Basic FETCH cache", () => {
    it("stores and retrieves a FETCH entry", async () => {
      const fetchData = {
        kind: "FETCH",
        data: {
          body: JSON.stringify({ title: "Hello from Drupal" }),
          headers: { "content-type": "application/json" },
          status: 200,
          url: "https://drupal.example.com/api/article/1",
        },
        revalidate: 60,
      };

      await handler.set("fetch-key-1", fetchData, {
        tags: ["article:1", "drupal"],
        cacheControl: { revalidate: 60 },
      });

      const result = await handler.get("fetch-key-1");
      expect(result).not.toBeNull();
      expect((result!.value as any).kind).toBe("FETCH");
      expect(JSON.parse((result!.value as any).data.body).title).toBe("Hello from Drupal");
    });
  });

  describe("APP_PAGE with Buffers", () => {
    it("stores and retrieves APP_PAGE with rscData and segmentData", async () => {
      const appPage = {
        kind: "APP_PAGE",
        html: "<html><body>Hello</body></html>",
        rscData: Buffer.from("rsc-payload-data"),
        segmentData: new Map([
          ["header", Buffer.from("header-segment")],
          ["footer", Buffer.from("footer-segment")],
        ]),
        status: 200,
        headers: { "x-custom": "value" },
        postponed: undefined,
      };

      await handler.set("page/home", appPage, {
        tags: ["page:home"],
        cacheControl: { revalidate: 3600 },
      });

      const result = await handler.get("page/home");
      expect(result).not.toBeNull();
      const value = result!.value as any;
      expect(value.kind).toBe("APP_PAGE");
      expect(value.html).toBe("<html><body>Hello</body></html>");
      expect(Buffer.isBuffer(value.rscData)).toBe(true);
      expect(value.rscData.toString()).toBe("rsc-payload-data");
      expect(value.segmentData instanceof Map).toBe(true);
      expect(value.segmentData.get("header").toString()).toBe("header-segment");
      expect(value.segmentData.get("footer").toString()).toBe("footer-segment");
    });
  });

  describe("APP_ROUTE with body Buffer", () => {
    it("stores and retrieves APP_ROUTE", async () => {
      const route = {
        kind: "APP_ROUTE",
        body: Buffer.from(JSON.stringify({ api: "response" })),
        status: 200,
        headers: { "content-type": "application/json" },
      };

      await handler.set("api/data", route, {
        tags: ["api:data"],
        cacheControl: { revalidate: 30 },
      });

      const result = await handler.get("api/data");
      expect(result).not.toBeNull();
      const value = result!.value as any;
      expect(value.kind).toBe("APP_ROUTE");
      expect(Buffer.isBuffer(value.body)).toBe(true);
      expect(JSON.parse(value.body.toString())).toEqual({ api: "response" });
    });
  });

  describe("Pages Router (PAGES kind)", () => {
    it("stores and retrieves PAGES entry", async () => {
      const pageValue = {
        kind: "PAGES",
        html: "<html><body><h1>Pages Router Page</h1></body></html>",
        pageData: { props: { title: "Test" } },
        status: 200,
        headers: undefined,
      };

      await handler.set("pages/about", pageValue, {
        tags: ["page:about"],
        cacheControl: { revalidate: 60 },
      });

      const result = await handler.get("pages/about");
      expect(result).not.toBeNull();
      const value = result!.value as any;
      expect(value.kind).toBe("PAGES");
      expect(value.html).toContain("Pages Router Page");
      expect(value.pageData.props.title).toBe("Test");
    });
  });

  describe("Pod restart recovery (backfill)", () => {
    it("recovers from Redis miss via GCS and backfills", async () => {
      const fetchData = {
        kind: "FETCH",
        data: { body: "cached-body", headers: {}, status: 200, url: "" },
        revalidate: 60,
      };

      await handler.set("recover-key", fetchData, {
        tags: ["recover"],
        cacheControl: { revalidate: 60 },
      });

      // Simulate pod restart: flush Redis
      await flushRedis(redisClient);

      // Should still get the value from GCS
      const result = await handler.get("recover-key");
      expect(result).not.toBeNull();
      expect((result!.value as any).data.body).toBe("cached-body");

      // Verify Redis was backfilled (second get should be fast from Redis)
      const raw = await redisClient.get("test:recover-key");
      expect(raw).not.toBeNull();
    });
  });

  describe("Tag revalidation", () => {
    it("revalidates entries by tag", async () => {
      await handler.set("article-1", {
        kind: "FETCH",
        data: { body: "article 1", headers: {}, status: 200, url: "" },
        revalidate: 60,
      }, { tags: ["article:1", "content"], cacheControl: { revalidate: 60 } });

      await handler.set("article-2", {
        kind: "FETCH",
        data: { body: "article 2", headers: {}, status: 200, url: "" },
        revalidate: 60,
      }, { tags: ["article:2", "content"], cacheControl: { revalidate: 60 } });

      // Revalidate only article:1
      await handler.revalidateTag("article:1");
      await new Promise((r) => setTimeout(r, 100));

      const r1 = await handler.get("article-1");
      const r2 = await handler.get("article-2");

      expect(r1).toBeNull(); // Revalidated
      expect(r2).not.toBeNull(); // Still valid
    });

    it("revalidates with array of tags", async () => {
      await handler.set("page-x", {
        kind: "FETCH",
        data: { body: "x", headers: {}, status: 200, url: "" },
        revalidate: 60,
      }, { tags: ["page:x"], cacheControl: { revalidate: 60 } });

      await handler.revalidateTag(["page:x"]);
      await new Promise((r) => setTimeout(r, 100));

      const result = await handler.get("page-x");
      expect(result).toBeNull();
    });
  });

  describe("Full ISR lifecycle", () => {
    it("simulates ISR build, pod restart, revalidate, update", async () => {
      // 1. Build: cache multiple pages
      for (let i = 1; i <= 3; i++) {
        await handler.set(`blog/${i}`, {
          kind: "FETCH",
          data: {
            body: JSON.stringify({ id: i, title: `Blog ${i}` }),
            headers: { "content-type": "application/json" },
            status: 200,
            url: `https://drupal.example.com/api/blog/${i}`,
          },
          revalidate: 60,
        }, { tags: [`blog:${i}`, "drupal"], cacheControl: { revalidate: 60 } });
      }

      // 2. Pod restart: flush Redis
      await flushRedis(redisClient);

      // 3. Verify all pages recoverable from GCS
      for (let i = 1; i <= 3; i++) {
        const r = await handler.get(`blog/${i}`);
        expect(r).not.toBeNull();
        expect(JSON.parse((r!.value as any).data.body).title).toBe(`Blog ${i}`);
      }

      // 4. Content update: revalidate blog:2
      await handler.revalidateTag("blog:2");
      await new Promise((r) => setTimeout(r, 100));

      // 5. blog:2 is gone, others still available
      expect(await handler.get("blog/1")).not.toBeNull();
      expect(await handler.get("blog/2")).toBeNull();
      expect(await handler.get("blog/3")).not.toBeNull();

      // 6. Re-cache updated blog:2
      await handler.set("blog/2", {
        kind: "FETCH",
        data: {
          body: JSON.stringify({ id: 2, title: "Blog 2 (Updated)" }),
          headers: { "content-type": "application/json" },
          status: 200,
          url: "https://drupal.example.com/api/blog/2",
        },
        revalidate: 60,
      }, { tags: ["blog:2", "drupal"], cacheControl: { revalidate: 60 } });

      const updated = await handler.get("blog/2");
      expect(updated).not.toBeNull();
      expect(JSON.parse((updated!.value as any).data.body).title).toBe("Blog 2 (Updated)");
    });
  });
});
