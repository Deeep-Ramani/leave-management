import { z } from 'zod';
import { emailSchema, passwordSchema } from '../../common/validations/common.validation.js';
import { userSchema } from '../../common/validations/user.schema.js';

export const registerSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'name is required').max(120),
    email: emailSchema,
    password: passwordSchema,
  }),
};

export const loginSchema = {
  body: z.object({
    email: emailSchema,
    password: z.string().min(1),
  }),
};

/** Used by /refresh and /logout. */
export const refreshTokenSchema = {
  body: z.object({
    refreshToken: z.string().min(1),
  }),
};

export type RegisterInput = z.infer<typeof registerSchema.body>;
export type LoginInput = z.infer<typeof loginSchema.body>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema.body>;

// ─── Responses ────────────────────────────────────────────────────────────────

export const authTokensSchema = z
  .object({
    accessToken: z.string(),
    refreshToken: z.string().meta({ description: 'Single-use: every refresh returns a new one' }),
  })
  .meta({ id: 'AuthTokens' });

export const authSessionSchema = z
  .object({ user: userSchema })
  .extend(authTokensSchema.shape)
  .meta({ id: 'AuthSession' });
