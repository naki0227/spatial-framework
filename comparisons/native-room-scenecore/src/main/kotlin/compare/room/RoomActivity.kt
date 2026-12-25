package compare.room

import android.graphics.Color
import android.os.Bundle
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
    internal var items = INITIAL
        private set

    internal val furniture = mutableMapOf<Int, Furniture>()
    internal lateinit var message: TextView
        private set

    private lateinit var session: Session
    private lateinit var root: Entity

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        message = TextView(this)
        message.textSize = 32f
        message.setTextColor(Color.BLACK)
        message.setBackgroundColor(Color.WHITE)
        setContentView(message)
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
    }

    private suspend fun show(item: Item) {
        val model = loadModel(session, item.kind.file, item.position, root)
        furniture[item.id] = Furniture(session, model) { completed -> dropped(item.id, completed) }
    }

    private fun dropped(id: Int, completed: Boolean) {
        val moved = furniture.getValue(id)
        val before = items.first { it.id == id }
        val after = if (completed) before.snap(moved.position) else before
        val free = items.fits(after)
        if (free) items = items.map { if (it.id == id) after else it }
        moved.position = (if (free) after else before).position
        message.text = if (free) "" else "そこには置けません"
    }

    private companion object {
        val CENTER = Vector3(0f, 0.9f, -0.6f)
    }
}
