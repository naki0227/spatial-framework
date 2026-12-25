package io.github.naki0227.spatial.room

import android.graphics.Color
import android.os.Bundle
import android.util.Log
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
import androidx.xr.scenecore.scene
import io.github.naki0227.spatial.quickjs.ScriptHost
import io.github.naki0227.spatial.scenecore.SceneCoreAdapter
import io.github.naki0227.spatial.scenecore.inFront
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Webと同じ `room.ts` をAndroid XRで動かす。 */
class MainActivity : ComponentActivity() {
    internal lateinit var adapter: SceneCoreAdapter
        private set

    internal var state = JSONObject()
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

    private lateinit var message: TextView
    private lateinit var host: ScriptHost

    private val store
        get() = getPreferences(MODE_PRIVATE)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        message = TextView(this)
        message.textSize = 32f
        message.setTextColor(Color.BLACK)
        val buttons = LinearLayout(this)
        undo = button("元に戻す") { host.run("command('undo')") }
        redo = button("やり直す") { host.run("command('redo')") }
        turn = button("回す") { host.run("command('turn')") }
        remove = button("片づける") { host.run("command('remove')") }
        for (button in listOf(turn, remove, undo, redo)) buttons.addView(button)
        catalog = LinearLayout(this)
        val panel = LinearLayout(this)
        panel.orientation = LinearLayout.VERTICAL
        panel.setBackgroundColor(Color.WHITE)
        panel.addView(message)
        panel.addView(catalog)
        panel.addView(buttons)
        setContentView(panel)
        lifecycleScope.launch {
            val created = Session.create(this@MainActivity, lifecycleOwner = this@MainActivity)
            if (created is SessionCreateSuccess) start(created.session)
            else show("failed", "この端末では開けません: ${created::class.simpleName}")
        }
    }

    private fun button(label: String, action: () -> Unit) =
        Button(this).apply {
            text = label
            isEnabled = false
            setOnClickListener { action() }
        }

    private fun start(session: Session) {
        val origin = inFront(session, CONTENT)
        val scene = session.scene
        scene.keyEntity = null // OSがパネルを物の位置へ動かさないようにする
        scene.mainPanelEntity.size = FloatSize2d(0.8f, 0.3f)
        scene.mainPanelEntity.setPose(origin.compose(Pose(Vector3(0f, 1.45f, -0.9f))))
        scene.addSpatialVisibilityChangedListener { Log.i("RoomLayout", "visibility: $it") }
        host = ScriptHost(lifecycleScope, onPost = { adapter.receive(it) }, onReport = ::show)
        adapter = SceneCoreAdapter(session, this, origin, host::receive)
        host.run(assets.open("app.js").bufferedReader().use { it.readText() })
        val saved = store.getString("room", null)?.let(JSONObject::quote)
        host.run("startRoom(${SceneCoreAdapter.INFO}, $saved)")
    }

    private fun show(kind: String, text: String) {
        Log.i("RoomLayout", "$kind: $text")
        if (kind == "catalog") {
            val kinds = JSONObject(text)
            for (name in kinds.keys()) {
                val label = "${kinds.getJSONObject(name).getString("label")}を足す"
                val add = button(label) { host.run("command('add', '$name')") }
                add.isEnabled = true
                catalog.addView(add)
            }
        } else if (kind == "state") {
            state = JSONObject(text)
            store.edit().putString("room", state.getString("saved")).apply()
            turn.isEnabled = state.has("selected")
            remove.isEnabled = state.has("selected")
            message.text = state.getString("message")
            undo.isEnabled = state.getBoolean("canUndo")
            redo.isEnabled = state.getBoolean("canRedo")
        } else {
            message.text = text
        }
    }

    private companion object {
        /** room.ts が物を置く範囲の中心 */
        val CONTENT = Vector3(0f, 0.9f, -0.6f)
    }
}
