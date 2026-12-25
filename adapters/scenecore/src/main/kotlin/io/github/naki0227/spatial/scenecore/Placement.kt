package io.github.naki0227.spatial.scenecore

import android.content.pm.PackageManager
import androidx.xr.runtime.PlaneTrackingMode
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionConfigureSuccess
import androidx.xr.runtime.math.FloatSize2d
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.AnchorSpace
import androidx.xr.scenecore.PlaneOrientation
import androidx.xr.scenecore.PlaneSemanticType
import androidx.xr.scenecore.Space
import androidx.xr.scenecore.scene
import java.time.Duration
import java.util.function.Consumer
import kotlinx.coroutines.CompletableDeferred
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
    val tracking = before.copy(planeTracking = PlaneTrackingMode.HORIZONTAL_AND_VERTICAL)
    if (session.configure(tracking) !is SessionConfigureSuccess) return null
    val floor =
        AnchorSpace.create(
            session,
            FloatSize2d(0.3f, 0.3f),
            setOf(PlaneOrientation.HORIZONTAL),
            setOf(PlaneSemanticType.FLOOR),
            Duration.ofMillis(timeoutMs),
        )
    val settled = CompletableDeferred<AnchorSpace.State>()
    val listener = Consumer<AnchorSpace.State> { if (it != AnchorSpace.State.UNANCHORED) settled.complete(it) }
    floor.addStateChangedListener(listener)
    try {
        // OSの時間切れは遅れて届くことがあるので、こちらでも打ち切る
        val state = withTimeoutOrNull(timeoutMs * 2) { settled.await() }
        if (state != AnchorSpace.State.ANCHORED) return null
        return floor.getPose(Space.ACTIVITY).translation.y
    } finally {
        floor.removeStateChangedListener(listener)
        session.configure(before)
    }
}
