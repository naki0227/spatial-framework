import ARKit
import QuartzCore
import RealityKit
import SwiftUI
import ThreeLiveRuntime
import simd

func say(_ text: String) { print("place: \(text)") }
func f(_ m: simd_float4x4?) -> String {
  guard let m else { return "nil" }
  let t = Transform(matrix: m)
  return String(format: "at %.3f,%.3f,%.3f yaw %.1f scale %.3f", t.translation.x, t.translation.y, t.translation.z,
    atan2(m.columns.0.z * -1, m.columns.0.x) * 180 / .pi, t.scale.x)
}

@main struct PlaceApp: App {
  var body: some SwiftUI.Scene {
    WindowGroup { Opener() }.defaultSize(width: 300, height: 200)
    ImmersiveSpace(id: "room") { RealityView { _ in } }
  }
}

@MainActor let place = XRWorldAnchorSource(name: "room")
@MainActor let head = XRHeadTrackingSource()

struct Opener: View {
  @Environment(\.openImmersiveSpace) private var open
  var body: some View {
    Text("Place").task {
      say("open \(await open(id: "room"))")
      let s = ARKitSession(); let w = WorldTrackingProvider()
      say("authorization \(await s.queryAuthorization(for: [.worldSensing]))")
      say("ask \(await s.requestAuthorization(for: [.worldSensing]))")
      do { try await s.run([w]) } catch { say("run \(error)") }
      for i in 0..<6 {
        try? await Task.sleep(for: .seconds(i < 2 ? 1 : 5))
        var m = matrix_identity_float4x4; m.columns.3 = [0, 1, -1, 1]
        let d = w.queryDeviceAnchor(atTimestamp: CACurrentMediaTime())
        say("try \(i) state \(w.state) head tracked \(d?.isTracked ?? false)")
        do { try await w.addAnchor(WorldAnchor(originFromAnchorTransform: m)); say("added, now \((w.allAnchors ?? []).count)"); break } catch { say("failed \(error.localizedDescription) code \((error as? WorldTrackingProvider.Error).map { "\($0.code)" } ?? "-")") }
      }
      say("done")
    }
  }
}
