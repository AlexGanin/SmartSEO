import nestConfig from '@smart-seo/eslint-config/nest';

export default [
  {
    ignores: ['.test-dist/**', 'dist/**'],
  },
  ...nestConfig,
];
