#!/usr/bin/env python3
"""Private pre-publication audit: read-only API, no raw log output or persistence."""
import io
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile

MIB = 1024 * 1024
MAX_RUNS = 800
MAX_ATTEMPTS = 850
MAX_ARTIFACTS = 1000
MAX_ZIP = 16 * MIB
MAX_UNPACKED = 32 * MIB
MAX_TOTAL = 512 * MIB
PATTERNS = {
    'possible_private_key': rb'-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----',
    'possible_github_token': rb'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})',
    'possible_api_key': rb'\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b',
    'possible_bearer': rb'\bBearer [A-Za-z0-9_.-]{40,}',
    'possible_jwt': rb'\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}',
    'possible_uri_credentials': rb'https?://[^\s/:@]+:[^\s/@]+@',
    'local_context': rb'[A-Z]:\\Users\\|/home/[A-Za-z0-9_.-]+/|\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})\b',
    'possible_private_build': rb'<PathOfBuilding[\s>]',
}

class AuditError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = urllib.request.build_opener(NoRedirect())

def request(url, limit, headers=None):
    try:
        with OPENER.open(urllib.request.Request(url, headers=headers or {}), timeout=30) as response:
            data = response.read(limit + 1)
            if len(data) > limit:
                raise AuditError('RESPONSE_LIMIT')
            return response.status, None, data
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, exc.headers.get('Location'), b''
        finally:
            exc.close()
    except (OSError, ValueError):
        raise AuditError('REQUEST_FAILED') from None

def api(path, token, limit=4*MIB):
    if not path.startswith('/repos/') or '://' in path:
        raise AuditError('API_PATH_INVALID')
    return request('https://api.github.com' + path, limit, {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'PoB-Lab-private-publication-audit',
    })

def get_inventory(base, route, key, limit, token):
    result = {}
    expected = None
    for page in range(1, (limit + 99)//100 + 2):
        status, _, data = api(f'{base}/{route}?per_page=100&page={page}', token)
        if status != 200:
            raise AuditError('INVENTORY_HTTP_' + str(status))
        obj = json.loads(data)
        count, entries = obj['total_count'], obj[key]
        if not isinstance(count, int) or count < 0 or count > limit or not isinstance(entries, list):
            raise AuditError('INVENTORY_LIMIT_OR_FORMAT')
        if expected is None:
            expected = count
        elif count != expected:
            raise AuditError('INVENTORY_CHANGED')
        for entry in entries:
            ident = entry['id']
            if not isinstance(ident, int) or ident <= 0 or ident in result:
                raise AuditError('INVENTORY_ID_INVALID_OR_DUPLICATE')
            result[ident] = entry
        if len(result) == expected:
            return result
        if not entries or len(result) > expected:
            break
    raise AuditError('INVENTORY_INCOMPLETE')

def safe_redirect(url):
    try:
        parsed = urllib.parse.urlsplit(url or '')
        host = parsed.hostname or ''
        return (parsed.scheme == 'https' and not parsed.username and not parsed.password
                and parsed.port in (None, 443)
                and (host.endswith('.blob.core.windows.net') or host.endswith('.actions.githubusercontent.com')
                     or host == 'objects.githubusercontent.com'))
    except ValueError:
        return False

def inspect_zip(data, remaining):
    if len(data) > MAX_ZIP:
        raise AuditError('ARCHIVE_SIZE_LIMIT')
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        files = [entry for entry in archive.infolist() if not entry.is_dir()]
        total = sum(entry.file_size for entry in files)
        if not files or len(files) > 256 or total > min(remaining, MAX_UNPACKED):
            raise AuditError('ARCHIVE_UNPACK_LIMIT_OR_EMPTY')
        categories = set()
        for entry in files:
            with archive.open(entry) as stream:
                raw = stream.read(entry.file_size + 1)
            if len(raw) != entry.file_size or b'\x00' in raw:
                raise AuditError('LOG_CONTENT_UNREVIEWED')
            try:
                raw.decode('utf-8', errors='strict')
            except UnicodeDecodeError:
                raise AuditError('LOG_CONTENT_UNREVIEWED') from None
            for name, regex in PATTERNS.items():
                if re.search(regex, raw, re.IGNORECASE):
                    categories.add(name)
        return total, categories

def audit():
    repo = os.environ.get('GITHUB_REPOSITORY', '')
    token = os.environ.get('PUBLICATION_AUDIT_TOKEN', '')
    if repo != 'telldrasilo/PoB-Lab' or os.environ.get('GITHUB_ACTIONS') != 'true' or not token:
        raise AuditError('PRIVATE_CI_CONTEXT_REQUIRED')
    base = '/repos/' + repo
    status, _, data = api(base, token)
    if status != 200 or json.loads(data).get('private') is not True:
        raise AuditError('PRIVATE_REPOSITORY_REQUIRED')
    runs = get_inventory(base, 'actions/runs', 'workflow_runs', MAX_RUNS, token)
    artifacts = get_inventory(base, 'actions/artifacts', 'artifacts', MAX_ARTIFACTS, token)
    flagged, unavailable, pending = {}, {}, []
    attempts = []
    examined = 0
    total = 0
    for ident, run in sorted(runs.items()):
        if run.get('status') != 'completed':
            pending.append(ident)
            continue
        count = run.get('run_attempt', 1)
        if not isinstance(count, int) or not 1 <= count <= 50:
            raise AuditError('ATTEMPT_COUNT_INVALID')
        attempts.extend((ident, n) for n in range(1, count+1))
    if len(attempts) > MAX_ATTEMPTS:
        raise AuditError('ATTEMPT_LIMIT')
    for ident, attempt in attempts:
        label = f'{ident}/{attempt}'
        try:
            status, location, data = api(f'{base}/actions/runs/{ident}/attempts/{attempt}/logs', token, MAX_ZIP)
            if status == 302:
                if not safe_redirect(location):
                    raise AuditError('UNREVIEWED_REDIRECT')
                # Never forward Authorization or any CI token to the signed URL.
                status, _, data = request(location, MAX_ZIP)
            if status != 200:
                raise AuditError('LOG_HTTP_' + str(status))
            size, findings = inspect_zip(data, MAX_TOTAL-total)
            total += size
            examined += 1
            for name in findings:
                flagged.setdefault(name, []).append(label)
        except AuditError as exc:
            reason = str(exc)
            unavailable.setdefault(reason, []).append(label)
        except (OSError, ValueError, zipfile.BadZipFile, RuntimeError):
            unavailable.setdefault('ARCHIVE_UNREVIEWED', []).append(label)
    active_artifacts = sorted(i for i, x in artifacts.items() if x.get('expired') is not True)
    result = {
        'status': 'REVIEW_REQUIRED' if flagged or unavailable or pending or active_artifacts else 'NO_HEURISTIC_MATCHES',
        'coverage': 'COMPLETED_RUN_ATTEMPTS__ARTIFACT_CONTENT_NOT_SCANNED',
        'run_inventory': len(runs), 'attempt_inventory': len(attempts), 'examined_archives': examined, 'bytes_examined': total,
        'flagged_attempts': flagged, 'unreviewed_attempts': unavailable, 'pending_runs': pending,
        'artifact_inventory': len(artifacts), 'active_artifact_ids': active_artifacts,
    }
    print(json.dumps(result, sort_keys=True))
    return 2 if result['status'] == 'REVIEW_REQUIRED' else 0

if __name__ == '__main__':
    try:
        sys.exit(audit())
    except AuditError as exc:
        reason = str(exc)
        print(json.dumps({'status': 'INCOMPLETE', 'reason': reason if re.fullmatch('[A-Z0-9_]+', reason) else 'AUDIT_FAILED'}))
        sys.exit(3)
    except Exception:
        print(json.dumps({'status': 'INCOMPLETE', 'reason': 'AUDIT_FAILED'}))
        sys.exit(3)
