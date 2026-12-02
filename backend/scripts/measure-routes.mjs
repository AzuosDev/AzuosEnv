/**
 * Mede CPU por rota com a API de pé contra Mongo em memória e o seed aplicado.
 * Cada rota é chamada N vezes (a primeira é descartada) e o custo vem do
 * PerfInterceptor, que já mede CPU de verdade dentro do handler.
 *
 *   node scripts/measure-routes.mjs [repeticoes]
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { MongoMemoryServer } from 'mongodb-memory-server';

const require = createRequire(import.meta.url);
const REPEATS = Number(process.argv[2] ?? 6);
const PORT = Number(process.env.MEASURE_PORT ?? 3177);
const BASE = `http://127.0.0.1:${PORT}`;

const perf = [];

function captureStdout() {
  const write = process.stdout.write.bind(process.stdout);

  process.stdout.write = (chunk, ...rest) => {
    const text = typeof chunk === 'string' ? chunk : String(chunk);

    for (const line of text.split('\n')) {
      if (line.includes('"context":"Perf"')) {
        try {
          perf.push(JSON.parse(line));
        } catch {
          /* linha parcial: ignora */
        }
      }
    }

    return write(chunk, ...rest);
  };
}


/**
 * O seed termina o trabalho mas nao encerra o processo: os cron jobs do
 * ScheduleModule seguram o event loop. Espera a linha final e mata o filho.
 */
function runSeed() {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['dist/seed/seed.js'], { env: process.env });
    let output = '';
    const onData = (chunk) => {
      output += String(chunk);

      if (output.includes('Acesso:')) {
        child.kill('SIGKILL');
        done();
      }
    };

    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      if (code === 0 || output.includes('Acesso:')) {
        done();
      } else {
        fail(new Error(`seed falhou (${String(code)}):
${output.slice(-2000)}`));
      }
    });
  });
}

async function boot() {
  console.error('[1] subindo mongo em memoria...');
  const mongo = await MongoMemoryServer.create();

  console.error('[2] mongo pronto');

  process.env.MONGODB_URI = mongo.getUri('azuos-env-measure');
  process.env.NODE_ENV = 'development';
  process.env.LOG_LEVEL = 'info';
  process.env.JWT_ACCESS_SECRET ??= 'measure-access-secret-0123456789';
  process.env.JWT_REFRESH_SECRET ??= 'measure-refresh-secret-0123456789';
  process.env.CORS_ORIGINS = 'http://localhost:5173';
  process.env.APP_URL = 'http://localhost:5173';
  process.env.UPLOAD_DIR = './storage/measure-uploads';
  process.env.S3_BUCKET = '';
  process.env.SMTP_HOST = '';
  process.env.BREVO_API_KEY = '';
  process.env.GOOGLE_CLIENT_ID = '';
  process.env.XAI_API_KEY = '';
  process.env.GOOGLE_MOCK = 'true';
  process.env.WHATSAPP_MOCK = 'true';
  process.env.SCHEDULERS = 'off';
  process.env.THROTTLE_LIMIT = '1000000';
  process.env.PORT = String(PORT);
  process.env.JOBS_SECRET = 'measure-jobs-secret';

  console.error('[3] rodando seed...');

  await runSeed();

  console.error('[4] seed ok, subindo a API...');

  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('../dist/app.module.js');
  const { configureApp } = require('../dist/app.setup.js');
  const app = await NestFactory.create(AppModule, { logger: ['error'] });

  configureApp(app, { swagger: false });
  await app.listen(PORT);

  console.error('[5] API no ar');

  return { app, mongo };
}

async function login() {
  const response = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: process.env.SEED_EMAIL ?? 'admin@azuos.dev',
      password: process.env.SEED_PASSWORD ?? 'Azuos2026',
    }),
  });

  if (!response.ok) {
    throw new Error(`login ${String(response.status)}: ${await response.text()}`);
  }

  const body = await response.json();

  return body.accessToken ?? body.access_token ?? body.token;
}

async function call(token, method, path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'x-jobs-secret': 'measure-jobs-secret',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();

  return { status: response.status, bytes: Buffer.byteLength(text) };
}

function today() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const end = new Date(start.getTime() + 86_400_000);

  return { from: start.toISOString(), to: end.toISOString() };
}

async function main() {
  captureStdout();

  const { app, mongo } = await boot();
  const token = await login();
  const workspaces = await (
    await fetch(`${BASE}/api/v1/workspaces`, { headers: { authorization: `Bearer ${token}` } })
  ).json();
  const wsId = (workspaces.items ?? workspaces)[0]?.id ?? (workspaces.items ?? workspaces)[0]?._id;
  const { from, to } = today();
  const weekFrom = from.slice(0, 10);
  const weekTo = new Date(Date.parse(from) + 6 * 86_400_000).toISOString().slice(0, 10);
  const ws = `/api/v1/workspaces/${wsId}`;

  const routes = [
    ['GET', '/api/v1/auth/me'],
    ['GET', '/api/v1/workspaces'],
    ['GET', ws],
    ['GET', `${ws}/tree`],
    ['GET', `${ws}/my-tasks`],
    ['GET', `${ws}/inbox/counts`],
    ['GET', `${ws}/me/recent`],
    ['GET', `${ws}/members`],
    ['GET', `${ws}/me/planner?from=${from}&to=${to}`],
    ['GET', `${ws}/time/entries?from=${from}&to=${to}&limit=100`],
    ['GET', `${ws}/workload?from=${from}&to=${to}`],
    ['GET', `${ws}/notifications`],
    ['GET', `${ws}/tags`],
    ['GET', `${ws}/views`],
    ['GET', `${ws}/time/timer/current`],
    ['GET', `${ws}/favorites`],
    ['GET', `${ws}/search?q=venda`],
    ['GET', `${ws}/permissions`],
    ['GET', `${ws}/teams`],
    ['GET', `${ws}/whatsapp/overview`],
    ['GET', `${ws}/whatsapp/conversations`],
    ['GET', `${ws}/chat/channels`],
    ['GET', `${ws}/docs`],
    ['GET', `${ws}/goals`],
    ['GET', `${ws}/dashboards`],
    ['GET', `${ws}/automations`],
    ['GET', `${ws}/trash`],
    ['POST', `${ws}/tasks/query`, { limit: 50 }],
    // A Home nova contra as seis consultas que ela substitui.
    ['GET', `${ws}/home?from=${from}&to=${to}&weekFrom=${weekFrom}&weekTo=${weekTo}`],
    // Tique das tarefas de fundo: é ele que substitui os cron jobs na Vercel.
    ['POST', '/api/v1/jobs/tick', {}],
  ];

  const sizes = new Map();

  console.error('[6] medindo ' + String(routes.length) + ' rotas x ' + String(REPEATS));

  for (let round = 0; round < REPEATS; round += 1) {
    for (const [method, path, body] of routes) {
      const result = await call(token, method, path, body);

      sizes.set(path, result);
    }
  }

  await app.close();
  await mongo.stop();

  // Descarta a primeira rodada de cada rota (JIT frio).
  const perRoute = new Map();

  for (const line of perf) {
    const key = `${line.method} ${line.route}`;
    const list = perRoute.get(key) ?? [];

    list.push(line);
    perRoute.set(key, list);
  }

  const rows = [];

  for (const [key, list] of perRoute) {
    const warm = list.slice(1);
    const cpu = warm.map((l) => l.cpuMs).sort((a, b) => a - b);
    const ms = warm.map((l) => l.ms).sort((a, b) => a - b);

    if (cpu.length === 0) {
      continue;
    }

    rows.push({
      key,
      status: list[0].status,
      n: cpu.length,
      cpu: cpu.reduce((s, v) => s + v, 0) / cpu.length,
      p75: cpu[Math.floor(cpu.length * 0.75)] ?? cpu[cpu.length - 1],
      ms: ms.reduce((s, v) => s + v, 0) / ms.length,
    });
  }

  rows.sort((a, b) => b.cpu - a.cpu);

  console.error('\nrota'.padEnd(62) + 'st   n   cpu ms   p75   wall');

  for (const r of rows) {
    console.error(
      r.key.slice(0, 60).padEnd(62) +
        String(r.status).padStart(3) +
        String(r.n).padStart(4) +
        r.cpu.toFixed(1).padStart(8) +
        r.p75.toFixed(1).padStart(6) +
        r.ms.toFixed(1).padStart(7),
    );
  }

  const total = rows.reduce((s, r) => s + r.cpu, 0);

  console.error(`\nsoma do CPU de uma passada por todas as rotas: ${total.toFixed(0)} ms`);
  process.exit(0);
}

await main();
