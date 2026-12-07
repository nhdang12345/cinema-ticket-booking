import { defineConfig, devices } from '@playwright/test';

// Chạy E2E trên hệ thống Docker Compose (xem e2e/README.md)
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1, // các luồng nghiệp vụ dùng chung CSDL nên chạy tuần tự
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'list',
  globalSetup: './e2e/global-setup.js',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});