// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "LingoCore",
    platforms: [
        .iOS(.v17),
        .watchOS(.v10),
        .macOS(.v14)
    ],
    products: [
        .library(name: "LingoCore", targets: ["LingoCore"])
    ],
    targets: [
        .target(
            name: "LingoCore",
            resources: [.process("Resources")]
        ),
        .testTarget(name: "LingoCoreTests", dependencies: ["LingoCore"])
    ]
)
