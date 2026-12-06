#!/usr/bin/env python3
"""CI-only negative HTTP boundary for standard and integrated RC images.

Run only against the two synthetic stacks started by verify.yml.
A successful normal Visual page does not imply a simulation service.
"""
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(ProxyHandler({}), NoRedirect())
LIMIT = 8 * 1024 * 1024


def request(origin, path, body=None):
    headers = {"X-OpenRGD-Visual-Lab": "1", "Accept": "application/json",
               "Origin": origin}
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = Request(origin + path, data=body, headers=headers)
    try:
        response = OPENER.open(req, timeout=10)
    except HTTPError as exc:
        response = exc
    with response:
        data = response.read(LIMIT + 1)
        if len(data) > LIMIT:
            raise RuntimeError("Response exceeds CI boundary budget")
        return response.code, data, response.headers


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    for port in (8088, 8188):
        origin = f"http://127.0.0.1:{port}"
        code, page, headers = request(origin, "/visual-effects")
        require(code == 200 and bool(page), f"{port}: Visual page missing")
        if port == 8188:
            require(headers.get("X-OpenRGD-Lab") == "console-025a",
                    "Unexpected RC gateway")
        for path, body in (("/__visual_simulation/status", None),
                           ("/__visual_simulation/run", b"[]"),
                           ("/__visual_simulation/rhythm", None),
                           ("/__visual_simulation/rhythm/minimal", None),
                           ("/__visual_simulation/rhythm/custom", b"{}")):
            code, _, headers = request(origin, path, body)
            require(code in (404, 405),
                    f"{port} {path}: expected absent route, received HTTP {code}")
            if port == 8188:
                require(headers.get("X-OpenRGD-Lab") == "console-025a",
                        "Unexpected RC gateway")
        print(f"PASS {port}: Visual page available; synthetic simulation routes absent")


if __name__ == "__main__":
    main()
