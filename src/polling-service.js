import cron from 'node-cron';
import ImapClient from './imap-client.js';
import DatabaseManager from './database.js';
import { logger } from './logger.js';

class EmailPollingService {
  constructor(db) {
    this.db = db;
    this.jobs = new Map();
    this.isPolling = false;
  }

  start() {
    const interval = process.env.POLL_INTERVAL || 5;
    const cronExpression = `*/${interval} * * * *`;

    logger.info(`Starting email polling service (every ${interval} minutes)`);

    this.job = cron.schedule(cronExpression, async () => {
      if (this.isPolling) {
        logger.warn('Previous polling still in progress, skipping...');
        return;
      }

      await this.pollAllAccounts();
    });

    this.job.start();
  }

  async pollAllAccounts() {
    this.isPolling = true;
    const accounts = this.db.getAllAccounts(true);

    if (accounts.length === 0) {
      logger.info('No enabled accounts to poll');
      this.isPolling = false;
      return;
    }

    logger.info(`Polling ${accounts.length} accounts...`);

    for (const account of accounts) {
      await this.pollAccount(account);
    }

    this.isPolling = false;
    logger.info('Polling cycle completed');
  }

  async pollAccount(account) {
    const client = new ImapClient({
      email: account.email,
      username: account.username,
      password: account.password,
      imapHost: account.imap_host,
      imapPort: account.imap_port,
      securityType: account.security_type
    });

    try {
      logger.info(`Polling account: ${account.email}`);
      await client.connect();
      logger.info(`Connected to IMAP server for ${account.email}`);

      const emails = await client.fetchEmails({
        unseenOnly: false,
        limit: 100
      });
      logger.info(`Fetch completed for ${account.email}, got ${emails.length} emails`);

      let newEmailCount = 0;

      for (const email of emails) {
        const result = this.db.addEmail({
          accountId: account.id,
          ...email
        });

        if (result.changes > 0) {
          newEmailCount++;
        }
      }

      this.db.updateAccountSync(account.id, new Date().toISOString());

      if (newEmailCount > 0) {
        logger.info(`Account ${account.email}: ${newEmailCount} new emails fetched`);
      } else {
        logger.debug(`Account ${account.email}: No new emails`);
      }

      await client.disconnect();
    } catch (err) {
      // 网络相关错误使用 debug 级别，避免日志污染
      if (err.code === 'ECONNREFUSED' ||
          err.code === 'ECONNRESET' ||
          err.code === 'ETIMEDOUT' ||
          err.code === 'ENOTFOUND' ||
          err.message.includes('network socket disconnected')) {
        logger.debug(`Network error for account ${account.email}: ${err.message}`);
      } else {
        logger.error(`Failed to poll account ${account.email}:`, err);
      }

      // 确保断开连接
      try {
        await client.disconnect();
      } catch (disconnectErr) {
        // 忽略断开连接时的错误
      }
    }
  }

  async syncAccountNow(accountId) {
    const account = this.db.getAccount(accountId);

    if (!account) {
      throw new Error(`Account ${accountId} not found`);
    }

    if (!account.enabled) {
      throw new Error(`Account ${accountId} is disabled`);
    }

    logger.info(`Manual sync triggered for account ${account.email}`);
    await this.pollAccount(account);
  }

  stop() {
    if (this.job) {
      this.job.stop();
      logger.info('Email polling service stopped');
    }
  }
}

export default EmailPollingService;
