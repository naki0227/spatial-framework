package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.InputEvent.Pointer

/**
 * 手の入力から、物体の位置と大きさを自分で求める。OS標準の移動にない両手の拡縮のために使う。
 *
 * 先に掴んだ手が位置を、両手の間隔の変化が倍率を決める。片手が残っていれば掴みは続く。
 * 点はすべて物体の親の座標で渡す。
 */
internal class HandGrab(private val spec: GrabSpec, pose: Pose, scale: Float) {
    var pose = pose
        private set

    var scale = scale
        private set

    val isEmpty
        get() = hands.isEmpty()

    private val start = pose
    // 掴んだ順に並ぶ
    private val hands = linkedMapOf<Pointer, Vector3>()
    private var offset = Vector3.Zero
    private var span = 0f
    private var spanScale = scale

    operator fun contains(hand: Pointer) = hand in hands

    fun down(hand: Pointer, point: Vector3) {
        hands[hand] = point
        rebase()
    }

    fun move(hand: Pointer, point: Vector3) {
        hands[hand] = point
        pose = constrainPose(start, Pose(hands.values.first() + offset, start.rotation), spec)
        if (spec.scale && hands.size > 1) scale = stretch(span, distance(), spanScale)
    }

    fun up(hand: Pointer) {
        hands.remove(hand)
        rebase()
    }

    /** 手の数が変わった時に、物体が跳ばないよう今の位置と大きさを基準にする。 */
    private fun rebase() {
        val first = hands.values.firstOrNull() ?: return
        offset = pose.translation - first
        spanScale = scale
        if (hands.size > 1) span = distance()
    }

    private fun distance() = hands.values.take(2).let { (a, b) -> Vector3.distance(a, b) }
}

/**
 * Webアダプターの `Stretch` と同じ計算。`spec/cases/stretch.json` で両方を検査する。
 * 視線とピンチでは両手がほぼ同じ点から始まるため、間隔が狭い間は比でなく差で広げる。
 */
internal fun stretch(from: Float, to: Float, scale: Float): Float =
    (scale * (1 + (to - from) / from.coerceAtLeast(0.1f))).coerceIn(0.1f, 10f)
