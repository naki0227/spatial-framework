"""Android XRエミュレータの手を動かす。
使い方: python xr-hand.py <x1> <y1> <x2> <y2> [離す前に待つ秒数]
座標は画面の画素。(x1, y1)で押し、(x2, y2)まで動かして離す。
通信の決まりは、エミュレータに付いてくる定義ファイルから作る（この中には入れない）。
"""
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


def events(messages, start, end, hold):
    def at(rate, pressed):
        x, y = (round(a + (b - a) * rate) for a, b in zip(start, end))
        return messages.InputEvent(
            xr_hand_event=messages.MouseEvent(x=x, y=y, buttons=int(pressed))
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
    x1, y1, x2, y2, hold = map(int, [*sys.argv[1:], 0][:5])
    messages, service = load(os.path.join(os.environ["ANDROID_HOME"], "emulator", "lib"))
    with grpc.insecure_channel("localhost:8554") as channel:
        stub = service.EmulatorControllerStub(channel)
        stub.streamInputEvent(events(messages, (x1, y1), (x2, y2), hold), timeout=90)
    print(f"手: ({x1}, {y1}) から ({x2}, {y2}) へ")
