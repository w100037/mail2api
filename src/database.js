import initSqlJs from 'sql.js';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';

class DatabaseManager {
  constructor(dbPath) {
    this.dbPath = dbPath;
    const dbDir = dirname(dbPath);
    if (!existsSync(dbDir)) {
      mkdirSync(dbDir, { recursive: true });
    }
  }

  async init() {
    const SQL = await initSqlJs();

    if (existsSync(this.dbPath)) {
      const buffer = readFileSync(this.dbPath);
      this.db = new SQL.Database(buffer);
    } else {
      this.db = new SQL.Database();
    }

    this.initTables();
    this.save();
  }

  initTables() {
    // Only create tables if they don't exist
    this.db.run(`
      CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        username TEXT NOT NULL,
        password TEXT NOT NULL,
        imap_host TEXT NOT NULL,
        imap_port INTEGER NOT NULL,
        security_type TEXT NOT NULL CHECK(security_type IN ('SSL/TLS', 'STARTTLS')),
        display_name TEXT,
        enabled INTEGER DEFAULT 1,
        poll_interval INTEGER,
        last_sync TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS emails (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL,
        message_id TEXT NOT NULL,
        subject TEXT,
        from_address TEXT,
        to_address TEXT,
        cc TEXT,
        date TEXT,
        body_text TEXT,
        body_html TEXT,
        attachments TEXT,
        raw_headers TEXT,
        is_read INTEGER DEFAULT 0,
        received_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
        UNIQUE(account_id, message_id)
      )
    `);

    this.db.run('CREATE INDEX IF NOT EXISTS idx_emails_account ON emails(account_id)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_emails_date ON emails(date DESC)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_emails_from ON emails(from_address)');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_emails_read ON emails(is_read)');
  }

  save() {
    const data = this.db.export();
    const buffer = Buffer.from(data);
    writeFileSync(this.dbPath, buffer);
  }

  // Account operations
  addAccount(accountData) {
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
      } = accountData;

      // Set default username to email if not provided
      const actualUsername = username || email;
      // Set default display name to email prefix if not provided
      const actualDisplayName = displayName || email.split('@')[0];

      this.db.run(
        `INSERT INTO accounts (
          email, username, password, imap_host, imap_port,
          security_type, display_name, poll_interval
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          email,
          actualUsername,
          password,
          imapHost,
          imapPort,
          securityType,
          actualDisplayName,
          pollInterval || null
        ]
      );
      this.save();
      const result = this.db.exec('SELECT last_insert_rowid() as id');
      return { lastInsertRowid: result[0].values[0][0], changes: 1 };
    } catch (err) {
      if (err.message.includes('UNIQUE constraint')) {
        throw new Error('UNIQUE constraint failed');
      }
      throw err;
    }
  }

  getAccount(id) {
    const result = this.db.exec('SELECT * FROM accounts WHERE id = ?', [id]);
    if (result.length === 0) return null;
    return this.rowToObject(result[0]);
  }

  getAllAccounts(enabledOnly = false) {
    const sql = enabledOnly
      ? 'SELECT * FROM accounts WHERE enabled = 1'
      : 'SELECT * FROM accounts';
    const result = this.db.exec(sql);
    if (result.length === 0) return [];
    return this.rowsToObjects(result[0]);
  }

  updateAccountSync(id, timestamp) {
    this.db.run(
      'UPDATE accounts SET last_sync = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [timestamp, id]
    );
    this.save();
    return { changes: this.db.getRowsModified() };
  }

  deleteAccount(id) {
    this.db.run('DELETE FROM accounts WHERE id = ?', [id]);
    this.save();
    return { changes: this.db.getRowsModified() };
  }

  toggleAccount(id, enabled) {
    this.db.run(
      'UPDATE accounts SET enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [enabled ? 1 : 0, id]
    );
    this.save();
    return { changes: this.db.getRowsModified() };
  }

  // Email operations
  addEmail(emailData) {
    try {
      this.db.run(
        `INSERT INTO emails (
          account_id, message_id, subject, from_address, to_address,
          cc, date, body_text, body_html, attachments, raw_headers
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          emailData.accountId,
          emailData.messageId,
          emailData.subject,
          emailData.from,
          emailData.to,
          emailData.cc,
          emailData.date,
          emailData.bodyText,
          emailData.bodyHtml,
          JSON.stringify(emailData.attachments || []),
          JSON.stringify(emailData.headers || {})
        ]
      );
      this.save();
      return { changes: 1 };
    } catch (err) {
      if (err.message.includes('UNIQUE constraint')) {
        return { changes: 0 };
      }
      throw err;
    }
  }

  getEmails(filters = {}) {
    const conditions = [];
    const params = [];

    if (filters.accountId) {
      conditions.push('account_id = ?');
      params.push(filters.accountId);
    }

    if (filters.from) {
      conditions.push('from_address LIKE ?');
      params.push(`%${filters.from}%`);
    }

    if (filters.subject) {
      conditions.push('subject LIKE ?');
      params.push(`%${filters.subject}%`);
    }

    if (filters.isRead !== undefined) {
      conditions.push('is_read = ?');
      params.push(filters.isRead ? 1 : 0);
    }

    if (filters.startDate) {
      conditions.push('date >= ?');
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push('date <= ?');
      params.push(filters.endDate);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const limit = filters.limit || 50;
    const offset = filters.offset || 0;

    const sql = `
      SELECT * FROM emails
      ${whereClause}
      ORDER BY date DESC
      LIMIT ? OFFSET ?
    `;

    const result = this.db.exec(sql, [...params, limit, offset]);
    if (result.length === 0) return [];
    return this.rowsToObjects(result[0]);
  }

  getEmailById(id) {
    const result = this.db.exec('SELECT * FROM emails WHERE id = ?', [id]);
    if (result.length === 0) return null;
    return this.rowToObject(result[0]);
  }

  markAsRead(id, isRead = true) {
    this.db.run(
      'UPDATE emails SET is_read = ? WHERE id = ?',
      [isRead ? 1 : 0, id]
    );
    this.save();
    return { changes: this.db.getRowsModified() };
  }

  getEmailCount(accountId) {
    const sql = accountId
      ? 'SELECT COUNT(*) as count FROM emails WHERE account_id = ?'
      : 'SELECT COUNT(*) as count FROM emails';

    const params = accountId ? [accountId] : [];
    const result = this.db.exec(sql, params);
    return result[0].values[0][0];
  }

  deleteEmail(id) {
    this.db.run('DELETE FROM emails WHERE id = ?', [id]);
    this.save();
    return { changes: this.db.getRowsModified() };
  }

  deleteAllEmailsByAccount(accountId) {
    const countResult = this.db.exec('SELECT COUNT(*) as count FROM emails WHERE account_id = ?', [accountId]);
    const count = countResult[0].values[0][0];

    this.db.run('DELETE FROM emails WHERE account_id = ?', [accountId]);
    this.save();

    return { changes: count };
  }

  close() {
    if (this.db) {
      this.save();
      this.db.close();
    }
  }

  // Helper methods
  rowToObject(result) {
    if (!result.values || result.values.length === 0) return null;
    const obj = {};
    result.columns.forEach((col, idx) => {
      obj[col] = result.values[0][idx];
    });
    return obj;
  }

  rowsToObjects(result) {
    if (!result.values || result.values.length === 0) return [];
    return result.values.map(row => {
      const obj = {};
      result.columns.forEach((col, idx) => {
        obj[col] = row[idx];
      });
      return obj;
    });
  }
}

export default DatabaseManager;
