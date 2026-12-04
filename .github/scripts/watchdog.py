"""Independent cleanup for one OKB CRM data-less QA branch."""
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from branch_guard import PARENT, TemporaryError, management_api, run, timestamp, validate_lease


def dry_run():
    now = datetime.now(timezone.utc)
    name = 'okb-v458-account-qa-0000000000000000'
    lease = {'parent': PARENT, 'branchName': name, 'reservedAt': now.isoformat(),
             'cleanupAt': (now+timedelta(hours=2)).isoformat(),
             'deadline': (now+timedelta(hours=3)).isoformat()}
    branches = []
    calls = []
    reject_once = True

    def mock_api(method, path):
        nonlocal reject_once
        calls.append(method)
        if method == 'GET':
            return list(branches)
        assert path == '/v1/branches/aaaaaaaaaaaaaaaaaaaa?force=true'
        if reject_once:
            reject_once = False
            raise TemporaryError('synthetic HTTP 429')
        branches.pop()

    assert run(lease | {'action': 'preflight'}, mock_api, now)['status'] == 'armed'
    branches.extend([
        {'name': 'main', 'project_ref': PARENT, 'is_default': True},
        {'name': name, 'project_ref': 'a'*20, 'parent_project_ref': PARENT, 'is_default': False,
         'persistent': False, 'with_data': False, 'created_at': now.isoformat()},
    ])
    with subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']) as test_runner:
        test_runner.kill()
        assert test_runner.wait(timeout=5) != 0
    due = timestamp(lease['cleanupAt'])
    try:
        run(lease | {'action': 'cleanup'}, mock_api, due)
    except TemporaryError:
        pass
    else:
        raise AssertionError('Expected a transient deletion failure')
    outcome = run(lease | {'action': 'cleanup'}, mock_api, due+timedelta(seconds=5))
    assert outcome['status'] == 'deleted' and outcome['beforeDeadline']
    assert branches == [{'name': 'main', 'project_ref': PARENT, 'is_default': True}]
    assert calls == ['GET', 'GET', 'DELETE', 'GET', 'DELETE', 'GET']
    print('DRY RUN PASS: test process killed; HTTP 429 retried; synthetic branch deleted and absence verified; main preserved.')


def watchdog(action):
    lease = json.loads(Path(__file__).with_name('watchdog-lease.json').read_text(encoding='utf-8'))
    name, _, deadline = validate_lease(lease)
    expected_ref = 'refs/heads/v458-qa-watchdog-' + name.rsplit('-', 1)[-1]
    if os.environ.get('GITHUB_REF') != expected_ref:
        raise RuntimeError('The watchdog lease does not match its dedicated GitHub branch')
    token = os.environ.get('SUPABASE_QA_CLEANUP_TOKEN', '')
    if not token.startswith('sbp_fc'):
        raise RuntimeError('A scoped Supabase personal access token is required')
    api = management_api(token)
    if action == 'arm':
        outcome = run(lease | {'action': 'preflight'}, api, datetime.now(timezone.utc))
        if outcome['status'] != 'armed':
            raise RuntimeError('The guard could not arm')
        print('ARMED', name, lease['cleanupAt'], lease['deadline'], flush=True)
        return

    due = timestamp(lease['cleanupAt'])
    while datetime.now(timezone.utc) < due:
        time.sleep(min(20, max(0, (due-datetime.now(timezone.utc)).total_seconds())))
    cutoff = deadline-timedelta(minutes=10)
    while datetime.now(timezone.utc) < cutoff:
        try:
            outcome = run(lease | {'action': 'cleanup'}, api, datetime.now(timezone.utc))
            if datetime.now(timezone.utc) >= deadline:
                raise RuntimeError('Branch absence was confirmed past the approved deadline')
            print('CLEANUP VERIFIED', json.dumps(outcome), flush=True)
            return
        except TemporaryError as error:
            print('Transient cleanup error:', error, flush=True)
            time.sleep(20)
    raise RuntimeError('Automatic deletion unconfirmed. Use the Supabase dashboard immediately.')


if __name__ == '__main__':
    action = sys.argv[1]
    if action == 'dry-run':
        dry_run()
    else:
        if action not in ('arm', 'watch'):
            raise SystemExit('Unknown watchdog action')
        watchdog(action)
