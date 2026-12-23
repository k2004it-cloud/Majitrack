import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from './index.js';

describe('Majitrack API', () => {
  it('reports health and database connectivity', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.database).toBe('connected');
  });

  it('requires authentication for protected account data', async () => {
    const response = await request(app).get('/api/account');
    expect(response.status).toBe(401);
  });

  it('returns a controlled error for unknown API routes', async () => {
    const response = await request(app).get('/api/not-a-real-route');
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('API route not found');
  });
});
