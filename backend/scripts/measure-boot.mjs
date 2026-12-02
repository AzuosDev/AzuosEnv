/**
 * Mede o custo de CPU do cold start da funcao da Vercel. Uma medicao por
 * processo (cold start de verdade); o runner faz a media de N execucoes.
 *
 *   node scripts/measure-boot.mjs 5          bundle: carga + createHandler
 *   BUNDLE=... node scripts/measure-boot.mjs 9   outro arquivo de bundle (A/B)
 *   node scripts/measure-boot.mjs 5 split    dist/: create + configure + init
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SELF = fileURLToPath(import.meta.url);

function cpuMs(from) {
  const d = process.cpuUsage(from);

  return (d.user + d.system) / 1000;
}

function phase() {
  const cpu = process.cpuUsage();
  const at = performance.now();

  return () => ({ cpu: cpuMs(cpu), ms: performance.now() - at });
}

async function childBundle() {
  const all = phase();
  const load = phase();
  const { createHandler } = require(process.env.BUNDLE ?? '../dist-vercel/serverless.cjs');
  const loaded = load();
  const boot = phase();
  await createHandler();

  return { load: loaded, boot: boot(), total: all() };
}

async function childSplit() {
  const all = phase();
  const load = phase();
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('../dist/app.module.js');
  const { configureApp } = require('../dist/app.setup.js');
  const { Logger } = require('nestjs-pino');
  const loaded = load();

  const create = phase();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const created = create();

  const configure = phase();
  app.useLogger(app.get(Logger));
  configureApp(app);
  const configured = configure();

  const init = phase();
  await app.init();

  return {
    load: loaded,
    create: created,
    configure: configured,
    init: init(),
    total: all(),
  };
}

async function child(mode) {
  const result = mode === 'split' ? await childSplit() : await childBundle();

  process.stdout.write(`__RESULT__${JSON.stringify(result)}\n`);
  process.exit(0);
}

function runner(times, mode) {
  const runs = [];

  for (let i = 0; i < times; i += 1) {
    const out = spawnSync(process.execPath, [SELF, '--child', mode], {
      encoding: 'utf8',
      env: process.env,
    });
    const line = (out.stdout + out.stderr)
      .split('\n')
      .find((l) => l.startsWith('__RESULT__'));

    if (!line) {
      console.error(out.stdout, out.stderr);
      process.exit(1);
    }

    runs.push(JSON.parse(line.slice('__RESULT__'.length)));
  }

  const keys = Object.keys(runs[0]);
  const avg = (key, field) => runs.reduce((sum, r) => sum + r[key][field], 0) / runs.length;

  console.log(`boot (${mode}), media de ${runs.length} execucoes:`);

  for (const key of keys) {
    console.log(
      `${key.padEnd(10)} cpu ${avg(key, 'cpu').toFixed(0).padStart(6)} ms   wall ${avg(key, 'ms').toFixed(0).padStart(6)} ms`,
    );
  }
}

const childIndex = process.argv.indexOf('--child');

if (childIndex >= 0) {
  await child(process.argv[childIndex + 1] ?? 'bundle');
} else {
  runner(Number(process.argv[2] ?? 5), process.argv[3] ?? 'bundle');
}
