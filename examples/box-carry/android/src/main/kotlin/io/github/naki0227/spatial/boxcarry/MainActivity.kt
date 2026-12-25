package io.github.naki0227.spatial.boxcarry

import android.os.Bundle
import android.util.Log
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import io.github.naki0227.spatial.scenecore.SceneCoreAdapter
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
        val host = ScriptHost(lifecycleScope, onPost = { adapter.receive(it) }, onReport = ::show)
        adapter = SceneCoreAdapter(session, this, ORIGIN, host::receive)
        host.run(assets.open("app.js").bufferedReader().use { it.readText() })
        val rule = JSONObject.quote(intent.getStringExtra("rule") ?: "free")
        host.run("start(${SceneCoreAdapter.INFO}, $rule)")
    }

    private fun show(kind: String, text: String) {
        // 立体の画面は外から文字を読み取れないので、ログにも出す
        Log.i("BoxCarry", "$kind: $text")
        if (kind == "state") state = text else notes += text
        status.text = (listOf(state) + notes).joinToString("\n")
    }

    private companion object {
        // 床の高さを知る手段をまだ入れていないため、目の高さ1.2 m、前方1.5 mと仮に置く
        val ORIGIN = Pose(Vector3(0f, -1.2f, 1.5f))
    }
}
