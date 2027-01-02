// Maven Centralは、取りすぎると実在する物にも404（retry-after付き）を返すことがあるため、Googleのミラーを先に見る。
// 取った物はgradle/verification-metadata.xmlと照合する
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        // three-liveのAndroidの部品は、ここでしか配られていない（GitHub Packagesは、読むだけでも鍵が要る）
        maven("https://jitpack.io") {
            content { includeGroup("com.github.google.three-live") }
        }
    }
}
rootProject.name = "adapter-scenecore"

// アプリのJSを動かす部品と、文とボタンの板
for (part in listOf("quickjs-host", "glance-android")) {
    include(":$part")
    project(":$part").projectDir = file("../$part")
}

// アダプターを使って起動できるアプリ。APKはnpm run build:nativeの後に作る
for (app in listOf("box-carry", "room-layout", "dust-game")) {
    include(":$app")
    project(":$app").projectDir = file("../../examples/$app/android")
}
