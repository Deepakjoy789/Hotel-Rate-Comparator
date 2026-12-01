import { config } from './config/env';
import { logger } from './config/logger';
import { createApp } from './app';

async function startServer(): Promise<void> {
  const { app, orchestrator } = createApp();

  const server = app.listen(config.PORT, () => {
    logger.info('Backend HTTP server listening', {
      port: config.PORT,
      temporalAddress: config.TEMPORAL_ADDRESS,
      taskQueue: config.TEMPORAL_TASK_QUEUE,
    });
  });

  const shutdown = async (signal: NodeJS.Signals) => {
    logger.info('Shutting down backend HTTP server', { signal });
    server.close(async () => {
      await orchestrator.close();
      logger.info('Backend server closed cleanly');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((error: unknown) => {
  logger.error('Failed to start backend server', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
