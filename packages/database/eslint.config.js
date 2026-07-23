import baseConfig from '@smart-seo/eslint-config/base';

export default [
  {
    ignores: ['dist/**', 'src/generated/**'],
  },
  ...baseConfig,
];
