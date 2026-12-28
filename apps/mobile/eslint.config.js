const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  {
    ignores: ['dist/*', 'dist-ota/*', 'android/*', 'ios/*', '.expo/*', 'scripts/*', 'plugins/*', 'coverage/*'],
  },
  {
    rules: {
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
]);
