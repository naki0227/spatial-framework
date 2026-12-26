// Macの画面に映ったシミュレーターを、マウスで操作する。
// 使い方:
//   swift simulator-mouse.swift drag <Macの画面.png> <r,g,b> <右へ引く量> <下へ引く量>
//     その色の物をつまんで引く。量はMacの画面のポイント
//   swift simulator-mouse.swift leave <Macの画面.png> <r,g,b> <右へ引く量> <下へ引く量>
//     同じように引き、離す前にホームへ戻る
//   swift simulator-mouse.swift stretch <Macの画面.png> <r,g,b> <指を広げる量>
//     その色の物を両手でつまみ、左右へ広げる（Optionを押すと、反対側に2つ目の手が出る）
//   swift simulator-mouse.swift width <Macの画面.png> <r,g,b>
//     その色の物の、画面での幅を出す
//   swift simulator-mouse.swift press <Macの画面.png> <r,g,b> <シミュレーターの画面.png> <x,y>
//     シミュレーターの画面の x,y（左上が0,0、右下が1,1）を押す。
//     Macの画面のどこに当たるかは、両方に映っている色の範囲から求める
//   swift simulator-mouse.swift home
//     シミュレーターのホームボタン（⇧⌘H）を押す
import AppKit

func home() {
    for down in [true, false] {
        let event = CGEvent(keyboardEventSource: nil, virtualKey: 4, keyDown: down)! // 4はH
        event.flags = [.maskCommand, .maskShift]
        event.post(tap: .cghidEventTap)
        usleep(300_000)
    }
}

let args = CommandLine.arguments
if args.count == 2, args[1] == "home" {
    home()
    sleep(5)
    exit(0)
}

func load(_ path: String) -> CGImage {
    guard let file = try? Data(contentsOf: URL(fileURLWithPath: path)), let image = NSBitmapImageRep(data: file)?.cgImage
    else { fatalError("cannot read \(path)") }
    return image
}

/// 色の合う点の、縦と横の並び。小さい順。
func find(_ color: String, in image: CGImage) -> (xs: [Int], ys: [Int]) {
    let width = image.width, height = image.height
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    CGContext(
        data: &pixels, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    let want = color.split(separator: ",").map { Int($0)! }
    var xs: [Int] = [], ys: [Int] = []
    for at in 0..<(width * height) where (0..<3).allSatisfy({ abs(Int(pixels[at * 4 + $0]) - want[$0]) < 30 }) {
        xs.append(at % width)
        ys.append(at / width)
    }
    guard xs.count > 200 else {
        print("mouse: nothing with \(color) on the \(width)x\(height) image (\(xs.count) pixels)")
        exit(1)
    }
    return (xs.sorted(), ys.sorted())
}

/// `part` の割合の位置にある値。端の外れ値を避ける。
func rank(_ values: [Int], _ part: Double) -> CGFloat { CGFloat(values[Int(Double(values.count - 1) * part)]) }

let source = CGEventSource(stateID: .hidSystemState)
var last = CGPoint.zero
var flags: CGEventFlags = []
func mouse(_ type: CGEventType, _ point: CGPoint) {
    let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: .left)!
    // 作った信号には移動量が入らない。入れないと、掴めても動かない（実験10）
    event.setIntegerValueField(.mouseEventDeltaX, value: Int64((point.x - last.x).rounded()))
    event.setIntegerValueField(.mouseEventDeltaY, value: Int64((point.y - last.y).rounded()))
    event.flags = flags
    event.post(tap: .cghidEventTap)
    last = point
}

func option(_ down: Bool) {
    flags = down ? .maskAlternate : []
    let event = CGEvent(keyboardEventSource: source, virtualKey: 58, keyDown: down)! // 58は左のOption
    event.type = .flagsChanged
    event.flags = flags
    event.post(tap: .cghidEventTap)
}

/// 今の場所から、つまんだまま引く。Macが混んでいて反応が遅れるので、間をあけてゆっくり動かす。
func pull(_ dx: CGFloat, _ dy: CGFloat) {
    let from = last
    sleep(3)
    mouse(.leftMouseDown, from)
    sleep(5)
    let steps = max(1, Int(max(abs(dx), abs(dy)) / 2))
    for step in 1...steps {
        let t = CGFloat(step) / CGFloat(steps)
        mouse(.leftMouseDragged, CGPoint(x: (from.x + dx * t).rounded(), y: (from.y + dy * t).rounded()))
        usleep(150_000)
    }
    sleep(5)
}

guard args.count >= 4 else { fatalError("see the usage at the top of this file") }
let host = load(args[2])
let seen = find(args[3], in: host)
let scale = CGFloat(host.width) / CGDisplayBounds(CGMainDisplayID()).width
let center = CGPoint(x: rank(seen.xs, 0.5) / scale, y: rank(seen.ys, 0.5) / scale)

switch args[1] {
case "drag", "leave":
    let dx = Double(args[4])!, dy = Double(args[5])!
    print("mouse: \(args[1]) \(center) by \(dx), \(dy)")
    mouse(.mouseMoved, center)
    pull(dx, dy)
    if args[1] == "leave" {
        home()
        sleep(5)
    }
    mouse(.leftMouseUp, last)
case "stretch":
    print("mouse: stretch \(center) by \(args[4])")
    mouse(.mouseMoved, center)
    sleep(2)
    option(true)
    sleep(2)
    mouse(.mouseMoved, CGPoint(x: center.x + 20, y: center.y))
    pull(Double(args[4])!, 0)
    mouse(.leftMouseUp, last)
    option(false)
case "width":
    print(Int(rank(seen.xs, 0.95) - rank(seen.xs, 0.05)))
    exit(0)
case "press":
    let device = load(args[4])
    let same = find(args[3], in: device)
    let part = args[5].split(separator: ",").map { Double($0)! }
    let target = CGPoint(x: part[0] * Double(device.width), y: part[1] * Double(device.height))
    let zoom = (rank(seen.xs, 0.95) - rank(seen.xs, 0.05)) / (rank(same.xs, 0.95) - rank(same.xs, 0.05))
    let at = CGPoint(
        x: (rank(seen.xs, 0.5) + (target.x - rank(same.xs, 0.5)) * zoom) / scale,
        y: (rank(seen.ys, 0.5) + (target.y - rank(same.ys, 0.5)) * zoom) / scale
    )
    print("mouse: press \(args[5]) at \(at), zoom \(zoom)")
    mouse(.mouseMoved, at)
    sleep(3)
    mouse(.leftMouseDown, at)
    sleep(1)
    mouse(.leftMouseUp, at)
default: fatalError("unknown command \(args[1])")
}
sleep(5)
