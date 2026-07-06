import { PrismaClient } from "@prisma/client";

// Singleton pattern for Prisma client to avoid
// creating too many connections in serverless environments
const prisma = global.prismaClient ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaClient) {
    global.prismaClient = prisma;
  }
}

export default prisma;
