import ARKit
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
      let step = ProcessInfo.processInfo.environment["STEP"] ?? "look"
      say("== \(step): supported \(XRWorldAnchorSource.isSupported) needs \(WorldTrackingProvider.requiredAuthorizations) saved \(place.hasSavedPlace)")
      place.capabilities = ThreeLiveCapabilities(sensors: true, storage: true)
      head.capabilities = place.capabilities
      place.onUpdate = { say("update \(f($0))") }
      _ = await open(id: "room")
      do { try await place.start(); try await head.start() } catch { say("start failed \(error)") }
      try? await Task.sleep(for: .seconds(5)); say("found \(f(place.transform)) head \(head.headPose == nil ? "nil" : "ok")")
      do {
        if step == "save" || step == "move" {
          var t = Transform(scale: [2, 2, 2], rotation: simd_quatf(angle: .pi / 6, axis: [0, 1, 0]), translation: step == "save" ? [1, 1, -2] : [-1, 0.5, -1])
          if step == "move" { t.scale = [1, 1, 1] }
          try await place.save(t.matrix); say("saved \(f(place.transform))")
          try? await Task.sleep(for: .seconds(4)); say("later \(f(place.transform))")
          place.stop(); say("stopped \(f(place.transform)) saved \(place.hasSavedPlace)")
          try await place.start(); try? await Task.sleep(for: .seconds(4)); say("restarted \(f(place.transform))")
        }
        if step == "clear" { try await place.clear(); say("cleared \(f(place.transform)) saved \(place.hasSavedPlace)"); try? await Task.sleep(for: .seconds(2)) }
      } catch { say("\(step) failed \(error)") }
      let s = ARKitSession(); let w = WorldTrackingProvider(); try? await s.run([w]); try? await Task.sleep(for: .seconds(3))
      say("system anchors \((w.allAnchors ?? []).count)"); say("done")
    }
  }
}
