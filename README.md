# Avito cookies → Supabase

Минимальный сетап, чтобы вручную залогиниться в Avito, снять куки и положить их в Supabase с возможностью обновлять/чистить.

## 1) Таблица в Supabase

Выполни `schema.sql` в Supabase (SQL editor или `psql`):

```sql
\i schema.sql
```

Таблица `public.avito_cookies` хранит `name` (например, `catalog`/`links`), куки (jsonb) и флаг `blocked` (true/false). Есть `created_at/updated_at`.

## 2) Подготовка локально

```bash
cp .env.example .env   # пропиши SUPABASE_URL и SUPABASE_SERVICE_ROLE
npm install            # скачает Playwright с Chromium
```

Переменные:

- `NAV_TIMEOUT_MS` — таймаут загрузки Avito (по умолчанию 120000).
- `HEADLESS` — `true`/`false` для фонового режима.
- `CHROME_PATH` — путь до Google Chrome (опционально). Если не указать, скрипт попытается найти системный Chrome, иначе возьмёт встроенный Chromium.

## 3) Снять и сохранить куки

```bash
npm run capture
```

Откроется нормальное окно Chrome/Chromium (как у человека), вручную залогинься (включая 2FA), вернись в терминал и нажми Enter (промпт будет в консоли), чтобы сохранить куки в Supabase. Скрипт фильтрует куки до минимального сервисного набора (`sessid/auth/u/v/luri/buyer_location_id/srv_id/...`), сохраняет два набора: с `name="catalog"` и `name="links"` (оба `{ cookies: jsonb, blocked: false }`), затем автоматически запускает headless-проверку; если авторизации нет — записи помечаются `blocked=true`, если всё ок — остаются `blocked=false`.

Альтернатива через Python-запуск (кнопка Play):

```bash
python run.py
```

## 4) Как читать/обновлять из кода

Пример чтения последнего активного набора:

```js
import { createClient } from '@supabase/supabase-js';
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const { data, error } = await supabase
  .from('avito_cookies')
  .select('*')
  .eq('name', 'catalog') // или links
  .eq('blocked', false)
  .order('created_at', { ascending: false })
  .limit(1)
  .maybeSingle();
await context.addCookies(data.cookies); // Playwright/Puppeteer
```

### Быстрые SQL-ручки
- Взять не заблокированные:  
  `select * from public.avito_cookies where blocked = false and name = 'catalog' order by created_at desc limit 1;`
- Пометить как заблокированные:  
  `update public.avito_cookies set blocked = true where id = '...';`

## 5) Что сделать, чтобы все работало надолго
- Храни сервисный ключ (`SUPABASE_SERVICE_ROLE`) только на сервере/CI, не в клиенте.
- При необходимости чисти старые записи: `delete from public.avito_cookies where created_at < now() - interval '30 days';`
