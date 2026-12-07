import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MulterError } from 'multer';
import { z } from 'zod';
import { ErrorCode } from '../../src/common/enums/error-code.enum.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { errorHandler } from '../../src/common/middlewares/error.middleware.js';
import { resolveError } from '../../src/common/utils/resolve-error.js';
import { ServiceError } from '../../src/common/utils/service-error.js';

/** resolveError is the single error → HTTP mapping; every case is pinned here. */

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError(`Prisma error ${code}`, {
    code,
    clientVersion: '7.10.0',
  });

const zodError = () => {
  const result = z.object({ email: z.email() }).safeParse({ email: 'not-an-email' });
  assert.ok(!result.success);
  return result.error;
};

const namedError = (name: string) => Object.assign(new Error(name), { name });

describe('resolveError', () => {
  const cases: [string, unknown, number, ErrorCode][] = [
    ['ServiceError', new ServiceError(403, ErrorCode.FORBIDDEN), 403, ErrorCode.FORBIDDEN],
    ['ZodError', zodError(), 400, ErrorCode.VALIDATION_ERROR],
    ['Prisma P2025', prismaError('P2025'), 404, ErrorCode.RECORD_NOT_FOUND],
    ['Prisma P2002', prismaError('P2002'), 409, ErrorCode.DUPLICATE_KEY],
    ['Prisma P2003', prismaError('P2003'), 400, ErrorCode.INVALID_REFERENCE],
    ['Prisma P2023', prismaError('P2023'), 400, ErrorCode.INVALID_ID],
    ['Prisma unknown code', prismaError('P1001'), 500, ErrorCode.INTERNAL_SERVER_ERROR],
    ['Multer file size', new MulterError('LIMIT_FILE_SIZE'), 400, ErrorCode.FILE_TOO_LARGE],
    ['Multer file count', new MulterError('LIMIT_FILE_COUNT'), 400, ErrorCode.TOO_MANY_FILES],
    ['Multer other', new MulterError('LIMIT_PART_COUNT'), 400, ErrorCode.FILE_UPLOAD_ERROR],
    ['JWT invalid', namedError('JsonWebTokenError'), 401, ErrorCode.INVALID_TOKEN],
    ['JWT expired', namedError('TokenExpiredError'), 401, ErrorCode.INVALID_TOKEN],
    ['bad JSON body', { type: 'entity.parse.failed' }, 400, ErrorCode.MALFORMED_JSON],
    ['body too large', { type: 'entity.too.large' }, 413, ErrorCode.PAYLOAD_TOO_LARGE],
    ['unknown Error', new Error('boom'), 500, ErrorCode.INTERNAL_SERVER_ERROR],
    ['thrown string', 'boom', 500, ErrorCode.INTERNAL_SERVER_ERROR],
  ];

  for (const [name, error, statusCode, code] of cases) {
    it(`maps ${name} → ${String(statusCode)} ${code}`, () => {
      const resolved = resolveError(error);
      assert.strictEqual(resolved.statusCode, statusCode);
      assert.strictEqual(resolved.code, code);
      assert.ok(resolved.message.length > 0);
    });
  }

  it('returns field-level details for validation errors', () => {
    assert.deepStrictEqual(resolveError(zodError()).errors, [
      { path: 'email', message: 'Invalid email address' },
    ]);
  });

  it('uses the message from constants/messages.ts unless a custom one is given', () => {
    assert.strictEqual(
      resolveError(new ServiceError(404, ErrorCode.USER_NOT_FOUND)).message,
      'User not found',
    );
    assert.strictEqual(
      resolveError(new ServiceError(404, ErrorCode.USER_NOT_FOUND, 'Custom')).message,
      'Custom',
    );
  });
});

describe('errorHandler', () => {
  it('delegates to Express when headers were already sent', () => {
    let forwarded: unknown;
    const res = { headersSent: true } as never;
    const error = new Error('late');
    errorHandler(error, {} as never, res, (err?: unknown) => {
      forwarded = err;
    });
    assert.strictEqual(forwarded, error);
  });
});
