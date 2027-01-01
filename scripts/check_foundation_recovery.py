"""Interop only. Supply the pinned Core tests directory on PYTHONPATH."""
import json
import os
from pathlib import Path
import subprocess

import pytest

from test_nominal_view_candidate import ROOT, archive, split
from review_registered_model import compare, load_consumer


def review_export(tmp_path, source):
    core = load_consumer(ROOT)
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
    assert report['stored'] == {'links': 0, 'joints': 0}
    assert 'private-input' not in json.dumps(report)
    assert stored.read_bytes() == previous and source.read_bytes() == original
    return report


def test_existing_projection_stays_empty_during_detached_review(tmp_path, split):
    report = review_export(tmp_path, archive(tmp_path, split))
    assert report['layout'] == 'LEGACY_SPLIT' and report['status'] == 'INTERPRETED_NOMINAL'
    assert report['view']['display_label'] == 'sample'
    assert len(report['view']['links']) == 3 and len(report['view']['joints']) == 2
    assert report['view']['joints'][1]['position'] is None


@pytest.mark.parametrize('vector,code', [
    ([0, 0, 9], 'GEOMETRY_CONFLICT'),
    ([0, 0], 'INVALID_VECTOR'),
])
def test_withheld_geometry_keeps_the_reason_without_private_details(tmp_path, split, vector, code):
    fields = ('parent_link_ref_str', 'child_link_ref_str', 'axis_vec3_float',
              'origin_xyz_m_vec3_float', 'origin_rpy_rad_vec3_float')
    joints = {key: {**{field: row[field] for field in fields}, 'joint_type_enum': row['type'].upper()}
              for key, row in split[1].items()}
    joints['mount']['origin_xyz_m_vec3_float'] = vector
    extra = ('profile/spec/01_foundation/actuation_topology.jsonc', json.dumps({'joints_map': joints}))
    report = review_export(tmp_path, archive(tmp_path, split, extra))
    assert report['status'] == 'WITHHELD'
    assert report['view'] is None and report['coverage'] is None
    assert report['diagnostics'] == [code]
