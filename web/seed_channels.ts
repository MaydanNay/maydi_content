import { PrismaClient } from '@prisma/client'
import { PrismaLibSql } from '@prisma/adapter-libsql'
import { createClient } from '@libsql/client'

const adapter = new PrismaLibSql({ url: 'file:/app/data/dev.db' })
const prisma = new PrismaClient({ adapter })

async function main() {
  await prisma.channel.createMany({
    data: [
      {
        name: 'My Personal LinkedIn',
        platform: 'LINKEDIN',
        userId: 'user_1',
        n8nTargetId: 'linkedin_main'
      },
      {
        name: 'Tech Updates Channel',
        platform: 'TELEGRAM',
        userId: 'user_1',
        n8nTargetId: 'tg_tech_channel'
      },
      {
        name: 'X (Twitter) Profile',
        platform: 'X',
        userId: 'user_1',
        n8nTargetId: 'x_main'
      }
    ]
  })
  console.log('Dummy channels created!')
}

main().catch(console.error).finally(() => prisma.$disconnect())
