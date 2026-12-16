import request from 'supertest';
import { JobsService } from '../src/modules/jobs/jobs.service';
import { createTestApp, TestApp } from './utils/e2e-app';

const SECRET = 'test-jobs-secret';

describe('POST /api/v1/jobs/tick', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.clearDatabase();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('runs the due jobs with the right secret', async () => {
    const response = await request(ctx.httpServer as never)
      .post('/api/v1/jobs/tick')
      .set('x-jobs-secret', SECRET)
      .expect(201);

    const names = (response.body.ran as { name: string }[]).map((job) => job.name);

    expect(names).toEqual(ctx.app.get(JobsService).names());
    expect(response.body.waiting).toEqual([]);
    expect(response.body.ran.every((job: { error?: string }) => !job.error)).toBe(true);
  });

  it('accepts the secret as a bearer token too', async () => {
    await request(ctx.httpServer as never)
      .post('/api/v1/jobs/tick')
      .set('authorization', `Bearer ${SECRET}`)
      .expect(201);
  });

  it('refuses a wrong secret', async () => {
    const response = await request(ctx.httpServer as never)
      .post('/api/v1/jobs/tick')
      .set('x-jobs-secret', 'errado')
      .expect(403);

    expect(response.body).toEqual({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: expect.any(String),
    });
  });

  it('refuses a request with no secret', async () => {
    await request(ctx.httpServer as never)
      .post('/api/v1/jobs/tick')
      .expect(403);
  });

  it('skips the jobs that are not due yet on the next tick', async () => {
    await request(ctx.httpServer as never)
      .post('/api/v1/jobs/tick')
      .set('x-jobs-secret', SECRET)
      .expect(201);

    const second = await request(ctx.httpServer as never)
      .post('/api/v1/jobs/tick')
      .set('x-jobs-secret', SECRET)
      .expect(201);

    const waiting = (second.body.waiting as { name: string }[]).map((job) => job.name);

    // De hora em hora e diários esperam; os de todo tique rodam de novo.
    expect(waiting).toEqual(['calendar-sync', 'recurrence', 'trash-purge']);
    expect((second.body.ran as { name: string }[]).map((job) => job.name)).toEqual([
      'webhooks',
      'notifications',
      'automations',
      'whatsapp-connections',
      'wa-alerts',
    ]);
  });
});
