"""Private temporary registry, real Rust API, registered Core importer and offline staging."""
import contextlib
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from http.client import HTTPConnection

import pytest

from test_nominal_view_candidate import ROOT, archive, split
from test_import_recovery import pack
from openrgd.importers import get_importer_class
from stage_nominal_review import load_check, prepare, publish

CONSOLE = Path(__file__).resolve().parents[1]
ROBOT = '/api/v1/robots/instance-0001'
REVIEW = ROBOT + '/nominal-review'
READ = {'X-OpenRGD-Console': 'nominal-review.v1'}


def sha(raw):
    return 'sha256:' + hashlib.sha256(raw).hexdigest()


@contextlib.contextmanager
def serve(data, sidecar=None, pin=None):
    """Use only the ephemeral API created by this test, without external services."""
    data.mkdir(exist_ok=True)
    env = {k: v for k, v in os.environ.items() if not k.startswith('CONSOLE_')}
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    fixtures = CONSOLE / '.github/fixtures'
    env.update(CONSOLE_BIND=f'127.0.0.1:{port}', CONSOLE_DATA_DIR=str(data),
               CONSOLE_MODULES_FILE=str(fixtures / 'modules.json'),
               CONSOLE_ROBOTS_FILE=str(fixtures / 'robots.json'))
    if sidecar is not None:
        env.update(CONSOLE_NOMINAL_REVIEW_FILE=str(sidecar))
    if pin is not None:
        env.update(CONSOLE_NOMINAL_REVIEW_SHA256=pin)

    def call(path, *, headers=None, body=None, status=200):
        conn = HTTPConnection('127.0.0.1', port, timeout=5)
        try:
            conn.request('GET' if body is None else 'POST', path, body=body,
                         headers=READ if headers is None else headers)
            response = conn.getresponse()
            raw = response.read()
            assert response.status == status
            if path == REVIEW and body is None:
                assert 'no-store' in response.getheader('Cache-Control', '')
                assert response.getheader('Cross-Origin-Resource-Policy') == 'same-origin'
            return raw
        finally:
            conn.close()

    api = Path(os.environ.get('CARGO_TARGET_DIR', CONSOLE / 'services/api/target')) / 'debug/openrgd-console-api'
    proc = subprocess.Popen([api], env=env, cwd=data, stdout=subprocess.DEVNULL)
    try:
        for attempt in range(100):
            assert proc.poll() is None
            try:
                assert json.loads(call('/healthz'))['actuation_enabled'] is False
                break
            except ConnectionRefusedError:
                time.sleep(0.05)
        else:
            raise TimeoutError('API not ready')
        yield call, port
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def register(call, raw):
    headers = {'X-OpenRGD-Console': 'onboarding.v1',
               'Content-Type': 'multipart/form-data; boundary=fixture'}
    upload = (b'--fixture\r\nContent-Disposition: form-data; name="file"; filename="source.rgd"\r\n'
              b'Content-Type: application/zip\r\n\r\n' + raw + b'\r\n--fixture--\r\n')
    model = json.loads(call('/api/v1/models/import', headers=headers, body=upload, status=201))
    headers['Content-Type'] = 'application/json'
    record = json.dumps(dict(model_id=model['model_id'], name='Isolated arm')).encode()
    call('/api/v1/instances', body=record, headers=headers, status=201)
    return call(ROBOT), call(ROBOT + '/model')


def snapshot(data):
    return {f.relative_to(data): sha(f.read_bytes()) for f in data.rglob('*') if f.is_file()}


@pytest.mark.parametrize('kind', ['legacy', 'urdf', 'usda'])
def test_end_to_end(tmp_path, split, kind):
    reader, check = load_check(ROOT)
    data = tmp_path / 'data'
    original = None
    if kind == 'legacy':
        raw = archive(tmp_path, split).read_bytes()
    else:
        folder = 'usd' if kind == 'usda' else 'urdf'
        original = ROOT / 'tests/fixtures' / folder / ('openrgd_minimal_arm.' + kind)
        raw = pack(get_importer_class(original.suffix)(str(original)).parse())
    with serve(data) as (call, _):
        robot, model = register(call, raw)
        assert call(REVIEW, status=204) == b''
    before = snapshot(data)
    if kind == 'usda':
        with pytest.raises(ValueError, match='Incomplete'):
            prepare(reader, check, robot, model, raw, original=original)
        assert snapshot(data) == before
        return
    if kind == 'urdf':
        with pytest.raises(ValueError, match='Original'):
            prepare(reader, check, robot, model, raw)
    payload, audit = prepare(reader, check, robot, model, raw, original=original)
    if original:
        prismatic = next(j for j in audit['view']['joints'] if j['joint_type'] == 'PRISMATIC')
        assert prismatic['position'] == {'unit': 'm', 'lower': 0, 'upper': 0.2}
    else:
        assert json.loads(model)['joints'] == [] and audit['coverage']['joints'] == 2

    conflict = json.loads(model)
    if conflict['joints']:
        conflict['joints'][0]['origin_rpy_rad'] = [0, 0, 77]
    else:
        conflict['links'].append({'id': 'other'})
    with pytest.raises(ValueError):
        prepare(reader, check, robot, json.dumps(conflict).encode(), raw, original=original)
    out = tmp_path / 'review.json'
    publish(out, payload)
    publish(out, payload)
    assert out.stat().st_mode & 0o077 == 0
    with pytest.raises(ValueError):
        publish(out, b'{}')
    assert out.read_bytes() == payload
    pin = sha(payload)
    for _ in range(2):
        with serve(data, out, pin) as (call, _port):
            assert call(REVIEW) == payload
            assert call(ROBOT) == robot and call(ROBOT + '/model') == model
            assert call(REVIEW, headers={}, status=403) == b''
            assert call(REVIEW, headers={**READ, 'Sec-Fetch-Site': 'cross-site'}, status=403) == b''
            assert not call(REVIEW, body=b'', status=405)
            assert not call(REVIEW.replace('0001', '0002'), status=409)
    assert snapshot(data) == before
    with serve(data, out, pin) as (call, _):
        workspace = data / 'workspace.json'
        old = workspace.read_bytes()
        duplicate = json.loads(old)
        duplicate['instances'].append({**duplicate['instances'][0], 'id': 'instance-0002'})
        workspace.write_text(json.dumps(duplicate))
        assert not call(REVIEW, status=409)
        workspace.write_bytes(old)
        for file in (out, next((data / 'imports').glob('*.zip'))):
            original_bytes = file.read_bytes()
            file.write_bytes(original_bytes + b' ')
            assert not call(REVIEW, status=409)
            file.write_bytes(original_bytes)
        assert call(REVIEW) == payload
    # Even a new configured digest cannot authorize a malformed or unbound review.
    for patch in (dict(authority='ACTIVE'), dict(physical_pose_verified=True),
                  dict(model_response_sha256=sha(b'unrelated')), dict(extra='unexpected')):
        altered = json.dumps({**json.loads(payload), **patch}).encode()
        out.write_bytes(altered)
        with serve(data, out, sha(altered)) as (call, _):
            assert not call(REVIEW, status=409)
    out.write_bytes(payload)
    with serve(data, out, sha(b'other')) as (call, _):
        assert not call(REVIEW, status=409)
    with serve(data, out) as (call, _):
        assert not call(REVIEW, status=409)
    with serve(data) as (call, _):
        assert not call(REVIEW, status=204)
        assert call(ROBOT) == robot and call(ROBOT + '/model') == model
    assert snapshot(data) == before
