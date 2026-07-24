import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  reactStrictMode: true,
  transpilePackages: ['@smart-seo/ui'],
  typedRoutes: true,
};

export default nextConfig;
