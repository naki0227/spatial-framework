import org.gradle.api.tasks.testing.logging.TestExceptionFormat

// 版は、親のビルド（adapters/scenecore）と同じものを使う
plugins { id("com.android.application") }

val scripts = layout.projectDirectory.dir("../dist-native")

android {
    namespace = "io.github.naki0227.spatial.room"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 26
        targetSdk = 36
    }
    sourceSets["main"].assets.directories.add(scripts.asFile.path)
    testOptions { unitTests { isIncludeAndroidResources = true } }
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

// Android用のネイティブライブラリは、テストを動かすJVMでは読み込めない
configurations.matching { it.name.endsWith("UnitTestRuntimeClasspath") }.configureEach {
    resolutionStrategy.dependencySubstitution {
        substitute(module("io.github.dokar3:quickjs-kt-android"))
            .using(module("io.github.dokar3:quickjs-kt-jvm:1.1.4"))
    }
}

dependencies {
    implementation(project(":"))
    implementation(project(":quickjs-host"))
    implementation(project(":glance-android"))
    implementation("androidx.activity:activity:1.13.1")
    implementation("androidx.xr.arcore:arcore:1.0.0")
    implementation("androidx.lifecycle:lifecycle-runtime:2.10.0")

    testImplementation("androidx.xr.scenecore:scenecore-testing:1.0.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
}

tasks.withType<Test>().configureEach {
    // RobolectricはGradleの設定とは別に、Androidの実体を自分で取得する
    systemProperty("robolectric.dependency.repo.id", "central-mirror")
    systemProperty(
        "robolectric.dependency.repo.url",
        "https://maven-central.storage-download.googleapis.com/maven2",
    )
    testLogging {
        events("passed", "failed", "skipped")
        exceptionFormat = TestExceptionFormat.FULL
    }
}
