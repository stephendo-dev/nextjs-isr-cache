import type { NextApiRequest, NextApiResponse } from "next";
import { hostname } from "../../lib.server";

// On-demand ISR in the Pages Router is path-based: res.revalidate(urlPath)
// regenerates the page and writes the fresh entry through the tiered cache
// handler (shared Redis + GCS), so every replica picks it up on its next read.
//
// There is no revalidateTag in the Pages Router — the fetch in getStaticProps
// isn't tag-instrumented — so this endpoint takes ?path= only.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const path = typeof req.query.path === "string" ? req.query.path : undefined;

  if (!path) {
    res.status(400).json({ error: "Provide ?path=<path> (e.g. /posts/1)" });
    return;
  }

  try {
    await res.revalidate(path);
    res.status(200).json({
      revalidated: true,
      path,
      by: hostname(),
      now: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      revalidated: false,
      path,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
