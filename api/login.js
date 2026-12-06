// POST /api/login — вход в админку по паролю, возвращает токен на 30 дней
import { checkPassword, issueToken, send, readBody } from '../lib/server.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Метод не поддерживается' });
  if (!process.env.ADMIN_PASSWORD) {
    return send(res, 500, { error: 'Пароль администратора не задан на сервере (ADMIN_PASSWORD)' });
  }
  const { password } = readBody(req);
  // Небольшая задержка усложняет подбор пароля
  await new Promise((r) => setTimeout(r, 600));
  if (!checkPassword(password)) return send(res, 401, { error: 'Неверный пароль' });
  return send(res, 200, { token: issueToken() });
}
