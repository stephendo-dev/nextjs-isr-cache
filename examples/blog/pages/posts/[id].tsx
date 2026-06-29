import Link from "next/link";
import type { GetStaticPaths, GetStaticProps } from "next";
import { getPost, POST_REVALIDATE_SECONDS, type Post } from "../../lib";
import { hostname } from "../../lib.server";

interface PostPageProps {
  post: Post;
  // Captured at generation time inside getStaticProps. While the page is cached
  // these stay frozen; after revalidation (time-based or on-demand) they change.
  generatedAt: string;
  generatedBy: string;
}

// Don't pre-render any post at build time (the mock CMS isn't reachable during
// `docker build`). `fallback: 'blocking'` generates each /posts/<id> on the
// first request and then serves it from the tiered cache — true on-demand ISR.
// This is the Pages Router equivalent of the App Router's
// `generateStaticParams() => []` + `dynamicParams = true`.
export const getStaticPaths: GetStaticPaths = async () => {
  return { paths: [], fallback: "blocking" };
};

// Runs only when the page is (re)generated: first request, after the
// `revalidate` window, or on-demand via res.revalidate(). The returned props
// (including generatedAt/generatedBy and the CMS payload) are frozen into the
// cached page until the next regeneration.
export const getStaticProps: GetStaticProps<PostPageProps> = async ({
  params,
}) => {
  const id = String(params?.id);
  const post = await getPost(id);
  if (!post) return { notFound: true };

  return {
    props: {
      post,
      generatedAt: new Date().toISOString(),
      generatedBy: hostname(),
    },
    revalidate: POST_REVALIDATE_SECONDS,
  };
};

export default function PostPage({
  post,
  generatedAt,
  generatedBy,
}: PostPageProps) {
  return (
    <main>
      <p>
        <Link href="/">← all posts</Link>
      </p>

      <article
        data-post-id={post.id}
        data-generated-at={generatedAt}
        data-generated-by={generatedBy}
        data-cms-served-at={post.servedAt}
      >
        <h1>{post.title}</h1>
        <p>{post.body}</p>
      </article>

      <hr />

      <h2>Cache diagnostics</h2>
      <table cellPadding={6} style={{ borderCollapse: "collapse" }}>
        <tbody>
          <Row
            label="page generated-at"
            value={generatedAt}
            hint="render time of this cached page — frozen until revalidation"
          />
          <Row
            label="page generated-by"
            value={generatedBy}
            hint="replica that rendered the cached page (not necessarily the one serving it)"
          />
          <Row
            label="CMS served-at"
            value={post.servedAt}
            hint="when the mock CMS produced the data — frozen while the page cache is warm"
          />
          <Row
            label="CMS served-by"
            value={post.servedBy}
            hint="mock CMS instance that produced the data"
          />
          <Row
            label="revalidate window"
            value={`${POST_REVALIDATE_SECONDS}s`}
            hint="time-based revalidation interval"
          />
          <Row
            label="revalidate on demand"
            value={`POST /api/revalidate?path=/posts/${post.id}`}
            hint="regenerates this page via res.revalidate()"
          />
        </tbody>
      </table>

      <p style={{ marginTop: "1.5rem", color: "#555" }}>
        Reload to confirm the values stay frozen (a cache hit). Then run{" "}
        <code>POST /api/revalidate?path=/posts/{post.id}</code> and reload again
        to see them change.
      </p>
    </main>
  );
}

function Row({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <tr style={{ borderTop: "1px solid #ddd" }}>
      <td style={{ fontWeight: 700, whiteSpace: "nowrap", verticalAlign: "top" }}>
        {label}
      </td>
      <td style={{ verticalAlign: "top" }}>
        <code>{value}</code>
        <div style={{ color: "#888", fontSize: "0.8rem" }}>{hint}</div>
      </td>
    </tr>
  );
}
