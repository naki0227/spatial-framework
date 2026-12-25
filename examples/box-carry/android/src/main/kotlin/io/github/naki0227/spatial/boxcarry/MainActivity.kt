package io.github.naki0227.spatial.boxcarry

import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.FloatSize2d
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.scene
import io.github.naki0227.spatial.quickjs.ScriptHost
import io.github.naki0227.spatial.scenecore.SceneCoreAdapter
import io.github.naki0227.spatial.scenecore.inFront
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Webと同じ `box-carry.ts` をAndroid XRで動かす。規則は起動時に選ぶ。
 * `adb shell am start -n io.github.naki0227.spatial.boxcarry/.MainActivity --es rule resize`
 */
class MainActivity : ComponentActivity() {
    internal lateinit var adapter: SceneCoreAdapter
        private set

    internal lateinit var status: TextView
        private set

    private var state = ""
    private val notes = mutableListOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        status = TextView(this)
        status.textSize = 48f
        status.gravity = Gravity.CENTER
        status.setTextColor(Color.BLACK)
        status.setBackgroundColor(Color.WHITE)
        setContentView(status)
        lifecycleScope.launch {
            val created = Session.create(this@MainActivity, lifecycleOwner = this@MainActivity)
            if (created is SessionCreateSuccess) {
                start(created.session)
            } else {
                show("failed", "この端末では開けません: ${created::class.simpleName}")
            }
        }
    }

    private fun start(session: Session) {
        val origin = inFront(session, CONTENT)
        val scene = session.scene
        scene.keyEntity = null // OSがパネルを物の位置へ動かさないようにする
        scene.mainPanelEntity.setScale(1f) // OSが起動時に1.75倍にすることがある（実験05）
        scene.mainPanelEntity.size = FloatSize2d(0.6f, 0.2f)
        scene.mainPanelEntity.setPose(origin.compose(Pose(Vector3(0f, 1.4f, -0.9f))))
        lifecycleScope.launch { // 調査用
            var last = ""
            while (true) {
                val can = androidx.xr.scenecore.SpatialCapability.SPATIAL_3D_CONTENT in scene.spatialCapabilities
                val now = "${lifecycle.currentState} focus=${hasWindowFocus()} 3d=$can"
                if (now != last) Log.i("BoxCarry", "front: $now")
                last = now
                kotlinx.coroutines.delay(200)
            }
        }
        scene.addSpatialVisibilityChangedListener { show("visibility", it.toString()) }
        val host = ScriptHost(lifecycleScope, onPost = { adapter.receive(it) }, onReport = ::show)
        adapter = SceneCoreAdapter(session, this, origin, host::receive)
        host.run(assets.open("app.js").bufferedReader().use { it.readText() })
        val rule = JSONObject.quote(intent.getStringExtra("rule") ?: "free")
        host.run("start(${SceneCoreAdapter.INFO}, $rule)")
    }

    private fun show(kind: String, text: String) {
        // 立体の画面は外から文字を読み取れないので、ログにも出す
        Log.i("BoxCarry", "$kind: $text")
        when (kind) {
            "state" -> state = text
            "visibility" -> return
            else -> notes += text
        }
        status.text = (listOf(state) + notes).joinToString("\n")
    }

    private companion object {
        /** box-carry.ts が物を置く範囲の中心（床の上・利用者の位置から） */
        val CONTENT = Vector3(0f, 0.9f, -0.6f)
    }
}
