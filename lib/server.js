// Общие помощники для серверных функций: хранилище, авторизация, ответы.
import crypto from 'node:crypto';
import { Redis } from '@upstash/redis';
import '../assets/defaults.js';

export const DEFAULTS = globalThis.SITE_DEFAULTS;

const CONTENT_KEY = 'site:content';

let redis = null;
export function getRedis() {
  if (redis) return redis;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis = new Redis({ url, token, retry: { retries: 1, backoff: () => 300 } }); // не висим долго, если база недоступна
  return redis;
}

// Склеивает сохранённый контент с контентом по умолчанию,
// чтобы новые поля из обновлений сайта не терялись.
function merge(base, saved) {
  if (Array.isArray(base) || Array.isArray(saved)) return saved ?? base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    if (saved && typeof saved === 'object') {
      for (const k of Object.keys(saved)) out[k] = merge(base[k], saved[k]);
    }
    return out;
  }
  return saved === undefined ? base : saved;
}

export async function readContent() {
  const r = getRedis();
  if (!r) return DEFAULTS;
  const saved = await r.get(CONTENT_KEY);
  return saved ? merge(DEFAULTS, saved) : DEFAULTS;
}

// Состояние хранилищ для админки: подключены ли база и хранилище фото, сохранялся ли контент
export async function storageStatus() {
  const r = getRedis();
  const st = { redis: false, saved: false, blob: !!process.env.BLOB_READ_WRITE_TOKEN, secret: !!process.env.ADMIN_SECRET };
  if (r) {
    try { st.saved = (await r.exists(CONTENT_KEY)) === 1; st.redis = true; } catch { st.redis = false; }
  }
  return st;
}

export async function writeContent(content) {
  const r = getRedis();
  if (!r) throw new Error('База данных не подключена');
  await r.set(CONTENT_KEY, content);
}

// ---- Авторизация админки ----
// Токен = срок действия + подпись HMAC. Секрет — ADMIN_SECRET (или пароль, если секрет не задан).
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 дней

function secret() {
  return process.env.ADMIN_SECRET || process.env.ADMIN_PASSWORD || '';
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('hex');
}

export function checkPassword(password) {
  const expected = process.env.ADMIN_PASSWORD || '';
  if (!expected || typeof password !== 'string') return false;
  const a = Buffer.from(password);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function issueToken() {
  const exp = String(Date.now() + TOKEN_TTL_MS);
  return `${exp}.${sign(exp)}`;
}

export function isAuthorized(req) {
  if (!secret()) return false;
  const header = req.headers['authorization'] || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = sign(exp);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}

// Ограничение попыток (например, входа): не больше limit за windowSec с одного адреса.
// Возвращает true, если лимит превышен. Без базы ограничение не работает (не блокирует вход).
export async function tooManyAttempts(kind, req, limit, windowSec) {
  const r = getRedis();
  if (!r) return false;
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown').split(',')[0].trim();
  const key = `site:rl:${kind}:${ip}`;
  try {
    const n = await r.incr(key);
    if (n === 1) await r.expire(key, windowSec);
    return n > limit;
  } catch {
    return false;
  }
}

export async function resetAttempts(kind, req) {
  const r = getRedis();
  if (!r) return;
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'unknown').split(',')[0].trim();
  try { await r.del(`site:rl:${kind}:${ip}`); } catch { /* не критично */ }
}

export function send(res, status, data) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(req.body || '{}');
  } catch {
    return {};
  }
}
