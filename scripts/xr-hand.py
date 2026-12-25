"""Android XRエミュレータの手や視線を、マウスの代わりに動かす。
使い方: python xr-hand.py <hand|eye|mouse> <x1> <y1> <x2> <y2>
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


def events(messages, kind, start, end):
    field = {"hand": "xr_hand_event", "eye": "xr_eye_event", "mouse": "mouse_event"}[kind]

    def at(rate, pressed):
        x, y = (round(a + (b - a) * rate) for a, b in zip(start, end))
        event = messages.MouseEvent(x=x, y=y, buttons=int(pressed))
        return messages.InputEvent(**{field: event})

    for _ in range(4):
        yield at(0, False)
        time.sleep(WAIT)
    for step in range(STEPS + 1):
        yield at(step / STEPS, True)
        time.sleep(WAIT)
    yield at(1, False)
    time.sleep(WAIT)


if __name__ == "__main__":
    kind, *numbers = sys.argv[1:]
    x1, y1, x2, y2 = map(int, numbers)
    messages, service = load(os.path.join(os.environ["ANDROID_HOME"], "emulator", "lib"))
    with grpc.insecure_channel("localhost:8554") as channel:
        stub = service.EmulatorControllerStub(channel)
        stub.streamInputEvent(events(messages, kind, (x1, y1), (x2, y2)), timeout=60)
    print(f"{kind}: ({x1}, {y1}) から ({x2}, {y2}) へ")
