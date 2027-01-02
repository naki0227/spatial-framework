import AVFoundation
import JavaScriptCore
import Observation

/// 共通のコード（`src/native.ts`）が1コマごとに返すもの
struct Frame: Decodable {
    struct Hud: Decodable { let left: Double, seconds, score, combo: String }
    struct Card: Decodable { let title, score: String, lines: [String], button: String }
    struct Sound: Decodable, Hashable { let name: String, combo: Int }
    let state: String
    let best: Int
    let hud: Hud?
    let card: Card?
    let sounds: [Sound]
    let poses: [Float]
}
struct Room: Decodable {
    struct Seat: Decodable { let x, z: Float }
    let seat: Seat
    let target: SIMD3<Float>
    let tilt, distance, fov: Float
}
struct SceneCode: Decodable { let names: [String], code: String }

@MainActor @Observable
final class GameModel {
    private static let best = "dust-game-best"
    private(set) var now: Frame?
    private(set) var camera = false
    /// 形を読み終わり、ARでは床に置き終わっている
    private(set) var playable = false
    var muted = false
    /// 説明や結果の紙
    var card: Frame.Card? { now?.card }
    @ObservationIgnored private(set) var room: Room!
    @ObservationIgnored var aspect: Float = 0.5
    @ObservationIgnored private var seat = SIMD2<Float>()
    @ObservationIgnored private let context = JSContext()!
    @ObservationIgnored private let speaker = Speaker()

    init() {
        context.exceptionHandler = { _, error in print("dust-game: failed \(error.map { "\($0)" } ?? "unknown")") }
        let code = Bundle.main.url(forResource: "app", withExtension: "js")
        context.evaluateScript(code.flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? "")
        call("open", [UserDefaults.standard.integer(forKey: Self.best)])
        room = decode("room")
        seat = [room.seat.x, room.seat.z]
        speaker.load { (name: String, combo: Int) -> [Int16]? in self.decode("sound", [name, combo]) }
        step(0, player: seat)
    }

    @discardableResult
    private func call(_ name: String, _ arguments: [Any] = []) -> String? {
        context.objectForKeyedSubscript("app").invokeMethod(name, withArguments: arguments)?.toString()
    }
    private func decode<T: Decodable>(_ name: String, _ arguments: [Any] = []) -> T? {
        call(name, arguments).flatMap { try? JSONDecoder().decode(T.self, from: Data($0.utf8)) }
    }

    /// three-liveに渡す見た目のコード
    func scene() -> SceneCode? { decode("scene", [!camera]) }

    /// カメラを使ってよいかを聞き、よければ自分の部屋へ移る
    func openCamera() async {
        if await AVCaptureDevice.requestAccess(for: .video) { return use(camera: true) }
        call("ready", ["iPhoneの「設定」で、このアプリにカメラを許可すると遊べます。"])
        step(0, player: seat)
    }
    func use(camera: Bool) {
        self.camera = camera
        playable = false
        seat = [room.seat.x, room.seat.z]
        call("ready", camera ? ["床を写して、画面を1回押すと、ほこりたちを置ける。"] : [])
        step(0, player: seat)
    }
    /// 形が読めた。ARでは、床に置いた時にも呼ぶ
    func becomePlayable() {
        playable = true
        if camera { call("ready") }
        step(0, player: seat)
        print("dust-game: ready")
    }
    func begin() {
        let seed = Int(Date().timeIntervalSince1970)
        call("begin", camera ? [seed, seat.x, seat.y] : [seed, seat.x, seat.y, aspect])
    }
    func shoot(from: SIMD3<Float>, direction d: SIMD3<Float>) {
        call("shoot", [from.x, from.y, from.z, d.x, d.y, d.z])
    }

    @discardableResult
    func step(_ seconds: Double, player: SIMD2<Float>) -> Frame? {
        seat = player
        guard let next: Frame = decode("frame", [seconds, player.x, player.y]) else { return nil }
        if next.state != now?.state { print("dust-game: state \(next.state) score \(next.hud?.score ?? "-")") }
        if next.state == "over", now?.state != "over" { UserDefaults.standard.set(next.best, forKey: Self.best) }
        if !muted { next.sounds.forEach(speaker.play) }
        now = next
        return next
    }
}

/// 共通のコードが作った音の波を鳴らす
@MainActor
private final class Speaker {
    private let engine = AVAudioEngine()
    private let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 1)!
    private var players: [AVAudioPlayerNode] = []
    private var buffers: [Frame.Sound: AVAudioPCMBuffer] = [:]
    private var next = 0

    func load(_ wave: (String, Int) -> [Int16]?) {
        let all = ["hit", "miss", "arrive", "end"].map { Frame.Sound(name: $0, combo: 0) }
            + (1...6).map { Frame.Sound(name: "take", combo: $0) }
        for sound in all {
            guard let samples = wave(sound.name, sound.combo),
                let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
                let out = buffer.floatChannelData?[0]
            else { continue }
            buffer.frameLength = buffer.frameCapacity
            for (i, v) in samples.enumerated() { out[i] = Float(v) / 32767 }
            buffers[sound] = buffer
        }
        players = (0..<6).map { _ in
            let player = AVAudioPlayerNode()
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: format)
            return player
        }
        // 消音のスイッチに従い、ほかのアプリの音楽も止めない
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
    }

    func play(_ sound: Frame.Sound) {
        // 6回目より先は、同じ高さの音
        guard let buffer = buffers[.init(name: sound.name, combo: min(sound.combo, 6))] else { return }
        // 電話などで止められた後は、ここで動かし直す
        if !engine.isRunning { do { try engine.start() } catch { return } }
        let player = players[next]
        next = (next + 1) % players.count
        player.scheduleBuffer(buffer, at: nil, options: .interrupts)
        player.play()
    }
}
