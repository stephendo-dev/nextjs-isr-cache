import Link from "next/link";
import { POST_REVALIDATE_SECONDS } from "../lib";

const POST_IDS = [1, 2, 3, 4, 5];

export default function HomePage() {
  return (
    <main>
      <h1>nextjs-isr-cache — full-flow demo</h1>
      <p>
        Each post page below is a Pages Router ISR route (
        <code>getStaticProps</code> with <code>revalidate = {POST_REVALIDATE_SECONDS}s</code>)
        whose rendered output is stored through the tiered cache handler:
        <strong> Redis (hot) + GCS (cold)</strong>. Data comes from a mock CMS
        fetched inside <code>getStaticProps</code>.
      </p>

      <h2>Posts</h2>
      <ul>
        {POST_IDS.map((id) => (
          <li key={id}>
            <Link href={`/posts/${id}`}>/posts/{id}</Link>
          </li>
        ))}
      </ul>

      <h2>What to look for</h2>
      <ul>
        <li>
          <code>generated-at</code> / <code>generated-by</code> on a post page
          stay constant across reloads while cached, then change after
          revalidation — proving cache hits.
        </li>
        <li>
          Hitting the same post on a different replica returns the{" "}
          <em>same</em> generated values — proving a shared cache.
        </li>
      </ul>

      <h2>Controls</h2>
      <ul>
        <li>
          <code>POST /api/revalidate?path=/posts/1</code> — regenerate a single
          post on demand (<code>res.revalidate</code>)
        </li>
        <li>
          <code>GET /api/whoami</code> — which replica served this request
        </li>
      </ul>

      <p>
        Note: the Pages Router supports <em>path-based</em> on-demand
        revalidation (<code>res.revalidate(path)</code>); tag-based
        <code> revalidateTag</code> is an App Router feature.
      </p>

      <p>See the README for the full end-to-end test walkthrough.</p>
    </main>
  );
}
