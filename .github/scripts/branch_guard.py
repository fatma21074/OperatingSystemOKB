"""Deadline and scope checks for the temporary OKB CRM acceptance branch."""
import json
import os
import re
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener


PARENT = 'nsynylbqrkdftnyqrgkn'
NAME = re.compile(r'okb-v458-account-qa-[0-9a-f]{16}')
REF = re.compile(r'[a-z0-9]{20}')


class TemporaryError(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def timestamp(value):
    if not isinstance(value, str) or not value.endswith(('Z', '+00:00')):
        raise ValueError('Expected a UTC timestamp')
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def validate_lease(event):
    name = event['branchName']
    reserved = timestamp(event['reservedAt'])
    cleanup = timestamp(event['cleanupAt'])
    deadline = timestamp(event['deadline'])
    if not NAME.fullmatch(name) or event['parent'] != PARENT:
        raise ValueError('Lease does not identify an OKB acceptance branch')
    if not (reserved < cleanup <= deadline - timedelta(minutes=30)
            and deadline <= reserved + timedelta(hours=3)):
        raise ValueError('Lease exceeds the approved lifetime or lacks cleanup margin')
    return name, reserved, deadline


def management_api(token):
    opener = build_opener(NoRedirect())

    def call(method, path):
        request = Request('https://api.supabase.com' + path, method=method,
                          headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})
        try:
            with opener.open(request, timeout=10) as response:
                return json.load(response) if method == 'GET' else None
        except HTTPError as error:
            if method == 'DELETE' and error.code == 404:
                return None
            if error.code in (408, 429) or 500 <= error.code < 600:
                raise TemporaryError(f'Supabase Management API HTTP {error.code}') from None
            raise RuntimeError(f'Supabase Management API HTTP {error.code}') from None
        except (TimeoutError, URLError):
            raise TemporaryError('Supabase Management API unavailable') from None

    return call


def run(event, api, now):
    name, reserved, deadline = validate_lease(event)
    action = event['action']
    if action not in ('preflight', 'cleanup'):
        raise ValueError('Unexpected guard action')
    if action == 'preflight' and not reserved <= now <= reserved + timedelta(minutes=10):
        raise ValueError('Creation window is closed')

    match_path = f'/v1/projects/{PARENT}/branches'

    def find_target():
        branches = api('GET', match_path)
        if not isinstance(branches, list):
            raise RuntimeError('Unexpected Supabase branch-list response')
        matches = [branch for branch in branches if branch.get('name') == name]
        if len(matches) > 1:
            raise RuntimeError('Branch name is ambiguous')
        return matches[0] if matches else None

    target = find_target()
    if action == 'preflight':
        if target is not None:
            raise RuntimeError('Lease name is already in use')
        return {'status': 'armed'}
    if target is None:
        return {'status': 'absent', 'beforeDeadline': now < deadline}

    ref = target.get('project_ref', '')
    if (target.get('parent_project_ref') != PARENT or not REF.fullmatch(ref) or ref == PARENT
            or target.get('is_default') is not False or target.get('persistent') is not False
            or target.get('with_data') is not False or not reserved <= timestamp(target.get('created_at')) <= deadline
            or (event.get('branchRef') and event['branchRef'] != ref)):
        raise RuntimeError('Branch identity or isolation did not match the lease')

    api('DELETE', f'/v1/branches/{ref}?force=true')
    target_after = find_target()
    if target_after is not None:
        raise TemporaryError('Supabase has not yet confirmed branch absence')
    return {'status': 'deleted', 'branchRef': ref, 'beforeDeadline': now < deadline}
