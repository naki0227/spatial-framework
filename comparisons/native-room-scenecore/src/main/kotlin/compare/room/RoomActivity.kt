package compare.room

import android.graphics.Color
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.children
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
    private var nextId = 0
    private var selected = -1 // 最後に掴むか足した家具
    internal val items
        get() = history[at]

    internal val furniture = mutableMapOf<Int, Furniture>()
    internal lateinit var message: TextView
        private set

    internal lateinit var undo: Button
        private set

    internal lateinit var redo: Button
        private set

    internal lateinit var turn: Button
        private set

    internal lateinit var remove: Button
        private set

    internal lateinit var catalog: LinearLayout
        private set

    private lateinit var session: Session
    private lateinit var root: Entity

    private val store
        get() = getPreferences(MODE_PRIVATE)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        message = TextView(this)
        message.textSize = 32f
        message.setTextColor(Color.BLACK)
        val buttons = LinearLayout(this)
        undo = button("元に戻す") { go(at - 1) }
        redo = button("やり直す") { go(at + 1) }
        turn = button("回す", ::turnSelected)
        remove = button("片づける", ::removeSelected)
        for (button in listOf(turn, remove, undo, redo)) buttons.addView(button)
        catalog = LinearLayout(this)
        for (kind in Kind.entries) catalog.addView(button("${kind.label}を足す") { add(kind) })
        val panel = LinearLayout(this)
        panel.orientation = LinearLayout.VERTICAL
        panel.setBackgroundColor(Color.WHITE)
        panel.addView(message)
        panel.addView(catalog)
        panel.addView(buttons)
        setContentView(panel)
        history = listOf(restore(store.getString("room", null)) ?: INITIAL)
        nextId = (items.maxOfOrNull { it.id } ?: -1) + 1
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
        scene.mainPanelEntity.size = FloatSize2d(0.8f, 0.3f)
        scene.mainPanelEntity.setPose(origin.compose(Pose(Vector3(0f, 1.45f, -0.9f))))
        root = Entity.create(session, "room", origin, scene.activitySpace)
        loadModel(session, "floor.glb", Vector3(0f, FLOOR - 0.01f, -0.6f), root)
        for (item in items) show(item)
        for (add in catalog.children) add.isEnabled = true
        tell("")
    }

    private suspend fun show(item: Item) {
        val model = loadModel(session, item.kind.file, item.position, root)
        // 読み込む間に、取り消されたか、戻されて先に表示されたことがある
        val now = items.find { it.id == item.id }
        if (now == null || item.id in furniture) {
            model.parent = null
            return
        }
        furniture[item.id] =
            Furniture(session, model, { selected = item.id }) { completed ->
                dropped(item.id, completed)
            }
        furniture.getValue(item.id).place(now)
    }

    /** 表示を今の配置に合わせる。 */
    private fun sync(message: String) {
        for (id in furniture.keys - items.map { it.id }.toSet()) {
            furniture.remove(id)?.model?.parent = null
        }
        for (item in items) {
            furniture[item.id]?.place(item) ?: lifecycleScope.launch { show(item) }
        }
        tell(message)
    }

    private fun target() = items.find { it.id == selected }

    /** 掴んでいる物の位置を、横から変えない */
    private fun busy() = furniture.values.any { it.held }

    private fun add(kind: Kind) {
        if (busy()) return
        val item = items.findSpace(nextId, kind) ?: return tell("置く場所がありません")
        nextId++
        selected = item.id
        commit(items + item)
    }

    private fun removeSelected() {
        val item = target() ?: return
        if (!busy()) commit(items - item)
    }

    private fun turnSelected() {
        val item = target() ?: return
        if (busy()) return
        val turned = item.turn()
        if (!items.fits(turned)) return tell("ここでは回せません")
        commit(items.map { if (it == item) turned else it })
    }

    private fun commit(next: List<Item>) {
        history = history.take(++at) + listOf(next)
        sync("")
    }

    private fun go(to: Int) {
        if (to !in history.indices || busy()) return
        at = to
        sync("")
    }

    private fun tell(text: String) {
        store.edit().putString("room", items.save()).apply()
        message.text = text.ifEmpty { target()?.let { "選択中: ${it.kind.label}" } ?: "" }
        turn.isEnabled = target() != null
        remove.isEnabled = target() != null
        undo.isEnabled = at > 0
        redo.isEnabled = at < history.lastIndex
    }

    private fun dropped(id: Int, completed: Boolean) {
        val moved = furniture.getValue(id)
        val before = items.first { it.id == id }
        val after = if (completed) before.snap(moved.position) else before
        val free = items.fits(after)
        if (free && after != before) commit(items.map { if (it.id == id) after else it })
        else sync(if (free) "" else "そこには置けません")
    }

    private companion object {
        val CENTER = Vector3(0f, 0.9f, -0.6f)
    }
}
