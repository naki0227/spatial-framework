package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.Session
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.CustomMesh
import androidx.xr.scenecore.MeshSubsetTopology
import androidx.xr.scenecore.VertexAttribute
import androidx.xr.scenecore.VertexAttributeType
import androidx.xr.scenecore.VertexLayout
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt

/** 位置3・面の向き（四元数）4・頂点の色1（4バイト） */
internal const val BOX_FLOATS_PER_VERTEX = 8
private const val FACES = 6
private const val WHITE = -1

private val layout =
    VertexLayout.Builder()
        .addAttribute(VertexAttribute.POSITION, VertexAttributeType.FLOAT3)
        .addAttribute(VertexAttribute.NORMAL, VertexAttributeType.FLOAT4)
        // 省くと材質の色に0が掛かり、真っ黒になる（エミュレータで確認）
        .addAttribute(VertexAttribute.COLOR, VertexAttributeType.UBYTE4_NORM)
        .build()

internal fun boxMesh(session: Session, size: Vector3): CustomMesh =
    CustomMesh.BuilderFromMeshData(session, layout)
        .addVertexData(boxVertices(size))
        .setIndexData(boxIndices())
        .setTopology(MeshSubsetTopology.TRIANGLES)
        .build()

/** 面ごとに4頂点。位置・法線・白を並べる。 */
internal fun boxVertices(size: Vector3): ByteBuffer {
    val half = floatArrayOf(size.x / 2, size.y / 2, size.z / 2)
    val out = direct(FACES * 4 * BOX_FLOATS_PER_VERTEX * Float.SIZE_BYTES)
    for (axis in 0..2) for (sign in intArrayOf(1, -1)) {
        val u = (axis + 1) % 3
        val v = (axis + 2) % 3
        val facing = facing(axis, sign.toFloat())
        // 外側から見て反時計回りになる順
        for ((du, dv) in listOf(-1 to -sign, 1 to -sign, 1 to sign, -1 to sign)) {
            val corner = FloatArray(3)
            corner[axis] = sign * half[axis]
            corner[u] = du * half[u]
            corner[v] = dv * half[v]
            corner.forEach(out::putFloat)
            facing.forEach(out::putFloat)
            out.putInt(WHITE)
        }
    }
    return out.rewound()
}

/** +Zを面の外向きへ回す四元数。 */
private fun facing(axis: Int, sign: Float): FloatArray {
    val h = sqrt(0.5f)
    return when (axis) {
        0 -> floatArrayOf(0f, sign * h, 0f, h)
        1 -> floatArrayOf(-sign * h, 0f, 0f, h)
        else -> if (sign > 0) floatArrayOf(0f, 0f, 0f, 1f) else floatArrayOf(0f, 1f, 0f, 0f)
    }
}

internal fun boxIndices(): ByteBuffer {
    val out = direct(FACES * 6 * INDEX_BYTES)
    for (face in 0 until FACES) for (i in intArrayOf(0, 1, 2, 0, 2, 3)) out.putInt(face * 4 + i)
    return out.rewound()
}

private const val INDEX_BYTES = Int.SIZE_BYTES

private fun direct(size: Int) = ByteBuffer.allocateDirect(size).order(ByteOrder.nativeOrder())

private fun ByteBuffer.rewound() = apply { rewind() }
