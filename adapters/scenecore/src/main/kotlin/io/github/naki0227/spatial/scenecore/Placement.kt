package io.github.naki0227.spatial.scenecore

import android.content.pm.PackageManager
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
import kotlinx.coroutines.delay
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
    val before = session.config
    val tracking =
        Config.Builder(before)
            .setPlaneTracking(PlaneTrackingMode.HORIZONTAL_AND_VERTICAL)
            .build()
    if (session.configure(tracking) !is SessionConfigureSuccess) return null
    try {
        val planes = Plane.subscribe(session)
        return waitForFloor(
            timeoutMs,
            floors = {
                planes.value
                    .map { it.state.value }
                    .filter { it.label == PlaneLabel.FLOOR && it.trackingState == TrackingState.TRACKING }
                    .map { Floor(it.centerPose, it.extents.width * it.extents.height) }
            },
            origin = {
                val scene = session.scene
                scene.perceptionSpace.transformPoseTo(Pose.Identity, scene.activitySpace)
            },
        )
    } finally {
        // 部屋を調べ続けると電池を使うので、分かったら元の設定へ戻す
        session.configure(before)
    }
}

internal class Floor(val center: Pose, val area: Float)

/**
 * 見つかった床のうち、一番広いものの高さ。`origin`は、床の座標の原点をActivitySpaceから見た位置。
 * `origin`は、OSから届くまで初期値（原点そのもの）のままなので、その間は待つ。
 * AnchorSpaceで固定する方法は、固定できたと知らせた直後に、同じ理由で高さ0を返すので使わない。
 */
internal suspend fun waitForFloor(
    timeoutMs: Long,
    floors: () -> List<Floor>,
    origin: () -> Pose,
): Float? =
    withTimeoutOrNull(timeoutMs) {
        var height: Float? = null
        while (height == null) {
            val floor = floors().maxByOrNull(Floor::area)
            val from = origin()
            if (floor != null && from != Pose.Identity) {
                height = from.compose(floor.center).translation.y
            } else {
                delay(100)
            }
        }
        height
    }
