import Foundation
import RealityKit
import Testing

@testable import SpatialRealityKit

/// Webと同じ `box-carry.ts` を、JavaScriptCoreからRealityKitのアダプターへつないで動かす。
///
/// OSの手の代わりに、持ち手を直接動かして知らせる。OSの入力・表示・操作感の証明ではない。
@MainActor
final class BoxCarryTests {
    private var states: [String] = []
    private var diagnostics: [String] = []
    private var refusal: String?
    private var host: ScriptHost!
    private var adapter: RealityKitAdapter!

    private func start(_ rule: String) async throws {
        adapter = RealityKitAdapter(
            open: { [weak self] in self?.refusal },
            close: {},
            // 試験が終わった後に届く知らせもあるので、weakで受ける
            post: { [weak self] in self?.host.receive($0) }
        )
        host = ScriptHost(
            onPost: { [weak self] in self?.adapter.receive($0) },
            onReport: { [weak self] kind, text in
                guard let self else { return }
                if kind == "state" { states.append(text) } else { diagnostics.append(text) }
            }
        )
        let script = repository.appending(path: "examples/box-carry/dist-native/app.js")
        host.run(try String(contentsOf: script, encoding: .utf8))
        host.run("start(\(RealityKitAdapter.info), '\(rule)')")
        await settle()
    }

    /// JSとアダプターの間のやり取りが終わるまで待つ。
    private func settle() async {
        for _ in 0..<50 { await Task.yield() }
    }

    // 台・目標・箱の順に作られる
    private var box: Body { adapter.body("e3")! }

    private func drag(to position: SIMD3<Float>, scale: Float = 1) {
        box.handle.position = position
        box.handle.scale = SIMD3(repeating: scale)
        box.moved()
    }

    private func seen() -> SIMD3<Float> { box.visual.position(relativeTo: box.handle.parent) }

    @Test("場面の置き場所を変えても、アプリから見た座標は変わらない")
    func origin() async throws {
        try await start("table")
        adapter.origin = Transform(rotation: simd_quatf(angle: .pi / 2, axis: [0, 1, 0]), translation: [1, 0.3, 2])
        let before = seen()
        box.began()
        drag(to: [0.25, 1.4, -0.6])
        #expect(abs(seen().y - before.y) < 1e-4)
        box.finished("released")
        await settle()
        #expect(states.last == "placed")
        #expect(diagnostics.isEmpty)
    }

    @Test("標準の操作で運び、目標で離すとplaced、外ならdropped")
    func carry() async throws {
        try await start("free")
        let manipulation = try #require(box.handle.components[ManipulationComponent.self])
        #expect(manipulation.releaseBehavior == .stay)
        for x: Float in [0.25, 0.6] {
            box.began()
            drag(to: [x, 0.9, -0.6])
            box.finished("released")
            await settle()
        }
        #expect(states == ["idle", "held", "placed", "held", "dropped"])
        #expect(diagnostics == [])
    }

    @Test("机の面だけの規則では、見た目が面を離れず、離すと持ち手も戻る")
    func table() async throws {
        try await start("table")
        box.began()
        drag(to: [0.25, 1.6, -0.6])
        #expect(abs(seen().y - 0.9) < 1e-5)
        #expect(abs(box.handle.position.y - 1.6) < 1e-5)
        box.finished("released")
        #expect(abs(box.handle.position.y - 0.9) < 1e-5)
        #expect(abs(seen().y - 0.9) < 1e-5)
        await settle()
        #expect(states.last == "placed")
        #expect(diagnostics == [])
    }

    @Test("大きさを変えられるのは、許した時だけ")
    func resize() async throws {
        try await start("resize")
        box.began()
        drag(to: [0.25, 0.9, -0.6], scale: 1.5)
        box.finished("released")
        #expect(box.scale == 1.5)
    }

    @Test("取り消しと画面の切り替えは中断になり、元の場所へ戻る")
    func interrupted() async throws {
        try await start("free")
        box.began()
        drag(to: [0.25, 0.9, -0.6])
        box.finished("cancelled")
        await settle()
        #expect(abs(box.pose.p.x + 0.25) < 1e-5)

        box.began()
        drag(to: [0.25, 0.9, -0.6])
        adapter.show(.inactive)
        // OSから遅れて届いた終わりは、もう伝えない
        box.finished("released")
        await settle()
        #expect(states == ["idle", "held", "idle", "held", "idle"])
        #expect(abs(box.pose.p.x + 0.25) < 1e-5)
        #expect(diagnostics == [])
    }

    @Test("掴んでいる間に場面が閉じても、必ず終わる")
    func closed() async throws {
        try await start("free")
        box.began()
        adapter.closed()
        await settle()
        #expect(states == ["idle", "held", "idle", "closed"])
        #expect(adapter.body("e3") == nil)

        host.run("reopen()")
        await settle()
        #expect(states.last == "idle")
        #expect(diagnostics == [])
    }

    @Test("開けなければ、理由が届く")
    func refused() async throws {
        refusal = "the user cancelled"
        try await start("free")
        #expect(states == ["closed"])
        #expect(diagnostics.contains { $0.contains("OPEN_FAILED") && $0.contains("the user cancelled") })
    }
}
