import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@smart-seo/ui'],
  typedRoutes: true,
};

export default nextConfig;
