// POST /api/upload — загрузка фотографии в Vercel Blob (только админ).
// Админка заранее уменьшает фото в браузере и присылает его как base64 (JPEG/WebP).
import { put } from '@vercel/blob';
import { isAuthorized, send, readBody } from '../lib/server.js';

const MAX_BYTES = 3.5 * 1024 * 1024;

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Метод не поддерживается' });
  if (!isAuthorized(req)) return send(res, 401, { error: 'Нужно войти заново' });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return send(res, 500, { error: 'Хранилище фото не подключено (Vercel Blob)' });
  }
  try {
    const { data, type } = readBody(req);
    if (typeof data !== 'string' || !/^image\/(jpeg|webp|png)$/.test(type || '')) {
      return send(res, 400, { error: 'Нужна картинка JPEG, WebP или PNG' });
    }
    const buf = Buffer.from(data, 'base64');
    if (buf.length > MAX_BYTES) return send(res, 413, { error: 'Фото слишком большое' });
    const ext = type.split('/')[1].replace('jpeg', 'jpg');
    const blob = await put(`photos/${Date.now()}.${ext}`, buf, {
      access: 'public',
      contentType: type,
      addRandomSuffix: true
    });
    return send(res, 200, { url: blob.url });
  } catch (e) {
    return send(res, 500, { error: e.message || 'Не удалось загрузить фото' });
  }
}

export const config = { api: { bodyParser: { sizeLimit: '4.5mb' } } };
