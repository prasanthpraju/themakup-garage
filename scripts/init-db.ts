import 'dotenv/config';
import { dbPath, initDatabase } from '../server/db';

try {
  initDatabase();
  console.log(`Database initialized and migrations applied at: ${dbPath}`);
} catch (err) {
  console.error('Database initialization failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
