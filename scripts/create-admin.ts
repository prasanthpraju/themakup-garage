import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { hashPassword } from '../server/auth';
import { db, initDatabase } from '../server/db';

async function main() {
  initDatabase();

  const existing = db.prepare('SELECT id, username FROM users LIMIT 1').get() as
    | { id: number; username: string }
    | undefined;
  if (existing) {
    console.log(
      `Admin account already exists ("${existing.username}"). Skipping creation to avoid overwriting credentials.`,
    );
    return;
  }

  let username = (process.env.ADMIN_USERNAME || '').trim();
  let password = process.env.ADMIN_PASSWORD || '';
  let displayName = (process.env.ADMIN_DISPLAY_NAME || 'Jezy').trim();

  if (!username || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!username) {
        username = (await rl.question('Admin username (min 3 chars): ')).trim();
      }
      if (!password) {
        password = await rl.question('Admin password (min 6 chars): ');
      }
      displayName = (await rl.question(`Display name [${displayName}]: `)).trim() || displayName;
    } finally {
      rl.close();
    }
  }

  if (username.length < 3) {
    console.error('Username must be at least 3 characters.');
    process.exit(1);
  }
  if (password.length < 6) {
    console.error('Password must be at least 6 characters.');
    process.exit(1);
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)')
    .run(username, passwordHash, displayName);

  console.log(`Created admin account "${username}" (id=${info.lastInsertRowid}).`);
}

main().catch((err) => {
  console.error('Failed to create admin account:', err instanceof Error ? err.message : err);
  process.exit(1);
});
