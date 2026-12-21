import { defineConfig } from 'oxfmt';

export default defineConfig({
  printWidth: 120,
  singleQuote: true,
  trailingComma: 'all',
  arrowParens: 'always',
  sortImports: {},
  ignorePatterns: ['raw-data/**', 'samples/**'],
});
