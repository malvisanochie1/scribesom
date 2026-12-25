const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*'] },
  // TypeScript already checks these, and knows the native modules' types.
  { rules: { 'import/namespace': 'off' } },
]);
