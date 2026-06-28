import { serializeBuffers, deserializeBuffers } from "../helpers/buffer";

describe("buffer helpers", () => {
  describe("serializeBuffers", () => {
    it("converts APP_ROUTE body Buffer to base64", () => {
      const input = { kind: "APP_ROUTE", body: Buffer.from("hello"), status: 200, headers: {} };
      const result = serializeBuffers(input) as any;

      expect(result.body).toBe(Buffer.from("hello").toString("base64"));
      expect(result.__buffers).toContain("body");
    });

    it("converts APP_PAGE rscData and segmentData", () => {
      const segMap = new Map([["seg1", Buffer.from("data1")]]);
      const input = {
        kind: "APP_PAGE",
        html: "<div>test</div>",
        rscData: Buffer.from("rsc-payload"),
        segmentData: segMap,
        status: 200,
        headers: {},
        postponed: undefined,
      };

      const result = serializeBuffers(input) as any;

      expect(result.rscData).toBe(Buffer.from("rsc-payload").toString("base64"));
      expect(result.__buffers).toContain("rscData");
      expect(result.__segmentDataWasMap).toBe(true);
      expect(result.segmentData).toEqual({ seg1: Buffer.from("data1").toString("base64") });
    });

    it("converts IMAGE buffer to base64", () => {
      const input = { kind: "IMAGE", buffer: Buffer.from("png-data"), etag: "abc", extension: "png" };
      const result = serializeBuffers(input) as any;

      expect(result.buffer).toBe(Buffer.from("png-data").toString("base64"));
      expect(result.__buffers).toContain("buffer");
    });

    it("passes FETCH through unchanged", () => {
      const input = { kind: "FETCH", data: { body: "json-string", headers: {}, status: 200, url: "" }, revalidate: 60 };
      const result = serializeBuffers(input);

      expect(result).toBe(input); // Same reference, no changes
    });

    it("passes PAGES through unchanged", () => {
      const input = { kind: "PAGES", html: "<html/>", pageData: {}, status: 200, headers: {} };
      const result = serializeBuffers(input);
      expect(result).toBe(input);
    });
  });

  describe("deserializeBuffers", () => {
    it("converts APP_ROUTE base64 back to Buffer", () => {
      const serialized = {
        kind: "APP_ROUTE",
        body: Buffer.from("hello").toString("base64"),
        status: 200,
        headers: {},
        __buffers: ["body"],
      };

      const result = deserializeBuffers(serialized) as any;

      expect(Buffer.isBuffer(result.body)).toBe(true);
      expect(result.body.toString()).toBe("hello");
      expect(result.__buffers).toBeUndefined();
    });

    it("converts APP_PAGE base64 back to Buffers and Map", () => {
      const serialized = {
        kind: "APP_PAGE",
        html: "<div>test</div>",
        rscData: Buffer.from("rsc").toString("base64"),
        segmentData: { seg1: Buffer.from("data1").toString("base64") },
        __buffers: ["rscData"],
        __segmentDataWasMap: true,
      };

      const result = deserializeBuffers(serialized) as any;

      expect(Buffer.isBuffer(result.rscData)).toBe(true);
      expect(result.rscData.toString()).toBe("rsc");
      expect(result.segmentData instanceof Map).toBe(true);
      expect(result.segmentData.get("seg1").toString()).toBe("data1");
    });

    it("converts IMAGE base64 back to Buffer", () => {
      const serialized = {
        kind: "IMAGE",
        buffer: Buffer.from("png").toString("base64"),
        etag: "x",
        __buffers: ["buffer"],
      };

      const result = deserializeBuffers(serialized) as any;
      expect(Buffer.isBuffer(result.buffer)).toBe(true);
      expect(result.buffer.toString()).toBe("png");
    });

    it("round-trips correctly for APP_PAGE", () => {
      const original = {
        kind: "APP_PAGE",
        html: "<html/>",
        rscData: Buffer.from("rsc-data-here"),
        segmentData: new Map([["a", Buffer.from("seg-a")], ["b", Buffer.from("seg-b")]]),
        status: 200,
        headers: { "x-custom": "val" },
        postponed: undefined,
      };

      const serialized = serializeBuffers(original);
      // Simulate JSON round-trip
      const json = JSON.parse(JSON.stringify(serialized));
      const deserialized = deserializeBuffers(json) as any;

      expect(Buffer.isBuffer(deserialized.rscData)).toBe(true);
      expect(deserialized.rscData.toString()).toBe("rsc-data-here");
      expect(deserialized.segmentData instanceof Map).toBe(true);
      expect(deserialized.segmentData.get("a").toString()).toBe("seg-a");
      expect(deserialized.segmentData.get("b").toString()).toBe("seg-b");
    });
  });
});
