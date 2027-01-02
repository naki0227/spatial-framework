package io.github.naki0227.spatial.dust

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import com.google.threelive.arcore.ThreeLiveArSession
import org.json.JSONObject

/** 絵の上に重ねる、時間・点・紙・ボタン。文字は共通のコードが作る。 */
@SuppressLint("ViewConstructor")
internal class Front(
    context: Context,
    private val model: GameModel,
    private val stage: Stage,
    onStart: () -> Unit,
    onEnter: () -> Unit,
    onLeave: () -> Unit,
) : LinearLayout(context) {
    private val seconds = text(18f).apply { background = round(0xFFC9B896.toInt(), 23) }
    private val sheet = View(context).apply { setBackgroundColor(PAPER); pivotX = 0f }
    private val timer = FrameLayout(context).apply {
        // 残り時間は、ほこりを取る粘着シートの長さで見せる
        addView(
            sheet,
            FrameLayout.LayoutParams(MATCH_PARENT, dp(36), Gravity.CENTER_VERTICAL).apply { marginStart = dp(20) },
        )
        addView(seconds, FrameLayout.LayoutParams(dp(46), dp(46), Gravity.CENTER_VERTICAL))
    }
    private val score = text(36f)
    private val combo = text(17f)
    private val title = text(22f)
    private val result = text(42f)
    private val lines = text(16f).apply { typeface = Typeface.DEFAULT }
    private val start = button("", MAIN, Color.WHITE, onStart)
    private val enter = button("カメラで自分の部屋で遊ぶ", action = onEnter)
    private val leave = button("カメラを閉じる", action = onLeave)
    private val mute = button("音を消す") { toggleSound() }
    private val licenses = button("ライセンス") { showLicenses() }
    private val card = LinearLayout(context).apply {
        orientation = VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        background = round(PAPER, 14)
        elevation = dp(8).toFloat()
        // 紙を押しても、後ろのほこりは取らない
        isClickable = true
        setPadding(dp(18), dp(18), dp(18), dp(10))
        for (part in listOf(title, result, lines, start, enter, licenses)) {
            addView(part, LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(6) })
        }
    }

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        val bar = LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(leave)
            addView(timer, LayoutParams(0, dp(50), 1f).apply { setMargins(dp(8), 0, dp(20), 0) })
            addView(mute)
        }
        addView(bar, LayoutParams(MATCH_PARENT, dp(50)))
        addView(score)
        addView(combo)
        addView(View(context), LayoutParams(0, 0, 1f))
        addView(card, LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        ViewCompat.setOnApplyWindowInsetsListener(this) { view, all ->
            val kinds = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            val edge = all.getInsets(kinds)
            view.setPadding(edge.left + dp(16), edge.top, edge.right + dp(16), edge.bottom + dp(12))
            all
        }
    }

    fun draw(now: JSONObject) {
        val hud = now.optJSONObject("hud").takeIf { model.state != "ready" }
        leave.isVisible = stage.camera
        timer.visibility = if (hud == null) INVISIBLE else VISIBLE
        score.show(hud?.getString("score"))
        combo.show(hud?.getString("combo"))
        if (hud != null) {
            seconds.show(hud.getString("seconds"))
            timer.contentDescription = "残り${seconds.text}秒"
            sheet.scaleX = hud.getDouble("left").toFloat()
        }
        val paper = now.optJSONObject("card")
        card.isVisible = paper != null
        if (paper == null) return
        title.show(paper.getString("title"))
        result.show(paper.getString("score"))
        result.isVisible = result.text.isNotEmpty()
        val all = paper.getJSONArray("lines")
        lines.show(List(all.length(), all::getString).joinToString("\n"))
        start.show(paper.getString("button"))
        start.isEnabled = stage.playable
        start.alpha = if (stage.playable) 1f else 0.45f
        enter.isVisible = !stage.camera && ThreeLiveArSession.isSupported(context)
        licenses.isVisible = model.state == "ready"
    }

    private fun toggleSound() {
        model.muted = !model.muted
        mute.text = if (model.muted) "音を出す" else "音を消す"
    }

    private fun showLicenses() {
        val all = context.assets.open("licenses.txt").bufferedReader().use { it.readText() }
        AlertDialog.Builder(context).setTitle("ライセンス").setMessage(all).setPositiveButton("閉じる", null).show()
    }

    /** 毎コマ呼ぶので、変わった時だけ並べ直す */
    private fun TextView.show(next: String?) {
        if (text.toString() != next.orEmpty()) text = next
    }

    private fun text(size: Float, color: Int = INK) =
        TextView(context).apply {
            textSize = size
            setTextColor(color)
            gravity = Gravity.CENTER
            typeface = Typeface.DEFAULT_BOLD
        }

    private fun button(name: String, back: Int = PAPER, front: Int = INK, action: () -> Unit) =
        text(15f, front).apply {
            text = name
            background = round(back, 24)
            minHeight = dp(48)
            setPadding(dp(18), 0, dp(18), 0)
            setOnClickListener { action() }
        }

    private fun round(color: Int, radius: Int) =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
        }

    private fun dp(size: Int) = (size * resources.displayMetrics.density).toInt()

    private companion object {
        val INK = 0xFF4A4458.toInt()
        val MAIN = 0xFF706087.toInt()
        val PAPER = 0xFFFFFCF7.toInt()
    }
}
