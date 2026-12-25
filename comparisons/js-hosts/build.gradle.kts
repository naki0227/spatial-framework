buildscript {
    dependencies {
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
    }
}
plugins { id("com.android.application") version "9.5.3" }

android {
    namespace = "compare.hosts"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 26
        targetSdk = 36
    }
    // 測るJS。先に `npm run build:native` を実行する
    sourceSets["main"].assets.directories.add(file("../../examples/room-layout/dist-native").path)
}
kotlin {
    jvmToolchain(21)
    compilerOptions { allWarningsAsErrors = true }
}

dependencies {
    implementation("androidx.activity:activity:1.13.1")
    implementation("androidx.concurrent:concurrent-futures-ktx:1.3.0")
    implementation("androidx.javascriptengine:javascriptengine:1.1.1")
    implementation("androidx.lifecycle:lifecycle-runtime:2.10.0")
    implementation("io.github.dokar3:quickjs-kt-android:1.1.4")
}
