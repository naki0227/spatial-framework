package io.github.naki0227.spatial.glance

import android.content.Context
import android.graphics.Color
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject

/** 題名・短い文・ボタンを、Androidの標準の部品で表示する。Android XRではパネルの中身になる。 */
class GlancePanel(context: Context, private val onAction: (id: String) -> Unit) :
    LinearLayout(context) {
    private val title = text(32f)
    private val detail = text(24f)
    private val rows = mutableListOf<LinearLayout>()

    init {
        orientation = VERTICAL
        setBackgroundColor(Color.WHITE)
        val edge = (PADDING_DP * resources.displayMetrics.density).toInt()
        setPadding(edge, edge, edge, edge)
        addView(title)
        addView(detail)
    }

    fun render(json: String) {
        val glance = JSONObject(json)
        title.text = glance.getString("title")
        detail.text = glance.optString("detail")
        val actions = glance.optJSONArray("actions") ?: JSONArray()
        val ids = List(actions.length()) { actions.getJSONObject(it).getString("id") }
        // 選択中のボタンから選択が外れないよう、並びが同じなら作り直さない
        if (ids != rows.flatMap { row -> List(row.childCount) { row.getChildAt(it).tag } }) {
            for (row in rows) removeView(row)
            rows.clear()
            for (chunk in ids.chunked(COLUMNS)) {
                val row = LinearLayout(context)
                for (id in chunk) row.addView(button(id), LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
                rows += row
                addView(row)
            }
        }
        for (i in 0 until actions.length()) {
            val action = actions.getJSONObject(i)
            val button = findViewWithTag<Button>(action.getString("id"))
            button.text = action.getString("label")
            button.isEnabled = !action.optBoolean("disabled")
        }
    }

    fun showDetail(text: String) {
        detail.text = text
    }

    private fun text(size: Float) =
        TextView(context).apply {
            textSize = size
            setTextColor(Color.BLACK)
        }

    private fun button(id: String) =
        Button(context).apply {
            tag = id
            textSize = 24f // 既定の大きさでは、離れたパネルで読めない
            setOnClickListener { onAction(id) }
        }

    private companion object {
        const val COLUMNS = 4
        const val PADDING_DP = 24
    }
}
