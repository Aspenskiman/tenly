import { PrismaClient } from '@prisma/client';

// One client, one connection pool, for the whole process.
// Controllers and services import this instead of constructing their own.
export const prisma = new PrismaClient();
