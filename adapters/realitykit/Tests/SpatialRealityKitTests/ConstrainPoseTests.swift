import Foundation
import Testing
import simd

@testable import SpatialRealityKit

/// リポジトリの根。シミュレーターからも、Macの上のファイルを読める。
let repository = URL(filePath: #filePath).appending(path: "../../../../..").standardized

struct ConstrainPoseTests {
    private struct Shared: Decodable {
        struct Case: Decodable {
            let name: String
            let start: Pose
            let proposed: Pose
            let spec: GrabSpec
            let expected: Pose
        }
        let tolerance: Float
        let cases: [Case]
    }

    @Test("Coreと同じ計算をする")
    func sharedCases() throws {
        let data = try Data(contentsOf: repository.appending(path: "spec/cases/constrain-pose.json"))
        let shared = try JSONDecoder().decode(Shared.self, from: data)
        #expect(!shared.cases.isEmpty)
        for each in shared.cases {
            let actual = constrainPose(from: each.start, to: each.proposed, each.spec)
            #expect(simd_distance(actual.p, each.expected.p) <= shared.tolerance, "\(each.name)")
            // qと-qは同じ回転
            #expect(abs(simd_dot(actual.q, each.expected.q)) >= 1 - shared.tolerance, "\(each.name)")
        }
    }
}
