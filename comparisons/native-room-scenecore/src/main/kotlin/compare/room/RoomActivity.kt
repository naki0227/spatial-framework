package compare.room

import android.graphics.Color
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.FloatSize2d
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.Entity
import androidx.xr.scenecore.scene
import kotlinx.coroutines.launch

class RoomActivity : ComponentActivity() {
    private var history = listOf(INITIAL)
    private var at = 0
    internal val items
        get() = history[at]

    internal val furniture = mutableMapOf<Int, Furniture>()
    internal lateinit var message: TextView
        private set

    internal lateinit var undo: Button
        private set

    internal lateinit var redo: Button
        private set

    private lateinit var session: Session
    private lateinit var root: Entity

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        message = TextView(this)
        message.textSize = 32f
        message.setTextColor(Color.BLACK)
        val buttons = LinearLayout(this)
        undo = button("元に戻す") { go(at - 1) }
        redo = button("やり直す") { go(at + 1) }
        buttons.addView(undo)
        buttons.addView(redo)
        val panel = LinearLayout(this)
        panel.orientation = LinearLayout.VERTICAL
        panel.setBackgroundColor(Color.WHITE)
        panel.addView(message)
        panel.addView(buttons)
        setContentView(panel)
        lifecycleScope.launch {
            val result = Session.create(this@RoomActivity, lifecycleOwner = this@RoomActivity)
            if (result is SessionCreateSuccess) {
                session = result.session
                buildScene()
            } else {
                message.text = "この端末では開けません: ${result::class.simpleName}"
            }
        }
    }

    private fun button(label: String, action: () -> Unit) =
        Button(this).apply {
            text = label
            isEnabled = false
            setOnClickListener { action() }
        }

    // pauseになっても、SceneCoreは掴みの終了を知らせない
    override fun onPause() {
        super.onPause()
        furniture.values.forEach(Furniture::cancel)
    }

    private suspend fun buildScene() {
        val scene = session.scene
        // ActivitySpaceの原点は床ではない。OSが勧める場所に、部屋の中心を合わせる
        val origin = Pose(scene.activitySpace.recommendedContentBoxInFullSpace.center - CENTER)
        scene.keyEntity = null // OSがパネルを物の位置へ動かさないようにする
        scene.mainPanelEntity.size = FloatSize2d(0.6f, 0.2f)
        scene.mainPanelEntity.setPose(origin.compose(Pose(Vector3(0f, 1.4f, -0.9f))))
        root = Entity.create(session, "room", origin, scene.activitySpace)
        loadModel(session, "floor.glb", Vector3(0f, FLOOR - 0.01f, -0.6f), root)
        for (item in items) show(item)
        tell("")
    }

    private suspend fun show(item: Item) {
        val model = loadModel(session, item.kind.file, item.position, root)
        furniture[item.id] = Furniture(session, model) { completed -> dropped(item.id, completed) }
    }

    private fun commit(next: List<Item>) {
        history = history.take(++at) + listOf(next)
    }

    private fun go(to: Int) {
        // 掴んでいる物の位置を、横から変えない
        if (to !in history.indices || furniture.values.any { it.held }) return
        at = to
        for (item in items) furniture.getValue(item.id).position = item.position
        tell("")
    }

    private fun tell(text: String) {
        message.text = text
        undo.isEnabled = at > 0
        redo.isEnabled = at < history.lastIndex
    }

    private fun dropped(id: Int, completed: Boolean) {
        val moved = furniture.getValue(id)
        val before = items.first { it.id == id }
        val after = if (completed) before.snap(moved.position) else before
        val free = items.fits(after)
        if (free && after != before) commit(items.map { if (it.id == id) after else it })
        moved.position = (if (free) after else before).position
        tell(if (free) "" else "そこには置けません")
    }

    private companion object {
        val CENTER = Vector3(0f, 0.9f, -0.6f)
    }
}
