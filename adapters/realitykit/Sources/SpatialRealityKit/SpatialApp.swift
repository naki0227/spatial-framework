import Foundation
import RealityKit
import SwiftUI

/// アプリのJS・アダプター・`ImmersiveSpace` をつなぐ。アプリは、窓と場面を1つずつ置くだけでよい。
///
/// ```swift
/// ImmersiveSpace(id: SpatialApp.space) { SpatialRoom(app: app) }
/// ```
@MainActor
public final class SpatialApp {
    /// アプリが置く `ImmersiveSpace` のid
    public static let space = "spatial"

    public let adapter: RealityKitAdapter
    private let host: ScriptHost
    private let actions: Actions

    /// 場面を開く操作は窓の中でしか手に入らないので、`start` で受け取って入れる。
    private final class Actions {
        var open: OpenImmersiveSpaceAction?
        var dismiss: DismissImmersiveSpaceAction?
        var receive: (String) -> Void = { _ in }
    }

    public init(onReport: @escaping @MainActor (_ kind: String, _ text: String) -> Void) {
        let actions = Actions()
        let adapter = RealityKitAdapter(
            open: {
                switch await actions.open?(id: Self.space) {
                case .opened: nil
                case .userCancelled: "the user cancelled"
                default: "the system could not open the space"
                }
            },
            close: { await actions.dismiss?() },
            post: { actions.receive($0) }
        )
        let host = ScriptHost(onPost: { adapter.receive($0) }, onReport: onReport)
        actions.receive = { host.receive($0) }
        self.actions = actions
        self.adapter = adapter
        self.host = host
    }

    /// 窓の `.task` から1回呼ぶ。`call` は、JSの入口を呼ぶ文。
    public func start(
        script: URL, call: String, open: OpenImmersiveSpaceAction, dismiss: DismissImmersiveSpaceAction
    ) throws {
        actions.open = open
        actions.dismiss = dismiss
        host.run(try String(contentsOf: script, encoding: .utf8))
        host.run(call)
    }

    /// アプリのJSを呼ぶ。
    public func run(_ code: String) { host.run(code) }
}

/// 物体を置く場面。`ImmersiveSpace` の中に置く。
public struct SpatialRoom: View {
    private let adapter: RealityKitAdapter
    @Environment(\.scenePhase) private var phase

    public init(app: SpatialApp) { adapter = app.adapter }

    public var body: some View {
        RealityView { content in adapter.attach(to: content) }
            .onChange(of: phase) { adapter.show(phase) }
            .onDisappear { adapter.closed() }
    }
}
