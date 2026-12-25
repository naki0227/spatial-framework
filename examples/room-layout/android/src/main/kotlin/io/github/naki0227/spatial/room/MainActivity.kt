package io.github.naki0227.spatial.room

import android.content.pm.PackageManager
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.FloatSize2d
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.scene
import io.github.naki0227.spatial.glance.GlancePanel
import io.github.naki0227.spatial.quickjs.ScriptHost
import io.github.naki0227.spatial.scenecore.FLOOR_PERMISSION
import io.github.naki0227.spatial.scenecore.SceneCoreAdapter
import io.github.naki0227.spatial.scenecore.inFront
import io.github.naki0227.spatial.scenecore.onFloor
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Webと同じ `room.ts` をAndroid XRで動かす。 */
class MainActivity : ComponentActivity() {
    internal lateinit var adapter: SceneCoreAdapter
        private set

    internal var state = JSONObject()
        private set

    internal lateinit var panel: GlancePanel
        private set

    private lateinit var host: ScriptHost

    /** 床の高さを知るための許可。断られても、OSが勧める高さで動く。 */
    private val answered = CompletableDeferred<Unit>()
    private val ask =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { answered.complete(Unit) }

    private val store
        get() = getPreferences(MODE_PRIVATE)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        panel = GlancePanel(this) { host.run("press(${JSONObject.quote(it)})") }
        setContentView(panel)
        lifecycleScope.launch {
            val created = Session.create(this@MainActivity, lifecycleOwner = this@MainActivity)
            if (created is SessionCreateSuccess) {
                val session = created.session
                if (checkSelfPermission(FLOOR_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
                    ask.launch(FLOOR_PERMISSION)
                    answered.await()
                }
                val floor = onFloor(session, CONTENT)
                Log.i("RoomLayout", "floor: ${floor?.translation}")
                start(session, floor ?: inFront(session, CONTENT))
            }
            else show("failed", "この端末では開けません: ${created::class.simpleName}")
        }
    }

    private fun start(session: Session, origin: Pose) {
        val scene = session.scene
        scene.keyEntity = null // OSがパネルを物の位置へ動かさないようにする
        val before = scene.mainPanelEntity.getScale() // 調査用
        scene.mainPanelEntity.setScale(1f) // OSが起動時に1.75倍にすることがある（実験05）
        Log.i("RoomLayout", "panel scale: $before -> ${scene.mainPanelEntity.getScale()}") // 調査用
        lifecycleScope.launch { // 調査用
            var last = ""
            repeat(300) {
                val now = "${lifecycle.currentState} focus=${hasWindowFocus()} can=${scene.spatialCapabilities}"
                if (now != last) Log.i("RoomLayout", "front: $now")
                last = now
                kotlinx.coroutines.delay(200)
            }
            Log.i("RoomLayout", "panel scale later: ${scene.mainPanelEntity.getScale()}")
        }
        scene.mainPanelEntity.size = FloatSize2d(0.8f, 0.35f)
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
        when (kind) {
            "glance" -> panel.render(text)
            "state" -> {
                state = JSONObject(text)
                store.edit().putString("room", state.getString("saved")).apply()
            }
            else -> panel.showDetail(text)
        }
    }

    private companion object {
        /** room.ts が物を置く範囲の中心 */
        val CONTENT = Vector3(0f, 0.9f, -0.6f)
    }
}
