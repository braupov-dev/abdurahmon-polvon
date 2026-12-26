/**
 * Abdurahmon polvon — Telegram reytingi uchun kichik server (Cloudflare Worker).
 *
 * Nima qiladi:
 *   POST /score  — o'yindan kelgan ballni tekshiradi va saqlaydi
 *   GET  /top    — eng yaxshi 20 ta o'yinchini qaytaradi
 *
 * Xavfsizlik: har bir so'rov Telegram initData imzosi bilan tekshiriladi,
 * ya'ni boshqa birovning nomidan ball yozib bo'lmaydi. Bot tokeni faqat
 * serverda (Secret sifatida) turadi, o'yin kodida emas.
 *
 * O'rnatish (bepul):
 *   1. dash.cloudflare.com → Workers & Pages → Create → Worker
 *   2. Shu faylning mazmunini tahrirlash oynasiga qo'ying va Deploy bosing
 *   3. Settings → Variables → KV Namespace Bindings:
 *        Variable name: SCORES     Namespace: yangi KV yarating (nomi: polvon-scores)
 *   4. Settings → Variables → Secrets → Add:
 *        Name: BOT_TOKEN           Value: BotFather bergan token
 *   5. Workerning manzilini (https://...workers.dev) nusxalang va o'yindagi
 *      LBURL='' qatoriga qo'ying.
 */

const TOP_N = 20;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    if (url.pathname === '/top' && request.method === 'GET') {
      const raw = await env.SCORES.get('top', 'json');
      return json({ ok: true, rows: raw || [] });
    }

    if (url.pathname === '/score' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'bad json' }, 400); }

      const user = await checkInitData(body.initData, env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'bad signature' }, 403);

      // faqat ishonchli maydonlar, chegaralangan qiymatlar bilan
      const rec = {
        id: user.id,
        nm: cleanName(user.first_name || user.username || ''),
        xp: clamp(body.xp, 0, 5000000),
        st: clamp(body.st, 0, 600),
        lv: clamp(body.lv, 0, 200),
        fr: clamp(body.fr, 0, 20),
        rk: clamp(body.rk, 0, 9),
        t: Date.now(),
      };

      await env.SCORES.put('u:' + rec.id, JSON.stringify(rec));

      // reyting ro'yxatini yangilab turamiz (butun bazani o'qimasdan)
      let top = (await env.SCORES.get('top', 'json')) || [];
      top = top.filter((r) => String(r.id) !== String(rec.id));
      top.push(rec);
      top.sort((a, b) => (b.xp - a.xp) || (b.st - a.st) || (b.lv - a.lv));
      top = top.slice(0, TOP_N);
      await env.SCORES.put('top', JSON.stringify(top));

      return json({ ok: true, id: rec.id });
    }

    if (url.pathname === '/remind' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'bad json' }, 400); }

      const user = await checkInitData(body.initData, env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'bad signature' }, 403);

      // o'yinchi o'zi yoqsa yozamiz, o'chirsa yozuvni o'chiramiz
      if (body.on) {
        // o'yinda tanlangan til ustun turadi, bo'lmasa Telegram tili
        const lang = ['uz', 'ru', 'en'].includes(body.lang) ? body.lang : langOf(user.language_code);
        await env.SCORES.put('rem:' + user.id, JSON.stringify({
          id: user.id, lang, sent: 0,
        }));
      } else {
        await env.SCORES.delete('rem:' + user.id);
      }
      return json({ ok: true, on: !!body.on });
    }

    return json({ ok: false, error: 'not found' }, 404);
  },

  /**
   * Cron Trigger: har kuni bir marta ishlaydi (Cloudflare sozlamasida yoqiladi).
   * Eslatmani faqat: o'yinchi yoqqan, 24 soatdan beri o'ynamagan va
   * oxirgi 24 soat ichida eslatma olmagan bo'lsa yuboradi.
   */
  async scheduled(event, env, ctx) {
    const now = Date.now();
    let cursor;
    do {
      const page = await env.SCORES.list({ prefix: 'rem:', cursor });
      for (const key of page.keys) {
        const rem = await env.SCORES.get(key.name, 'json');
        if (!rem || rem.sent > now - 86400000) continue;

        const u = await env.SCORES.get('u:' + rem.id, 'json');
        if (!u || u.t > now - 86400000) continue;   // hali o'ynamagan yoki bugun o'ynagan

        const status = await sendReminder(env.BOT_TOKEN, rem.id, rem.lang);
        if (status === 200) {
          rem.sent = now;
          await env.SCORES.put(key.name, JSON.stringify(rem));
        } else if (status === 403 || status === 400) {
          // bot bloklangan yoki o'yinchi botni hali /start qilmagan: yozuvni o'chiramiz
          await env.SCORES.delete(key.name);
        }
        // boshqa xatolarda (vaqtinchalik) yozuvni saqlab qolamiz, keyingi kuni qayta urinamiz
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  },
};

const REMIND_TEXT = {
  uz: "🟡 Abdurahmon sizni kutyapti! Yangi bosqichlar sizni kutmoqda — o'ynab ko'ring 👇",
  ru: 'Абдурахмон ждёт тебя! Новые уровни уже открыты — заходи и продолжи 👇',
  en: 'Abdurahmon is waiting for you! New levels are ready — come back and play 👇',
};

function langOf(code) {
  const c = String(code || '').toLowerCase();
  if (c.startsWith('ru')) return 'ru';
  if (c.startsWith('en')) return 'en';
  return 'uz';
}

/** Bot API orqali eslatma yuboradi. HTTP holatini qaytaradi (200 — yuborildi). */
async function sendReminder(botToken, chatId, lang) {
  if (!botToken) return 0;
  const res = await fetch('https://api.telegram.org/bot' + botToken + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: REMIND_TEXT[lang] || REMIND_TEXT.uz,
      reply_markup: { inline_keyboard: [[{ text: '▶️ O‘ynash', url: 'https://t.me/abdurahmon_polvon_bot/play' }]] },
    }),
  });
  return res.status;
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function clamp(v, lo, hi) {
  v = Math.round(Number(v) || 0);
  return v < lo ? lo : v > hi ? hi : v;
}

function cleanName(s) {
  return String(s).replace(/[<>&"']/g, '').trim().slice(0, 24);
}

/**
 * Telegram initData imzosini tekshiradi.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
async function checkInitData(initData, botToken) {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const pairs = [...params.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const dataCheckString = pairs.map(([k, v]) => k + '=' + v).join('\n');

  const secret = await hmac(enc('WebAppData'), enc(botToken));
  const sigBytes = await hmacRaw(secret, enc(dataCheckString));
  const sigHex = [...new Uint8Array(sigBytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (sigHex !== hash) return null;

  // eski so'rovlarni rad etamiz (24 soat)
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;

  try {
    const user = JSON.parse(params.get('user') || 'null');
    return user && user.id ? user : null;
  } catch (e) {
    return null;
  }
}

function enc(s) { return new TextEncoder().encode(s); }

async function hmac(keyBytes, msgBytes) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, msgBytes));
}

async function hmacRaw(keyBytes, msgBytes) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, msgBytes);
}
