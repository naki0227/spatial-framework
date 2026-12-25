// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "SpatialRealityKit",
    platforms: [.visionOS(.v26)],
    products: [.library(name: "SpatialRealityKit", targets: ["SpatialRealityKit"])],
    targets: [
        .target(name: "SpatialRealityKit"),
        .testTarget(name: "SpatialRealityKitTests", dependencies: ["SpatialRealityKit"]),
    ]
)
