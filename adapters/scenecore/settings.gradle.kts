// Maven Centralが実在する成果物に404を返すことがあるため、Googleが提供するミラーを先に見る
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
    }
}
rootProject.name = "adapter-scenecore"

// アプリのJSを動かす部品
include(":quickjs-host")
project(":quickjs-host").projectDir = file("../quickjs-host")

// アダプターを使って起動できるアプリ。APKはnpm run build:nativeの後に作る
for (app in listOf("box-carry", "room-layout")) {
    include(":$app")
    project(":$app").projectDir = file("../../examples/$app/android")
}
