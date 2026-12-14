"""Optional Windows/local MySQL sandbox. Never uses the system MySQL data directory."""
from pathlib import Path
import argparse
import os
import secrets
import shutil
import socket
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'backend/storage/mysql'
ENV = ROOT / 'backend/.env'
PORT = 33319
DB_NAME = 'travel_planner'
FLAGS = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0


def php(code, env=None):
    result = subprocess.run(['php', '-r', code], cwd=ROOT, env=env, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip())
    return result.stdout.strip()


def admin_env():
    return dict(os.environ, DB_HOST='127.0.0.1', DB_PORT=str(PORT), DB_NAME=DB_NAME, DB_USER='root', DB_PASSWORD='')


def occupied():
    with socket.socket() as sock:
        return sock.connect_ex(('127.0.0.1', PORT)) == 0


def verify_instance():
    value = php("require 'backend/src/bootstrap.php'; echo database(false)->query('SELECT @@datadir')->fetchColumn();", admin_env())
    if Path(value).resolve() != DATA.resolve():
        raise RuntimeError('Port 33319 belongs to a different MySQL instance. Nothing was changed.')


def start():
    executable = shutil.which('mysqld') or str(Path(shutil.which('mysql') or '').parent / 'mysqld.exe')
    if not Path(executable).is_file():
        raise RuntimeError('mysqld was not found. Install MySQL 8 or configure an existing server using README.md.')
    DATA.mkdir(parents=True, exist_ok=True)
    base = [executable, '--no-defaults', f'--datadir={DATA}', '--bind-address=127.0.0.1', f'--port={PORT}', '--mysqlx=0']
    if not (DATA / 'mysql').exists():
        if any(DATA.iterdir()):
            raise RuntimeError('The local data directory is not empty but is not initialized. Inspect it before proceeding.')
        subprocess.run(base + ['--initialize-insecure'], check=True, capture_output=True)
    if not occupied():
        log = ROOT / 'backend/storage/mysql.log'
        with log.open('ab') as stream:
            subprocess.Popen(base + ['--console'], stdout=stream, stderr=stream, creationflags=FLAGS)
        for _ in range(100):
            if occupied():
                try:
                    verify_instance()
                    break
                except RuntimeError:
                    pass
            time.sleep(.2)
        else:
            raise RuntimeError('Local MySQL did not start. See backend/storage/mysql.log.')
    verify_instance()
    if not ENV.exists():
        password = secrets.token_hex(24)
        ENV.write_text(f'APP_ENV=development\nAPP_ORIGIN="http://127.0.0.1:5180"\nDB_HOST=127.0.0.1\nDB_PORT={PORT}\nDB_NAME={DB_NAME}\nDB_USER=itinerary_app\nDB_PASSWORD="{password}"\nSESSION_SECURE=false\nSESSION_IDLE_SECONDS=1800\nSESSION_MAX_SECONDS=28800\n', encoding='utf-8')
    # Read the app configuration using exactly the same parser as the application.
    import json
    values = json.loads(php("require 'backend/src/bootstrap.php'; echo json_encode([config('DB_HOST'),config('DB_PORT'),config('DB_NAME'),config('DB_USER'),config('DB_PASSWORD')]);"))
    if values[:4] != ['127.0.0.1', str(PORT), DB_NAME, 'itinerary_app']:
        raise RuntimeError('backend/.env is configured for another server. It was preserved. Follow README.md for that setup.')
    password = values[4]
    if not password or not all(c in '0123456789abcdef' for c in password):
        raise RuntimeError('Expected a generated local password. No credentials were changed.')
    tables = php(f"require 'backend/src/bootstrap.php'; echo database(false)->query(\"SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='{DB_NAME}'\")->fetchColumn();", admin_env())
    if tables == '0':
        subprocess.run(['php', 'backend/bin/setup.php'], cwd=ROOT, env=admin_env(), check=True)
    else:
        subprocess.run(['php', 'backend/bin/catalog.php'], cwd=ROOT, env=admin_env(), check=True)
    php(f"require 'backend/src/bootstrap.php'; $p=database(false); $p->exec(\"CREATE USER IF NOT EXISTS 'itinerary_app'@'127.0.0.1' IDENTIFIED BY '{password}'\"); $p->exec(\"GRANT SELECT,INSERT,UPDATE,DELETE ON {DB_NAME}.* TO 'itinerary_app'@'127.0.0.1'\");", admin_env())
    php("require 'backend/src/bootstrap.php'; $p=database(); if (!$p->query(\"SHOW COLUMNS FROM trips LIKE 'planning_preferences'\")->fetch()) $p->exec('ALTER TABLE trips ADD COLUMN planning_preferences JSON NULL');", admin_env())
    subprocess.run(['php', 'backend/bin/migrate.php'], cwd=ROOT, env=admin_env(), check=True)
    php("require 'backend/src/bootstrap.php'; database()->query('SELECT 1');")
    print('Local MySQL is ready on 127.0.0.1:33319. Application credentials are in backend/.env.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['start', 'stop', 'status'])
    args = parser.parse_args()
    try:
        if args.action == 'start':
            start()
        elif not occupied():
            print('Local MySQL is stopped.')
        else:
            verify_instance()
            if args.action == 'stop':
                php("require 'backend/src/bootstrap.php'; database(false)->exec('SHUTDOWN');", admin_env())
                print('Local MySQL stopped.')
            else:
                print('Local MySQL is running on 127.0.0.1:33319.')
    except (RuntimeError, subprocess.SubprocessError) as error:
        raise SystemExit(str(error))
