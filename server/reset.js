/**
 * Development helper: wipes the local store so the next boot reseeds the demo
 * data. Only ever touches files inside the configured data directory.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const dir = path.resolve(config.dataDir);
if (!fs.existsSync(dir)) {
  console.log(`Nothing to reset - ${dir} does not exist.`);
  process.exit(0);
}

const targets = fs
  .readdirSync(dir)
  .filter((name) => name === 'support.db' || name.startsWith('support.db-') || name === 'support.json')
  .map((name) => path.join(dir, name));

for (const file of targets) {
  fs.rmSync(file, { force: true });
  console.log(`removed ${file}`);
}

console.log('Store reset. Restart the server to reseed demo data.');
