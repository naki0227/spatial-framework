package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.math.Quaternion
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
    fun `拡縮の計算がWebと同じ事例を満たす`() {
        val shared = JSONObject(File(System.getProperty("spatial.cases"), "stretch.json").readText())
        val cases = shared.getJSONArray("cases")
        for (i in 0 until cases.length()) {
            val case = cases.getJSONObject(i)
            fun value(name: String) = case.getDouble(name).toFloat()
            val actual = stretch(value("from"), value("to"), value("scale"))
            assertEquals(case.getString("name"), value("expected"), actual, 1e-5f)
        }
    }

    @Test
    fun `箱のメッシュは表と法線が外を向く`() {
        val vertices = boxVertices(Vector3(0.2f, 0.4f, 0.6f)).asFloatBufferInOrder()
        val indices = boxIndices().order(ByteOrder.nativeOrder()).asIntBuffer()
        fun vector(vertex: Int, offset: Int) =
            (vertex * BOX_FLOATS_PER_VERTEX + offset).let {
                Vector3(vertices[it], vertices[it + 1], vertices[it + 2])
            }
        assertEquals(36, indices.capacity())
        for (first in 0 until indices.capacity() step 3) {
            val (a, b, c) = (0..2).map { vector(indices[first + it], 0) }
            val at = indices[first] * BOX_FLOATS_PER_VERTEX + 3
            val facing = Quaternion(vertices[at], vertices[at + 1], vertices[at + 2], vertices[at + 3])
            val normal = facing * Vector3(0f, 0f, 1f)
            assertTrue("表が外を向く", (b - a).cross(c - a).dot(normal) > 0)
            assertEquals("面に垂直", 1f, (b - a).cross(c - a).toNormalized().dot(normal), 1e-5f)
            assertTrue("法線が外を向く", a.dot(normal) > 0)
        }
    }

    private fun ByteBuffer.asFloatBufferInOrder() = order(ByteOrder.nativeOrder()).asFloatBuffer()
}
