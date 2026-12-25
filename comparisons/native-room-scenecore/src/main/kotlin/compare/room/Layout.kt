package compare.room

import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Vector3
import kotlin.math.roundToInt

// 並べ方の規則。描画には触れない。1マスは5 cm
private const val CELL = 0.05f
private const val COLS = 20
private const val ROWS = 12
internal const val FLOOR = 0.8f
private const val LEFT = -0.5f
private const val BACK = -0.9f

enum class Kind(val label: String, val cols: Int, val rows: Int, val height: Float) {
    SOFA("ソファ", 6, 3, 0.1f),
    TABLE("テーブル", 4, 4, 0.08f),
    SHELF("棚", 5, 2, 0.24f),
    LAMP("ランプ", 2, 2, 0.2f);

    val file = "${name.lowercase()}.glb"
}

data class Item(val id: Int, val kind: Kind, val col: Int, val row: Int, val turned: Boolean = false) {
    private val cols
        get() = if (turned) kind.rows else kind.cols

    private val rows
        get() = if (turned) kind.cols else kind.rows

    val position
        get() =
            Vector3(
                LEFT + (col + cols / 2f) * CELL,
                FLOOR + kind.height / 2,
                BACK + (row + rows / 2f) * CELL,
            )

    val pose
        get() = Pose(position, Quaternion.fromEulerAngles(0f, if (turned) 90f else 0f, 0f))

    fun snap(to: Vector3) =
        copy(
                col = ((to.x - LEFT) / CELL - cols / 2f).roundToInt(),
                row = ((to.z - BACK) / CELL - rows / 2f).roundToInt(),
            )
            .inside()

    // 角を動かさない。中心で回すと、丸めのために少しずつずれていく
    fun turn() = copy(turned = !turned).inside()

    /** はみ出した分だけ、部屋の中へ戻す。 */
    private fun inside() = copy(col = col.coerceIn(0, COLS - cols), row = row.coerceIn(0, ROWS - rows))

    fun overlaps(other: Item) =
        col < other.col + other.cols &&
            other.col < col + cols &&
            row < other.row + other.rows &&
            other.row < row + rows
}

val INITIAL =
    listOf(
        Item(0, Kind.SOFA, 1, 8),
        Item(1, Kind.TABLE, 9, 4),
        Item(2, Kind.SHELF, 1, 0),
        Item(3, Kind.LAMP, 17, 0),
    )

fun List<Item>.fits(item: Item) = none { it.id != item.id && it.overlaps(item) }

/** 奥から順に、空いている場所を探す。 */
fun List<Item>.findSpace(id: Int, kind: Kind): Item? {
    for (row in 0..ROWS - kind.rows) for (col in 0..COLS - kind.cols) {
        val item = Item(id, kind, col, row)
        if (fits(item)) return item
    }
    return null
}
