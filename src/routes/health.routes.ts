import { Router } from 'express';
import { sql } from '../db/client.js';

const router = Router();

// Authenticated like everything else. Runs `select 1` so it doubles as a
// database keep-alive ping (Supabase free projects pause after ~1 week of
// database inactivity).
router.get('/api/health', async (_req, res) => {
  try {
    await sql`select 1`;
    res.json({ status: 'ok', db: 'up' });
  } catch (err) {
    console.error('Health check database failure:', err);
    res.status(503).json({ status: 'error', db: 'down' });
  }
});

export default router;
