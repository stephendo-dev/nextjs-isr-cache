import { createTieredHandler } from "../handlers/tiered";
import type { Handler, StoredCacheEntry } from "../handlers/types";

function mockEntry(overrides?: Partial<StoredCacheEntry>): StoredCacheEntry {
  return {
    value: { kind: "FETCH", data: { body: "test", headers: {}, status: 200, url: "" }, revalidate: 60 },
    lastModified: Date.now(),
    tags: ["tag1"],
    kind: "FETCH",
    expireAt: Math.floor(Date.now() / 1000) + 90,
    ...overrides,
  };
}

function mockHandler(name: string): Handler & { get: jest.Mock; set: jest.Mock; revalidateTag: jest.Mock; delete: jest.Mock; prepare: jest.Mock } {
  return {
    name,
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    revalidateTag: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    prepare: jest.fn().mockResolvedValue(undefined),
  };
}

describe("createTieredHandler", () => {
  const ctx = { implicitTags: [] };

  it("returns from hot on hit", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    const entry = mockEntry();
    hot.get.mockResolvedValue(entry);

    const tiered = createTieredHandler({ hot, cold });
    const result = await tiered.get("k", ctx);

    expect(result).toBe(entry);
    expect(cold.get).not.toHaveBeenCalled();
  });

  it("falls through to cold on hot miss", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    const entry = mockEntry();
    cold.get.mockResolvedValue(entry);

    const tiered = createTieredHandler({ hot, cold });
    const result = await tiered.get("k", ctx);

    expect(result).toBe(entry);
  });

  it("backfills hot on cold hit", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    const entry = mockEntry();
    cold.get.mockResolvedValue(entry);

    const tiered = createTieredHandler({ hot, cold, backfill: true, backfillBlocksResponse: true });
    await tiered.get("k", ctx);

    expect(hot.set).toHaveBeenCalledWith("k", entry);
  });

  it("does not backfill when disabled", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    cold.get.mockResolvedValue(mockEntry());

    const tiered = createTieredHandler({ hot, cold, backfill: false });
    await tiered.get("k", ctx);
    await new Promise((r) => setTimeout(r, 10));

    expect(hot.set).not.toHaveBeenCalled();
  });

  it("writes to both layers on set", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    const entry = mockEntry();

    const tiered = createTieredHandler({ hot, cold });
    await tiered.set("k", entry);

    expect(hot.set).toHaveBeenCalledWith("k", entry, undefined);
    expect(cold.set).toHaveBeenCalledWith("k", entry, undefined);
  });

  it("revalidates both layers", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");

    const tiered = createTieredHandler({ hot, cold });
    await tiered.revalidateTag("my-tag");

    expect(hot.revalidateTag).toHaveBeenCalledWith("my-tag");
    expect(cold.revalidateTag).toHaveBeenCalledWith("my-tag");
  });

  it("does not throw when hot fails", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    hot.get.mockRejectedValue(new Error("down"));
    cold.get.mockResolvedValue(mockEntry());

    const tiered = createTieredHandler({ hot, cold });
    const result = await tiered.get("k", ctx);

    expect(result).not.toBeNull();
  });

  it("does not throw when cold fails on set", async () => {
    const hot = mockHandler("hot");
    const cold = mockHandler("cold");
    cold.set.mockRejectedValue(new Error("down"));

    const tiered = createTieredHandler({ hot, cold });
    await expect(tiered.set("k", mockEntry())).resolves.toBeUndefined();
  });
});
