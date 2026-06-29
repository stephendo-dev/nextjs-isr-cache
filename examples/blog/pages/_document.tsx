import { Html, Head, Main, NextScript } from "next/document";

// The Pages Router controls <html>/<body> here (the App Router equivalent of
// the old app/layout.tsx). Styling the body mirrors the previous layout.
export default function Document() {
  return (
    <Html lang="en">
      <Head />
      <body
        style={{
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          maxWidth: 820,
          margin: "0 auto",
          padding: "2rem 1.25rem",
          lineHeight: 1.5,
          color: "#1a1a1a",
        }}
      >
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
