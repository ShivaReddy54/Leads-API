import express from 'express';
import { configureApp } from './src/application.js';

const app = configureApp(express());

// On Vercel the app is imported as a serverless function — never bind a port there.
if (process.env.VERCEL !== '1') {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => {
    console.log(`leads-api listening on http://localhost:${port}`);
  });
}

export default app;
