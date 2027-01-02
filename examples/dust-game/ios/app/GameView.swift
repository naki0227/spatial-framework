import ARKit
import Combine
import RealityKit
import SwiftUI
import ThreeLiveCompiler

/// 絵とカメラ。形はthree-liveが作り、床に置くのもthree-liveの部品を使う。
struct GameView: UIViewRepresentable {
    let model: GameModel
    let camera: Bool
    static var hasCamera: Bool { ARWorldTrackingConfiguration.isSupported }

    func makeCoordinator() -> Stage { Stage(model: model, camera: camera) }
    func makeUIView(context: Context) -> ARView { context.coordinator.view }
    func updateUIView(_ view: ARView, context: Context) {}
    static func dismantleUIView(_ view: ARView, coordinator: Stage) { coordinator.stop() }
}

@MainActor
final class Stage: NSObject {
    let view: ARView
    private let model: GameModel
    private let root = Entity()
    private var parts: [Entity] = []
    private var placing: XRArPlacementController?
    private var updates: (any Cancellable)?
    /// 試験用。自分で始め、手前まで来たほこりだけを押す。いつ画面を撮っても、ほこりが映っている
    private let demo = UserDefaults.standard.bool(forKey: "demo")
    private var waited = 0.0

    init(model: GameModel, camera: Bool) {
        self.model = model
        view = ARView(frame: .zero, cameraMode: camera ? .ar : .nonAR, automaticallyConfigureSession: false)
        super.init()
        let world = AnchorEntity(world: .zero)
        world.addChild(root)
        if !camera { world.addChild(roomCamera()) }
        view.scene.addAnchor(world)
        view.addGestureRecognizer(Press(target: self, action: #selector(pressed)))
        updates = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] event in
            MainActor.assumeIsolated { self?.step(event.deltaTime) }
        }
        Task { await load(camera: camera) }
    }

    func stop() {
        updates?.cancel()
        placing?.stop()
    }

    private func roomCamera() -> Entity {
        let room = model.room!
        view.environment.background = .color(UIColor(red: 0.91, green: 0.89, blue: 0.92, alpha: 1))
        XRLiveRealityKitSession.configureStudioEnvironment(of: view)
        let sun = DirectionalLight()
        sun.light.intensity = 1800
        sun.shadow = .init(maximumDistance: 8, depthBias: 2)
        sun.look(at: .zero, from: [1.5, 4, 2], relativeTo: nil)
        root.addChild(sun)
        let eye = PerspectiveCamera()
        eye.camera.fieldOfViewInDegrees = room.fov
        // 縦長の画面では、横幅に合わせる（Webではthree-liveが同じことをする）
        eye.camera.fieldOfViewOrientation = .horizontal
        let tilt = room.tilt * .pi / 180
        eye.look(
            at: room.target, from: room.target + [0, cos(tilt), sin(tilt)] * room.distance, relativeTo: nil)
        return eye
    }

    private func load(camera: Bool) async {
        guard let scene = model.scene() else { return }
        do {
            let began = Date()
            // 何も選ばないと、他人のコード用の制限（1秒）がかかり、遅い端末では形を作り終わらない。これは自分のコード
            let shapes = try await ThreeCompiler.compileUSDZTrusted(scene.code, limits: .web)
            print("dust-game: shapes \(Int(Date().timeIntervalSince(began) * 1000)) ms")
            let entity = try await RealityKitHelper.loadEntity(fromUSDZ: shapes)
            // iPhone用の形のファイル（USDZ）は、名前に「-」を使えず「_」になる
            parts = scene.names.compactMap { entity.findEntity(named: $0.replacing("-", with: "_")) }
            guard parts.count == scene.names.count else { throw CocoaError(.fileReadCorruptFile) }
            root.addChild(entity)
        } catch {
            print("dust-game: failed \(error)")
            return
        }
        guard camera else { return model.becomePlayable() }
        let box = root.visualBounds(relativeTo: root)
        let placing = XRArPlacementController(
            arView: view, root: root, center: box.center, halfExtents: box.extents / 2, fixedScale: true)
        placing.onStatus = { [weak self] status in
            if status == .placed { self?.model.becomePlayable() }
        }
        self.placing = placing
        placing.start()
    }

    private func step(_ seconds: Double) {
        placing?.step()
        model.aspect = Float(view.bounds.width / max(view.bounds.height, 1))
        var player = SIMD2(model.room.seat.x, model.room.seat.z)
        if placing != nil {
            let eye = root.convert(position: view.cameraTransform.translation, from: nil)
            player = [eye.x, eye.z]
        }
        guard !parts.isEmpty, let poses = model.step(seconds, player: player)?.poses else { return }
        for (i, part) in parts.enumerated() {
            let p = poses[(i * 6)..<(i * 6 + 6)].map { $0 }
            part.transform = Transform(
                scale: [p[4], p[5], p[4]], rotation: simd_quatf(angle: p[3], axis: [0, 1, 0]),
                translation: [p[0], p[1], p[2]])
        }
        if demo { play(seconds) }
    }

    @objc private func pressed(_ press: Press) {
        guard press.state == .began else { return }
        tap(press.location(in: view))
    }
    private func tap(_ point: CGPoint) {
        if placing?.handleTap() == true { return }
        guard let ray = view.ray(through: point) else { return }
        model.shoot(
            from: root.convert(position: ray.origin, from: nil),
            direction: root.convert(direction: ray.direction, from: nil))
    }

    private func play(_ seconds: Double) {
        waited += seconds
        guard waited > 0.6 else { return }
        waited = 0
        if model.now?.state == "ready", model.playable { return model.begin() }
        guard model.now?.state == "playing" else { return }
        let nearest = parts.prefix { !$0.name.hasPrefix("fluff") }
            .filter { $0.scale.y > 0.08 && $0.position.z > 0.35 }.max { $0.position.z < $1.position.z }
        guard let nearest else { return }
        let middle = nearest.position(relativeTo: nil) + [0, nearest.scale.y, 0]
        if let point = view.project(middle) { tap(point) }
    }
}

/// 指が触れた瞬間に届く。離すまで待つと、近づいてくる物を叩くには遅い
private final class Press: UILongPressGestureRecognizer {
    override init(target: Any?, action: Selector?) {
        super.init(target: target, action: action)
        minimumPressDuration = 0
    }
}
