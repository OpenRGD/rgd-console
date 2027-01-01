"""CORE-RGD-IMPORT-01A. Compare explicit private inputs offline, without opening a registry."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile

CORE_COMMIT = '6eab1ded1f336e7e4b881f933f30db6143df0f4b'
NOMINAL = Path('contracts/foundation-consistency/nominal-view/v0.1.0')
PINS = {
    NOMINAL / 'foundation_review.py': '31e61657d2fd9273f285d26aa2bfb48815b8c737704aeec8212a53ba695a7cd5',
    NOMINAL / 'nominal_view.py': 'e4e69070b9b7c7c189b1ed3f8f7908d7690c18e219fd737e4bcc08df49b1fc93',
    Path('contracts/source-assessment/v0.1.0/assessment.py'): 'bdc5a8eccf0d01f7567e543e4dd3331bd538e31fa60d4729fc3ecdcb9661d67a',
}
MAX_REPORT = 256 * 1024


def load_consumer(root):
    """Use only the detached candidate from a trusted checkout and pinned canonical install."""
    root = Path(root).resolve(strict=True)
    for path, digest in PINS.items():
        if hashlib.sha256((root / path).read_bytes()).hexdigest() != digest:
            raise ValueError('Consumer pin mismatch')
    saved = sys.path[:]
    try:
        sys.path.insert(0, str(root / NOMINAL))
        import foundation_review
        for path in PINS:
            if Path(sys.modules[path.stem].__file__).resolve() != (root / path).resolve():
                raise ValueError('Unexpected consumer origin')
        foundation_review.source.check_core_pin()
        return foundation_review
    finally:
        sys.path[:] = saved


def diagnostic_code(item):
    """Keep the category of a field-qualified Core finding, never its payload."""
    category = item['code'].partition(':')[0]
    if not re.fullmatch('[A-Z0-9_]{1,80}', category):
        raise ValueError('Unexpected Core diagnostic')
    return category


def compare(core, robot_raw, model_raw, raw):
    source = core.source
    robot = source.parse_object(source.decode_text(robot_raw))
    model = source.parse_object(source.decode_text(model_raw))
    instance_id = robot['id']
    model_id = model['model_id']
    digest = model['source_sha256']
    if (not re.fullmatch('instance-[0-9]{4,20}', instance_id)
            or robot['kind'] != 'physical' or robot['adapter_id'] != 'console.unbound.v1'
            or robot['rgd_model_id'] != model_id or not source.HASH.fullmatch(digest)
            or model_id != 'rgd-' + digest[7:27] or source.sha(raw) != digest
            or model['source_format'] != 'openrgd-source-profile-zip'
            or model['integrity_state'] != 'canonical_not_verified'
            or model['profile_state'] not in ('structurally_inspected', 'partial_foundation')
            or not isinstance(model['links'], list) or not isinstance(model['joints'], list)):
        raise ValueError('Invalid registry or archive binding')

    # Use the exact bytes for both commitments and the Core stored-model comparison.
    with tempfile.TemporaryDirectory(prefix='rgd-compare-') as tmp:
        snapshot = Path(tmp) / 'source.zip'
        snapshot.write_bytes(raw)
        stored = Path(tmp) / 'model.json'
        stored.write_bytes(model_raw)
        result = core.review(snapshot, expected_archive_sha256=digest, stored_model=stored)
    binding = result['source']
    counts = {'links': len(model['links']), 'joints': len(model['joints'])}
    if (result['schema'] != 'openrgd.foundation.nominal-view.v0.1.0-candidate'
            or result['authority'] != 'SOURCE_ONLY' or result['review_required'] is not True
            or binding.get('archive_sha256') != digest
            or binding.get('stored_comparison') != {'archive_match': True, **counts}
            or result['status'] not in ('INTERPRETED_NOMINAL', 'PARTIAL', 'WITHHELD')):
        raise ValueError('Unbound source report')
    codes = sorted({diagnostic_code(item) for item in result['diagnostics']})
    return {
        'schema': 'console.foundation-review.v0.1-candidate', 'core_commit': CORE_COMMIT,
        'instance_id': instance_id, 'model_id': model_id, 'archive_sha256': digest,
        'model_response_sha256': source.sha(model_raw), 'robot_response_sha256': source.sha(robot_raw),
        'stored': counts, 'authority': result['authority'], 'review_required': True,
        'status': result['status'], 'integrity': binding.get('integrity'),
        'layout': result.get('layout'), 'coverage': result.get('coverage'),
        'diagnostics': codes, 'physical_pose_verified': False,
        'view': result['view'] if result['status'] == 'INTERPRETED_NOMINAL' else None,
    }


def encode(report):
    payload = json.dumps(report, ensure_ascii=False, allow_nan=False, sort_keys=True,
                         separators=(',', ':')).encode()
    if len(payload) > MAX_REPORT:
        raise ValueError('Report over budget')
    return payload


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('core', 'robot', 'stored-model', 'archive', 'out'):
        parser.add_argument('--' + name, type=Path, required=True)
    args = parser.parse_args()
    try:
        core = load_consumer(args.core)
        inputs = [(args.robot, core.source.MAX_FILE), (args.stored_model, core.source.MAX_FILE),
                  (args.archive, core.MAX_ARCHIVE)]
        captured = [core.source.read_regular(*pair) for pair in inputs]
        report = compare(core, *captured)
        payload = encode(report)
        if any(core.source.read_regular(*pair) != value for pair, value in zip(inputs, captured)):
            raise ValueError('Input changed')
        with os.fdopen(os.open(args.out, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as out:
            out.write(payload)
    except Exception:
        parser.exit(1, 'Review unavailable. Check pins, private inputs, binding and unused output path.\n')
    print(report['status'], 'SOURCE_ONLY')
    return 0 if report['status'] == 'INTERPRETED_NOMINAL' else 2


if __name__ == '__main__':
    sys.exit(main())
