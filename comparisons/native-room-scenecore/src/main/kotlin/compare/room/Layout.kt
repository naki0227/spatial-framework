package compare.room

import androidx.xr.runtime.math.Vector3
import kotlin.math.roundToInt

// 並べ方の規則。描画には触れない。1マスは5 cm
private const val CELL = 0.05f
private const val COLS = 20
private const val ROWS = 12
internal const val FLOOR = 0.8f
private const val LEFT = -0.5f
private const val BACK = -0.9f

enum class Kind(val cols: Int, val rows: Int, val height: Float) {
    SOFA(6, 3, 0.1f),
    TABLE(4, 4, 0.08f),
    SHELF(5, 2, 0.24f),
    LAMP(2, 2, 0.2f);

    val file = "${name.lowercase()}.glb"
}

data class Item(val id: Int, val kind: Kind, val col: Int, val row: Int) {
    val position
        get() =
            Vector3(
                LEFT + (col + kind.cols / 2f) * CELL,
                FLOOR + kind.height / 2,
                BACK + (row + kind.rows / 2f) * CELL,
            )

    fun snap(to: Vector3) =
        copy(col = nearest(to.x - LEFT, kind.cols, COLS), row = nearest(to.z - BACK, kind.rows, ROWS))

    private fun nearest(at: Float, size: Int, limit: Int) =
        (at / CELL - size / 2f).roundToInt().coerceIn(0, limit - size)

    fun overlaps(other: Item) =
        col < other.col + other.kind.cols &&
            other.col < col + kind.cols &&
            row < other.row + other.kind.rows &&
            other.row < row + kind.rows
}

val INITIAL =
    listOf(
        Item(0, Kind.SOFA, 1, 8),
        Item(1, Kind.TABLE, 9, 4),
        Item(2, Kind.SHELF, 1, 0),
        Item(3, Kind.LAMP, 17, 0),
    )

fun List<Item>.fits(item: Item) = none { it.id != item.id && it.overlaps(item) }
