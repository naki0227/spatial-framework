import SpatialRealityKit
import SwiftUI

/// Webと同じ `box-carry.ts` を動かす。ここにあるのは、OSの窓と場面のつなぎだけ。
@main
struct BoxCarryApp: App {
    @State private var model = Model()

    var body: some Scene {
        WindowGroup { Panel(model: model) }
            .defaultSize(width: 420, height: 180)
        ImmersiveSpace(id: SpatialApp.space) { SpatialRoom(app: model.app) }
    }
}

@MainActor @Observable
private final class Model {
    var state = "starting"
    @ObservationIgnored private(set) lazy var app = SpatialApp { [weak self] kind, text in
        print("box-carry: \(kind) \(text)")
        if kind == "state" { self?.state = text }
    }
}

private struct Panel: View {
    let model: Model
    @Environment(\.openImmersiveSpace) private var open
    @Environment(\.dismissImmersiveSpace) private var dismiss

    /// `-raise 0.3 -ahead 0.6` で起動すると、場面を上と奥へずらす。コマンドから視線を下げる手段が
    /// 見つからず、手元の高さの物が画面に写らないため。
    private var shift: SIMD3<Float> {
        let settings = UserDefaults.standard
        return [0, settings.float(forKey: "raise"), -settings.float(forKey: "ahead")]
    }

    var body: some View {
        VStack(spacing: 16) {
            Text(model.state).font(.largeTitle)
            if model.state == "closed" {
                Button("箱を出す") { model.app.run("reopen()") }
            }
        }
            .task {
                let rule = UserDefaults.standard.string(forKey: "rule") ?? "table"
                model.app.adapter.origin.translation = shift
                do {
                    try model.app.start(
                        script: Bundle.main.url(forResource: "app", withExtension: "js")!,
                        call: "start(\(RealityKitAdapter.info), \(ScriptHost.quote(rule)))",
                        open: open, dismiss: dismiss
                    )
                } catch {
                    print("box-carry: failed \(error)")
                }
            }
    }
}
