// GET /api/status — состояние хранилищ (только админ)
import { storageStatus, isAuthorized, send } from '../lib/server.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Метод не поддерживается' });
  if (!isAuthorized(req)) return send(res, 401, { error: 'Нужно войти заново' });
  res.setHeader('Cache-Control', 'no-store');
  return send(res, 200, await storageStatus());
}
