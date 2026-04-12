import 'dotenv/config';
import { prisma } from '../lib/prisma.js';

async function main() {
  const replies = await prisma.sentReply.findMany({ orderBy: { sentAt: 'desc' } });
  console.log('SentReply records:', replies.length);
  for (const r of replies) {
    console.log(JSON.stringify(r, null, 2));
  }

  const logs = await prisma.activityLog.findMany({
    where: { action: { in: ['auto_reply_sent', 'auto_reply_skipped', 'rule_applied'] } },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  console.log('\nRecent activity logs:');
  for (const l of logs) {
    console.log(JSON.stringify(l, null, 2));
  }
  await prisma.$disconnect();
}

main();
