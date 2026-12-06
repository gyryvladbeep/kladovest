// GET /api/leads — список заявок для админки (только админ)
import { listLeads, isAuthorized, send } from '../lib/server.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Метод не поддерживается' });
  if (!isAuthorized(req)) return send(res, 401, { error: 'Нужно войти заново' });
  try {
    res.setHeader('Cache-Control', 'no-store');
    return send(res, 200, { leads: await listLeads() });
  } catch (e) {
    return send(res, 500, { error: e.message || 'Ошибка сервера' });
  }
}
