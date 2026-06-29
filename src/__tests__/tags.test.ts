import { extractCacheTags, NEXT_CACHE_TAGS_HEADER } from "../helpers/tags";

describe("extractCacheTags", () => {
  it("parses the comma-separated x-next-cache-tags header", () => {
    const value = {
      kind: "APP_PAGE",
      headers: {
        [NEXT_CACHE_TAGS_HEADER]:
          "_N_T_/layout,_N_T_/posts/[id]/page,_N_T_/posts/1,posts,post:1",
      },
    };
    expect(extractCacheTags(value)).toEqual([
      "_N_T_/layout",
      "_N_T_/posts/[id]/page",
      "_N_T_/posts/1",
      "posts",
      "post:1",
    ]);
  });

  it("trims whitespace and drops empty entries", () => {
    const value = { headers: { [NEXT_CACHE_TAGS_HEADER]: " a , b ,, c " } };
    expect(extractCacheTags(value)).toEqual(["a", "b", "c"]);
  });

  it("returns [] when the header is absent or the value is not an object", () => {
    expect(extractCacheTags({ kind: "APP_PAGE", headers: {} })).toEqual([]);
    expect(extractCacheTags({ kind: "FETCH" })).toEqual([]);
    expect(extractCacheTags({ headers: { [NEXT_CACHE_TAGS_HEADER]: "" } })).toEqual([]);
    expect(extractCacheTags(null)).toEqual([]);
    expect(extractCacheTags("nope")).toEqual([]);
  });
});
