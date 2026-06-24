import Imap from 'imap';
import { simpleParser } from 'mailparser';
import { logger } from './logger.js';

class ImapClient {
  constructor(config) {
    // Support both new generic format and legacy format
    const useStartTls = config.securityType === 'STARTTLS';

    this.config = {
      user: config.username || config.email,
      password: config.password,
      host: config.imapHost || config.host || process.env.IMAP_HOST || 'imap.2925.com',
      port: config.imapPort || config.port || parseInt(process.env.IMAP_PORT) || (useStartTls ? 143 : 993),
      tls: !useStartTls,
      tlsOptions: {
        rejectUnauthorized: false,
        minVersion: 'TLSv1',
        maxVersion: 'TLSv1.3',
        ciphers: 'ALL'
      },
      connTimeout: 30000,
      authTimeout: 30000
    };
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.imap = new Imap(this.config);

      const timeout = setTimeout(() => {
        this.imap.destroy();
        reject(new Error('Connection timeout after 30 seconds'));
      }, 30000);

      this.imap.once('ready', () => {
        clearTimeout(timeout);
        logger.info(`IMAP connected: ${this.config.user}`);
        resolve();
      });

      this.imap.once('error', (err) => {
        clearTimeout(timeout);
        logger.debug(`IMAP connection failed for ${this.config.user}: ${err.message}`);
        reject(err);
      });

      this.imap.once('end', () => {
        clearTimeout(timeout);
      });

      try {
        this.imap.connect();
      } catch (err) {
        clearTimeout(timeout);
        reject(err);
      }
    });
  }

  async fetchEmails(options = {}) {
    const mailbox = options.mailbox || 'INBOX';
    const limit = options.limit || 50;
    const unseenOnly = options.unseenOnly || false;

    return new Promise((resolve, reject) => {
      this.imap.openBox(mailbox, false, (err, box) => {
        if (err) {
          logger.error(`Failed to open mailbox ${mailbox}:`, err);
          return reject(err);
        }

        const totalMessages = box.messages.total;
        logger.info(`Total messages in ${mailbox}: ${totalMessages}`);

        if (totalMessages === 0) {
          logger.info(`No messages in ${mailbox} for ${this.config.user}`);
          return resolve([]);
        }

        // 使用序列号范围而不是搜索
        const start = Math.max(1, totalMessages - limit + 1);
        const end = totalMessages;
        const fetchRange = `${start}:${end}`;

        logger.info(`Fetching messages ${fetchRange} (${limit} most recent)`);

        const emails = [];
        const parsePromises = [];
        const fetch = this.imap.seq.fetch(fetchRange, {
          bodies: '',
          struct: true
        });

        fetch.on('message', (msg, seqno) => {
          let buffer = '';

          msg.on('body', (stream) => {
            stream.on('data', (chunk) => {
              buffer += chunk.toString('utf8');
            });
          });

          msg.once('end', () => {
            const parsePromise = simpleParser(buffer)
              .then((parsed) => {
                const emailData = {
                  messageId: parsed.messageId || `${Date.now()}-${seqno}`,
                  subject: parsed.subject || '(No Subject)',
                  from: this.extractAddress(parsed.from),
                  to: this.extractAddress(parsed.to),
                  cc: this.extractAddress(parsed.cc),
                  date: parsed.date ? parsed.date.toISOString() : new Date().toISOString(),
                  bodyText: parsed.text || '',
                  bodyHtml: parsed.html || '',
                  attachments: this.extractAttachments(parsed.attachments),
                  headers: parsed.headers ? Object.fromEntries(parsed.headers) : {}
                };

                emails.push(emailData);
              })
              .catch((err) => {
                logger.error('Failed to parse email:', err);
              });

            parsePromises.push(parsePromise);
          });
        });

        fetch.once('error', (err) => {
          logger.error('Fetch error:', err);
          reject(err);
        });

        fetch.once('end', async () => {
          try {
            // 等待所有邮件解析完成
            await Promise.all(parsePromises);
            logger.info(`Fetched ${emails.length} emails for ${this.config.user}`);
            resolve(emails);
          } catch (err) {
            logger.error('Failed to parse emails:', err);
            reject(err);
          }
        });
      });
    });
  }

  extractAddress(addressObj) {
    if (!addressObj) return null;
    if (Array.isArray(addressObj.value)) {
      return addressObj.value.map(a => a.address).join(', ');
    }
    return addressObj.text || null;
  }

  extractAttachments(attachments) {
    if (!attachments || attachments.length === 0) return [];

    return attachments.map(att => ({
      filename: att.filename,
      contentType: att.contentType,
      size: att.size,
      checksum: att.checksum
    }));
  }

  async disconnect() {
    return new Promise((resolve) => {
      if (this.imap && this.imap.state !== 'disconnected') {
        // Set timeout for disconnect (3 seconds)
        const disconnectTimeout = setTimeout(() => {
          logger.warn(`IMAP disconnect timeout for ${this.config.user}, forcing close`);
          if (this.imap) {
            this.imap.destroy();
          }
          resolve();
        }, 3000);

        this.imap.once('end', () => {
          clearTimeout(disconnectTimeout);
          logger.info(`IMAP disconnected: ${this.config.user}`);
          resolve();
        });

        this.imap.once('error', () => {
          clearTimeout(disconnectTimeout);
          resolve();
        });

        this.imap.end();
      } else {
        resolve();
      }
    });
  }
}

export default ImapClient;
