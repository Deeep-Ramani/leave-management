import { prisma } from '../../config/database.js';

const DEPARTMENTS = [
  {
    name: 'Engineering',
    code: 'ENG',
    description: 'Builds and maintains the product',
    budget: 500000,
  },
  {
    name: 'Product',
    code: 'PRD',
    description: 'Defines product strategy and roadmap',
    budget: 200000,
  },
  {
    name: 'Human Resources',
    code: 'HR',
    description: 'People operations and hiring',
    budget: 120000,
  },
] as const;

/** Idempotent — safe to run on every deploy. Returns { departmentCode: departmentId }. */
export const seedDepartments = async (): Promise<Record<string, string>> => {
  const ids: Record<string, string> = {};

  for (const dept of DEPARTMENTS) {
    const department = await prisma.department.upsert({
      where: { code: dept.code },
      update: { name: dept.name, description: dept.description, budget: dept.budget },
      create: {
        name: dept.name,
        code: dept.code,
        description: dept.description,
        budget: dept.budget,
      },
    });
    ids[dept.code] = department.id;
  }

  return ids;
};
