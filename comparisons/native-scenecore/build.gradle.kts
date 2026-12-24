import org.gradle.api.tasks.testing.logging.TestExceptionFormat

buildscript {
    dependencies {
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
    }
}
plugins { id("com.android.application") version "9.5.3" }

android {
    namespace = "compare.boxcarry"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 24
        targetSdk = 36
    }
    testOptions { unitTests { isIncludeAndroidResources = true } }
}
kotlin {
    jvmToolchain(21)
    compilerOptions { allWarningsAsErrors = true }
}

dependencies {
    implementation("androidx.activity:activity:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime:2.10.0")
    implementation("androidx.xr.runtime:runtime:1.0.0")
    implementation("androidx.xr.scenecore:scenecore:1.0.1")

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
