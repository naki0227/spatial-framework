package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * 床を選ぶ規則だけを見る。設定の切り替えと時間切れは[OnFloorTest]で見る。
 */
class FloorTest {
    private val origin = Pose(Vector3(0f, -1.4f, 1.7f))

    private fun floor(y: Float, area: Float) = Floor(Pose(Vector3(1f, y, -2f)), area)

    @Test
    fun `一番広い床の高さを、ActivitySpaceから見た値で返す`() = runBlocking {
        val found = waitForFloor({ listOf(floor(0.3f, 1f), floor(0.01f, 16f)) }) { origin }
        assertEquals(-1.39f, found, 1e-4f)
    }

    @Test
    fun `床と座標がそろうまで待ち、初期値からは計算しない`() = runBlocking {
        var asked = 0
        val found =
            waitForFloor({ if (asked < 2) emptyList() else listOf(floor(0f, 1f)) }) {
                if (++asked < 5) Pose.Identity else origin
            }
        assertEquals(-1.4f, found, 1e-4f)
        assertEquals(5, asked)
    }

    /** 起動の途中に届いた。そのまま使うと、置いた物がすべて消える。 */
    @Test
    fun `座標が数でない間は待つ`() = runBlocking {
        var asked = 0
        val broken = Pose(Vector3(Float.NaN, Float.NaN, Float.NaN))
        val found = waitForFloor({ listOf(floor(0f, 1f)) }) { if (++asked < 3) broken else origin }
        assertEquals(-1.4f, found, 1e-4f)
    }
}
