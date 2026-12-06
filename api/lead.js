// POST /api/lead — заявка с сайта.
// Сохраняется в базу (видна в админке) и отправляется в Telegram и/или на почту,
// если заданы соответствующие переменные окружения.
import nodemailer from 'nodemailer';
import { addLead, getRedis, send, readBody } from '../lib/server.js';

const clean = (v, max = 500) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function rateLimited(ip) {
  const r = getRedis();
  if (!r || !ip) return false;
  const key = `site:rl:${ip}`;
  const n = await r.incr(key);
  if (n === 1) await r.expire(key, 3600);
  return n > 10; // не больше 10 заявок в час с одного адреса
}

async function sendTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  return r.ok;
}

async function sendEmail(subject, text) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, LEADS_EMAIL } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !LEADS_EMAIL) return false;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 465),
    secure: Number(SMTP_PORT || 465) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS }
  });
  await transport.sendMail({ from: SMTP_USER, to: LEADS_EMAIL, subject, text });
  return true;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Метод не поддерживается' });
  const body = readBody(req);

  // Ловушка для ботов: скрытое поле должно остаться пустым
  if (body.website) return send(res, 200, { ok: true });

  const lead = {
    name: clean(body.name, 100),
    contact: clean(body.contact, 100),
    interest: clean(body.interest, 200),
    dates: clean(body.dates, 100),
    people: clean(body.people, 20),
    comment: clean(body.comment, 2000),
    consent: body.consent === true,
    createdAt: new Date().toISOString()
  };

  if (!lead.name || !lead.contact) return send(res, 400, { error: 'Укажите имя и контакт для связи' });
  if (!lead.consent) return send(res, 400, { error: 'Нужно согласие на обработку персональных данных' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  try {
    if (await rateLimited(ip)) return send(res, 429, { error: 'Слишком много заявок. Попробуйте позже.' });
  } catch { /* лимит не критичен */ }

  const lines = [
    `Имя: ${lead.name}`,
    `Контакт: ${lead.contact}`,
    lead.interest && `Интересует: ${lead.interest}`,
    lead.dates && `Даты: ${lead.dates}`,
    lead.people && `Человек: ${lead.people}`,
    lead.comment && `Комментарий: ${lead.comment}`
  ].filter(Boolean);

  const results = await Promise.allSettled([
    addLead(lead),
    sendTelegram(`<b>Новая заявка с сайта</b>\n\n${esc(lines.join('\n'))}`),
    sendEmail(`Заявка с сайта: ${lead.interest || lead.name}`, lines.join('\n'))
  ]);

  const delivered = results.some((r) => r.status === 'fulfilled' && r.value === true);
  if (!delivered) {
    return send(res, 500, { error: 'Не удалось отправить заявку. Напишите нам напрямую — контакты внизу страницы.' });
  }
  return send(res, 200, { ok: true });
}
