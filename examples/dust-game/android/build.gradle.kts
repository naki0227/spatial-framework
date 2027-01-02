// 版は、親のビルド（adapters/scenecore）と同じものを使う
plugins { id("com.android.application") }

val scripts = layout.projectDirectory.dir("../dist-native")

android {
    namespace = "io.github.naki0227.spatial.dust"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 26
        targetSdk = 36
    }
    sourceSets["main"].assets.directories.add(scripts.asFile.path)
}
kotlin {
    jvmToolchain(21)
    compilerOptions { allWarningsAsErrors = true }
}

val requireScript = tasks.register("requireScript") {
    val script = scripts.file("app.js").asFile
    doLast { check(script.exists()) { "Run `npm run build:native` first." } }
}
tasks.named("preBuild") { dependsOn(requireScript) }

dependencies {
    implementation("androidx.activity:activity:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime:2.10.0")
    implementation("com.github.google.three-live:arcore:v2.3.1")
    implementation("com.github.google.three-live:compiler:v2.3.1")
    implementation("com.github.google.three-live:filament:v2.3.1")
    implementation("io.github.dokar3:quickjs-kt-android:1.1.4")
}
