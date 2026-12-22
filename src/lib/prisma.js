// One shared database connection for the whole app.
// Making a new one in every file would use up connections fast, so everything imports this.
require('dotenv').config();
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../generated/prisma/client');

if (!process.env.DATABASE_URL) {
  // Better to stop now with a clear message than crash later with a confusing one.
  throw new Error('DATABASE_URL is missing. Add it to your .env file.');
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

module.exports = prisma;
