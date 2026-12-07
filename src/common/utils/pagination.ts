export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export const buildPaginationMeta = (
  page: number,
  limit: number,
  total: number,
): PaginationMeta => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});

/** Shared `skip`/`take` pair for every paginated Prisma `findMany` in this app. */
export const paginationArgs = (page: number, limit: number): { skip: number; take: number } => ({
  skip: (page - 1) * limit,
  take: limit,
});
