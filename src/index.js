import 'dotenv/config';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import DatabaseManager from './database.js';
import ApiServer from './api-server.js';
import EmailPollingService from './polling-service.js';
import { logger } from './logger.js';

const DB_PATH = process.env.DB_PATH || './data/emails.db';
const PORT = process.env.PORT || 3000;

// Ensure directories exist
mkdirSync(dirname(DB_PATH), { recursive: true });
mkdirSync('./logs', { recursive: true });

async function start() {
  logger.info('Starting 2925 Email Service...');

  // Initialize components
  const db = new DatabaseManager(DB_PATH);
  await db.init();

  const pollingService = new EmailPollingService(db);
  const apiServer = new ApiServer(db, pollingService);

  // Start services
  apiServer.start(PORT);
  pollingService.start();

  logger.info('2925 Email Service started successfully');
  logger.info(`API available at http://localhost:${PORT}`);

  // Graceful shutdown
  const shutdown = async () => {
    logger.info('Shutting down...');

    pollingService.stop();
    apiServer.stop();
    await db.close();

    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch(err => {
  logger.error('Failed to start service:', err);
  process.exit(1);
});
