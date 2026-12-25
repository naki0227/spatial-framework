package io.github.naki0227.spatial.scenecore

import android.app.Activity
import android.content.pm.PackageManager
import androidx.lifecycle.Lifecycle
import androidx.xr.arcore.Plane
import androidx.xr.arcore.PlaneLabel
import androidx.xr.arcore.TrackingState
import androidx.xr.runtime.Config
import androidx.xr.runtime.PlaneTrackingMode
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionConfigureSuccess
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.scene
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** 床を探すのに要る許可。アプリがmanifestに書き、利用者に求める。 */
const val FLOOR_PERMISSION = "android.permission.SCENE_UNDERSTANDING_COARSE"

/**
 * 物を並べた範囲の中心[content]を、OSが勧める場所に合わせる原点。
 * 高さは実際の床と合わない。床に合わせるには[onFloor]を使う。
 */
fun inFront(session: Session, content: Vector3): Pose =
    Pose(session.scene.activitySpace.recommendedContentBoxInFullSpace.center - content)

/** 前後左右は[inFront]と同じで、高さだけを実際の床に合わせる。床が分からなければnull。 */
suspend fun onFloor(session: Session, content: Vector3, timeoutMs: Long = 5_000): Pose? {
    val floor = floorHeight(session, timeoutMs) ?: return null
    val front = inFront(session, content).translation
    return Pose(Vector3(front.x, floor, front.z))
}

private suspend fun floorHeight(session: Session, timeoutMs: Long): Float? {
    if (session.context.checkSelfPermission(FLOOR_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
        return null
    }
    val before = session.config.planeTracking
    val started = session.trackPlanes(PlaneTrackingMode.HORIZONTAL_AND_VERTICAL)
    try {
        return whileInFront(session::focused, timeoutMs) {
            if (started.await()) session.waitForFloor() else null
        }
    } finally {
        // 部屋を調べ続けると電池を使うので、元の設定へ戻す。終わるのは待たない
        session.trackPlanes(before, after = started)
    }
}

/**
 * 面の検出を切り替える。成功したかを返す。
 * configureは、端末の更新が一区切りつくまでスレッドを止める。メインスレッドで呼ぶと、
 * 起動直後や裏に回る途中にアプリごと固まることがあるので、別のスレッドで呼ぶ（実験09）。
 */
private fun Session.trackPlanes(mode: PlaneTrackingMode, after: Job? = null): Deferred<Boolean> =
    CoroutineScope(Dispatchers.IO).async {
        after?.join()
        try {
            android.util.Log.i("RoomLayout", "probe: configure $mode begin")
            val result = configure(Config.Builder(config).setPlaneTracking(mode).build())
            android.util.Log.i("RoomLayout", "probe: configure $mode end ${result::class.simpleName}")
            result is SessionConfigureSuccess
        } catch (_: IllegalStateException) {
            false // 待つ間に、Sessionが破棄された
        }
    }

private suspend fun Session.waitForFloor(): Float {
    val planes = Plane.subscribe(this)
    var last = ""
    CoroutineScope(Dispatchers.Main).launch {
        repeat(240) {
            val now = planes.value.map { it.state.value }.groupingBy { "${it.label}/${it.trackingState}" }.eachCount()
            val origin = scene.perceptionSpace.transformPoseTo(Pose.Identity, scene.activitySpace).translation
            val text = "focus=${focused()} planes=$now origin=$origin"
            if (text != last) android.util.Log.i("RoomLayout", "probe: $text")
            last = text
            delay(250)
        }
    }
    return waitForFloor(
        floors = {
            planes.value
                .map { it.state.value }
                .filter { it.label == PlaneLabel.FLOOR && it.trackingState == TrackingState.TRACKING }
                .map { Floor(it.centerPose, it.extents.width * it.extents.height) }
        },
        origin = { scene.perceptionSpace.transformPoseTo(Pose.Identity, scene.activitySpace) },
    )
}

/**
 * 前面にいて、焦点もある。裏にいる間は端末の更新が止まり、焦点がない間はOSに求めても無視される。
 * OSの起動直後は、前面に出てから焦点が来るまで何十秒もかかることがある（実験05）。
 */
internal fun Session.focused() =
    lifecycleOwner.lifecycle.currentState == Lifecycle.State.RESUMED && (context as Activity).hasWindowFocus()

/** [inFront]の間だけ時間を数えて、[work]を待つ。時間切れならnull。 */
internal suspend fun <T> whileInFront(inFront: () -> Boolean, timeoutMs: Long, work: suspend () -> T): T? =
    coroutineScope {
        val result = async { work() }
        var left = timeoutMs
        while (result.isActive && left > 0) {
            withTimeoutOrNull(TICK_MS) { result.join() }
            if (inFront()) left -= TICK_MS
        }
        if (result.isActive) {
            result.cancel()
            null
        } else {
            result.await()
        }
    }

internal const val TICK_MS = 100L

internal class Floor(val center: Pose, val area: Float)

/**
 * 見つかった床のうち、一番広いものの高さ。`origin`は、床の座標の原点をActivitySpaceから見た位置。
 * `origin`は、OSから届くまで初期値（原点そのもの）のままなので、その間は待つ。
 * AnchorSpaceで固定する方法は、固定できたと知らせた直後に、同じ理由で高さ0を返すので使わない。
 */
internal suspend fun waitForFloor(floors: () -> List<Floor>, origin: () -> Pose): Float {
    while (true) {
        val floor = floors().maxByOrNull(Floor::area)
        val from = origin()
        if (floor != null && from != Pose.Identity) return from.compose(floor.center).translation.y
        delay(TICK_MS)
    }
}
