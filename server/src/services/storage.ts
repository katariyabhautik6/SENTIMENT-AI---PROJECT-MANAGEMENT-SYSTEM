import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LOCAL_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(LOCAL_UPLOAD_DIR)) {
  fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
}

export const STORAGE_CONFIG = {
  driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
  bucket: process.env.S3_BUCKET ?? '',
  region: process.env.S3_REGION ?? '',
  endpoint: process.env.S3_ENDPOINT ?? '',
};

export function resolveLocalFilePath(storageKey: string): string {
  const safeKey = path.basename(storageKey);
  return path.join(LOCAL_UPLOAD_DIR, safeKey);
}

export function deleteStoredFile(storageKey: string): void {
  const target = resolveLocalFilePath(storageKey);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}
