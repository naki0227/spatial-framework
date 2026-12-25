package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.Session
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.scene

/**
 * 物を並べた範囲の中心[content]を、OSが勧める場所に合わせる原点。
 * 床の高さを知る手段はまだないので、物の高さは実際の床と合わない。
 */
fun inFront(session: Session, content: Vector3): Pose =
    Pose(session.scene.activitySpace.recommendedContentBoxInFullSpace.center - content)
