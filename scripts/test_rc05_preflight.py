"""Negative conformance for RC screening; no host or daemon calls."""
from pathlib import Path
import unittest
from unittest.mock import patch
import rc05_preflight as rc

ROOT = Path("/synthetic/rc")
HEAD = "1" * 40

def fixture():
    networks = {"api": rc.NETWORKS, "web": {"default"}, "module-agent": {"lab-agent"},
                "boot-manager": {"boot-internal"}, "gateway": {"default"}}
    services = {}
    for name, mounts in rc.expected_mounts(ROOT).items():
        s = {"cap_drop": ["ALL"], "security_opt": ["no-new-privileges:true"],
             "restart": "no", "networks": {n: None for n in networks[name]},
             "volumes": [{"target": t, "type": v[0], "source": v[1], "read_only": v[2]}
                         for t, v in mounts.items()]}
        if name == "gateway":
            s.update(image="caddy:2.10-alpine", cap_add=["NET_BIND_SERVICE"],
                     ports=[dict(host_ip="127.0.0.1", published="8188", target=8080, protocol="tcp")])
        else:
            s.update(read_only=True, build=dict(context=str(ROOT), dockerfile="deploy/Dockerfile."+name,
                       labels={"org.opencontainers.image.revision": HEAD}))
        if name == "api":
            s["environment"] = dict(CONSOLE_IMU_INGEST_TOKEN="", CONSOLE_IMU_ALLOWED_ROBOT_IDS="",
                                    CONSOLE_ALLOWED_ORIGINS="")
        if name == "boot-manager":
            next(v for v in s["volumes"] if v["target"]=="/app/console-data")["volume"]={"nocopy":True}
        services[name] = s
    return dict(name=rc.PROJECT, services=services,
                volumes={v:{"name":rc.PROJECT+"_"+v} for v in rc.VOLUMES},
                networks={n:{"name":rc.PROJECT+"_"+n,"internal":n!="default"} for n in rc.NETWORKS})

class TestPreflight(unittest.TestCase):
    def reject(self, mutate):
        v=fixture();mutate(v)
        with self.assertRaises(rc.Hold):
            rc.validate_compose(v, ROOT, HEAD)

    def test_exact_isolated_model(self):
        self.assertTrue(rc.validate_compose(fixture(), ROOT, HEAD))

    def test_public_or_production_port(self):
        for p in ({"host_ip":"0.0.0.0"},{"published":"8088"},{"protocol":"udp"},{"target":80}):
            self.reject(lambda v:v["services"]["gateway"]["ports"][0].update(p))
        self.reject(lambda v:v["services"]["web"].update(ports=[{"published":"3000"}]))

    def test_project_network_volume_scope(self):
        self.reject(lambda v:v.update(name="openrgd-console"))
        self.reject(lambda v:v["networks"]["lab-agent"].update(internal=False))
        self.reject(lambda v:v["volumes"]["console_data"].update(external=True))
        self.reject(lambda v:v["volumes"]["console_data"].update(name="openrgd-console_console_data"))
        self.reject(lambda v:v["networks"]["default"].update(external=True))

    def test_no_hardware_or_shared_mounts(self):
        for p in ({"devices":["/dev/ttyUSB0"]},{"privileged":True},{"network_mode":"host"},
                  {"cap_add":["SYS_ADMIN"]},{"pid":"host"},{"read_only":False}):
            self.reject(lambda v:v["services"]["api"].update(p))
        self.reject(lambda v:v["services"]["web"]["volumes"].append(
            {"type":"bind","source":"/var/run/docker.sock","target":"/sock"}))
        self.reject(lambda v:next(x for x in v["services"]["boot-manager"]["volumes"]
                    if x["target"]=="/app/console-data").update(volume={"nocopy":False}))
        self.reject(lambda v:v["services"]["api"]["volumes"][0].update(source="/production/config"))

    def test_no_ci_or_live_ingress(self):
        for p in ({"CONSOLE_IMU_INGEST_TOKEN":"token"},{"CONSOLE_IMU_ALLOWED_ROBOT_IDS":"paky-01"},
                  {"CI":"true"},{"GITHUB_ACTIONS":"true"},{"CONSOLE_INSTALL_WORKSPACE":"ci-isolated-v1"}):
            self.reject(lambda v:v["services"]["api"]["environment"].update(p))

    def test_wrong_build_identity(self):
        self.reject(lambda v:v["services"]["api"]["build"]["labels"].update(
            {"org.opencontainers.image.revision":"2"*40}))
        self.reject(lambda v:v["services"]["web"]["build"].update(context="/production"))

    def test_environment_fences(self):
        for name in ("DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS_VERIFY","COMPOSE_FILE",
                     "COMPOSE_PROFILES","CONSOLE_INSTALL_WORKSPACE","CONSOLE_MANAGER_BRIDGE"):
            with self.subTest(name=name), self.assertRaises(rc.Hold):
                rc.check_environment({name:"set"})
        rc.check_environment({"PATH":"/usr/bin","HOME":"/tmp"})

    def test_remote_endpoint_rejected_without_socket_lookup(self):
        with patch.object(Path,"is_socket",side_effect=AssertionError("unexpected socket lookup")):
            for endpoint in ("ssh://remote","tcp://127.0.0.1:2375","npipe:////./pipe/docker_engine",
                             "unix://relative","unix:///tmp/sock?x"):
                self.assertFalse(rc.local_endpoint(endpoint))
        with patch.object(Path,"is_socket",return_value=True):
            self.assertTrue(rc.local_endpoint("unix:///var/run/docker.sock"))

    def test_published_port_ranges(self):
        self.assertTrue(rc.published_conflict("127.0.0.1:8188->8080/tcp"))
        self.assertTrue(rc.published_conflict("0.0.0.0:8180-8190->80-90/tcp"))
        self.assertFalse(rc.published_conflict("127.0.0.1:8088->8080/tcp, 8188/tcp"))

if __name__ == "__main__":
    unittest.main()
