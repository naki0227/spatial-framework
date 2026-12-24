"""Viconの計測値を、ブラウザやグラスのアプリへ流す橋渡し。

値は変換せず、Viconの既定の軸 (+X前・+Y左・+Z上) と mm のまま送る。変換は受け手側の1か所で行う。
Vicon DataStream SDK (vicon_dssdk) は同梱しない。利用者がViconの配布物から入れる。
"""

import argparse
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FORMAT = "vicon-frame/1"
# C++版1.11のソースで意味を確かめた名前。Python版の実物では未確認なので、起動時に有無を調べる
METHODS = (
    "Connect",
    "EnableSegmentData",
    "GetFrame",
    "GetFrameNumber",
    "GetLatencyTotal",
    "GetSubjectNames",
    "GetSubjectRootSegmentName",
    "GetSegmentGlobalTranslation",
    "GetSegmentGlobalRotationQuaternion",
)


def missing_methods(client):
    return [name for name in METHODS if not callable(getattr(client, name, None))]


def read_frame(client, wanted, now_ns):
    """今のフレームを1行分の辞書にする。wantedにない名前は送らない (人の名前のことがあるため)。"""
    present = set(client.GetSubjectNames())
    subjects = []
    for name in wanted:
        subject = {"name": name, "lost": True}
        if name in present:
            root = client.GetSubjectRootSegmentName(name)
            t, t_hidden = client.GetSegmentGlobalTranslation(name, root)
            q, q_hidden = client.GetSegmentGlobalRotationQuaternion(name, root)
            # 隠れた時の値は原点なので、値では判断しない
            if not (t_hidden or q_hidden):
                subject = {"name": name, "t": list(t), "q": list(q)}
        subjects.append(subject)
    return {
        "format": FORMAT,
        "frame": client.GetFrameNumber(),
        "received_ns": now_ns,
        "latency_ms": client.GetLatencyTotal() * 1000,
        "subjects": subjects,
    }


def vicon_lines(sdk, address, wanted):
    """切れたら1秒おきにつなぎ直す。"""
    while True:
        try:
            client = sdk.Client()
            missing = missing_methods(client)
            if missing:
                raise SystemExit(f"このvicon_dssdkには必要な関数がない: {', '.join(missing)}")
            client.Connect(address)
            client.EnableSegmentData()
            while True:
                if client.GetFrame():
                    frame = read_frame(client, wanted, time.monotonic_ns())
                    yield json.dumps(frame, ensure_ascii=False, allow_nan=False)
                else:
                    time.sleep(0.001)
        except sdk.DataStreamException as error:
            print(f"Vicon: {error}。1秒後につなぎ直す", file=sys.stderr)
            time.sleep(1)


def replay_lines(path):
    """記録した時の間隔で、繰り返し流す。"""
    with open(path, encoding="utf-8") as file:
        lines = [line.strip() for line in file if line.strip()]
    if not lines:
        raise SystemExit(f"{path}: 記録が空")
    while True:
        before = None
        for line in lines:
            at = json.loads(line)["received_ns"]
            time.sleep(0.01 if before is None else max(0, at - before) / 1e9)
            before = at
            yield line


class Latest:
    """最新の1行だけを持つ。遅い相手には途中を飛ばし、古い位置をためない。"""

    def __init__(self):
        self._changed = threading.Condition()
        self._count = 0
        self._line = None

    def put(self, line):
        with self._changed:
            self._count += 1
            self._line = line
            self._changed.notify_all()

    def after(self, count, timeout):
        with self._changed:
            self._changed.wait_for(lambda: self._count > count, timeout)
            return self._count, self._line


def make_server(latest, host, port):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != "/tracking":
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            count = 0
            try:
                while True:
                    now, line = latest.after(count, timeout=5)
                    # 新しい値がない時も送り、切れた相手に気づく
                    self.wfile.write(f"data: {line}\n\n".encode() if now > count else b":\n\n")
                    self.wfile.flush()
                    count = now
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True
    return server


def main():
    parser = argparse.ArgumentParser(description="Viconの位置をServer-Sent Eventsで流す")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--vicon", metavar="HOST:PORT", help="例: localhost:801")
    source.add_argument("--replay", metavar="FILE", help="記録を流す。SDKは不要")
    parser.add_argument("--subject", action="append", default=[], help="送る物体の名前。複数可")
    parser.add_argument("--record", metavar="FILE", help="流した行を書き足す")
    parser.add_argument("--host", default="127.0.0.1", help="外へ公開する時だけ変える")
    parser.add_argument("--port", type=int, default=8777)
    args = parser.parse_args()

    if args.vicon:
        if not args.subject:
            parser.error("--vicon には --subject が要る")
        try:
            from vicon_dssdk import ViconDataStream
        except ImportError:
            raise SystemExit("vicon_dssdk がない。Vicon DataStream SDKに付属のものを入れる")
        lines = vicon_lines(ViconDataStream, args.vicon, args.subject)
    else:
        lines = replay_lines(args.replay)

    latest = Latest()
    server = make_server(latest, args.host, args.port)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"http://{args.host}:{args.port}/tracking")
    record = open(args.record, "a", encoding="utf-8") if args.record else None
    try:
        for line in lines:
            latest.put(line)
            if record:
                record.write(line + "\n")
    except KeyboardInterrupt:
        pass
    finally:
        if record:
            record.close()


if __name__ == "__main__":
    main()
