import Database from 'better-sqlite3';
import path from 'node:path';
import { mkdirSync } from 'node:fs';

const sourcePath = path.resolve(process.cwd(), 'data', 'majitrack.sqlite');
const backupDir = path.resolve(process.cwd(), 'data', 'backups');
mkdirSync(backupDir, { recursive: true });
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const targetPath = path.join(backupDir, `majitrack-${timestamp}.sqlite`);
const db = new Database(sourcePath, { readonly: true });
db.backup(targetPath).then(() => {
  db.close();
  console.log(`Backup created: ${targetPath}`);
}).catch(error => {
  db.close();
  console.error(error);
  process.exitCode = 1;
});
