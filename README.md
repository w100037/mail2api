# 2925 Email Service

Multi-account IMAP email management system with REST API and web interface for managing 2925mail.com accounts (or any IMAP-compatible email provider).

## Features

- **Multi-account Management** - Manage multiple email accounts from a single interface
- **IMAP Protocol** - Standards-compliant IMAP client with TLS/STARTTLS support
- **Automatic Sync** - Scheduled polling with configurable intervals (default: 5 minutes)
- **REST API** - 11 HTTP endpoints for programmatic access
- **Web Interface** - Modern, responsive UI for managing accounts and viewing emails
- **SQLite Storage** - Lightweight database using sql.js (no native dependencies)
- **Structured Logging** - Winston-based logging with configurable levels

## Technology Stack

**Backend:**
- Node.js 22+ (ES modules)
- Express 4.18 - Web framework
- imap 0.8.19 - IMAP protocol client
- mailparser 3.6.5 - Email parsing (headers, body, attachments)
- sql.js 1.10.3 - SQLite WebAssembly (no C++ compilation required)
- node-cron 3.0.3 - Scheduled tasks
- winston 3.11.0 - Logging framework

**Frontend:**
- Vanilla JavaScript (ES6+)
- Modern CSS3
- No build tooling required

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Copy the example configuration:

```bash
cp .env.example .env
```

Edit `.env` to customize settings:

```env
PORT=2925                      # API and web interface port
IMAP_HOST=imap.2925mail.com    # Default IMAP server (can be overridden per account)
IMAP_PORT=993                  # Default IMAP port
IMAP_TLS=true                  # Default TLS setting
DB_PATH=./data/emails.db       # SQLite database file path
POLL_INTERVAL=5                # Auto-sync interval in minutes
LOG_LEVEL=info                 # Log level: error|warn|info|debug
```

### 3. Start the Service

**Production mode:**
```bash
npm start
```

**Development mode (auto-reload on file changes):**
```bash
npm run dev
```

The service will start on port 2925 (or the port specified in `.env`).

### 4. Access the Web Interface

Open your browser and navigate to:

```
http://localhost:2925
```

### 5. Add Your First Account

1. Click **"Add Account"** button in the web interface
2. Fill in the account details:
   - Email address
   - Password
   - IMAP server (defaults to `imap.2925mail.com`)
   - Port (defaults to `993`)
   - Security type (`SSL/TLS` or `STARTTLS`)
3. Click **"Test Connection"** to verify credentials
4. Click **"Save"** to add the account
5. Click **"Sync"** to fetch emails

## Project Structure

```
2925email/
├── src/
│   ├── index.js           # Entry point, service initialization
│   ├── database.js        # DatabaseManager - SQLite operations
│   ├── api-server.js      # ApiServer - Express REST API + static files
│   ├── polling-service.js # EmailPollingService - Scheduled sync
│   ├── imap-client.js     # ImapClient - IMAP protocol handler
│   └── logger.js          # Winston logger configuration
├── public/
│   ├── index.html         # Web interface UI
│   └── app.js             # Web interface JavaScript
├── data/                  # Auto-created directory
│   └── emails.db          # SQLite database (gitignored)
├── logs/                  # Auto-created directory
│   ├── combined.log       # All log levels
│   └── error.log          # Error-level only
├── test-api.js            # API integration test
├── test-imap.js           # IMAP connection test tool
├── .env.example           # Environment configuration template
├── .env                   # Your local configuration (gitignored)
├── package.json           # Dependencies and scripts
└── CLAUDE.md              # Comprehensive technical documentation
```

## API Endpoints

### Health Check

```
GET /health
```

Returns service status.

### Account Management

```
POST   /api/accounts/test-connection  # Test IMAP connection before adding account
POST   /api/accounts                  # Add new account
GET    /api/accounts                  # List all accounts
GET    /api/accounts/:id              # Get account details
DELETE /api/accounts/:id              # Delete account
PATCH  /api/accounts/:id/toggle       # Enable/disable account
POST   /api/accounts/:id/sync         # Manually trigger sync
```

### Email Management

```
GET    /api/emails                    # List emails (with filtering and pagination)
GET    /api/emails/:id                # Get email details
PATCH  /api/emails/:id/read           # Mark email as read/unread
DELETE /api/emails/:id                # Delete email
DELETE /api/accounts/:id/emails       # Delete all emails for an account
```

### Statistics

```
GET    /api/stats                     # Get account and email statistics
```

See `API_EXAMPLES.md` for detailed request/response examples.

## Database Schema

**accounts table:**
- `id` - Auto-increment primary key
- `email` - Email address (unique)
- `username` - IMAP username (defaults to email)
- `password` - Password (stored in plaintext - encrypt for production)
- `imap_host` - IMAP server address
- `imap_port` - IMAP server port
- `security_type` - Connection security (`SSL/TLS` or `STARTTLS`)
- `display_name` - Optional display name
- `enabled` - Sync enabled flag (0/1)
- `poll_interval` - Account-specific poll interval (minutes, nullable)
- `last_sync` - Last successful sync timestamp
- `created_at` - Account creation timestamp

**emails table:**
- `id` - Auto-increment primary key
- `account_id` - Foreign key to accounts
- `message_id` - IMAP message ID
- `subject` - Email subject
- `from_address` - Sender email
- `from_name` - Sender name
- `to_address` - Recipient email(s)
- `date` - Email date
- `body_text` - Plain text body
- `body_html` - HTML body
- `attachments` - JSON array of attachment metadata
- `raw_headers` - JSON object of all headers
- `is_read` - Read status (0/1)
- `received_at` - Database insertion timestamp

**Indexes:**
- `idx_emails_account` on `emails(account_id)`
- `idx_emails_date` on `emails(date DESC)`
- `idx_emails_read` on `emails(is_read)`
- Unique constraint on `emails(account_id, message_id)`

## Testing

### API Integration Test

Tests health check, accounts endpoint, emails endpoint, and stats:

```bash
node test-api.js
```

### IMAP Connection Test

Diagnose IMAP connectivity issues before adding accounts:

```bash
node test-imap.js your-email@2925mail.com your-password
```

This will:
1. Test connection to the IMAP server
2. Attempt authentication
3. Fetch up to 5 recent emails
4. Display results and disconnect

## Troubleshooting

### IMAP Connection Failures

**Error:** `Client network socket disconnected before secure TLS connection was established`

**Causes:**
1. No accounts added yet (polling runs but finds no accounts - safe to ignore)
2. Incorrect IMAP server address (verify `IMAP_HOST` in `.env`)
3. Network/firewall blocking the port
4. Invalid credentials

**Debug Steps:**
```bash
# Test IMAP directly
node test-imap.js email@2925mail.com password

# Check port connectivity (PowerShell)
Test-NetConnection -ComputerName imap.2925mail.com -Port 993

# Enable debug logging
# In .env: LOG_LEVEL=debug
```

### Database Not Persisting

**Symptom:** Data disappears after restart

**Cause:** Forgot to call `db.save()` after mutations

**Solution:** Review `src/database.js` - all write operations must call `this.save()`

### Polling Not Working

**Debug Steps:**
1. Check logs: `Get-Content logs/combined.log -Tail 50`
2. Verify accounts are enabled: `curl http://localhost:2925/api/accounts`
3. Manually trigger sync: `curl -X POST http://localhost:2925/api/accounts/1/sync`
4. Reduce interval temporarily: set `POLL_INTERVAL=1` in `.env`

See `TROUBLESHOOTING.md` for comprehensive troubleshooting guidance.

## Configuration

### Environment Variables

All configuration is done via `.env` file:

- `PORT` - HTTP server port (default: `2925`)
- `NODE_ENV` - Environment (`development` or `production`)
- `IMAP_HOST` - Default IMAP server address
- `IMAP_PORT` - Default IMAP server port (default: `993`)
- `IMAP_TLS` - Enable TLS by default (default: `true`)
- `DB_PATH` - SQLite database file path (default: `./data/emails.db`)
- `POLL_INTERVAL` - Sync interval in minutes (default: `5`)
- `LOG_LEVEL` - Logging level: `error`, `warn`, `info`, `debug` (default: `info`)

### Per-Account Configuration

Each account can override the default IMAP settings when added via API or web interface:
- Custom IMAP host and port
- Custom security type (`SSL/TLS` or `STARTTLS`)
- Custom poll interval (overrides global `POLL_INTERVAL`)

## Security Considerations

**⚠️ Current State: Development/Internal Use Only**

This project is configured for development and internal use. **Do not expose to the public internet** without implementing the following security measures:

### Required for Production

1. **Password Encryption** - Passwords are stored as plaintext in the database. Implement encryption (e.g., `crypto.encrypt()` with a master key) before storing.

2. **API Authentication** - No authentication layer exists. Add JWT tokens or API keys to protect endpoints.

3. **HTTPS** - Use a reverse proxy (Nginx/Caddy) with TLS certificates. Do not expose the Node.js server directly.

4. **Rate Limiting** - Implement rate limiting (e.g., `express-rate-limit`) to prevent API abuse.

5. **Input Validation** - Basic validation exists, but enhance for production (e.g., strict email format validation, SQL injection prevention via parameterized queries).

6. **CORS** - Configure CORS policies if exposing API to external origins.

### Never Commit

- `.env` file (contains credentials)
- `data/*.db` files (contain passwords and email data)
- `logs/` directory

These paths are already in `.gitignore`.

## Architecture

### Service Layer Design

The application follows a modular service architecture with dependency injection:

```
index.js (entry point)
    ├─> DatabaseManager (database.js) - SQLite operations
    ├─> ApiServer (api-server.js) - REST API endpoints
    └─> EmailPollingService (polling-service.js) - Scheduled email sync
            └─> ImapClient (imap-client.js) - IMAP protocol handler
```

**Key Design Decisions:**

1. **sql.js over better-sqlite3** - Zero native dependencies, cross-platform compatibility. Trade-off: Manual `save()` required, entire DB in memory. Switch to better-sqlite3 or PostgreSQL if DB exceeds ~500MB.

2. **Polling over IMAP IDLE** - Simplicity and multi-account manageability. Trade-off: Email delivery latency (up to `POLL_INTERVAL` minutes).

3. **No Frontend Framework** - Single HTML file + single JS file for simplicity. Switch to React/Vue if complex state management is needed.

4. **Stateless IMAP Connections** - Each sync operation opens a new connection. Trade-off: Higher overhead but better error isolation per account.

See `CLAUDE.md` for comprehensive architectural documentation.

## Development

### Adding a New API Endpoint

1. Edit `src/api-server.js` → `setupRoutes()` method
2. Add database methods in `src/database.js` if needed
3. Follow the existing pattern for error handling and response format

### Modifying IMAP Fetch Logic

Edit `src/imap-client.js` → `fetchEmails()` method:
- Change search criteria: modify `imap.search()` call
- Extract additional fields: access `parsed` object properties (from mailparser)
- Filter messages: add logic after fetch, before returning

### Adjusting Polling Behavior

Edit `src/polling-service.js`:
- Change schedule: modify cron expression in `start()` method
- Add pre-sync hooks: insert logic before `this.syncAccount()`
- Handle sync errors differently: modify error handling in `syncAccount()`

## Performance

### Database

- **Engine:** SQLite (sql.js WebAssembly)
- **Indexes:** 4 optimized indexes for common queries
- **Capacity:** Suitable for small to medium scale (< 1M emails)

### API Response

- **Average response time:** < 50ms (local)
- **Pagination:** Default 50 records/page, configurable via `limit` query param
- **Concurrency:** Supports multiple simultaneous client connections

### Polling Efficiency

- **Interval:** 5 minutes (configurable)
- **Timeout:** 30 seconds per connection/authentication
- **Failure handling:** Isolated per account, automatic retry on next poll

## License

MIT

## Contributing

This project follows a modular architecture. When adding features:

1. Maintain immutability - never mutate objects in-place
2. Use constructor injection for dependencies
3. Follow existing error handling patterns (try-catch with Winston logging)
4. Add tests for new features (see `test-api.js` and `test-imap.js` as examples)
5. Update `CLAUDE.md` if architecture changes

## Support

For issues, refer to:
- `CLAUDE.md` - Comprehensive technical documentation
- `TROUBLESHOOTING.md` - Common issues and solutions
- `API_EXAMPLES.md` - API usage examples
- `WEB_GUIDE.md` - Web interface guide

## Acknowledgments

Built with:
- [Express](https://expressjs.com/) - Web framework
- [node-imap](https://github.com/mscdex/node-imap) - IMAP client
- [mailparser](https://nodemailer.com/extras/mailparser/) - Email parsing
- [sql.js](https://sql.js.org/) - SQLite WebAssembly
- [winston](https://github.com/winstonjs/winston) - Logging
- [node-cron](https://github.com/node-cron/node-cron) - Task scheduling
