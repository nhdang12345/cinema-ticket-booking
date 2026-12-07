import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Tài khoản demo do seed của TV1 tạo (README gốc), mật khẩu chung Demo@1234
const PASSWORD = 'Demo@1234';
export const DEMO_ACCOUNTS = {
  admin: { email: 'admin@cinema.local', password: PASSWORD },
  managerA: { email: 'manager.a@cinema.local', password: PASSWORD },
  managerB: { email: 'manager.b@cinema.local', password: PASSWORD },
  staff: { email: 'staff.a@cinema.local', password: PASSWORD },
  customer: { email: 'customer@cinema.local', password: PASSWORD },
};

export const test = base.extend({
  /** Đăng nhập qua giao diện:  await loginAs('admin'); */
  loginAs: async ({ page }, use) => {
    await use(async (role) => {
      const account = DEMO_ACCOUNTS[role];
      if (!account) throw new Error(`Không có tài khoản demo cho vai trò "${role}"`);
      await page.goto('/login');
      await page.getByLabel('Email').fill(account.email);
      await page.getByLabel('Mật khẩu').fill(account.password);
      await page.getByRole('button', { name: 'Đăng nhập' }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    });
  },

  /** Kiểm tra trợ năng WCAG 2.1 A/AA:  await expectAccessible(); */
  expectAccessible: async ({ page }, use) => {
    await use(async () => {
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
    });
  },
});

export { expect };