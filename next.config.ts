import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    globalNotFound: true,
    agentUpgrade: "security",
  },
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  poweredByHeader: false,

  webpack: (config) => {
    config.module.rules.push({
      test: /\.svg$/,
      use: [{ loader: '@svgr/webpack', options: { icon: true } }],
    })

    return config
  },

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'znlaksqttxokoeavwqjf.supabase.co',
        port: '',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: "https",
        hostname: "ghostsweep.t3.storage.dev",
        port: '',
      },
      {
        protocol: "https",
        hostname: "img.logo.dev",
        port: '',
        pathname: "/**"
      },
    ],
  },

  // The marketing pages used to live under /home. Keep old links (emails, search results, bookmarks) working.
  async redirects() {
    return [
      // Two older guides that answered the same question as this one. The /home lines come first so old
      // links get there in one step.
      { source: '/home/blogs/how-to-find-all-your-online-accounts', destination: '/blogs/find-accounts-linked-to-email-address', permanent: true },
      { source: '/home/blogs/how-to-find-every-online-account-you-have-ever-created', destination: '/blogs/find-accounts-linked-to-email-address', permanent: true },
      { source: '/blogs/how-to-find-all-your-online-accounts', destination: '/blogs/find-accounts-linked-to-email-address', permanent: true },
      { source: '/blogs/how-to-find-every-online-account-you-have-ever-created', destination: '/blogs/find-accounts-linked-to-email-address', permanent: true },
      { source: '/home/breach_check', destination: '/breach-check', permanent: true },
      { source: '/breach_check', destination: '/breach-check', permanent: true },
      { source: '/home', destination: '/', permanent: true },
      { source: '/home/:path*', destination: '/:path*', permanent: true },
      { source: '/blog', destination: '/blogs', permanent: true },
      { source: '/blog/:slug', destination: '/blogs/:slug', permanent: true },
      // The inbox scan data study was unpublished (it used customer scan data)
      { source: '/blogs/inbox-scan-data-study-2026', destination: '/blogs/forgotten-accounts-statistics-2026', permanent: true },
    ];
  },

  async headers() {
    const securityHeaders = [
      {
        key: 'X-Content-Type-Options',
        value: 'nosniff',
      },
      {
        key: 'X-Frame-Options',
        value: 'DENY',
      },
      {
        key: 'X-XSS-Protection',
        value: '1; mode=block',
      },
      {
        key: 'Referrer-Policy',
        value: 'strict-origin-when-cross-origin',
      },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
      },
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains; preload',
      },
      {
        // Other sites can't embed our pages, API responses or images (Spectre-style cross-origin reads)
        key: 'Cross-Origin-Resource-Policy',
        value: 'same-site',
      },
      {
        // Isolates our window from cross-origin pages that open it; still allows the popups we open
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin-allow-popups',
      },
      {
        // Reddit Pixel: script from www.redditstatic.com, events to alb.reddit.com. pixel-config.reddit.com
        // is left out on purpose: its remote config turns on reading email/phone fields off our pages
        // (see lib/reddit-pixel.ts). Don't add it.
        key: 'Content-Security-Policy',
        value: process.env.NODE_ENV === "development"
          ? // DEVELOPMENT CSP (permissive)
          [
            "default-src 'self'",
            "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://accounts.google.com https://apis.google.com https://va.vercel-scripts.com https://connect.facebook.net https://www.redditstatic.com https://qurius.app https://js.hcaptcha.com https://hcaptcha.com *.hcaptcha.com", // ✅ Added Facebook & hCaptcha
            "style-src 'self' 'unsafe-inline' https://hcaptcha.com *.hcaptcha.com",
            "img-src 'self' data: blob: https:",
            "font-src 'self' data:",
            "connect-src 'self' ws: wss: https://api.anthropic.com https://accounts.google.com https://oauth2.googleapis.com https://gmail.googleapis.com https://va.vercel-scripts.com https://*.supabase.co https://www.facebook.com https://connect.facebook.net https://alb.reddit.com https://qurius.app https://*.qurius.app https://hcaptcha.com *.hcaptcha.com", // ✅ Added Facebook & hCaptcha
            "worker-src 'self' blob:",
            "frame-src 'self' https://accounts.google.com https://www.youtube.com https://qurius.app https://*.qurius.app https://hcaptcha.com *.hcaptcha.com",
          ].join("; ")
          : // PRODUCTION CSP (strict)
          [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com https://va.vercel-scripts.com https://connect.facebook.net https://www.redditstatic.com https://qurius.app https://js.hcaptcha.com https://hcaptcha.com *.hcaptcha.com", // ✅ Added Facebook & hCaptcha
            "style-src 'self' 'unsafe-inline' https://hcaptcha.com *.hcaptcha.com",
            "img-src 'self' data: https: https://www.facebook.com",
            "font-src 'self' data:",
            "connect-src 'self' https://api.anthropic.com https://accounts.google.com https://oauth2.googleapis.com https://gmail.googleapis.com https://va.vercel-scripts.com https://*.supabase.co https://www.facebook.com https://connect.facebook.net https://alb.reddit.com https://qurius.app https://*.qurius.app https://hcaptcha.com *.hcaptcha.com", // ✅ Added Facebook & hCaptcha
            "worker-src 'self' blob:",
            "frame-src 'self' https://accounts.google.com https://www.youtube.com https://qurius.app https://*.qurius.app https://hcaptcha.com *.hcaptcha.com",
            // These don't fall back to default-src, so they must be set explicitly
            "frame-ancestors 'none'",
            "form-action 'self'",
            "base-uri 'self'",
            "object-src 'none'",
          ].join("; "),
      },
      {
        key: 'Server',
        value: '',
      },
    ];

    return [
      // Public marketing pages (app/(home)) - can be cached. Not the breach check page (user input).
      ...['/', '/:page(blogs|how-it-works|privacy|security|terms|unsubscribe)/:rest*'].map((source) => ({
        source,
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      })),
      // Authentication pages - NEVER cache
      {
        source: '/login',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate, private',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      {
        source: '/forgot_password',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate, private',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      {
        source: '/reset_password',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate, private',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      // Dashboard - NEVER cache (user-specific)
      {
        source: '/dashboard/:path*',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate, private',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      // API routes - NEVER cache (except public company logos, see /api/logo below)
      {
        source: '/api/:path((?!logo/).*)',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate, private',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      // Breach check page - NEVER cache (user input)
      {
        source: '/breach-check',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate, private',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
          {
            key: 'Expires',
            value: '0',
          },
        ],
      },
      // Static assets - can cache aggressively
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
      {
        source: '/_next/image/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
      // Public company logos - the route sets its own CDN Cache-Control
      {
        source: '/api/logo/:domain',
        headers: securityHeaders,
      },
      // Default - private cache for everything else
      {
        source: '/:path((?!api/logo/).*)',
        headers: [
          ...securityHeaders,
          {
            key: 'Cache-Control',
            value: 'private, max-age=0, must-revalidate',
          },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: "joel-adjetey-komieter",
  project: "ghostsweep",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  disableLogger: true,
  automaticVercelMonitors: true,
});