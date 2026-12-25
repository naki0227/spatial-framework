// 版は、親のビルド（adapters/scenecore）と同じものを使う
plugins { id("com.android.library") }

android {
    namespace = "io.github.naki0227.spatial.quickjs"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig { minSdk = 26 }
}
kotlin {
    jvmToolchain(21)
    compilerOptions { allWarningsAsErrors = true }
}

dependencies {
    implementation("androidx.lifecycle:lifecycle-runtime:2.10.0") // coroutinesの版を他と揃える
    implementation("io.github.dokar3:quickjs-kt-android:1.1.4")
}
