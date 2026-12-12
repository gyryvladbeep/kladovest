// GET  /api/content — контент сайта (публично)
// PUT  /api/content — сохранить контент (только админ)
import { readContent, writeContent, isAuthorized, send, readBody } from '../lib/server.js';

const MAX_CONTENT_BYTES = 1024 * 1024; // 1 МБ текста — с огромным запасом для сайта

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const content = await readContent();
      // Посетителям — кэш на CDN на 15 секунд (меньше запросов к базе); админка добавляет ?fresh=… и получает свежие данные
      const fresh = typeof req.url === 'string' && req.url.includes('fresh=');
      res.setHeader('Cache-Control', fresh ? 'no-store' : 'public, max-age=0, s-maxage=15, stale-while-revalidate=60');
      return send(res, 200, content);
    }
    if (req.method === 'PUT') {
      if (!isAuthorized(req)) return send(res, 401, { error: 'Нужно войти заново' });
      const body = readBody(req);
      if (!body || typeof body !== 'object' || Array.isArray(body) || !body.school || !body.base) {
        return send(res, 400, { error: 'Неверный формат данных' });
      }
      if (Buffer.byteLength(JSON.stringify(body)) > MAX_CONTENT_BYTES) {
        return send(res, 413, { error: 'Слишком много текста. Сократите описания.' });
      }
      await writeContent(body);
      return send(res, 200, { ok: true });
    }
    res.setHeader('Allow', 'GET, PUT');
    return send(res, 405, { error: 'Метод не поддерживается' });
  } catch (e) {
    return send(res, 500, { error: e.message || 'Ошибка сервера' });
  }
}
