/** Base URL of the mock CMS (the durable source of truth). */
export const CMS_URL = process.env.CMS_URL ?? "http://localhost:8080";

/** How long (seconds) an ISR post page stays fresh before revalidation. */
export const POST_REVALIDATE_SECONDS = 30;

export interface Post {
  id: number;
  title: string;
  body: string;
  /** When the CMS produced this payload — proves the page cache is reused. */
  servedAt: string;
  servedBy: string;
}

/**
 * Fetches a post from the mock CMS.
 *
 * In the Pages Router this runs inside `getStaticProps`, so it only executes
 * when the page is (re)generated — at build time, after the `revalidate`
 * window elapses, or on-demand via `res.revalidate()`. While the page is
 * cached, `getStaticProps` does not run, so the returned `servedAt` stays
 * frozen, proving the page-level cache is being reused.
 */
export async function getPost(id: string): Promise<Post | null> {
  const res = await fetch(`${CMS_URL}/posts/${id}`);
  if (!res.ok) return null;
  return res.json();
}
