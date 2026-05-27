import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import { Route } from '../index'
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { ok, badRequest, serverError } from '../response'
import { requireAuth, requireRole, parseBody, getQueryParam } from '../types'

const s3 = new S3Client({})
const BUCKET = process.env.ASSETS_BUCKET!
const CDN_URL = process.env.ASSETS_CDN_URL!

async function getUploadUrl(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, 'admin', 'manager')
    const body = parseBody<{
      key: string
      content_type: string
    }>(event)

    if (!body.key || !body.content_type) {
      return badRequest('key and content_type are required')
    }

    const allowedPrefixes = ['contracts/', 'logos/']
    if (!allowedPrefixes.some((p) => body.key.startsWith(p))) {
      return badRequest(`key must start with one of: ${allowedPrefixes.join(', ')}`)
    }

    const command = new PutObjectCommand({
      Bucket: BUCKET,
      Key: body.key,
      ContentType: body.content_type,
    })

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 })

    return ok({
      upload_url: uploadUrl,
      cdn_url: `${CDN_URL}/${body.key}`,
      key: body.key,
      expires_in: 3600,
    })
  } catch (err) {
    console.error('getUploadUrl error:', err)
    return serverError()
  }
}

async function getDownloadUrl(event: APIGatewayProxyEvent, params: Record<string, string>): Promise<APIGatewayProxyResult> {
  try {
    requireAuth(event)
    const key = getQueryParam(event, 'key')
    if (!key) return badRequest('key query parameter is required')

    const cdnUrl = `${CDN_URL}/${key}`
    return ok({ url: cdnUrl, key })
  } catch (err) {
    console.error('getDownloadUrl error:', err)
    return serverError()
  }
}

export const assetRoutes: Route[] = [
  { method: 'POST', path: '/assets/upload-url', handler: getUploadUrl },
  { method: 'GET', path: '/assets/download-url', handler: getDownloadUrl },
]
