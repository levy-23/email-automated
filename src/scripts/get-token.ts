import 'dotenv/config';
import { prisma } from '../lib/prisma.js';
import { signToken } from '../lib/jwt.js';

async function main() {
  const users = await prisma.user.findMany();
  if (users.length === 0) {
    console.log('No users found. Run the OAuth flow first: GET /auth/google');
    process.exit(1);
  }
  for (const u of users) {
    const token = signToken({ sub: u.id, email: u.email });
    console.log(`User: ${u.email} (${u.id})`);
    console.log(`JWT: ${token}`);
    console.log();
  }
  await prisma.$disconnect();
}

main();
