import { Prisma } from '../../generated/prisma/client.js';

/** `update`/`delete` on a missing row — Prisma throws instead of returning null. */
export const isPrismaNotFoundError = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';

/** Decimal fields come back as `Prisma.Decimal` — convert to a plain number before leaving the service layer. */
export const decimalToNumber = (value: Prisma.Decimal | number): number => Number(value);
