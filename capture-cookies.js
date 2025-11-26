import { chromium } from 'playwright';
import readline from 'node:readline';
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import 'dotenv/config';

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE,
  AVITO_URL = 'https://www.avito.ru',
  NAV_TIMEOUT_MS = '120000',
  HEADLESS = 'false',
  CHROME_PATH = ''
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE) {
  console.error('SUPABASE_URL и SUPABASE_SERVICE_ROLE обязательны (см. .env.example)');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE);

function detectChromeExecutable() {
  if (CHROME_PATH && existsSync(CHROME_PATH)) return CHROME_PATH;
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium'
  ];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return null;
}

function filterServiceCookies(cookies) {
  const allow = new Set([
    'sessid',
    'auth',
    'u',
    'v',
    'luri',
    'buyer_location_id',
    'srv_id',
    'abp',
    'ft',
    'cfidsw-avito',
    '_puid',
    'buyer_lat',
    'buyer_lng'
  ]);
  const isAvito = (domain) => typeof domain === 'string' && domain.includes('avito.ru');
  const filtered = cookies.filter((c) => isAvito(c.domain) && allow.has(c.name));
  if (filtered.length) return filtered;
  // fallback: если по allow ничего не нашли, оставляем только avito-домены
  return cookies.filter((c) => isAvito(c.domain));
}

function waitForEnter() {
  return new Promise((resolve) => {
    console.log('Когда закончишь логин в открытом окне, вернись сюда и нажми Enter...');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Нажми Enter, чтобы продолжить: ', () => {
      rl.close();
      resolve();
    });
  });
}

async function validateCookies(cookies, recordId) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  context.setDefaultNavigationTimeout(Number(NAV_TIMEOUT_MS));
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto(AVITO_URL, { waitUntil: 'load' });

  const profileVisible = await page
    .locator('[data-marker=\"header/profile\"], [data-marker=\"header/profile-button\"]')
    .first()
    .isVisible()
    .catch(() => false);
  const loginVisible = await page
    .locator('[data-marker=\"header/login-button\"], [data-marker=\"header/login\"]')
    .first()
    .isVisible()
    .catch(() => false);

  const loggedIn = profileVisible || !loginVisible;

  if (!loggedIn && recordId) {
    await supabase.from('avito_cookies').update({ blocked: true }).eq('id', recordId);
  }

  await browser.close();
  return loggedIn;
}

async function main() {
  const chromeExec = detectChromeExecutable();
  const browser = await chromium.launch({
    headless: HEADLESS === 'true' ? true : false,
    executablePath: chromeExec || undefined,
    args: ['--disable-blink-features=AutomationControlled']
  });
  console.log(
    chromeExec
      ? `Запускаю Chrome: ${chromeExec}`
      : 'Системный Chrome не найден, запускаю встроенный Chromium Playwright.'
  );
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 }
  });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(Number(NAV_TIMEOUT_MS));

  await page.goto(AVITO_URL, { waitUntil: 'load' });
  console.log('Выполни ручной вход в Avito в открывшемся окне, включая 2FA/SMS.');
  await waitForEnter();

  const rawCookies = await context.cookies();
  const cookies = filterServiceCookies(rawCookies);
  const names = ['catalog', 'links'];
  const inserted = [];
  for (const name of names) {
    const { data, error } = await supabase
      .from('avito_cookies')
      .insert({ name, cookies, blocked: false })
      .select()
      .single();
    if (error) throw error;
    inserted.push(data);
    console.log(`Куки сохранены в Supabase под именем "${name}" (blocked = false).`);
  }

  console.log('Запускаю проверку в headless...');
  await browser.close();

  const ok = await validateCookies(cookies, inserted[0].id);
  if (ok) {
    console.log('Авторизация работает, blocked оставлен false.');
  } else {
    console.warn('Авторизации нет, записи помечаются blocked=true.');
    for (const rec of inserted) {
      await supabase.from('avito_cookies').update({ blocked: true }).eq('id', rec.id);
    }
  }
}

main().catch((err) => {
  console.error('Ошибка:', err);
  process.exit(1);
});
