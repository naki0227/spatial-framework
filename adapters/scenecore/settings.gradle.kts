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

// アプリのJSを動かす部品と、文とボタンの板
for (part in listOf("quickjs-host", "glance-android")) {
    include(":$part")
    project(":$part").projectDir = file("../$part")
}

// アダプターを使って起動できるアプリ。APKはnpm run build:nativeの後に作る
for (app in listOf("box-carry", "room-layout")) {
    include(":$app")
    project(":$app").projectDir = file("../../examples/$app/android")
}
