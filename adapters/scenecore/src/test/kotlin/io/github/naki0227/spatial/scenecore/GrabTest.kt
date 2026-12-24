package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.math.Vector3
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class GrabTest {
    @Test
    fun `制約の計算がCoreと同じ事例を満たす`() {
        val shared = JSONObject(File(System.getProperty("spatial.cases"), "constrain-pose.json").readText())
        val tolerance = shared.getDouble("tolerance").toFloat()
        val cases = shared.getJSONArray("cases")
        assertTrue(cases.length() > 0)
        for (i in 0 until cases.length()) {
            val case = cases.getJSONObject(i)
            val expected = case.getJSONObject("expected").toPose()
            val actual =
                constrainPose(
                    case.getJSONObject("start").toPose(),
                    case.getJSONObject("proposed").toPose(),
                    case.getJSONObject("spec").toGrabSpec(),
                )
            val name = case.getString("name")
            assertTrue(name, Vector3.distance(expected.translation, actual.translation) < tolerance)
            assertEquals(name, expected.rotation, actual.rotation)
        }
    }

    @Test
    fun `箱のGLBは長さと法線の向きが正しい`() {
        val glb = ByteBuffer.wrap(boxGlb(Vector3(0.2f, 0.4f, 0.6f))).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals(glb.capacity(), glb.getInt(8))
        val json = ByteArray(glb.getInt(12)).also { glb.position(20); glb.get(it) }
        assertEquals("2.0", JSONObject(String(json)).getJSONObject("asset").getString("version"))
        val bin = 20 + json.size + 8
        fun vector(offset: Int) = Vector3(glb.getFloat(offset), glb.getFloat(offset + 4), glb.getFloat(offset + 8))
        for (triangle in 0 until 12) {
            val (a, b, c) = (0..2).map { glb.getShort(bin + 576 + (triangle * 3 + it) * 2).toInt() }
            val (pa, pb, pc) = listOf(a, b, c).map { vector(bin + it * 12) }
            val normal = vector(bin + 288 + a * 12)
            assertTrue("表が外を向く", (pb - pa).cross(pc - pa).dot(normal) > 0)
            assertTrue("法線が外を向く", pa.dot(normal) > 0)
        }
    }
}
