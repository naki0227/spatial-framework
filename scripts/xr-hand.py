"""Android XRエミュレータの手か視線を動かす。中心の取り直しもできる。
使い方: python xr-hand.py <x1> <y1> <x2> <y2> [離す前に待つ秒数]
        python xr-hand.py recenter
環境変数 XR_POINTER=eye で、手の代わりに視線を動かす。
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


def events(messages, start, end, hold, pointer):
    def at(rate, pressed):
        x, y = (round(a + (b - a) * rate) for a, b in zip(start, end))
        return messages.InputEvent(
            **{f"xr_{pointer}_event": messages.MouseEvent(x=x, y=y, buttons=int(pressed))}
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
    messages, service = load(os.path.join(os.environ["ANDROID_HOME"], "emulator", "lib"))
    if sys.argv[1] == "recenter":
        command = messages.XrCommand(action=messages.XrCommand.RECENTER)
        sent = iter([messages.InputEvent(xr_command=command)])
        done = "中心を取り直した"
    elif sys.argv[1] == "head":
        x, y, z = map(float, sys.argv[2:5])
        sent = iter([messages.InputEvent(xr_head_movement_event=messages.Translation(delta_x=x, delta_y=y, delta_z=z))])
        done = f"頭を動かした {x} {y} {z}"
    elif sys.argv[1] == "gaze-hand":
        x1, y1, x2, y2 = map(int, sys.argv[2:6])

        def mixed():
            eye = list(events(messages, (x1, y1), (x1, y1), 0, "eye"))
            hand = list(events(messages, (x1, y1), (x2, y2), 0, "hand"))
            for e in eye[:6]:
                yield e
                time.sleep(WAIT)
            for e in hand[4:-1]:
                yield e
                time.sleep(WAIT)
            yield eye[-1]
            time.sleep(WAIT)

        sent = mixed()
        done = "視線で掴み、手で動かした"
    else:
        x1, y1, x2, y2, hold = map(int, [*sys.argv[1:], 0][:5])
        pointer = os.environ.get("XR_POINTER", "hand")
        sent = events(messages, (x1, y1), (x2, y2), hold, pointer)
        done = f"{pointer}: ({x1}, {y1}) から ({x2}, {y2}) へ"
    with grpc.insecure_channel("localhost:8554") as channel:
        stub = service.EmulatorControllerStub(channel)
        stub.streamInputEvent(sent, timeout=90)
    print(done)
