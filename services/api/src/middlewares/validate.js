import { AppError } from '../utils/errors.js';

/**
 * Middleware kiểm chứng đầu vào bằng Zod cho body, query, params.
 * Dữ liệu đã chuẩn hóa được gán vào req.valid.{body, query, params}.
 * @param {{ body?: import('zod').ZodType, query?: import('zod').ZodType, params?: import('zod').ZodType }} schemas
 */
export function validate(schemas = {}) {
  return (req, res, next) => {
    const valid = {};
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const parsed = schema.safeParse(req[part]);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        valid[part] = parsed.data;
      }
    }

    if (details.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', details));
    }

    req.valid = valid;
    return next();
  };
}
