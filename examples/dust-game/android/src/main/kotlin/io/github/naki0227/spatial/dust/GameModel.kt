package io.github.naki0227.spatial.dust

import android.content.Context
import android.util.Log
import com.dokar.quickjs.QuickJs
import kotlinx.coroutines.Dispatchers
import org.json.JSONArray
import org.json.JSONObject

/** 共通のコード（`src/native.ts`）を動かす。毎コマ、溜まった操作を渡してから時間を進める。 */
internal class GameModel(context: Context) {
    private val store = context.getSharedPreferences("dust-game", Context.MODE_PRIVATE)
    private val code = context.assets.open("app.js").bufferedReader().use { it.readText() }
    private val js = QuickJs.create(Dispatchers.Main)
    private val speaker = Speaker()
    private val waiting = StringBuilder()
    lateinit var room: JSONObject
        private set
    var now = JSONObject()
        private set
    var muted = false
    val state
        get() = now.optString("state")

    suspend fun open() {
        js.evaluate<Any?>("$code;app.open(${store.getInt(BEST, 0)});0")
        room = JSONObject(ask("app.room()"))
        speaker.load { name, combo -> JSONArray(ask("app.sound('$name', $combo)")) }
    }
    private suspend fun ask(call: String): String = js.evaluate(call)

    /** three-liveに渡す見た目のコード */
    suspend fun scene(camera: Boolean) = JSONObject(ask("app.scene(${!camera})"))

    fun ready(line: String? = null) = later("app.ready(${line?.let(JSONObject::quote) ?: ""})")
    /** 試験用。決めると、ほこりの出方が毎回同じになる */
    var seed: Long? = null

    /** @param aspect カメラの中で遊ぶ時は渡さない */
    fun begin(x: Float, z: Float, aspect: Float?) {
        val seed = seed ?: (System.currentTimeMillis() / 1000)
        later("app.begin($seed, $x, $z${aspect?.let { ", $it" } ?: ""})")
    }
    fun shoot(from: FloatArray, direction: FloatArray) =
        later("app.shoot(${(from + direction).joinToString()})")
    private fun later(call: String) {
        waiting.append(call).append(';')
    }

    suspend fun step(seconds: Double, x: Float, z: Float): JSONObject {
        val calls = waiting.toString()
        waiting.clear()
        val next = JSONObject(ask("${calls}app.frame($seconds, $x, $z)"))
        val state = next.getString("state")
        if (state != this.state) {
            Log.i(TAG, "state $state score ${next.optJSONObject("hud")?.getString("score") ?: "-"}")
            if (state == "over") store.edit().putInt(BEST, next.getInt("best")).apply()
        }
        val sounds = next.getJSONArray("sounds")
        if (!muted) {
            for (i in 0 until sounds.length()) {
                sounds.getJSONObject(i).let { speaker.play(it.getString("name"), it.getInt("combo")) }
            }
        }
        now = next
        return next
    }

    fun close() {
        js.close()
        speaker.close()
    }

    companion object {
        const val TAG = "DustGame"
        private const val BEST = "best"
    }
}
