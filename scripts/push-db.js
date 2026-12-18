import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/env.js';

const url = config.redisUrl;
const token = config.redisToken;
if (!url || !token) {
  console.error('Нужны UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN в .env');
  process.exit(1);
}

const [, , action = 'push'] = process.argv;
const key = 'lootella:db';
const file = path.join(config.dataDir, 'db.json');

const res = await fetch(`${url}/${action === 'pull' ? 'get' : 'set'}/${key}`, {
  method: action === 'pull' ? 'GET' : 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'text/plain' },
  body: action === 'pull' ? undefined : fs.readFileSync(file, 'utf8')
});
const data = await res.json();
if (!res.ok) {
  console.error('Ошибка:', data);
  process.exit(1);
}
if (action === 'pull') {
  fs.writeFileSync(file, data.result || '{}');
  console.log('Скачано в', file);
} else {
  const size = fs.statSync(file).size;
  console.log('Загружено в Upstash:', size, 'байт');
}
