"""Private, offline 01E candidate. No registry access, service requests or overwrite."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile

import review_registered_model as adapter

CHECK_PIN = 'f07485765ef5bdd6ac19bcade6c7ace5e3c54ba88e03e57a38a91c46fcf8b13b'


def load_check(root):
    root = Path(root).resolve(strict=True)
    reader = adapter.load_consumer(root)
    path = root / 'tools/check_nominal_import.py'
    if hashlib.sha256(path.read_bytes()).hexdigest() != CHECK_PIN:
        raise ValueError('Check pin mismatch')
    saved = sys.path[:]
    try:
        sys.path.insert(0, str(path.parent))
        import check_nominal_import as recovery_check
        if Path(recovery_check.__file__).resolve() != path or reader.review is not recovery_check.review:
            raise ValueError('Check origin mismatch')
        return reader, recovery_check
    finally:
        sys.path[:] = saved


def same_value(left, right):
    if isinstance(right, list):
        return (type(left) is list and len(left) == len(right)
                and all(same_value(a, b) for a, b in zip(left, right)))
    if type(right) in (float, int):
        return type(left) in (float, int) and left == right
    return type(left) is type(right) and left == right


def check_storage(model, report):
    """Empty historical projection or agreeing current rows. No repair of conflicting records."""
    if report['layout'] == 'LEGACY_SPLIT':
        if model['links'] or model['joints'] or model['geometry_state'] != 'no_joint_topology':
            raise ValueError('Review the existing historical projection')
        return
    if report['layout'] != 'DESCRIPTION_MAP' or model['geometry_state'] != 'declared_joint_topology_only':
        raise ValueError('Unsupported projection')
    for section in ('links', 'joints'):
        rows = model[section]
        expected = {item['id']: item for item in report['view'][section]}
        if len(rows) != len(expected) or {row['id'] for row in rows} != set(expected):
            raise ValueError('Stored membership conflict')
        for row in rows:
            item = dict(expected[row['id']])
            if section == 'joints':
                # console.v1 has angular slots only. Never reinterpret an old number as metres.
                position = item.pop('position')
                angular = position if position and position['unit'] == 'rad' else {}
                item.update(lower_limit=angular.get('lower'), upper_limit=angular.get('upper'))
            for field, value in item.items():
                if field not in row or not same_value(row[field], value):
                    raise ValueError('Stored declaration conflict')


def prepare(reader, check, robot_raw, model_raw, raw, *, original=None):
    """Regenerate from a stable snapshot. Never accept a report as the input authority."""
    audit = check.assess(raw, model_raw, original=original)
    if audit['round_trip'] != 'MATCH_NOMINAL_ONLY':
        raise ValueError('Incomplete nominal review')
    if audit['layout'] == 'DESCRIPTION_MAP' and audit['producer_replay'] != 'MATCH_TWO_DOCUMENTS':
        raise ValueError('Original producer input required')
    source = reader.source
    model = source.parse_object(source.decode_text(model_raw))
    report = adapter.compare(reader, robot_raw, model_raw, raw)
    if (report['status'] != 'INTERPRETED_NOMINAL' or report['view'] != audit['view']
            or report['coverage'] != audit['coverage'] or report['layout'] != audit['layout']
            or report['integrity'] != audit['integrity']
            or report['model_response_sha256'] != audit['stored_response_sha256']):
        raise ValueError('Review disagreement')
    check_storage(model, report)
    return adapter.encode(report), audit


def publish(path, payload):
    """Publish a complete file exclusively. A retry may verify identical previous bytes."""
    directory = path.parent
    meta = directory.lstat()
    if directory.is_symlink() or meta.st_uid != os.getuid() or meta.st_mode & 0o077:
        raise ValueError('Private directory required')
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as handle:
        temp = Path(handle.name)
        try:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
            if temp.read_bytes() != payload:
                raise ValueError('Staging failed')
            try:
                os.link(temp, path)
            except FileExistsError:
                existing = path.lstat()
                if (path.is_symlink() or not path.is_file() or existing.st_uid != os.getuid()
                        or existing.st_mode & 0o077 or existing.st_size != len(payload)
                        or existing.st_nlink != 1 or path.read_bytes() != payload):
                    raise ValueError('Existing output differs') from None
        finally:
            temp.unlink(missing_ok=True)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('core', 'robot', 'stored-model', 'archive', 'out'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--original', type=Path, help='Exact producer input for current imports')
    args = parser.parse_args()
    try:
        reader, check = load_check(args.core)
        src = reader.source
        inputs = [(args.robot, src.MAX_FILE), (args.stored_model, src.MAX_FILE),
                  (args.archive, reader.MAX_ARCHIVE)]
        if args.original is not None:
            inputs.append((args.original, reader.MAX_ARCHIVE))
        def capture():
            return [src.read_regular(*pair) for pair in inputs]
        captured = capture()
        if any(args.out.resolve() == item.resolve() for item, _ in inputs):
            raise ValueError('Input/output alias')
        payload, audit = prepare(reader, check, *captured[:3], original=args.original)
        if captured != capture():
            raise ValueError('Snapshot changed')
        publish(args.out, payload)
        if src.read_regular(args.out, adapter.MAX_REPORT) != payload:
            raise ValueError('Readback failed')
    except Exception:
        parser.exit(1, 'No admission. Check the trusted inputs, private output and current projection.\n')
    print(json.dumps({'scope': 'SOURCE_ONLY', 'round_trip': audit['round_trip'],
                      'producer_replay': audit['producer_replay'], 'review_sha256': src.sha(payload)}))


if __name__ == '__main__':
    main()
