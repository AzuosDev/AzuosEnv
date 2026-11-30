/**
 * Diagnóstico do bucket de anexos: grava, lê e apaga um arquivo de teste com as
 * variáveis S3_* do backend/.env e imprime o erro real do provedor (B2, R2, S3).
 *
 * Uso: node scripts/check-storage.mjs
 */
import { config } from 'dotenv';
import { randomUUID } from 'node:crypto';

config();

const bucket = process.env.S3_BUCKET;

if (!bucket) {
  console.error('S3_BUCKET vazio no .env — preencha as seis variáveis S3_* e rode de novo.');
  process.exit(1);
}

const endpoint = process.env.S3_ENDPOINT || '';
const region = process.env.S3_REGION || 'auto';
const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? 'true') !== 'false';

console.log(`bucket=${bucket} endpoint=${endpoint || '(padrão AWS)'} region=${region} pathStyle=${forcePathStyle}`);

const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = await import(
  '@aws-sdk/client-s3'
);

const client = new S3Client({
  region,
  forcePathStyle,
  ...(endpoint ? { endpoint } : {}),
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
  },
});

const key = `diagnostico/${randomUUID()}.txt`;
const body = Buffer.from('azuos env storage check');

async function step(label, run) {
  try {
    await run();
    console.log(`ok   ${label}`);
  } catch (error) {
    console.error(`FALHOU ${label}`);
    console.error(`  motivo: ${error?.name ?? error?.Code ?? 'desconhecido'}`);
    console.error(`  mensagem: ${error?.message ?? String(error)}`);
    console.error(`  http: ${error?.$metadata?.httpStatusCode ?? '-'}`);
    process.exit(1);
  }
}

await step('gravar', () =>
  client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: 'text/plain',
      ContentLength: body.length,
    }),
  ),
);

await step('ler', async () => {
  const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const text = await object.Body.transformToString();

  if (text !== body.toString()) {
    throw new Error('conteúdo lido diferente do gravado');
  }
});

await step('apagar', () => client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })));

console.log('bucket configurado corretamente.');
