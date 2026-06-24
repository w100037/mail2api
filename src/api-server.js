import express from 'express';
import DatabaseManager from './database.js';
import EmailPollingService from './polling-service.js';
import ImapClient from './imap-client.js';
import { logger } from './logger.js';

class ApiServer {
  constructor(db, pollingService) {
    this.db = db;
    this.pollingService = pollingService;
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
  }

  setupMiddleware() {
    this.app.use(express.json());

    // 静态文件服务
    this.app.use(express.static('public'));

    this.app.use((req, res, next) => {
      logger.info(`${req.method} ${req.path}`);
      next();
    });
  }

  setupRoutes() {
    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });

    // Account management
    this.app.post('/api/accounts/test-connection', this.testConnection.bind(this));
    this.app.post('/api/accounts', this.addAccount.bind(this));
    this.app.get('/api/accounts', this.getAccounts.bind(this));
    this.app.get('/api/accounts/:id', this.getAccount.bind(this));
    this.app.delete('/api/accounts/:id', this.deleteAccount.bind(this));
    this.app.patch('/api/accounts/:id/toggle', this.toggleAccount.bind(this));
    this.app.post('/api/accounts/:id/sync', this.syncAccount.bind(this));

    // Email retrieval
    this.app.get('/api/emails', this.getEmails.bind(this));
    this.app.get('/api/emails/:id', this.getEmailById.bind(this));
    this.app.patch('/api/emails/:id/read', this.markEmailAsRead.bind(this));
    this.app.delete('/api/emails/:id', this.deleteEmail.bind(this));
    this.app.delete('/api/accounts/:id/emails', this.deleteAllEmailsByAccount.bind(this));

    // Statistics
    this.app.get('/api/stats', this.getStats.bind(this));

    // Error handling
    this.app.use((err, req, res, next) => {
      logger.error('API error:', err);
      res.status(500).json({
        success: false,
        error: err.message || 'Internal server error'
      });
    });

    this.app.use((req, res) => {
      res.status(404).json({
        success: false,
        error: 'Endpoint not found'
      });
    });
  }

  // Account handlers
  async testConnection(req, res) {
    const startTime = Date.now();

    try {
      const { email, username, password, imapHost, imapPort, securityType } = req.body;

      // Validate required fields
      if (!email || !password || !imapHost || !imapPort || !securityType) {
        return res.status(400).json({
          success: false,
          error: '缺少必填字段：邮箱地址、密码、IMAP服务器地址、端口号和连接安全类型均为必填项'
        });
      }

      // Validate port range
      const port = parseInt(imapPort);
      if (isNaN(port) || port < 1 || port > 65535) {
        return res.status(400).json({
          success: false,
          error: '端口号必须是1-65535之间的整数'
        });
      }

      // Validate security type
      if (!['SSL/TLS', 'STARTTLS'].includes(securityType)) {
        return res.status(400).json({
          success: false,
          error: '连接安全类型必须为 SSL/TLS 或 STARTTLS'
        });
      }

      // Mask email for logging (us***@domain.com)
      const maskedEmail = email.replace(/^(.{2}).*(@.*)$/, '$1***$2');

      logger.info(`[Connection Test] Started for ${maskedEmail} | Host: ${imapHost}:${port} | Security: ${securityType}`);

      // Create IMAP client and test connection
      const imapClient = new ImapClient({
        email,
        username: username || email,
        password,
        imapHost,
        imapPort: port,
        securityType
      });

      // Set timeout for connection test (5 seconds)
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('TIMEOUT')), 5000);
      });

      try {
        await Promise.race([
          imapClient.connect(),
          timeoutPromise
        ]);

        // Disconnect immediately after successful test
        await imapClient.disconnect();

        const elapsed = Date.now() - startTime;
        logger.info(`[Connection Test] Success for ${maskedEmail} | Elapsed: ${elapsed}ms`);

        res.json({
          success: true,
          message: '连接成功，认证通过'
        });

      } catch (error) {
        // Translate error to Chinese
        let errorMessage = this.translateImapError(error);
        const elapsed = Date.now() - startTime;

        logger.error(`[Connection Test] Failed for ${maskedEmail} | Error: ${error.message} | Elapsed: ${elapsed}ms`);

        res.status(400).json({
          success: false,
          error: errorMessage
        });
      }

    } catch (error) {
      const elapsed = Date.now() - startTime;
      logger.error(`[Connection Test] Exception | Error: ${error.message} | Elapsed: ${elapsed}ms`);

      res.status(500).json({
        success: false,
        error: '连接测试失败：' + error.message
      });
    }
  }

  translateImapError(error) {
    const errorMsg = error.message.toLowerCase();

    if (errorMsg.includes('timeout') || error.message === 'TIMEOUT') {
      return '超时：无法连接至服务器，请检查网络或服务器地址';
    }
    if (errorMsg.includes('auth') || errorMsg.includes('login') || errorMsg.includes('credentials')) {
      return '认证失败：邮箱地址或密码错误';
    }
    if (errorMsg.includes('econnrefused') || errorMsg.includes('refused')) {
      return '连接被拒绝：请检查服务器地址和端口';
    }
    if (errorMsg.includes('certificate') || errorMsg.includes('cert') || errorMsg.includes('tls')) {
      return '证书无效：连接不受信任';
    }
    if (errorMsg.includes('enotfound') || errorMsg.includes('getaddrinfo')) {
      return '域名解析失败：无法找到服务器地址';
    }
    if (errorMsg.includes('enetunreach') || errorMsg.includes('network')) {
      return '网络不可达：请检查网络连接';
    }
    if (errorMsg.includes('etimedout')) {
      return '连接超时：服务器无响应';
    }

    return '连接失败：' + error.message;
  }

  async addAccount(req, res) {
    try {
      const {
        email,
        username,
        password,
        imapHost,
        imapPort,
        securityType,
        displayName,
        pollInterval
      } = req.body;

      // Validate required fields
      if (!email || !password || !imapHost || !imapPort || !securityType) {
        return res.status(400).json({
          success: false,
          error: '缺少必填字段：邮箱地址、密码、IMAP服务器地址、端口号和连接安全类型均为必填项'
        });
      }

      // Validate email format (basic RFC 5322)
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({
          success: false,
          error: '邮箱地址格式不正确'
        });
      }

      // Validate port range
      const port = parseInt(imapPort);
      if (isNaN(port) || port < 1 || port > 65535) {
        return res.status(400).json({
          success: false,
          error: '端口号必须是1-65535之间的整数'
        });
      }

      // Validate security type
      if (!['SSL/TLS', 'STARTTLS'].includes(securityType)) {
        return res.status(400).json({
          success: false,
          error: '连接安全类型必须为 SSL/TLS 或 STARTTLS'
        });
      }

      // Validate poll interval if provided
      if (pollInterval !== undefined && pollInterval !== null && pollInterval !== '') {
        const interval = parseInt(pollInterval);
        if (isNaN(interval) || interval <= 0) {
          return res.status(400).json({
            success: false,
            error: '轮询间隔必须为正整数'
          });
        }
      }

      // Validate IMAP host format (no protocol prefix)
      if (imapHost.includes('://')) {
        return res.status(400).json({
          success: false,
          error: 'IMAP服务器地址不应包含协议头（如 https:// 或 imap://），请只输入域名或IP地址'
        });
      }

      const result = this.db.addAccount({
        email,
        username: username || email,
        password,
        imapHost,
        imapPort: port,
        securityType,
        displayName,
        pollInterval: pollInterval || null
      });

      res.status(201).json({
        success: true,
        data: { id: result.lastInsertRowid, email }
      });
    } catch (err) {
      if (err.message.includes('UNIQUE constraint')) {
        return res.status(409).json({
          success: false,
          error: '该邮箱账号已存在'
        });
      }
      logger.error('Add account error:', err);
      res.status(500).json({
        success: false,
        error: '添加账号失败：' + err.message
      });
    }
  }

  getAccounts(req, res) {
    const accounts = this.db.getAllAccounts().map(acc => ({
      id: acc.id,
      email: acc.email,
      display_name: acc.display_name,
      imap_host: acc.imap_host,
      imap_port: acc.imap_port,
      security_type: acc.security_type,
      enabled: acc.enabled === 1,
      email_count: this.db.getEmailCount(acc.id),
      last_sync: acc.last_sync,
      created_at: acc.created_at
    }));

    res.json({
      success: true,
      data: accounts
    });
  }

  getAccount(req, res) {
    const account = this.db.getAccount(req.params.id);

    if (!account) {
      return res.status(404).json({
        success: false,
        error: 'Account not found'
      });
    }

    res.json({
      success: true,
      data: {
        id: account.id,
        email: account.email,
        enabled: account.enabled === 1,
        last_sync: account.last_sync,
        created_at: account.created_at
      }
    });
  }

  deleteAccount(req, res) {
    const result = this.db.deleteAccount(req.params.id);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        error: 'Account not found'
      });
    }

    res.json({
      success: true,
      message: 'Account deleted'
    });
  }

  toggleAccount(req, res) {
    const { enabled } = req.body;

    if (enabled === undefined) {
      return res.status(400).json({
        success: false,
        error: 'enabled field is required'
      });
    }

    const result = this.db.toggleAccount(req.params.id, enabled);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        error: 'Account not found'
      });
    }

    res.json({
      success: true,
      message: `Account ${enabled ? 'enabled' : 'disabled'}`
    });
  }

  async syncAccount(req, res) {
    try {
      await this.pollingService.syncAccountNow(req.params.id);
      res.json({
        success: true,
        message: 'Sync completed'
      });
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err.message
      });
    }
  }

  // Email handlers
  getEmails(req, res) {
    const filters = {
      accountId: req.query.account_id ? parseInt(req.query.account_id) : undefined,
      from: req.query.from,
      subject: req.query.subject,
      isRead: req.query.is_read !== undefined ? req.query.is_read === 'true' : undefined,
      startDate: req.query.start_date,
      endDate: req.query.end_date,
      limit: req.query.limit ? parseInt(req.query.limit) : 50,
      offset: req.query.offset ? parseInt(req.query.offset) : 0
    };

    const emails = this.db.getEmails(filters).map(email => ({
      ...email,
      attachments: JSON.parse(email.attachments),
      raw_headers: JSON.parse(email.raw_headers),
      is_read: email.is_read === 1
    }));

    res.json({
      success: true,
      data: emails,
      pagination: {
        limit: filters.limit,
        offset: filters.offset,
        total: this.db.getEmailCount(filters.accountId)
      }
    });
  }

  getEmailById(req, res) {
    const email = this.db.getEmailById(req.params.id);

    if (!email) {
      return res.status(404).json({
        success: false,
        error: 'Email not found'
      });
    }

    res.json({
      success: true,
      data: {
        ...email,
        attachments: JSON.parse(email.attachments),
        raw_headers: JSON.parse(email.raw_headers),
        is_read: email.is_read === 1
      }
    });
  }

  markEmailAsRead(req, res) {
    const { is_read } = req.body;

    if (is_read === undefined) {
      return res.status(400).json({
        success: false,
        error: 'is_read field is required'
      });
    }

    const result = this.db.markAsRead(req.params.id, is_read);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        error: 'Email not found'
      });
    }

    res.json({
      success: true,
      message: `Email marked as ${is_read ? 'read' : 'unread'}`
    });
  }

  deleteEmail(req, res) {
    const result = this.db.deleteEmail(req.params.id);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        error: 'Email not found'
      });
    }

    res.json({
      success: true,
      message: 'Email deleted'
    });
  }

  deleteAllEmailsByAccount(req, res) {
    try {
      const accountId = parseInt(req.params.id);
      const account = this.db.getAccount(accountId);

      if (!account) {
        return res.status(404).json({
          success: false,
          error: '账号不存在'
        });
      }

      const result = this.db.deleteAllEmailsByAccount(accountId);

      logger.info(`[Delete All Emails] Account ${account.email.replace(/^(.{2}).*(@.*)$/, '$1***$2')} | Deleted: ${result.changes} emails`);

      res.json({
        success: true,
        message: `成功删除 ${result.changes} 封邮件`,
        data: { deleted_count: result.changes }
      });
    } catch (error) {
      logger.error('Delete all emails error:', error);
      res.status(500).json({
        success: false,
        error: '删除失败：' + error.message
      });
    }
  }

  // Statistics
  getStats(req, res) {
    const accounts = this.db.getAllAccounts();
    const totalEmails = this.db.getEmailCount();

    const accountStats = accounts.map(acc => ({
      id: acc.id,
      email: acc.email,
      enabled: acc.enabled === 1,
      email_count: this.db.getEmailCount(acc.id),
      last_sync: acc.last_sync
    }));

    res.json({
      success: true,
      data: {
        total_accounts: accounts.length,
        enabled_accounts: accounts.filter(a => a.enabled === 1).length,
        total_emails: totalEmails,
        accounts: accountStats
      }
    });
  }

  start(port) {
    this.server = this.app.listen(port, () => {
      logger.info(`API server running on port ${port}`);
    });
  }

  stop() {
    if (this.server) {
      this.server.close(() => {
        logger.info('API server stopped');
      });
    }
  }
}

export default ApiServer;
