import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first, then server/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';

function getSecret(name: string, fallbackSeed: string): string {
  const val = process.env[name];
  if (val && val.trim().length >= 16 && !val.startsWith('replace-with-')) {
    return val.trim();
  }
  if (isProd) {
    throw new Error(`Missing or insecure required environment variable: ${name}`);
  }
  // Ephemeral per-process random dev secret when .env hasn't been customized yet
  return crypto.createHash('sha256').update(`${fallbackSeed}-${process.pid}`).digest('hex');
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd,
  port: Number(process.env.PORT ?? 5000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/sentiment_ai_pms',
  jwtAccessSecret: getSecret('JWT_ACCESS_SECRET', 'sentiment-dev-access'),
  jwtRefreshSecret: getSecret('JWT_REFRESH_SECRET', 'sentiment-dev-refresh'),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
};
