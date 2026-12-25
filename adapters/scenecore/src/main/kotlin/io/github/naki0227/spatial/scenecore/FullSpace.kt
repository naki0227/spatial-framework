package io.github.naki0227.spatial.scenecore

import android.app.Activity
import androidx.lifecycle.Lifecycle
import androidx.xr.runtime.Session
import androidx.xr.scenecore.SpatialCapability
import androidx.xr.scenecore.scene
import kotlinx.coroutines.delay

/** 前面にいる時だけ、部屋全体を使える状態（Full Space）に入る。入れたかを返す。 */
internal suspend fun Session.enterFullSpace(): Boolean =
    whileInFront(::focused, FULL_SPACE_TIMEOUT_MS) {
        reachFullSpace(::inFullSpace, ::focused, scene::requestFullSpace, scene::requestHomeSpace)
        true
    } ?: inFullSpace()

/**
 * 焦点がない間の要求は黙って無視されるので、焦点が来るたびに求める。
 *
 * OSの起動直後は、もう一度求めても入れなくなることがある。いったんホームへ戻すと入れる
 * （エミュレータで9回中9回。実験09）。
 */
internal suspend fun reachFullSpace(
    entered: () -> Boolean,
    focused: () -> Boolean,
    requestFull: () -> Unit,
    requestHome: () -> Unit,
) {
    var asked = false
    var waited = 0L
    while (!entered()) {
        val now = focused()
        if (now && !asked) requestFull()
        asked = now
        if (now) waited += TICK_MS
        if (waited >= STUCK_MS) {
            requestHome()
            delay(HOME_MS)
            asked = false
            waited = 0
        }
        delay(TICK_MS)
    }
}

internal fun Session.canShow3d() = SpatialCapability.SPATIAL_3D_CONTENT in scene.spatialCapabilities

/** 裏にいる間は、端末の更新が止まる。 */
internal fun Session.resumed() = lifecycleOwner.lifecycle.currentState == Lifecycle.State.RESUMED

private fun Session.focused() = resumed() && (context as Activity).hasWindowFocus()

/**
 * 3Dを出せるという知らせだけでは足りない。OSの起動直後は、そう言いながら窓と同じ小さい枠に
 * 閉じ込めたままで、何も映らないことがある（実験09）。Full Spaceでは枠がなくなる。
 */
private fun Session.inFullSpace() =
    resumed() && canShow3d() && scene.activitySpace.bounds.width.isInfinite()

/** 焦点がある間だけ数える。入り直しを2回試せる長さ。 */
private const val FULL_SPACE_TIMEOUT_MS = 30_000L

/** 普段は遅くても12秒ほどで入れた（エミュレータの91回）。早すぎても、入り直すだけで済む。 */
internal const val STUCK_MS = 10_000L

internal const val HOME_MS = 3_000L
