import argon2 from 'argon2';

/**
 * Password hashing with Argon2id (OWASP's current recommendation).
 * The only file that imports argon2 — change the algorithm or its cost here.
 */
export const hashPassword = (plain: string): Promise<string> =>
  argon2.hash(plain, { type: argon2.argon2id });

export const verifyPassword = async (hash: string, plain: string): Promise<boolean> => {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
};

let dummyHash: Promise<string> | undefined;

/**
 * Burns the same time as a real verify. Called when a login email doesn't exist,
 * so response time doesn't reveal which emails are registered.
 */
export const verifyAgainstDummyHash = async (plain: string): Promise<false> => {
  dummyHash ??= hashPassword('timing-safe-dummy-password');
  await verifyPassword(await dummyHash, plain);
  return false;
};
