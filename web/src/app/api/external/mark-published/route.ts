import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(request: Request) {
  const apiKey = request.headers.get('X-API-Key')
  if (apiKey !== process.env.EXTERNAL_API_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { id, externalPostId } = await request.json()
    
    if (!id || !externalPostId) {
      return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
    }

    const updated = await prisma.post.update({
      where: { id },
      data: { 
        status: 'PUBLISHED',
        externalPostId
      }
    })

    return NextResponse.json(updated)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to update' }, { status: 500 })
  }
}
