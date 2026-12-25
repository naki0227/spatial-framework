package compare.room

import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Vector3
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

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
    fun inside() = copy(col = col.coerceIn(0, COLS - cols), row = row.coerceIn(0, ROWS - rows))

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

fun List<Item>.save(): String {
    val all = JSONArray()
    for (item in this) {
        all.put(
            JSONObject()
                .put("id", item.id)
                .put("kind", item.kind.name)
                .put("col", item.col)
                .put("row", item.row)
                .put("turned", item.turned)
        )
    }
    return JSONObject().put("version", 1).put("items", all).toString()
}

/** 保存した配置を読む。1つでもおかしければ、全体を使わない。 */
fun restore(saved: String?): List<Item>? {
    try {
        val data = JSONObject(saved ?: return null)
        if (data.getInt("version") != 1) return null
        val all = data.getJSONArray("items")
        val items = mutableListOf<Item>()
        for (i in 0 until all.length()) {
            val entry = all.getJSONObject(i)
            val kind = Kind.entries.find { it.name == entry.getString("kind") } ?: return null
            val item =
                Item(
                    entry.getInt("id"),
                    kind,
                    entry.getInt("col"),
                    entry.getInt("row"),
                    entry.getBoolean("turned"),
                )
            if (item.id < 0 || item != item.inside() || items.any { it.id == item.id }) return null
            if (!items.fits(item)) return null
            items += item
        }
        return items
    } catch (_: JSONException) {
        return null
    }
}
