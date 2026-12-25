import Foundation
import RealityKit
import Testing

@testable import SpatialRealityKit

@MainActor
struct AssetTests {
    private func load(_ uri: String) async throws -> (body: Body?, sent: [String]) {
        var sent: [String] = []
        let assets = try #require(Bundle(url: repository.appending(path: "adapters/realitykit/build/assets")))
        let adapter = RealityKitAdapter(assets: assets, open: { nil }, close: {}, post: { sent.append($0) })
        adapter.receive(
            """
            {"type":"apply","commands":[
            {"op":"create","id":"e1","pose":{"p":[0,1,-1],"q":[0,0,0,1]},"scale":1,"visual":{"kind":"glb","uri":"\(uri)"}},
            {"op":"grab","id":"e1","use":"os-managed","spec":{}}]}
            """
        )
        for _ in 0..<100 where adapter.body("e1")?.visual.children.isEmpty == true && sent.isEmpty {
            try await Task.sleep(for: .milliseconds(100))
        }
        let body = adapter.body("e1")
        return (body, sent)
    }

    @Test("GLBの代わりに変換したUSDZを読み、同じ大きさで掴める")
    func converted() async throws {
        let (body, sent) = try await load("box.glb")
        #expect(sent == [])
        let handle = try #require(body?.handle)
        let size = handle.visualBounds(relativeTo: handle).extents
        for axis in 0..<3 { #expect(abs(size[axis] - 0.2) < 1e-3) }
        #expect(handle.components.has(ManipulationComponent.self))
    }

    @Test("アプリに入っていなければ、黙らずに知らせる")
    func missing() async throws {
        let (_, sent) = try await load("nothing.glb")
        #expect(sent.contains { $0.contains("ASSET_FAILED") && $0.contains("nothing.glb") })
    }
}
