import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  requestId: string;
  userId?: string;
}

/**
 * Per-request storage that follows async calls automatically (like React context,
 * but for one HTTP request). The logger reads it, so every log line written while
 * handling a request carries its `requestId` — nobody has to pass it around.
 */
const storage = new AsyncLocalStorage<RequestContext>();

export const runWithRequestContext = <T>(context: RequestContext, fn: () => T): T =>
  storage.run(context, fn);

export const getRequestContext = (): RequestContext | undefined => storage.getStore();

/** Called by the auth middleware once the user is known. */
export const setRequestUserId = (userId: string): void => {
  const context = storage.getStore();
  if (context) context.userId = userId;
};
