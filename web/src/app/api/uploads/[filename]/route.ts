import { NextResponse } from 'next/server'
import { join } from 'path'
import { readFileSync, existsSync } from 'fs'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { filename } = await params
  
  // Use /app/data/uploads as the persistent storage location.
  // In a real prod environment we'd use a cloud bucket.
  const uploadDir = '/app/data/uploads'
  // Только имя файла, которое создаёт uploadMedia: без разделителей путей и переходов вверх
  if (!/^[0-9a-f-]{36}\.[^./\\]+$/i.test(filename)) {
    return new NextResponse('File not found', { status: 404 })
  }
  const filePath = join(uploadDir, filename)

  if (!existsSync(filePath)) {
    return new NextResponse('File not found', { status: 404 })
  }

  try {
    const fileBuffer = readFileSync(filePath)
    
    // Determine content type
    const ext = filename.split('.').pop()?.toLowerCase()
    let contentType = 'application/octet-stream'
    
    if (ext === 'jpg' || ext === 'jpeg') contentType = 'image/jpeg'
    else if (ext === 'png') contentType = 'image/png'
    else if (ext === 'gif') contentType = 'image/gif'
    else if (ext === 'webp') contentType = 'image/webp'
    else if (ext === 'mp4') contentType = 'video/mp4'
    else if (ext === 'mov') contentType = 'video/quicktime'

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch (error) {
    return new NextResponse('Internal Server Error', { status: 500 })
  }
}
