// 版は、親のビルド（adapters/scenecore）と同じものを使う
plugins { id("com.android.library") }

android {
    namespace = "io.github.naki0227.spatial.glance"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig { minSdk = 26 }
}
kotlin {
    jvmToolchain(21)
    compilerOptions { allWarningsAsErrors = true }
}
