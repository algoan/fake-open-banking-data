import algoan from '@algoan/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [algoan],
  options: { typeAware: true },
  ignorePatterns: ['dist/**', 'raw-data/**', 'samples/**'],
  rules: {
    // The scripts are CLIs that report their progress on the console.
    'no-console': 'off',
  },
  overrides: [
    {
      // pdfmake layouts are coordinates and sizes in points.
      files: ['templates/**'],
      rules: { 'no-magic-numbers': 'off' },
    },
    {
      files: ['tests/**'],
      rules: {
        'no-magic-numbers': 'off',
        // node:test runs describe() and it() without awaiting them.
        'typescript/no-floating-promises': 'off',
      },
    },
  ],
});
