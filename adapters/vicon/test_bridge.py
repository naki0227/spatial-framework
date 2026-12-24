"""実物のSDKの代わりに、公式ソースで確かめた約束どおりに答える偽物で確かめる。"""

import json
import pathlib
import threading
import unittest
import urllib.request

import bridge

CASES = pathlib.Path(__file__).parents[2] / "spec/cases/vicon-frames.jsonl"
S = 0.7071067811865476
SHOWN = {
    100: {"box": ((600.0, -250.0, 900.0), (0.0, 0.0, 0.0, 1.0)), "someone": ((0, 0, 0), (0, 0, 0, 1))},
    101: {"box": None, "glasses": ((0.0, 0.0, 1600.0), (0.0, 0.0, S, S))},
}


class FakeClient:
    def __init__(self, frame=100):
        self.frame = frame

    def Connect(self, address): ...
    def EnableSegmentData(self): ...
    def GetFrame(self): return True
    def GetFrameNumber(self): return self.frame
    def GetLatencyTotal(self): return 0.005
    def GetSubjectNames(self): return list(SHOWN[self.frame])
    def GetSubjectRootSegmentName(self, name): return "root"

    def GetSegmentGlobalTranslation(self, name, segment):
        shown = SHOWN[self.frame][name]
        return (shown[0], False) if shown else ((0.0, 0.0, 0.0), True)

    def GetSegmentGlobalRotationQuaternion(self, name, segment):
        shown = SHOWN[self.frame][name]
        return (shown[1], False) if shown else ((1.0, 0.0, 0.0, 0.0), True)


class BridgeTest(unittest.TestCase):
    def test_受け手と共有する例と同じ行になる(self):
        expected = [json.loads(line) for line in CASES.read_text().splitlines()]
        wanted = ["box", "glasses"]
        actual = [
            bridge.read_frame(FakeClient(100), wanted, 1_000_000_000),
            bridge.read_frame(FakeClient(101), wanted, 1_010_000_000),
        ]
        self.assertEqual(actual, expected)

    def test_足りない関数を名前で知らせる(self):
        self.assertEqual(bridge.missing_methods(FakeClient()), [])
        self.assertEqual(bridge.missing_methods(object()), list(bridge.METHODS))

    def test_切れたらつなぎ直す(self):
        class Sdk:
            class DataStreamException(Exception): ...
            made = 0

            @classmethod
            def Client(cls):
                cls.made += 1
                client = FakeClient()
                if cls.made == 1:
                    def fail(_): raise cls.DataStreamException("NotConnected")
                    client.Connect = fail
                return client

        line = next(bridge.vicon_lines(Sdk, "localhost:801", ["box"]))
        self.assertEqual((Sdk.made, json.loads(line)["frame"]), (2, 100))

    def test_最新の行をHTTPで受け取れる(self):
        latest = bridge.Latest()
        server = bridge.make_server(latest, "127.0.0.1", 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        latest.put("古い")
        latest.put('{"frame": 2}')
        url = f"http://127.0.0.1:{server.server_port}/tracking"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(url, timeout=5) as response:
            self.assertEqual(response.headers["Content-Type"], "text/event-stream")
            self.assertEqual(response.readline(), b'data: {"frame": 2}\n')

    def test_記録を繰り返し流せる(self):
        lines = bridge.replay_lines(CASES)
        self.assertEqual([json.loads(next(lines))["frame"] for _ in range(3)], [100, 101, 100])


if __name__ == "__main__":
    unittest.main()
