import RealityKit
import SpatialRealityKit
import SwiftUI

/// Webと同じ `box-carry.ts` を動かす。ここにあるのは、OSの窓と場面のつなぎだけ。
@main
struct BoxCarryApp: App {
    @State private var app = Model()

    var body: some SwiftUI.Scene {
        WindowGroup { Panel(app: app) }
            .defaultSize(width: 420, height: 180)
        ImmersiveSpace(id: Model.space) { Room(app: app) }
    }
}

@MainActor @Observable
final class Model {
    static let space = "room"
    private(set) var state = "starting"
    @ObservationIgnored private(set) var adapter: RealityKitAdapter?
    @ObservationIgnored private var host: ScriptHost?

    func start(open: OpenImmersiveSpaceAction, dismiss: DismissImmersiveSpaceAction) throws {
        guard adapter == nil else { return }
        let adapter = RealityKitAdapter(
            open: {
                switch await open(id: Self.space) {
                case .opened: nil
                case .userCancelled: "the user cancelled"
                default: "the system could not open the space"
                }
            },
            close: { await dismiss() },
            post: { [weak self] in self?.host?.receive($0) }
        )
        self.adapter = adapter
        let host = ScriptHost(
            onPost: { adapter.receive($0) },
            onReport: { [weak self] kind, text in
                print("box-carry: \(kind) \(text)")
                if kind == "state" { self?.state = text }
            }
        )
        self.host = host
        let script = Bundle.main.url(forResource: "app", withExtension: "js")!
        host.run(try String(contentsOf: script, encoding: .utf8))
        let rule = UserDefaults.standard.string(forKey: "rule") ?? "table"
        host.run("start(\(RealityKitAdapter.info), \(ScriptHost.quote(rule)))")
    }
}

private struct Panel: View {
    let app: Model
    @Environment(\.openImmersiveSpace) private var open
    @Environment(\.dismissImmersiveSpace) private var dismiss

    var body: some View {
        Text(app.state)
            .font(.largeTitle)
            .task {
                do { try app.start(open: open, dismiss: dismiss) } catch { print("box-carry: failed \(error)") }
            }
    }
}

private struct Room: View {
    let app: Model
    @Environment(\.scenePhase) private var phase

    var body: some View {
        RealityView { content in app.adapter?.attach(to: content) }
            .onChange(of: phase) { app.adapter?.show(phase) }
            .onDisappear { app.adapter?.closed() }
    }
}
