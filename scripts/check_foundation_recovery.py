"""Interop only. Supply the pinned Core tests directory on PYTHONPATH."""
import json
import os
from pathlib import Path
import subprocess

from test_nominal_view_candidate import ROOT, archive, split
from review_registered_model import compare, load_consumer


def test_existing_projection_stays_empty_during_detached_review(tmp_path, split):
    core = load_consumer(ROOT)
    source = archive(tmp_path, split)
    original = source.read_bytes()
    stored = tmp_path / 'model.json'
    subprocess.run([
        'cargo', 'test', '--manifest-path', 'services/api/Cargo.toml',
        'model_import::tests::export_nominal_body_fixture', '--', '--ignored', '--exact',
    ], env=dict(os.environ, CONSOLE_BODY_FIXTURE_ZIP=str(source), CONSOLE_BODY_FIXTURE_JSON=str(stored)),
       check=True, timeout=120)
    previous = stored.read_bytes()
    model = json.loads(previous)
    assert model['links'] == [] and model['joints'] == []
    robot = json.dumps(dict(id='instance-0001', kind='physical', adapter_id='console.unbound.v1',
                            rgd_model_id=model['model_id'])).encode()
    report = compare(core, robot, previous, original)
    assert report['layout'] == 'LEGACY_SPLIT' and report['status'] == 'INTERPRETED_NOMINAL'
    assert report['stored'] == {'links': 0, 'joints': 0}
    assert len(report['view']['links']) == 3 and len(report['view']['joints']) == 2
    assert report['view']['joints'][1]['position'] is None
    assert 'private-input' not in json.dumps(report)
    assert stored.read_bytes() == previous and source.read_bytes() == original
