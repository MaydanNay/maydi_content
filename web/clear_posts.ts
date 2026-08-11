import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

async function main() {
  const deleted = await prisma.post.deleteMany({})
  console.log(`Deleted ${deleted.count} posts.`)
}

main().catch(console.error).finally(() => prisma.$disconnect())
