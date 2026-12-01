import path from 'path';
import { NativeConnection, Worker } from '@temporalio/worker';
import { config } from '../config/env';
import { logger } from '../config/logger';
import * as activities from './activities/supplierActivities';

export async function startWorker(): Promise<{
  worker: Worker;
  connection: NativeConnection;
  shutdown: () => Promise<void>;
}> {
  const connection = await NativeConnection.connect({
    address: config.TEMPORAL_ADDRESS,
  });

  const workflowsPath = path.join(__dirname, 'workflows');
  const worker = await Worker.create({
    connection,
    namespace: config.TEMPORAL_NAMESPACE,
    taskQueue: config.TEMPORAL_TASK_QUEUE,
    workflowsPath,
    activities,
  });

  logger.info('Temporal worker created', {
    address: config.TEMPORAL_ADDRESS,
    namespace: config.TEMPORAL_NAMESPACE,
    taskQueue: config.TEMPORAL_TASK_QUEUE,
    workflowsPath,
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info('Shutting down Temporal worker gracefully');
    worker.shutdown();
  };

  return { worker, connection, shutdown };
}

async function main(): Promise<void> {
  const { worker, connection, shutdown } = await startWorker();

  const handleSignal = (signal: NodeJS.Signals) => {
    logger.info('Received shutdown signal', { signal });
    void shutdown();
  };

  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);

  try {
    logger.info('Temporal worker polling task queue', {
      taskQueue: config.TEMPORAL_TASK_QUEUE,
    });
    await worker.run();
  } finally {
    await connection.close();
    logger.info('Temporal worker connection closed');
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    logger.error('Fatal Temporal worker error', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  });
}
