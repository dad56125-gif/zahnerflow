module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', '.eslintrc.cjs', 'vite.config.ts', 'vitest.config.ts'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-refresh'],
  rules: {
    'react-refresh/only-export-components': [
      'warn',
      { allowConstantExport: true },
    ],
    'no-unused-vars': 'off',
    'no-alert': 'error',
    'no-console': ['error', { allow: ['warn', 'error'] }],
    '@typescript-eslint/no-unused-vars': ['warn', { 'argsIgnorePattern': '^_.*' }],
    '@typescript-eslint/no-explicit-any': 'warn'
  },
  overrides: [
    {
      files: ['src/hooks/**/*', 'src/state/**/*', 'src/modules/**/*', 'src/utils/**/*', 'src/types/**/*'],
      rules: {
        'no-restricted-imports': ['error', {
          patterns: [
            { group: ['**/components/**', '../components/**', '../../components/**'], message: '下层模块禁止反向导入 components/' },
            { group: ['**/packages/types/src/**'], message: '请通过 @zahnerflow/types 包入口导入共享类型' }
          ]
        }]
      }
    }
  ],
}
