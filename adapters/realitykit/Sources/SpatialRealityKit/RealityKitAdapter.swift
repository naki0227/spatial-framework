import Foundation
import RealityKit
import SwiftUI

/// CoreのコマンドをRealityKitの操作へ、RealityKitのイベントをCoreのイベントへ変換する。
///
/// 掴みはOS標準の `ManipulationComponent` に任せる。`began` に対して必ず1つの `finished` を返す。
@MainActor
public final class RealityKitAdapter {
    /// 場面を開く。開けなければ理由を返す。
    public typealias Open = () async -> String?

    private let open: Open
    private let close: () async -> Void
    private let assets: Bundle
    private let post: (String) -> Void
    private let root = Entity()

    /// アプリの原点を、`ImmersiveSpace` の原点（利用者の足元の床）から見て、どこに置くか。
    public var origin = Transform.identity {
        didSet { root.transform = origin }
    }

    private var bodies: [String: Body] = [:]
    private var presentation: String?
    private var shown = "interactive"
    private var subscriptions: [EventSubscription] = []

    /// - Parameters:
    ///   - assets: 3Dモデルを探す場所
    ///   - post: JSへ送る文字列の受け取り手。その場でJSを実行し、`receive` を呼び返してもよい。
    public init(
        assets: Bundle = .main,
        open: @escaping Open, close: @escaping () async -> Void, post: @escaping (String) -> Void
    ) {
        self.assets = assets
        self.open = open
        self.close = close
        self.post = post
    }

    /// `ImmersiveSpace` の中の `RealityView` で1回呼ぶ。物体と、OSの掴みの知らせをつなぐ。
    public func attach(to content: some RealityViewContentProtocol) {
        content.add(root)
        subscriptions = [
            content.subscribe(to: ManipulationEvents.WillBegin.self) { [weak self] event in
                self?.body(of: event.entity)?.began()
            },
            content.subscribe(to: ManipulationEvents.DidUpdateTransform.self) { [weak self] event in
                self?.body(of: event.entity)?.moved()
            },
            content.subscribe(to: ManipulationEvents.WillRelease.self) { [weak self] event in
                self?.body(of: event.entity)?.finished(event.wasCancelled ? "cancelled" : "released")
            },
            // 離したという知らせがないまま終わった時の備え
            content.subscribe(to: ManipulationEvents.WillEnd.self) { [weak self] event in
                self?.body(of: event.entity)?.finished("unknown")
            },
        ]
    }

    /// 固有SDKの実体。動かすとCoreの記録とずれるため、見た目の追加に使う。
    public func entity(_ id: String) -> Entity? { bodies[id]?.visual }

    /// 見え方が変わったら知らせる。`scenePhase` の変化から呼ぶ。見えなくなると、途中の掴みは中断にする。
    public func show(_ state: ScenePhase) {
        let now = switch state {
        case .active: "interactive"
        case .inactive: "visible"
        default: "hidden"
        }
        guard let presentation, now != shown else { return }
        shown = now
        if now != "interactive" { bodies.values.forEach { $0.interrupt() } }
        send(["type": "presentation", "id": presentation, "state": now])
    }

    /// OSや利用者が場面を閉じた。
    public func closed() {
        guard let id = presentation else { return }
        presentation = nil
        subscriptions = []
        let leaving = bodies.values
        bodies = [:]
        leaving.forEach { $0.destroy() }
        send(["type": "presentation", "id": id, "state": "closed"])
    }

    /// JSから届いた文字列を渡す。
    public func receive(_ json: String) {
        let message: Message
        do {
            message = try JSONDecoder().decode(Message.self, from: Data(json.utf8))
        } catch {
            return report("ADAPTER_PROTOCOL", "\(error)", nil)
        }
        switch message.type {
        case "apply": message.commands?.forEach(apply)
        case "capability":
            reply(message, ["status": message.key == "bounded" ? "unsupported" : "available"])
        case "open":
            Task {
                if let reason = await begin(message) {
                    answer(["type": "failed", "call": message.call ?? 0, "reason": reason])
                } else {
                    reply(message)
                }
            }
        case "close":
            Task {
                if message.id == presentation {
                    await close()
                    closed()
                }
                reply(message)
            }
        default: report("ADAPTER_PROTOCOL", "unknown message \(message.type)", nil)
        }
    }

    private func begin(_ message: Message) async -> String? {
        guard message.kind == "immersive", let id = message.id else {
            return "\(message.kind ?? "?") is not supported"
        }
        guard presentation == nil else { return "close the current presentation first" }
        presentation = id
        shown = "interactive"
        let reason = await open()
        if reason != nil { presentation = nil }
        return reason
    }

    private func apply(_ command: Command) {
        if command.op == "create" {
            let body = Body(command, self)
            bodies[command.id] = body
            root.addChild(body.handle)
            return
        }
        guard let body = bodies[command.id] else { return }
        switch command.op {
        case "place": body.place(command)
        case "color": body.paint(command.color)
        case "grab": body.grab(command)
        case "destroy":
            bodies[command.id] = nil
            body.destroy()
        default: break
        }
    }

    func body(_ id: String) -> Body? { bodies[id] }

    /// RealityKitはGLBを読めない。`scripts/glb-to-usdz.mjs` で作った、同じ名前のUSDZを代わりに使う。
    fileprivate func asset(_ uri: String) -> URL? {
        let name = uri.hasSuffix(".glb") ? String(uri.dropLast(4)) + ".usdz" : uri
        return assets.url(forResource: name, withExtension: nil)
    }

    private func body(of entity: Entity) -> Body? { bodies.values.first { $0.handle === entity } }

    fileprivate func report(_ code: String, _ message: String, _ target: String?) {
        var diagnostic = ["code": code, "severity": "error", "message": message]
        diagnostic["target"] = target
        send(["type": "diagnostic", "diagnostic": diagnostic])
    }

    fileprivate func send(_ event: [String: Any]) { answer(["type": "events", "events": [event]]) }

    private func reply(_ message: Message, _ value: [String: Any]? = nil) {
        var out: [String: Any] = ["type": "reply", "call": message.call ?? 0]
        out["value"] = value
        answer(out)
    }

    private func answer(_ message: [String: Any]) {
        let data = try! JSONSerialization.data(withJSONObject: message)
        post(String(decoding: data, as: UTF8.self))
    }

    /// JSの `BridgeAdapter` に渡す情報。
    public static let info = """
        {"name":"realitykit","strategies":{"bounded":[],"immersive":[
        {"id":"os-managed","rotate":"selectable","scale":"selectable","constrain":[],\
        "native":["gaze-hover","handoff","sound"]},
        {"id":"os-proposed","rotate":"selectable","scale":"selectable","constrain":["plane","axis"],\
        "native":["gaze-hover","handoff","sound"]}
        ]}}
        """
}

/// 1つの物体。`handle` はOSが動かす持ち手、`visual` は見た目。
///
/// 面や軸の制約がある時は、持ち手はOSの動きに任せ、見た目だけを制約の上に置く。
/// OSが動かしている物を書き換えて、取り合いになるのを避けるため。
@MainActor
final class Body {
    let id: String
    let handle = Entity()
    let visual = Entity()
    private(set) var pose: Pose
    private(set) var scale: Float
    private weak var adapter: RealityKitAdapter?
    private var grabbable = false
    private var spec = GrabSpec()
    private var start: Pose?
    private var model: ModelEntity?

    init(_ command: Command, _ adapter: RealityKitAdapter) {
        id = command.id
        pose = command.pose ?? Pose(p: .zero, q: .init(ix: 0, iy: 0, iz: 0, r: 1))
        scale = command.scale ?? 1
        self.adapter = adapter
        handle.addChild(visual)
        settle()
        if let visual = command.visual { load(visual) }
    }

    private func load(_ source: Visual) {
        if source.kind == "box", let size = source.size, size.count == 3 {
            let mesh = MeshResource.generateBox(size: SIMD3(size[0], size[1], size[2]), cornerRadius: 0)
            let box = ModelEntity(mesh: mesh)
            model = box
            paint(source.color)
            visual.addChild(box)
            return
        }
        let uri = source.uri ?? ""
        guard let url = adapter?.asset(uri) else {
            adapter?.report("ASSET_FAILED", "\(uri): not in the app. A .glb must be converted to .usdz.", id)
            return
        }
        Task {
            do {
                visual.addChild(try await Entity(contentsOf: url))
                attach()
            } catch {
                adapter?.report("ASSET_FAILED", "\(uri): \(error)", id)
            }
        }
    }

    func place(_ command: Command) {
        // JSが離したと思って動かしても、その間に再び掴まれていることがある
        guard start == nil else {
            adapter?.report("PLACE_WHILE_HELD", "Grabbed again before place arrived.", id)
            return
        }
        pose = command.pose ?? pose
        scale = command.scale ?? scale
        settle()
    }

    func paint(_ hex: String?) {
        guard let hex, let value = UInt32(hex.dropFirst(), radix: 16) else { return }
        func channel(_ shift: UInt32) -> CGFloat { CGFloat((value >> shift) & 0xff) / 255 }
        var material = PhysicallyBasedMaterial()
        material.baseColor = .init(tint: UIColor(red: channel(16), green: channel(8), blue: channel(0), alpha: 1))
        material.metallic = .init(floatLiteral: 0)
        material.roughness = .init(floatLiteral: 1)
        model?.model?.materials = [material]
    }

    func grab(_ command: Command) {
        guard start == nil else {
            adapter?.report("GRABBABLE_WHILE_HELD", "Grabbed again before the change.", id)
            return
        }
        grabbable = command.use != nil
        spec = command.spec ?? GrabSpec()
        attach()
    }

    /// 掴みを付け直す。OS側に残った「移動中」の状態も捨てられる。
    private func attach() {
        handle.components.remove(ManipulationComponent.self)
        handle.components.remove(InputTargetComponent.self)
        guard grabbable else { return }
        let bounds = visual.visualBounds(relativeTo: handle)
        guard !bounds.isEmpty else { return } // 読み込みが終わったら、もう一度呼ばれる
        let shape = ShapeResource.generateBox(size: bounds.extents).offsetBy(translation: bounds.center)
        ManipulationComponent.configureEntity(handle, collisionShapes: [shape])
        var manipulation = ManipulationComponent()
        manipulation.releaseBehavior = .stay // 既定は、離すと元の位置へ戻る
        if spec.rotate == false {
            manipulation.dynamics.primaryRotationBehavior = .none
            manipulation.dynamics.secondaryRotationBehavior = .none
        }
        if spec.scale != true { manipulation.dynamics.scalingBehavior = .none }
        handle.components.set(manipulation)
    }

    func began() {
        guard start == nil else { return }
        start = pose
        emit("grab.began")
    }

    func moved() {
        guard follow() else { return }
        emit("grab.updated", place)
    }

    func finished(_ reason: String) {
        guard follow() else { return }
        start = nil
        settle()
        emit("grab.finished", place.merging(["reason": reason]) { $1 })
    }

    /// 掴みの途中なら中断として終わらせ、OS側の移動も止める。
    func interrupt() {
        guard start != nil else { return }
        finished("cancelled")
        attach()
    }

    func destroy() {
        finished("cancelled")
        handle.removeFromParent()
    }

    /// 持ち手の今の位置から、物体の姿勢を求める。
    private func follow() -> Bool {
        guard let start else { return false }
        pose = constrainPose(from: start, to: Pose(p: handle.position, q: handle.orientation), spec)
        if spec.scale == true { scale = handle.scale.x }
        visual.setTransformMatrix(matrix, relativeTo: handle.parent)
        return true
    }

    /// 持ち手と見た目を、同じ位置にそろえる。
    private func settle() {
        handle.transform = Transform(scale: SIMD3(repeating: scale), rotation: pose.q, translation: pose.p)
        visual.transform = .identity
    }

    private var matrix: float4x4 {
        Transform(scale: SIMD3(repeating: scale), rotation: pose.q, translation: pose.p).matrix
    }

    private var place: [String: Any] { ["pose": pose.json, "scale": Double(scale)] }

    private func emit(_ type: String, _ more: [String: Any] = [:]) {
        adapter?.send(["type": type, "id": id].merging(more) { $1 })
    }
}
