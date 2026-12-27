"""Check path ownership with a fake Tailscale inventory. Never change live listeners."""
from copy import deepcopy
from pathlib import Path
import json
import runpy
import unittest
from unittest.mock import Mock, patch


class DeviceFunnelTest(unittest.TestCase):
    def setUp(self):
        module = Path(__file__).resolve().parents[1] / "beta-funnel.py"
        self.mount = runpy.run_path(str(module))["mount"]
        self.domain = "trial.example.ts.net"
        self.values = {"TRIAL_PORT": "19443", "TRIAL_HOST": self.domain}
        self.authority = self.domain + ":443"
        self.config = {
            "Web": {
                self.authority: {"Handlers": {"/existing": {"Proxy": "http://127.0.0.1:8080"}}},
                self.domain + ":10000": {"Handlers": {"/": {"Proxy": "http://127.0.0.1:4000"}}},
            },
            "AllowFunnel": {self.authority: True}
        }
        self.original = deepcopy(self.config)
        self.handlers = self.config["Web"][self.authority]["Handlers"]
        self.run = Mock(side_effect=self.operate)
        self.patches = patch.dict(self.mount.__globals__, {
            "output": lambda args: json.dumps(self.config),
            "verify": Mock(),
            "host": lambda: self.domain,
            "run": self.run,
            "STATE": Path("/example"),
        })
        self.patches.start()
        self.addCleanup(self.patches.stop)

    def operate(self, args, **kwargs):
        self.assertIn("--set-path=/ravengate", args)
        self.assertIn("--https=443", args)
        self.assertNotIn("reset", args)
        if args[-1] == "off":
            del self.handlers["/ravengate"]
        else:
            self.assertEqual(args[-1], "http://127.0.0.1:19443")
            self.handlers["/ravengate"] = {"Proxy": args[-1]}

    def test_only_own_route_changes_and_repeats_are_noops(self):
        self.mount(self.values, True)
        self.mount(self.values, True)
        self.assertEqual(self.run.call_count, 1)
        self.mount(self.values, False)
        self.mount(self.values, False)
        self.assertEqual(self.run.call_count, 2)
        self.assertEqual(self.config, self.original)

    def test_never_convert_a_private_listener_to_a_funnel(self):
        self.config["AllowFunnel"] = {}
        with self.assertRaises(SystemExit):
            self.mount(self.values, True)
        self.run.assert_not_called()

    def test_never_add_to_or_remove_another_apps_route(self):
        for path in ("/ravengate", "/ravengate/admin"):
            self.handlers[path] = {"Proxy": "http://127.0.0.1:20000"}
            for activate in (True, False):
                with self.assertRaises(SystemExit):
                    self.mount(self.values, activate)
            del self.handlers[path]
        self.run.assert_not_called()

    def test_never_apply_the_trial_to_another_machine(self):
        with self.assertRaises(SystemExit):
            self.mount({**self.values, "TRIAL_HOST": "other.example.ts.net"}, True)
        self.run.assert_not_called()
