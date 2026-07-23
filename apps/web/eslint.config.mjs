import sharedNextConfig from '@smart-seo/eslint-config/next';

const nextConfig = [
  ...sharedNextConfig,
  {
    ignores: ['.next/**', 'next-env.d.ts'],
  },
];

export default nextConfig;
