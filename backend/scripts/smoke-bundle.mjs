/**
 * Smoke test do bundle da Vercel. A suíte e2e roda contra o código-fonte; o que
 * vai para produção é o bundle, que tem riscos próprios (pacote inlinado com
 * `this` do módulo, pacote marcado como externo que não existe lá, stub de
 * pacote não usado). Aqui o bundle sobe de verdade contra um Mongo em memória e
 * responde a requisições reais.
 *
 *   node scripts/smoke-bundle.mjs
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';

const require = createRequire(import.meta.url);
const PORT = Number(process.env.SMOKE_PORT ?? 3188);
const BASE = `http://127.0.0.1:${PORT}`;

const mongo = await MongoMemoryServer.create();

process.env.MONGODB_URI = mongo.getUri('azuos-env-smoke');
process.env.NODE_ENV = 'production';
process.env.VERCEL = '1';
process.env.LOG_LEVEL = 'warn';
process.env.JWT_ACCESS_SECRET ??= 'smoke-access-secret-0123456789';
process.env.JWT_REFRESH_SECRET ??= 'smoke-refresh-secret-0123456789';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.APP_URL = 'http://localhost:5173';
process.env.UPLOAD_DIR = './storage/smoke-uploads';
process.env.S3_BUCKET = '';
process.env.SMTP_HOST = '';
process.env.BREVO_API_KEY = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.XAI_API_KEY = '';

const { createHandler } = require('../dist-vercel/serverless.cjs');
const handler = await createHandler();
const server = createServer(handler);

await new Promise((done) => server.listen(PORT, done));

const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${name}${ok ? '' : ` — ${detail}`}`);
}

async function json(path, init) {
  const response = await fetch(`${BASE}${path}`, init);
  const text = await response.text();

  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    return { status: response.status, body: text };
  }
}

try {
  const health = await json('/api/v1/health');

  check('health responde 200', health.status === 200, JSON.stringify(health.body).slice(0, 200));

  const email = `smoke-${String(Date.now())}@azuos.dev`;
  const password = 'Smoke2026!';
  // Cadastro e login exercitam o argon2 (externo e carregado sob demanda).
  const signup = await json('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Smoke', email, password }),
  });

  check(
    'cadastro grava no mongo (argon2 + mongoose no bundle)',
    signup.status === 201 || signup.status === 200,
    `${String(signup.status)} ${JSON.stringify(signup.body).slice(0, 300)}`,
  );

  const login = await json('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const token = login.body?.accessToken;

  check('login devolve token', Boolean(token), JSON.stringify(login.body).slice(0, 300));

  const created = await json('/api/v1/workspaces', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Smoke', taskPrefix: 'SMK' }),
  });

  check(
    'cria workspace (DTO validado e índice gravado)',
    created.status === 201,
    `${String(created.status)} ${JSON.stringify(created.body).slice(0, 300)}`,
  );

  const list = await json('/api/v1/workspaces', { headers: { authorization: `Bearer ${token}` } });

  check(
    'lista workspaces autenticado',
    list.status === 200 && JSON.stringify(list.body).includes('Smoke'),
    `${String(list.status)} ${JSON.stringify(list.body).slice(0, 300)}`,
  );

  const rejected = await json('/api/v1/workspaces', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Smoke', taskPrefix: 'SMK', campoInvalido: 1 }),
  });

  check(
    'ValidationPipe recusa campo desconhecido (metadados do bundle)',
    rejected.status === 400,
    `${String(rejected.status)} ${JSON.stringify(rejected.body).slice(0, 300)}`,
  );

  const anonymous = await json('/api/v1/workspaces');

  check('rota protegida sem token dá 401', anonymous.status === 401, String(anonymous.status));
} finally {
  server.close();
  await mongo.stop();
}

const failed = checks.filter((c) => !c.ok);

console.log(`\n${String(checks.length - failed.length)}/${String(checks.length)} verificações ok`);
process.exit(failed.length === 0 ? 0 : 1);
