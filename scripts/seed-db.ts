import 'dotenv/config';
import { dbPath, initDatabase, seedDatabase } from '../server/db';

try {
  initDatabase();
  seedDatabase();
  console.log(`Default salon services and initial records checked/seeded at: ${dbPath}`);
} catch (err) {
  console.error('Database seeding failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
