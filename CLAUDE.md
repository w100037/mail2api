# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**2925 Email Service** - Multi-account IMAP email management system with REST API and web interface for 2925mail.com accounts. Built with Node.js, Express, sql.js (SQLite WebAssembly), and vanilla JavaScript frontend.

## Core Architecture

### Service Layer Structure

The application follows a modular service architecture with clean separation of concerns:

```
index.js (entry point)
    ├─> DatabaseManager (database.js) - SQLite operations
    ├─> ApiServer (api-server.js) - REST API endpoints
    └─> EmailPollingService (polling-service.js) - Scheduled email sync
            └─> ImapClient (imap-client.js) - IMAP protocol handler
```

**Key Points:**
- All services are initialized in `src/index.js` and passed to dependent services via constructor injection
- Database is shared across all services - no direct IMAP calls from API routes
- Polling service orchestrates IMAP clients for each enabled account
- Web interface (`public/`) is served as static files by Express

### Database Design

**sql.js (SQLite WebAssembly)** - No native dependencies, runs entirely in Node.js:
- File-based persistence: `data/emails.db`
- Manual save required: call `this.save()` after any mutation
- Two tables: `accounts` (credentials + sync status) and `emails` (full message data)
- Unique constraint on `(account_id, message_id)` prevents duplicate emails

**Critical:** Always call `db.save()` after write operations. sql.js keeps database in memory and only persists on explicit save.

### IMAP Client Architecture

**Stateful Connection Model:**
- Each sync operation opens a new IMAP connection
- Connection lifecycle: connect → openBox → search → fetch → disconnect
- Errors are isolated per account - one failing account doesn't block others
- Message deduplication happens at database level via unique constraint

**Search Strategy:**
- Default: fetch ALL messages (for initial sync)
- Configurable: can search for UNSEEN only (modify in `imap-client.js`)
- Messages are fetched in batches via IMAP FETCH command

## Development Commands

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env

# Start production mode
npm start

# Start development mode (auto-reload on file changes)
npm run dev

# Run tests
npm test                              # Currently uses Node.js built-in test runner
node test-api.js                      # Integration test for API endpoints
node test-imap.js <email> <password>  # Test IMAP connection directly
```

## Configuration

**Environment Variables (.env):**
```env
PORT=2925                          # API + web interface port
IMAP_HOST=imap.2925mail.com        # IMAP server address
IMAP_PORT=993                      # IMAP port (993=TLS, 143=plain)
IMAP_TLS=true                      # Enable TLS (required for port 993)
DB_PATH=./data/emails.db           # SQLite database file path
POLL_INTERVAL=5                    # Auto-sync interval in minutes
LOG_LEVEL=info                     # winston log level: error|warn|info|debug
```

**Important:** Never commit `.env` to version control (already in `.gitignore`)

## Testing Strategy

### Manual Testing Tools

**IMAP Connection Test:**
```bash
node test-imap.js your-email@2925mail.com your-password
```
Use this to diagnose IMAP connectivity issues before adding accounts via API.

**API Integration Test:**
```bash
node test-api.js
```
Tests health check, accounts endpoint, emails endpoint, and stats endpoint.

### Web Interface Testing

1. Start service: `npm start`
2. Open: http://localhost:2925
3. Test flow: Add account → Sync → View emails → Check detail view

## Common Development Tasks

### Adding a New API Endpoint

1. Edit `src/api-server.js` → `setupRoutes()` method
2. Add database methods in `src/database.js` if needed
3. Follow existing pattern:
   ```javascript
   app.post('/api/your-endpoint', (req, res) => {
     try {
       // Input validation
       const { field } = req.body;
       if (!field) return res.status(400).json({ success: false, error: 'Missing field' });
       
       // Database operation
       const result = this.db.yourMethod(field);
       
       // Standardized response
       res.json({ success: true, data: result });
     } catch (error) {
       logger.error('Operation failed:', error);
       res.status(500).json({ success: false, error: error.message });
     }
   });
   ```

### Modifying IMAP Fetch Logic

Edit `src/imap-client.js` → `fetchEmails()` method:
- Change search criteria: modify `imap.search()` call
- Extract additional fields: access `parsed` object properties (from mailparser)
- Filter messages: add logic after fetch, before returning

### Adjusting Polling Behavior

Edit `src/polling-service.js`:
- Change schedule: modify cron expression in `start()` method (currently `*/${interval} * * * *`)
- Add pre-sync hooks: insert logic before `this.syncAccount()`
- Handle sync errors differently: modify error handling in `syncAccount()`

### Adding Web Interface Features

Edit `public/index.html` (UI structure) and `public/app.js` (logic):
- API calls use `fetch()` with JSON responses
- UI updates are DOM manipulation (vanilla JS, no framework)
- Follow existing pattern: load data → update state → re-render

## Troubleshooting

### IMAP Connection Failures

**Symptom:** `Client network socket disconnected before secure TLS connection was established`

**Causes:**
1. No accounts added yet (polling runs but finds no accounts - safe to ignore)
2. Wrong IMAP server address (verify `IMAP_HOST` in `.env`)
3. Network/firewall blocking port 993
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

### Database Issues

**Symptom:** `SQLITE_CONSTRAINT` or data not persisting

**Causes:**
1. Forgot to call `this.save()` after mutation
2. Duplicate message_id for same account (expected - handled gracefully)
3. Disk space full
4. File permissions on `data/` directory

**Solution:**
- Review recent database.js changes for missing `this.save()` calls
- Check disk space: `df -h` (Linux/Mac) or `Get-PSDrive C` (PowerShell)
- Rebuild database: `rm data/emails.db` (will auto-create on restart)

### Polling Not Working

**Symptom:** New emails not appearing after POLL_INTERVAL

**Debug Steps:**
1. Check logs: `tail -f logs/combined.log | grep -i polling`
2. Verify accounts are enabled: `curl http://localhost:2925/api/accounts`
3. Manually trigger sync: `curl -X POST http://localhost:2925/api/accounts/1/sync`
4. Reduce interval for testing: set `POLL_INTERVAL=1` in `.env`

### Web Interface Not Loading

**Check:**
- Service is running: `curl http://localhost:2925/health`
- Correct port in browser URL (matches `PORT` in `.env`)
- Browser console for JavaScript errors
- Logs for Express errors: `tail logs/error.log`

## Security Considerations

**Current State:** Development/internal use configuration

**Production Hardening Required:**
1. **Password encryption** - Passwords stored as plaintext in database
2. **API authentication** - No auth layer (add JWT or API keys)
3. **HTTPS** - Use reverse proxy (Nginx/Caddy) with TLS certificates
4. **Rate limiting** - Prevent API abuse
5. **Input validation** - Basic validation exists, enhance for production
6. **CORS** - Configure allowed origins if exposing API externally

**Never commit:**
- `.env` file (contains credentials)
- `data/*.db` files (contain passwords and email data)
- `logs/` directory

## Architecture Decisions

### Why sql.js Instead of better-sqlite3?

- **Zero native dependencies** - No C++ compilation required
- **Cross-platform** - Works identically on Windows/Linux/Mac
- **Trade-off:** Slower performance, manual save() required, entire DB in memory

**When to switch:** If database exceeds ~500MB or write performance becomes a bottleneck, migrate to better-sqlite3 or PostgreSQL.

### Why Polling Instead of IMAP IDLE?

- **Simplicity** - Cron-based scheduling is more predictable and debuggable
- **Multi-account** - Easier to manage multiple connections sequentially
- **Reliability** - No persistent connections to maintain

**Trade-off:** Email delivery latency (up to POLL_INTERVAL minutes)

### Why No Framework for Frontend?

- **Lightweight** - Single HTML file + single JS file
- **No build step** - Edit and reload
- **Progressive enhancement** - Works without JavaScript for basic API access

**When to switch:** If adding complex state management, filtering, or real-time updates, consider React/Vue.

## File Structure Quick Reference

```
src/
├── index.js           - Entry point, service initialization
├── database.js        - SQLite operations (accounts + emails)
├── imap-client.js     - IMAP protocol handler
├── api-server.js      - Express REST API + static file serving
├── polling-service.js - node-cron scheduled tasks
└── logger.js          - Winston configuration

public/
├── index.html         - Web interface UI
└── app.js            - Web interface logic (vanilla JS)

data/                  - Auto-created, gitignored
└── emails.db         - SQLite database

logs/                  - Auto-created, gitignored
├── combined.log      - All log levels
└── error.log         - Errors only
```

## Code Patterns

### Error Handling Pattern

All services use try-catch with winston logging:
```javascript
try {
  // Operation
  logger.info('Operation started');
  const result = await operation();
  logger.info('Operation succeeded');
  return result;
} catch (error) {
  logger.error('Operation failed:', error);
  throw error; // Propagate to caller
}
```

### API Response Format

All endpoints return standardized JSON:
```javascript
// Success
{ success: true, data: { ... } }

// Error
{ success: false, error: "Human readable message" }
```

### Database Query Pattern

1. Build SQL with WHERE conditions based on filters
2. Parameterize all user input (prevent SQL injection)
3. Call `db.exec()` with SQL and params
4. Convert result to objects with helper methods
5. Call `db.save()` after mutations

## Dependencies

**Production:**
- `express` - Web framework
- `imap` - IMAP client library
- `mailparser` - Email parsing (headers, body, attachments)
- `sql.js` - SQLite WebAssembly
- `node-cron` - Scheduled tasks
- `winston` - Logging
- `dotenv` - Environment variables

**No devDependencies** - Uses Node.js built-in test runner

## Logs Location

- **Console:** Real-time output (all levels)
- **logs/combined.log:** All log entries with timestamps
- **logs/error.log:** Error-level only

**Monitoring:** Tail logs during development: `tail -f logs/combined.log`
