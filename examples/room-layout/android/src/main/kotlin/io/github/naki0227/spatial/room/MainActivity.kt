package io.github.naki0227.spatial.room

import android.content.pm.PackageManager
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.xr.arcore.Plane
import androidx.xr.runtime.PlaneTrackingMode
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
import kotlinx.coroutines.delay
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
                if (checkSelfPermission(FLOOR_PERMISSION) == PackageManager.PERMISSION_GRANTED) probe(session)
                val floor = onFloor(session, CONTENT)
                Log.i("RoomLayout", "floor: ${floor?.translation}, front: ${inFront(session, CONTENT).translation}")
                start(session, floor ?: inFront(session, CONTENT))
            }
            else show("failed", "この端末では開けません: ${created::class.simpleName}")
        }
    }

    /** 調査用: OSが何を床と見るかを記録する。 */
    private fun probe(session: Session) {
        val scene = session.scene
        val box = scene.activitySpace.recommendedContentBoxInFullSpace
        Log.i("RoomLayout", "probe: recommended ${box.min} ${box.max}")
        val changed = session.configure(session.config.copy(planeTracking = PlaneTrackingMode.HORIZONTAL_AND_VERTICAL))
        Log.i("RoomLayout", "probe: configure $changed")
        lifecycleScope.launch {
            repeat(12) {
                delay(5_000)
                val perception = runCatching { scene.perceptionSpace.transformPoseTo(Pose.Identity, scene.activitySpace) }
                Log.i("RoomLayout", "probe: perception $perception tracking ${session.config.planeTracking}")
            }
        }
        lifecycleScope.launch {
            Plane.subscribe(session).collect { planes ->
                planes.forEach {
                    val s = it.state.value
                    Log.i("RoomLayout", "probe: plane ${it.type} ${s.label} ${s.trackingState} ${s.extents} ${s.centerPose.translation}")
                }
            }
        }
    }

    private fun start(session: Session, origin: Pose) {
        val scene = session.scene
        scene.keyEntity = null // OSがパネルを物の位置へ動かさないようにする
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
