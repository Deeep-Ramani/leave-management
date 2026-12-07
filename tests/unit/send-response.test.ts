import { describe, it, mock, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCode } from '../../src/common/enums/error-code.enum.js';
import { runWithRequestContext } from '../../src/common/utils/request-context.js';
import { ServiceError } from '../../src/common/utils/service-error.js';

/**
 * Pins the response envelope. If you change the API's response shape on purpose
 * (utils/send-response.ts → send()), update these expectations in the same commit.
 */

const reportError = mock.fn();
mock.module('../../src/common/utils/error-reporter.js', {
  namedExports: { reportError, flushErrorReporter: async () => undefined },
});

let sendResponse: typeof import('../../src/common/utils/send-response.js').sendResponse;

before(async () => {
  ({ sendResponse } = await import('../../src/common/utils/send-response.js'));
});

interface MockResponse {
  statusCode?: number;
  body?: unknown;
  req: { method: string; originalUrl: string };
  status: (code: number) => MockResponse;
  json: (body: unknown) => MockResponse;
}

const createResponse = (): MockResponse => {
  const res: MockResponse = {
    req: { method: 'GET', originalUrl: '/test' },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
};

describe('sendResponse', () => {
  beforeEach(() => reportError.mock.resetCalls());

  it('ok → { success, statusCode, message, data }', () => {
    const res = createResponse();
    sendResponse.ok(res as never, { id: 1 }, 'Fetched');

    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(res.body, {
      success: true,
      statusCode: 200,
      message: 'Fetched',
      data: { id: 1 },
    });
  });

  it('created / accepted use 201 / 202, and null data stays null', () => {
    const created = createResponse();
    sendResponse.created(created as never, null);
    assert.strictEqual(created.statusCode, 201);
    assert.strictEqual((created.body as { data: unknown }).data, null);

    const accepted = createResponse();
    sendResponse.accepted(accepted as never, { jobId: '1' });
    assert.strictEqual(accepted.statusCode, 202);
  });

  it('paginated adds meta', () => {
    const res = createResponse();
    const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };
    sendResponse.paginated(res as never, [{ id: 1 }], meta, 'Listed');

    assert.deepStrictEqual(res.body, {
      success: true,
      statusCode: 200,
      message: 'Listed',
      data: [{ id: 1 }],
      meta,
    });
  });

  it('error with a 4xx ServiceError → failure envelope, NOT reported to Sentry', () => {
    const res = createResponse();
    sendResponse.error(res as never, new ServiceError(404, ErrorCode.DEPARTMENT_NOT_FOUND));

    assert.strictEqual(res.statusCode, 404);
    assert.deepStrictEqual(res.body, {
      success: false,
      statusCode: 404,
      code: 'DEPARTMENT_NOT_FOUND',
      message: 'Department not found',
    });
    assert.strictEqual(reportError.mock.callCount(), 0);
  });

  it('error with an unexpected error → 500 with requestId, reported exactly once', () => {
    const res = createResponse();
    const boom = new Error('database exploded');

    runWithRequestContext({ requestId: 'req-123' }, () => {
      sendResponse.error(res as never, boom);
    });

    assert.strictEqual(res.statusCode, 500);
    const body = res.body as Record<string, unknown>;
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.code, 'INTERNAL_SERVER_ERROR');
    assert.strictEqual(body.requestId, 'req-123');
    assert.strictEqual(reportError.mock.callCount(), 1);
    assert.strictEqual(reportError.mock.calls[0]?.arguments[0], boom);
  });

  it('fail → failure envelope with optional data, never reported', () => {
    const res = createResponse();
    sendResponse.fail(res as never, 503, ErrorCode.SERVICE_UNAVAILABLE, { postgres: 'down' });

    assert.deepStrictEqual(res.body, {
      success: false,
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service is temporarily unavailable',
      data: { postgres: 'down' },
    });
    assert.strictEqual(reportError.mock.callCount(), 0);
  });
});
