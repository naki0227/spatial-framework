"""Android XRエミュレータの手か視線を動かす。
使い方: python xr-hand.py <x1> <y1> <x2> <y2> [離す前に待つ秒数] [hand|eye|switch]
switchは、視線で掴んだ途中で手に替える。OSは視線の入力を取り消す。
座標は画面の画素。(x1, y1)で押し、(x2, y2)まで動かして離す。
通信の決まりは、エミュレータに付いてくる定義ファイルから作る（この中には入れない）。
"""
import argparse
import os
import sys
import tempfile
import time

import grpc
from grpc_tools import protoc

STEPS = 12
WAIT = 0.4  # 描画が遅いので、1歩ごとに待つ


def load(folder):
    out = tempfile.mkdtemp()
    well_known = os.path.join(os.path.dirname(protoc.__file__), "_proto")
    if protoc.main([
        "protoc", f"-I{folder}", f"-I{well_known}",
        f"--python_out={out}", f"--grpc_python_out={out}", "emulator_controller.proto",
    ]):
        sys.exit("定義ファイルを読めない")
    sys.path.insert(0, out)
    import emulator_controller_pb2 as messages
    import emulator_controller_pb2_grpc as service

    return messages, service


def events(messages, start, end, hold, pointer):
    def at(rate, pressed):
        by = pointer if pointer != "switch" else "hand" if rate > 0.1 else "eye"
        x, y = (round(a + (b - a) * rate) for a, b in zip(start, end))
        return messages.InputEvent(
            **{f"xr_{by}_event": messages.MouseEvent(x=x, y=y, buttons=int(pressed))}
        )

    for _ in range(4):
        yield at(0, False)
        time.sleep(WAIT)
    for step in range(STEPS + 1):
        yield at(step / STEPS, True)
        time.sleep(WAIT)
    for _ in range(round(hold / WAIT)):
        yield at(1, True)
        time.sleep(WAIT)
    yield at(1, False)
    time.sleep(WAIT)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("x1", "y1", "x2", "y2"):
        parser.add_argument(name, type=int)
    parser.add_argument("hold", type=int, nargs="?", default=0)
    parser.add_argument("pointer", choices=["hand", "eye", "switch"], nargs="?", default="hand")
    args = parser.parse_args()
    start, end = (args.x1, args.y1), (args.x2, args.y2)
    messages, service = load(os.path.join(os.environ["ANDROID_HOME"], "emulator", "lib"))
    with grpc.insecure_channel("localhost:8554") as channel:
        stub = service.EmulatorControllerStub(channel)
        stub.streamInputEvent(events(messages, start, end, args.hold, args.pointer), timeout=90)
    print(f"{args.pointer}: {start} から {end} へ")
