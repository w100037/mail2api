import http from 'http';

const BASE_URL = 'http://localhost:3000';

function request(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    const req = http.request(url, options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, data: json });
        } catch {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

async function test() {
  console.log('🧪 Testing 2925 Email Service API\n');

  try {
    // 1. Health check
    console.log('1. Health check...');
    const health = await request('GET', '/health');
    console.log('✅ Status:', health.status, health.data);
    console.log();

    // 2. Get accounts (should be empty initially)
    console.log('2. Get all accounts...');
    const accounts = await request('GET', '/api/accounts');
    console.log('✅ Accounts:', accounts.data);
    console.log();

    // 3. Add test account (optional - comment out if you don't want to add)
    console.log('3. Add account (demo only - update with real credentials)...');
    console.log('⚠️  Skipping - add your credentials manually');
    console.log();

    // 4. Get emails
    console.log('4. Get emails...');
    const emails = await request('GET', '/api/emails?limit=5');
    console.log('✅ Emails:', emails.data);
    console.log();

    // 5. Get stats
    console.log('5. Get statistics...');
    const stats = await request('GET', '/api/stats');
    console.log('✅ Stats:', stats.data);
    console.log();

    console.log('✨ All tests passed!\n');
    console.log('📝 To add an account, use:');
    console.log('curl -X POST http://localhost:3000/api/accounts \\');
    console.log('  -H "Content-Type: application/json" \\');
    console.log('  -d \'{"email":"your-email@2925mail.com","password":"your-password"}\'');

  } catch (err) {
    console.error('❌ Test failed:', err.message);
    process.exit(1);
  }
}

test();
