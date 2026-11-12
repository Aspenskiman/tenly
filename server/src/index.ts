import 'dotenv/config';
import { initSentry, captureException, flushSentry } from './lib/sentry.js';
import { assertBillingConfig } from './lib/config.js';
import { createApp } from './app.js';
import { prisma } from './lib/prisma.js';
import { startScheduler } from './services/schedulerService.js';

initSentry();
assertBillingConfig();

const PORT = process.env.PORT ?? 3000;
const app = createApp();

const server = app.listen(PORT, () => {
  console.log(`Tenly server running on port ${PORT}`);
  startScheduler();
});

// Graceful shutdown: stop taking connections, let in-flight requests finish
// (10 s cap), close the DB pool, flush Sentry, exit.
let shuttingDown = false;
async function shutdown(signal: string, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] ${signal} received`);
  const forceExit = setTimeout(() => {
    console.error('[shutdown] forced exit after 10s');
    process.exit(1);
  }, 10_000).unref();

  server.close(async () => {
    try {
      await prisma.$disconnect();
      await flushSentry();
    } finally {
      clearTimeout(forceExit);
      process.exit(code);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
  captureException(reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
  captureException(err);
  shutdown('uncaughtException', 1);
});
