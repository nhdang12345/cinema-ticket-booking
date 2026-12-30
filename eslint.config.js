import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  {
    rules: {
      // Biến hoặc tham số bắt đầu bằng _ được phép không dùng (ví dụ (_req, res) trong Express)
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },

  // Backend, script, file cấu hình, E2E: chạy trên Node
  {
    files: ['services/**/*.js', 'e2e/**/*.js', 'scripts/**/*.js', '*.config.js', 'apps/web/*.config.js', 'apps/web/{api,server}/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },

  // Frontend React
  {
    files: ['apps/web/src/**/*.{js,jsx}'],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true, allowExportNames: ['useAuth', 'ADMIN_NAV'] }],
      // Component chỉ dùng trong JSX (tên viết hoa) không bị báo là biến không dùng
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^[A-Z_]', caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },

// Component shadcn sinh sẵn: export kèm *Variants là thiết kế của thư viện
  {
    files: ['apps/web/src/components/ui/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // Test frontend chạy trên jsdom và Node
  {
    files: ['apps/web/src/**/*.test.{js,jsx}', 'apps/web/src/test/**'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
];
