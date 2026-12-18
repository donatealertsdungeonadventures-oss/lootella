import { config } from '../src/env.js';

const SERVICE_ID = 'srv-dcio6t61egvs73d8p9ig';

if (!process.env.RENDER_API_KEY) {
  console.error('Нет RENDER_API_KEY в .env');
  process.exit(1);
}

const res = await fetch(`https://api.render.com/v1/services/${SERVICE_ID}/deploys`, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${process.env.RENDER_API_KEY}`,
    accept: 'application/json'
  }
});

const text = await res.text();
console.log(`deploy: HTTP ${res.status}`);
if (!res.ok) {
  console.error(text.slice(0, 1000));
  process.exit(1);
}
const deploy = JSON.parse(text);
console.log(`id: ${deploy.id} · status: ${deploy.status}`);
