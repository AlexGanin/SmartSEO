import type { NextConfig } from 'next';

const configuredDistDirectory = process.env['NEXT_DIST_DIR']?.trim();

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  ...(configuredDistDirectory ? { distDir: configuredDistDirectory } : {}),
  reactStrictMode: true,
  transpilePackages: ['@smart-seo/ui'],
  typedRoutes: true,
};

export default nextConfig;
