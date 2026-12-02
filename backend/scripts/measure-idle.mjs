/**
 * Mede a CPU que a instancia gasta parada, sem nenhuma requisicao: e o custo
 * dos cron jobs do ScheduleModule, que na Vercel (Fluid) continuam disparando
 * enquanto a instancia esta viva e entram na Active CPU da conta.
 *
 *   node scripts/measure-idle.mjs 180       com os crons como estao
 *   SCHEDULE=off node scripts/measure-idle.mjs 180   sem o ScheduleModule
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { MongoMemoryServer } from 'mongodb-memory-server';

const require = createRequire(import.meta.url);
const SECONDS = Number(process.argv[2] ?? 180);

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
        fail(new Error(`seed falhou (${String(code)})`));
      }
    });
  });
}

const mongo = await MongoMemoryServer.create();

process.env.MONGODB_URI = mongo.getUri('azuos-env-idle');
process.env.NODE_ENV = 'production';
process.env.LOG_LEVEL = 'warn';
process.env.VERCEL = '1';
process.env.JWT_ACCESS_SECRET ??= 'idle-access-secret-0123456789';
process.env.JWT_REFRESH_SECRET ??= 'idle-refresh-secret-0123456789';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.APP_URL = 'http://localhost:5173';
process.env.UPLOAD_DIR = './storage/idle-uploads';
process.env.S3_BUCKET = '';
process.env.SMTP_HOST = '';
process.env.BREVO_API_KEY = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.XAI_API_KEY = '';
process.env.GOOGLE_MOCK = 'false';
process.env.WHATSAPP_MOCK = 'false';

const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module.js');
const app = await NestFactory.create(AppModule, { logger: ['error'] });

await app.init();

const start = process.cpuUsage();
const startedAt = Date.now();

await new Promise((done) => setTimeout(done, SECONDS * 1000));

const used = process.cpuUsage(start);
const elapsed = (Date.now() - startedAt) / 1000;
const cpuMs = (used.user + used.system) / 1000;

console.error(
  `parada por ${elapsed.toFixed(0)} s: ${cpuMs.toFixed(0)} ms de CPU ` +
    `(${(cpuMs / (elapsed / 60)).toFixed(0)} ms por minuto)`,
);

await app.close();
await mongo.stop();
process.exit(0);
