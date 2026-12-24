package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Vector3
import org.json.JSONArray
import org.json.JSONObject

/** Coreの `GrabConstraint`。 */
internal data class Constraint(val shape: String, val direction: Vector3)

/** Coreの `GrabSpec` のうち、この環境で守る必要があるもの。 */
internal data class GrabSpec(
    val keepRotation: Boolean,
    val constraint: Constraint?,
    val scale: Boolean = false,
)

/** Coreの `constrainPose` と同じ計算。`spec/cases/constrain-pose.json` で両方を検査する。 */
internal fun constrainPose(start: Pose, proposed: Pose, spec: GrabSpec): Pose {
    val rotation = if (spec.keepRotation) start.rotation else proposed.rotation
    val (shape, direction) = spec.constraint ?: return Pose(proposed.translation, rotation)
    val unit = direction.toNormalized()
    val move = proposed.translation - start.translation
    val along = unit * move.dot(unit)
    val kept = if (shape == "axis") along else move - along
    return Pose(start.translation + kept, rotation)
}

internal fun JSONObject.toGrabSpec(): GrabSpec =
    GrabSpec(
        keepRotation = has("rotate") && !getBoolean("rotate"),
        constraint =
            optJSONObject("constrain")?.let {
                Constraint(it.getString("shape"), it.getJSONArray("direction").toVector3())
            },
        scale = optBoolean("scale"),
    )

internal fun JSONObject.toPose(): Pose {
    val q = getJSONArray("q")
    return Pose(getJSONArray("p").toVector3(), Quaternion(q.float(0), q.float(1), q.float(2), q.float(3)))
}

internal fun Pose.toJson(): JSONObject =
    JSONObject()
        .put("p", JSONArray(listOf(translation.x, translation.y, translation.z)))
        .put("q", JSONArray(listOf(rotation.x, rotation.y, rotation.z, rotation.w)))

internal fun JSONArray.toVector3() = Vector3(float(0), float(1), float(2))

private fun JSONArray.float(index: Int) = getDouble(index).toFloat()
