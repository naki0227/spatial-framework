package io.github.naki0227.spatial.scenecore

import androidx.xr.runtime.math.Vector3
import java.nio.ByteBuffer
import java.nio.ByteOrder

private const val FACES = 6
private const val VERTICES = FACES * 4
private const val INDICES = FACES * 6

/** 指定した大きさの箱をGLBとして作る。SceneCoreで掴んで動かせる見た目は、glTFが基本になるため。 */
internal fun boxGlb(size: Vector3): ByteArray {
    val half = floatArrayOf(size.x / 2, size.y / 2, size.z / 2)
    val vectors = VERTICES * 12
    val bin = little(vectors * 2 + INDICES * 2)
    val normals = little(vectors)
    for (axis in 0..2) for (sign in intArrayOf(1, -1)) {
        val u = (axis + 1) % 3
        val v = (axis + 2) % 3
        // 外側から見て反時計回りになる順
        for ((du, dv) in listOf(-1 to -sign, 1 to -sign, 1 to sign, -1 to sign)) {
            val corner = FloatArray(3)
            corner[axis] = sign * half[axis]
            corner[u] = du * half[u]
            corner[v] = dv * half[v]
            corner.forEach(bin::putFloat)
            for (i in 0..2) normals.putFloat(if (i == axis) sign.toFloat() else 0f)
        }
    }
    bin.put(normals.array())
    for (face in 0 until FACES) for (i in intArrayOf(0, 1, 2, 0, 2, 3)) bin.putShort((face * 4 + i).toShort())

    val (x, y, z) = half.toList()
    val json =
        """{"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],
        "meshes":[{"primitives":[{"attributes":{"POSITION":0,"NORMAL":1},"indices":2}]}],
        "buffers":[{"byteLength":${bin.capacity()}}],
        "bufferViews":[{"buffer":0,"byteLength":$vectors,"target":34962},
        {"buffer":0,"byteOffset":$vectors,"byteLength":$vectors,"target":34962},
        {"buffer":0,"byteOffset":${vectors * 2},"byteLength":${INDICES * 2},"target":34963}],
        "accessors":[{"bufferView":0,"componentType":5126,"count":$VERTICES,"type":"VEC3",
        "min":[${-x},${-y},${-z}],"max":[$x,$y,$z]},
        {"bufferView":1,"componentType":5126,"count":$VERTICES,"type":"VEC3"},
        {"bufferView":2,"componentType":5123,"count":$INDICES,"type":"SCALAR"}]}"""
            .toByteArray()
    val jsonLength = (json.size + 3) / 4 * 4
    val out = little(12 + 8 + jsonLength + 8 + bin.capacity())
    out.putInt(0x46546C67).putInt(2).putInt(out.capacity())
    out.putInt(jsonLength).putInt(0x4E4F534A).put(json)
    while (out.position() < 20 + jsonLength) out.put(' '.code.toByte())
    out.putInt(bin.capacity()).putInt(0x004E4942).put(bin.array())
    return out.array()
}

private fun little(size: Int) = ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN)
