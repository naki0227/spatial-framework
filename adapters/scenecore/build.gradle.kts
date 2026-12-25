import org.gradle.api.tasks.testing.logging.TestExceptionFormat

buildscript {
    dependencies {
        // AGPに同梱されるKotlinより新しい版を、明示して固定する
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
    }
}
plugins { id("com.android.library") version "9.5.3" }

android {
    namespace = "io.github.naki0227.spatial.scenecore"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    // SceneCoreの下限は24だが、アセットの指定に使うjava.nio.fileが26から
    defaultConfig { minSdk = 26 }
    testOptions { unitTests { isIncludeAndroidResources = true } }
}
kotlin {
    jvmToolchain(21)
    compilerOptions { allWarningsAsErrors = true }
}

dependencies {
    implementation("androidx.xr.arcore:arcore:1.0.0")
    api("androidx.xr.runtime:runtime:1.0.0")
    api("androidx.xr.scenecore:scenecore:1.0.1")
    implementation("androidx.lifecycle:lifecycle-runtime:2.10.0")

    testImplementation("androidx.activity:activity:1.13.1")
    testImplementation("androidx.xr.arcore:arcore-testing:1.0.0")
    testImplementation("androidx.xr.scenecore:scenecore-testing:1.0.1")
    testImplementation("io.github.dokar3:quickjs-kt-jvm:1.1.4")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
}

tasks.withType<Test>().configureEach {
    val repository = rootDir.resolve("../..")
    val script = repository.resolve("examples/box-carry/dist-native/app.js")
    val cases = repository.resolve("spec/cases")
    inputs.file(script).withPropertyName("script")
    inputs.dir(cases).withPropertyName("cases")
    systemProperty("spatial.script", script.path)
    systemProperty("spatial.cases", cases.path)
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
