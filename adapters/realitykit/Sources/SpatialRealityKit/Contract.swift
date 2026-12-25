import Foundation
import simd

// JSの `contract.ts` と同じ形。JSON文字列で受け渡しする。

struct Message: Decodable {
    let type: String
    let call: Int?
    let id: String?
    let kind: String?
    let key: String?
    let commands: [Command]?
}

struct Command: Decodable {
    let op: String
    let id: String
    let pose: Pose?
    let scale: Float?
    let visual: Visual?
    let color: String?
    let use: String?
    let spec: GrabSpec?
}

struct Visual: Decodable {
    let kind: String
    let size: [Float]?
    let color: String?
    let uri: String?
}

struct GrabSpec: Decodable {
    struct Constraint: Decodable {
        let shape: String
        let direction: [Float]
    }

    var rotate: Bool?
    var scale: Bool?
    var constrain: Constraint?
}

/// 剛体姿勢。右手系・+Y上・-Z前・m。RealityKitと同じ。
struct Pose: Decodable {
    var p: SIMD3<Float>
    var q: simd_quatf

    init(p: SIMD3<Float>, q: simd_quatf) {
        self.p = p
        self.q = q
    }

    private enum CodingKeys: String, CodingKey { case p, q }

    init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        let p = try values.decode([Float].self, forKey: .p)
        let q = try values.decode([Float].self, forKey: .q)
        guard p.count == 3, q.count == 4 else {
            throw DecodingError.dataCorruptedError(forKey: .p, in: values, debugDescription: "pose needs 3 + 4 numbers")
        }
        self.init(p: SIMD3(p[0], p[1], p[2]), q: simd_quatf(ix: q[0], iy: q[1], iz: q[2], r: q[3]))
    }

    var json: [String: Any] {
        ["p": [p.x, p.y, p.z].map(Double.init), "q": [q.imag.x, q.imag.y, q.imag.z, q.real].map(Double.init)]
    }
}

/// 掴み始めの姿勢を基準に、提案された姿勢を要求どおりに制限する。計算はCoreの `constrainPose` と同じ。
func constrainPose(from start: Pose, to proposed: Pose, _ spec: GrabSpec) -> Pose {
    let q = spec.rotate == false ? start.q : proposed.q
    guard let constrain = spec.constrain else { return Pose(p: proposed.p, q: q) }
    let d = constrain.direction
    let n = simd_normalize(SIMD3(d[0], d[1], d[2]))
    let move = proposed.p - start.p
    let along = simd_dot(move, n) * n
    return Pose(p: start.p + (constrain.shape == "axis" ? along : move - along), q: q)
}
