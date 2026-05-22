import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit reads its built-in .afm font metrics from disk at runtime —
  // keep it external so those files resolve from node_modules.
  serverExternalPackages: ["pdfkit"],
  // Ship pdfkit's font-metric files with the export function on Vercel.
  outputFileTracingIncludes: {
    "/api/export": ["./node_modules/pdfkit/js/data/**/*"],
  },
};

export default nextConfig;
