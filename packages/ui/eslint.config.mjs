import reactConfig from '@smart-seo/eslint-config/react';

export default [
  ...reactConfig,
  {
    ignores: ['dist/**'],
  },
];
