import SwiftUI

/// JSの `Glance`。題名・短い文・ボタン。
public struct Glance: Decodable, Sendable {
    public struct Action: Decodable, Identifiable, Sendable {
        public let id: String
        public let label: String
        public let disabled: Bool?
    }

    public let title: String
    public let detail: String?
    public let actions: [Action]?
}

/// 題名・短い文・ボタンを、SwiftUIの標準の部品で窓に表示する。
public struct GlancePanel: View {
    private let glance: Glance?
    private let onAction: (String) -> Void
    private let columns = Array(repeating: GridItem(.flexible()), count: 4)

    /// - Parameter json: JSの `BridgeGlance` から届いた文字列。まだなければnil
    public init(json: String?, onAction: @escaping (String) -> Void) {
        glance = json.flatMap { try? JSONDecoder().decode(Glance.self, from: Data($0.utf8)) }
        self.onAction = onAction
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(glance?.title ?? "").font(.title)
            Text(glance?.detail ?? "").font(.title3)
            LazyVGrid(columns: columns) {
                ForEach(glance?.actions ?? []) { action in
                    Button(action.label) { onAction(action.id) }
                        .disabled(action.disabled ?? false)
                        .accessibilityIdentifier(action.id)
                }
            }
        }
        .padding(24)
    }
}
