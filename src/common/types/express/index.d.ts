import type { RoleName } from '../../../generated/prisma/client.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by request-context.middleware — also sent back as the `x-request-id` header. */
      id: string;
      /** Set by auth.middleware after a valid access token. */
      user?: {
        userId: string;
        email: string;
        role: RoleName;
        permissions: string[];
      };
    }
  }
}

export {};
