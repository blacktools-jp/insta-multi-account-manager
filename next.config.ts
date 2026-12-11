import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: '/insta-manager',
  experimental: {
    serverActions: {
      bodySizeLimit: '100mb',
    },
    proxyClientMaxBodySize: 100 * 1024 * 1024, // 100MB: Route Handler body上限 (nginx client_max_body_size と統一)
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.fbcdn.net' },
      { protocol: 'https', hostname: '**.cdninstagram.com' },
      { protocol: 'https', hostname: '**.instagram.com' },
      { protocol: 'https', hostname: '**.fbsbx.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            // CSP: unsafe-inline/unsafe-eval はNext.jsがインラインスクリプトを生成するため現状必須。
            // 将来的にnonceベースのCSPに移行すべき（Next.js experimental.sri 等）
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' https://*.fbcdn.net https://*.cdninstagram.com https://*.instagram.com https://*.fbsbx.com data: blob:",
              "font-src 'self'",
              "connect-src 'self' https://graph.facebook.com",
            ].join('; '),
          },
        ],
      },
      {
        source: '/uploads/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Content-Security-Policy', value: "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'" },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
