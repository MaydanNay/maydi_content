const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  const post = await prisma.post.create({
    data: {
      title: 'Test Post',
      content: 'This is a test post',
      status: 'DRAFT',
      platform: 'MEDIUM',
    }
  });
  console.log('Created post:', post.id);
  await prisma.post.delete({
    where: { id: post.id }
  });
  console.log('Deleted post:', post.id);
}
main().catch(console.error).finally(() => prisma.$disconnect());
