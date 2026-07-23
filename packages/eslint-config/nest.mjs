import globals from 'globals';

import baseConfig from './base.mjs';

export default [
  ...baseConfig,
  {
    files: ['**/*.cjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.commonjs,
      },
    },
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      // Legacy decorator metadata needs runtime class imports for constructor injection.
      // The syntax-only rule cannot see that use without a type-aware project.
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
];
