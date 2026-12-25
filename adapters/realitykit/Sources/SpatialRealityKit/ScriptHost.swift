import Foundation
import JavaScriptCore

/// アプリのJSを、OS同梱のJavaScriptCoreで動かす。文字列だけをやり取りする。
///
/// 渡されたものは順に1つずつ実行する。JSの実行中に届いたイベントで、JSへ再び入らないため。
@MainActor
public final class ScriptHost {
    private let context: JSContext
    private var queue: [String] = []
    private var running = false

    public init(
        onPost: @escaping @MainActor (String) -> Void,
        onReport: @escaping @MainActor (_ kind: String, _ text: String) -> Void
    ) {
        context = JSContext()
        context.exceptionHandler = { _, error in
            let text = error.map { "\($0)" } ?? "unknown"
            MainActor.assumeIsolated { onReport("failed", text) }
        }
        let post: @convention(block) (String) -> Void = { json in
            // JSの実行が終わってから、アダプターへ渡す
            Task { @MainActor in onPost(json) }
        }
        let report: @convention(block) (String, String) -> Void = { kind, text in
            MainActor.assumeIsolated { onReport(kind, text) }
        }
        context.setObject(post, forKeyedSubscript: "hostPost" as NSString)
        context.setObject(report, forKeyedSubscript: "hostReport" as NSString)
    }

    public func run(_ code: String) {
        queue.append(code)
        guard !running else { return }
        running = true
        defer { running = false }
        while !queue.isEmpty { context.evaluateScript(queue.removeFirst()) }
    }

    /// アダプターからの文字列をJSへ渡す。
    public func receive(_ json: String) { run("hostReceive(\(Self.quote(json)))") }

    /// JSの文字列リテラルにする。
    public static func quote(_ text: String) -> String {
        String(decoding: try! JSONEncoder().encode(text), as: UTF8.self)
    }
}
