// GET  /api/content — контент сайта (публично)
// PUT  /api/content — сохранить контент (только админ)
import { readContent, writeContent, isAuthorized, send, readBody } from '../lib/server.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const content = await readContent();
      res.setHeader('Cache-Control', 'no-store');
      return send(res, 200, content);
    }
    if (req.method === 'PUT') {
      if (!isAuthorized(req)) return send(res, 401, { error: 'Нужно войти заново' });
      const body = readBody(req);
      if (!body || typeof body !== 'object' || !body.school || !body.base) {
        return send(res, 400, { error: 'Неверный формат данных' });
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
