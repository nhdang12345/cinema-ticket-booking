import { describe, expect, it, vi } from 'vitest';
import { createAuthService } from '../../src/modules/auth/auth.service.js';

describe('Email xác thực A2', () => {
  it('trả phản hồi gửi lại khi tra cứu tài khoản vẫn đang chờ', async () => {
    const lookup = Promise.withResolvers();
    const repo = { findUserByEmail: vi.fn().mockReturnValue(lookup.promise) };
    const sendVerificationEmail = vi.fn();
    const service = createAuthService({ repo, mailer: { sendVerificationEmail } });

    let response;
    const request = service.resendVerification('user@example.test').then((result) => {
      response = result;
    });

    try {
      await vi.waitFor(() => expect(response).toEqual({ message: expect.any(String) }));
      expect(repo.findUserByEmail).toHaveBeenCalledWith('user@example.test');
      expect(sendVerificationEmail).not.toHaveBeenCalled();
    } finally {
      lookup.resolve(undefined);
      await lookup.promise;
      await request;
    }
  });
});
