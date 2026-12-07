import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../../config/env.js';
import type { StorageService, UploadableFile, UploadResult } from './storage.service.interface.js';

const DEFAULT_URL_EXPIRY_SECONDS = 3600;

const sanitizeFileName = (name: string): string => name.replace(/[^a-zA-Z0-9._-]/g, '_');

// Keys are `folder/uuid-name`; the download filename is the sanitized name without the uuid.
const downloadFileName = (key: string): string =>
  (key.split('/').pop() ?? 'download').replace(/^[0-9a-f-]{36}-/, '');

const requireEnv = (value: string | undefined, name: string): string => {
  if (!value) throw new Error(`${name} is required when STORAGE_DRIVER=s3`);
  return value;
};

export class S3StorageService implements StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.bucket = requireEnv(env.CLOUD_STORAGE_BUCKET, 'CLOUD_STORAGE_BUCKET');
    const { CLOUD_STORAGE_ACCESS_KEY: accessKeyId, CLOUD_STORAGE_SECRET_KEY: secretAccessKey } =
      env;
    this.client = new S3Client({
      region: requireEnv(env.CLOUD_STORAGE_REGION, 'CLOUD_STORAGE_REGION'),
      // Static keys only when both are set; otherwise the default credential chain (IAM role, SSO, ...).
      ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
      // S3-compatible services (MinIO, R2) need a custom endpoint and path-style addressing.
      ...(env.CLOUD_STORAGE_ENDPOINT
        ? { endpoint: env.CLOUD_STORAGE_ENDPOINT, forcePathStyle: true }
        : {}),
    });
  }

  async upload(file: UploadableFile, folder = 'uploads'): Promise<UploadResult> {
    const key = `${folder}/${randomUUID()}-${sanitizeFileName(file.originalName)}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimeType,
      }),
    );

    return { key, url: await this.getUrl(key) };
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async getUrl(key: string, expiresInSeconds = DEFAULT_URL_EXPIRY_SECONDS): Promise<string> {
    // `attachment` makes browsers download the file instead of rendering it inline from the
    // storage origin, so an uploaded HTML/SVG file cannot run as a page. <img> tags still work.
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${downloadFileName(key)}"`,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }
}
