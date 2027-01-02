package io.github.naki0227.spatial.dust

import android.Manifest
import android.os.Bundle
import android.util.Log
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.google.threelive.arcore.ThreeLiveArSession
import io.github.naki0227.spatial.dust.GameModel.Companion.TAG
import kotlinx.coroutines.android.awaitFrame
import kotlinx.coroutines.launch

/** Webと同じ規則・見た目・文字・音を動かす。ここにあるのは、Androidの画面と、操作のつなぎだけ。 */
class MainActivity : ComponentActivity() {
    private lateinit var model: GameModel
    private lateinit var stage: Stage
    private lateinit var front: Front

    private val ask =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
            if (allowed) show(camera = true)
            else model.ready("Androidの設定で、このアプリにカメラを許可すると遊べます。")
        }
    private var seat = floatArrayOf(0f, 0f, 0f)
    /** カメラの部品を入れてもらっていて、まだ始まっていない */
    private var installing = false
    /** 試験用。自分で始めて、自分で押す */
    private var demo = false
    private var waited = 0.0
    /** 試験で画面を撮る間、ゲームの時間を止める残りの秒。nullは、まだ止めていない */
    private var still: Double? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        demo = intent.getBooleanExtra("demo", false)
        model = GameModel(this)
        // 1だと、初めに近くへ来るのが、目の大きい種類になる
        if (demo) model.seed = 1
        stage = Stage(this, model)
        stage.onLost = { show(camera = false, line = "カメラが使えなくなりました。") }
        front =
            Front(
                this,
                model,
                stage,
                onStart = ::begin,
                onEnter = { ask.launch(Manifest.permission.CAMERA) },
                onLeave = { show(camera = false) },
            )
        setContentView(FrameLayout(this).apply {
            addView(stage)
            addView(front)
        })
        ThreeLiveArSession.checkSupport(this)
        lifecycleScope.launch {
            model.open()
            model.room.getJSONObject("seat").let {
                seat = floatArrayOf(it.getDouble("x").toFloat(), 0f, it.getDouble("z").toFloat())
            }
            load(camera = false)
            repeatOnLifecycle(Lifecycle.State.RESUMED) { play() }
        }
    }

    private suspend fun play() {
        var last = awaitFrame()
        while (true) {
            val time = awaitFrame()
            step((time - last) / 1e9)
            last = time
        }
    }

    private suspend fun step(passed: Double) {
        val player = if (stage.camera) stage.eye() ?: seat else seat
        val stopped = (still ?: 0.0) > 0
        val now = model.step(if (stopped) 0.0 else passed, player[0], player[2])
        val poses = now.getJSONArray("poses")
        stage.move(poses)
        front.draw(now)
        if (!demo) return
        still = still?.minus(passed)
        if (stopped) return
        // 端末の速さが違っても同じ場面を撮れるように、ほこりが初めて近くに来たら止めて知らせる
        if (still == null && model.state == "playing" && stage.nearest(poses, 0.6f) != null) {
            still = 60.0
            Log.i(TAG, "near")
            return
        }
        waited += passed
        if (waited < 0.6) return
        waited = 0.0
        if (model.state == "ready" && stage.playable) begin()
        if (model.state == "playing" && still != null) stage.tapNearest(poses)
    }

    private fun begin() {
        if (stage.camera) stage.eye()?.let { model.begin(it[0], it[2], null) }
        else model.begin(seat[0], seat[2], stage.width.toFloat() / stage.height.coerceAtLeast(1))
    }

    private fun show(camera: Boolean, line: String? = null) {
        lifecycleScope.launch { load(camera, line) }
    }

    private suspend fun load(camera: Boolean, line: String? = null) {
        installing = false
        stage.load(camera)
        model.ready(line ?: if (camera) "床を写して、画面を1回押すと、ほこりたちを置ける。" else null)
        if (camera) place()
    }

    private fun place() {
        try {
            installing = !stage.place()
        } catch (e: Exception) {
            Log.w(TAG, "camera", e)
            installing = false
            show(camera = false, line = "この端末では、カメラの中で遊べません。")
        }
    }

    override fun onResume() {
        super.onResume()
        stage.resume()
        if (installing) place()
    }

    override fun onPause() {
        stage.pause()
        super.onPause()
    }

    override fun onDestroy() {
        super.onDestroy()
        stage.close()
        model.close()
    }
}
