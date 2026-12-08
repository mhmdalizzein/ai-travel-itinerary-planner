import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
function check(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'storage') check(path);
    else if (path.endsWith('.php')) {
      const result = spawnSync('php', ['-l', path], { encoding: 'utf8' });
      process.stdout.write(result.stdout ?? '');
      if (result.status !== 0) {
        console.error(result.stderr || result.error);
        process.exit(1);
      }
    }
  }
}
check('backend');
