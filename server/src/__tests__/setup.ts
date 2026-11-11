import { config } from 'dotenv';
import path from 'path';

// Tests never read server/.env (which may point at a real database).
config({ path: path.resolve(__dirname, '../../.env.test'), override: true });
