#!/usr/bin/env python3
"""Pull only successful manual releases of the default branch. Python 3.12+."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
import urllib.request

REPO = 'wostol/tpu-project'
BRANCH = 'main'
VM = 'fv4c9526ir923chbgn56'
STATE = Path.home() / '.local/state/tpu-deploy'
API = 'https://api.github.com/repos/' + REPO


def request(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={
        'User-Agent': 'tpu-deploy/1', 'Accept': 'application/vnd.github+json'
    }), timeout=45)


def get(path):
    with request(API + path) as response:
        return json.load(response)


def unpack(file, root, digest):
    with file.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != digest:
            raise ValueError('Wrong release checksum')
    with tarfile.open(file, 'r:gz') as package:
        members = package.getmembers()
        if sum(m.size for m in members) > 512 * 1024**2:
            raise ValueError('Expanded release too large')
        for member in members:
            if not (member.isfile() or member.isdir()):
                raise ValueError('Only regular files and directories allowed')
            if member.name.startswith('/') or '..' in Path(member.name).parts:
                raise ValueError('Invalid member path')
        package.extractall(root, filter='data')


def main():
    if Path('/var/lib/cloud/data/instance-id').read_text().strip() != VM:
        raise RuntimeError('Unexpected VM')
    STATE.mkdir(parents=True, exist_ok=True)
    lock = (STATE / 'lock').open('w')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    marker = STATE / 'processed'
    prior = tuple(map(int, marker.read_text().split())) if marker.exists() else (0, 0)
    runs = get('/actions/runs?event=workflow_dispatch&status=success&branch=' + BRANCH + '&per_page=30')
    for run in sorted(runs['workflow_runs'], key=lambda x: x['id'], reverse=True):
        key = (run['id'], run['run_attempt'])
        if key <= prior:
            break
        if (run['path'] != '.github/workflows/release.yml'
                or run['head_repository']['full_name'].lower() != REPO.lower()
                or run['head_branch'] != BRANCH or run['conclusion'] != 'success'):
            continue
        jobs = get('/actions/runs/%d/attempts/%d/jobs' % key)['jobs']
        digests = [j['name'][8:] for j in jobs if j['conclusion'] == 'success'
                   and re.fullmatch('publish-[a-f0-9]{64}', j['name'])]
        if len(digests) != 1:
            continue
        tag = 'deploy-%d-%d' % key
        release = get('/releases/tags/' + tag)
        if release['target_commitish'] != run['head_sha'] or release['draft']:
            raise ValueError('Unexpected release target')
        url = 'https://github.com/' + REPO + '/releases/download/' + tag + '/release.tar.gz'
        with tempfile.TemporaryDirectory(dir=STATE) as folder:
            file = Path(folder) / 'release.tar.gz'
            root = Path(folder) / 'code'
            with request(url) as incoming, file.open('wb') as out:
                while chunk := incoming.read(1024 * 1024):
                    out.write(chunk)
                    if out.tell() > 150 * 1024**2:
                        raise ValueError('Release too large')
            unpack(file, root, digests[0])
            print('Deploying', tag, run['head_sha'], flush=True)
            # Do not loop over a failed production migration. Require a new release.
            tmp = marker.with_suffix('.tmp')
            tmp.write_text('%d %d' % key)
            tmp.replace(marker)
            subprocess.run(['bash', str(Path(__file__).with_name('activate.sh')), str(root), tag], check=True)
            (STATE / 'success').write_text(tag + ' ' + run['head_sha'] + '\n')
            print('Active:', tag)
            return
    print('No new approved release')


if __name__ == '__main__':
    main()
