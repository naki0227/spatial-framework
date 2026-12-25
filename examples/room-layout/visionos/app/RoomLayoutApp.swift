import SpatialRealityKit
import SwiftUI

/// Webと同じ `room.ts` を動かす。ここにあるのは、OSの窓・場面・保存のつなぎだけ。
@main
struct RoomLayoutApp: App {
    @State private var model = Model()

    var body: some Scene {
        WindowGroup { Panel(model: model) }
            .defaultSize(width: 760, height: 380)
        ImmersiveSpace(id: SpatialApp.space) { SpatialRoom(app: model.app) }
    }
}

@MainActor @Observable
private final class Model {
    static let saved = "room"
    var glance: String?
    @ObservationIgnored private(set) lazy var app = SpatialApp { [weak self] kind, text in
        print("room-layout: \(kind) \(text)")
        if kind == "glance" { self?.glance = text }
        if kind == "state", let saved = Self.savedRoom(in: text) {
            UserDefaults.standard.set(saved, forKey: Self.saved)
        }
    }

    private static func savedRoom(in state: String) -> String? {
        struct State: Decodable { let saved: String }
        return try? JSONDecoder().decode(State.self, from: Data(state.utf8)).saved
    }
}

private struct Panel: View {
    let model: Model
    @Environment(\.openImmersiveSpace) private var open
    @Environment(\.dismissImmersiveSpace) private var dismiss

    var body: some View {
        GlancePanel(json: model.glance) { model.app.run("press(\(ScriptHost.quote($0)))") }
            .task {
                let settings = UserDefaults.standard
                // 画面を撮る時に、場面を上と奥へずらす（BoxCarryAppと同じ）
                model.app.adapter.origin.translation = [
                    0, settings.float(forKey: "raise"), -settings.float(forKey: "ahead"),
                ]
                let saved = UserDefaults.standard.string(forKey: Model.saved).map(ScriptHost.quote) ?? "null"
                do {
                    try model.app.start(
                        script: Bundle.main.url(forResource: "app", withExtension: "js")!,
                        call: "startRoom(\(RealityKitAdapter.info), \(saved))",
                        open: open, dismiss: dismiss
                    )
                } catch {
                    print("room-layout: failed \(error)")
                }
            }
    }
}
