import 'dotenv/config';
import ImapClient from './src/imap-client.js';

const args = process.argv.slice(2);

if (args.length < 2) {
  console.log('Usage: node test-imap.js <email> <password>');
  console.log('Example: node test-imap.js user@2925mail.com password123');
  process.exit(1);
}

const [email, password] = args;

console.log('🧪 Testing IMAP Connection...\n');
console.log(`Email: ${email}`);
console.log(`Host: ${process.env.IMAP_HOST || 'imap.2925mail.com'}`);
console.log(`Port: ${process.env.IMAP_PORT || 993}`);
console.log(`TLS: ${process.env.IMAP_TLS !== 'false' ? 'Enabled' : 'Disabled'}`);
console.log('\n---\n');

async function testConnection() {
  const client = new ImapClient({ email, password });

  try {
    console.log('⏳ Connecting to IMAP server...');
    await client.connect();
    console.log('✅ Connection successful!\n');

    console.log('⏳ Fetching emails (limit 5)...');
    const emails = await client.fetchEmails({ limit: 5 });
    console.log(`✅ Found ${emails.length} emails\n`);

    if (emails.length > 0) {
      console.log('📧 Recent emails:');
      emails.forEach((email, index) => {
        console.log(`  ${index + 1}. ${email.subject || '(No Subject)'}`);
        console.log(`     From: ${email.from || 'Unknown'}`);
        console.log(`     Date: ${email.date}`);
        console.log();
      });
    }

    await client.disconnect();
    console.log('✅ Test completed successfully!');
    process.exit(0);

  } catch (error) {
    console.error('❌ Connection failed:', error.message);
    console.error('\nPossible issues:');
    console.error('  - Incorrect email or password');
    console.error('  - IMAP server address is wrong');
    console.error('  - Network firewall blocking port 993');
    console.error('  - IMAP service not enabled for this account');
    process.exit(1);
  }
}

testConnection();
