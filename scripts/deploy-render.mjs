import fs from 'node:fs';

const env = Object.fromEntries(
  fs
    .readFileSync('.env', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
    })
);

const key = process.env.RENDER_API_KEY;
const body = {
  type: 'web_service',
  name: process.env.SERVICE_NAME || 'lootella',
  ownerId: 'tea-dcio4lfavr4c73caqbs0',
  repo: process.env.REPO_URL || 'https://gitlab.com/lootella/lootella.git',
  branch: 'main',
  autoDeploy: 'yes',
  serviceDetails: {
    env: 'node',
    plan: 'free',
    region: 'frankfurt',
    healthCheckPath: '/api/health',
    envSpecificDetails: {
      buildCommand: 'npm install --omit=dev',
      startCommand: 'node src/server.js'
    }
  },
  envVars: [
    { key: 'BOT_TOKEN', value: env.BOT_TOKEN },
    { key: 'ADMIN_IDS', value: '9008027695,@senpsio0' },
    { key: 'GIFT_RECEIVER', value: 'senpsio0' },
    { key: 'ALLOW_DEV', value: '0' },
    { key: 'NODE_VERSION', value: '22.14.0' },
    { key: 'UPSTASH_REDIS_REST_URL', value: env.UPSTASH_REDIS_REST_URL },
    { key: 'UPSTASH_REDIS_REST_TOKEN', value: env.UPSTASH_REDIS_REST_TOKEN }
  ]
};

const res = await fetch('https://api.render.com/v1/services', {
  method: 'POST',
  headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
  body: JSON.stringify(body)
});
console.log(res.status);
console.log((await res.text()).slice(0, 4000));
