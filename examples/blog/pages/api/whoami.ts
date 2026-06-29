import type { NextApiRequest, NextApiResponse } from "next";
import { hostname } from "../../lib.server";

// API routes are always dynamic, so this reports the replica actually serving
// the request (used by the compose healthcheck and to observe load balancing).
export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  res.status(200).json({
    hostname: hostname(),
    now: new Date().toISOString(),
  });
}
