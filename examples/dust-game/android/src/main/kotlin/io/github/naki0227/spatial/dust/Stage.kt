package io.github.naki0227.spatial.dust

import android.annotation.SuppressLint
import android.app.Activity
import android.opengl.Matrix
import android.os.SystemClock
import android.util.Log
import android.view.MotionEvent
import android.widget.FrameLayout
import com.google.threelive.CompilerLimitsProfile
import com.google.threelive.GltfSceneIndex
import com.google.threelive.ThreeCompiler
import com.google.threelive.ThreeLiveAr
import com.google.threelive.ThreeLiveCameraOptions
import com.google.threelive.arcore.ThreeLiveArSession
import com.google.threelive.filament.ThreeLiveFilamentRenderer
import io.github.naki0227.spatial.dust.GameModel.Companion.TAG
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import org.json.JSONArray
import org.json.JSONObject

/** 絵とカメラ。形はthree-liveが作り、床に置くのもthree-liveの部品を使う。 */
@SuppressLint("ViewConstructor")
internal class Stage(private val activity: Activity, private val model: GameModel) :
    FrameLayout(activity), ThreeLiveAr.Listener {
    private val renderer = ThreeLiveFilamentRenderer(activity)
    private val picture = renderer.createView(activity)
    private var names = emptyList<String>()
    /** 共通のコードの物の順に、three-liveの番号を並べた物 */
    private var nodes = IntArray(0)
    private var ar: ThreeLiveArSession? = null
    private var placed = false
    private val world = FloatArray(16)
    private val projection = FloatArray(16)
    private val root = FloatArray(16)
    private val toRoot = FloatArray(16)

    var camera = false
        private set
    /** 形を読み終わり、カメラの中では床に置き終わっている */
    val playable
        get() = nodes.isNotEmpty() && (!camera || placed)
    /** カメラが途中で使えなくなった */
    var onLost: () -> Unit = {}

    init {
        addView(picture)
        // そのままだとWebより暗い（壁が163、Webは198）。エミュレータで測り、じゅうたんと壁の差が小さくなる値にした
        renderer.setExposure(1.8f)
        // three-liveの標準は紺色。形を作る間に見えないように、先に壁の色にする
        renderer.setClearColor(WALL)
    }

    suspend fun load(camera: Boolean) {
        stop()
        nodes = IntArray(0)
        this.camera = camera
        val scene = model.scene(camera)
        names = scene.getJSONArray("names").let { all -> List(all.length(), all::getString) }
        val began = SystemClock.elapsedRealtime()
        // 何も選ばないと、他人のコード用の制限（1秒）がかかり、遅い端末では形を作り終わらない。これは自分のコード
        ThreeCompiler.compileTrusted(scene.getString("code"), CompilerLimitsProfile.WEB).use { glb ->
            Log.i(TAG, "shapes ${SystemClock.elapsedRealtime() - began} ms")
            val found = GltfSceneIndex.fromGlb(glb.byteBuffer.duplicate())?.nodeNames.orEmpty()
            renderer.load(glb.byteBuffer.duplicate())
            nodes = IntArray(names.size) { found.indexOf(names[it]) }
        }
        check(nodes.none { it < 0 }) { "missing parts" }
        if (!camera) lookAtRoom(model.room)
        Log.i(TAG, "loaded ${nodes.size}")
    }

    private fun lookAtRoom(room: JSONObject) {
        val target = room.getJSONArray("target")
        renderer.setClearColor(WALL)
        renderer.setCameraOptions(
            ThreeLiveCameraOptions(
                cameraOrbit = "0deg ${room.getInt("tilt")}deg ${room.getDouble("distance")}m",
                cameraTarget = (0 until 3).joinToString(" ") { "${target.getDouble(it)}m" },
                fieldOfView = "${room.getInt("fov")}deg",
                maxFieldOfView = "${room.getInt("fov")}deg",
                cameraControls = false,
            )
        )
    }

    /** @return カメラの部品を入れてもらっている間は `false`。画面に戻った時に、もう一度呼ぶ */
    fun place(): Boolean {
        if (ar == null) ar = ThreeLiveArSession.start(activity, renderer, this, fixedScale = true)
        return ar != null
    }
    override fun onStatus(status: ThreeLiveAr.Status) {
        if (status != ThreeLiveAr.Status.PLACED) return
        placed = true
        model.ready()
    }
    override fun onError(message: String) {
        Log.w(TAG, "camera: $message")
        ar = null
        onLost()
    }

    fun pause() {
        ar?.pause()
    }
    fun resume() {
        ar?.resume()
    }
    private fun stop() {
        ar?.stop()
        ar = null
        placed = false
    }
    fun close() {
        stop()
        renderer.dispose()
    }

    fun move(poses: JSONArray) {
        for ((i, node) in nodes.withIndex()) {
            val p = FloatArray(6) { poses.getDouble(i * 6 + it).toFloat() }
            renderer.setNodeTransform(
                node,
                floatArrayOf(p[0], p[1], p[2]),
                floatArrayOf(0f, sin(p[3] / 2), 0f, cos(p[3] / 2)),
                floatArrayOf(p[4], p[5], p[4]),
            )
        }
    }

    /** 置いた場所から見た、カメラの位置。まだ分からない時は `null` */
    fun eye(): FloatArray? {
        if (!renderer.cameraMatrices(world, projection) || !renderer.sceneRootMatrix(root)) return null
        if (!Matrix.invertM(toRoot, 0, root, 0)) return null
        return turn(toRoot, world[12], world[13], world[14], 1f)
    }

    override fun onInterceptTouchEvent(event: MotionEvent) = true

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        // 置くまでは、three-liveが指を受け取る。置いた後に渡すと、指を滑らせた時に全体が動いてしまう
        if (camera && !placed) picture.dispatchTouchEvent(event)
        // 触れた瞬間に取る。離すまで待つと、近づいてくる物を叩くには遅い
        else if (event.actionMasked == MotionEvent.ACTION_DOWN) tap(event.x, event.y)
        return true
    }

    private fun tap(x: Float, y: Float) {
        val from = eye() ?: return
        val right = (x / width * 2 - 1 + projection[8]) / projection[0]
        val up = (1 - y / height * 2 + projection[9]) / projection[5]
        val out = turn(world, right, up, -1f, 0f)
        val d = turn(toRoot, out[0], out[1], out[2], 0f)
        val length = hypot(hypot(d[0], d[1]), d[2])
        model.shoot(from, FloatArray(3) { d[it] / length })
    }

    /** 試験用。手前（zがfromより大きい所）まで来たほこりのうち、一番手前の番号 */
    fun nearest(poses: JSONArray, from: Float): Int? {
        fun at(i: Int, k: Int) = poses.getDouble(i * 6 + k).toFloat()
        return names.indices
            .filter { !names[it].startsWith("fluff") && at(it, 5) > 0.08f && at(it, 2) > from }
            .maxByOrNull { at(it, 2) }
    }

    /** 試験用。手前まで来たほこりだけを押す。いつ画面を撮っても、ほこりが映っている */
    fun tapNearest(poses: JSONArray) {
        fun at(i: Int, k: Int) = poses.getDouble(i * 6 + k).toFloat()
        val near = nearest(poses, 0.35f) ?: return
        eye() ?: return
        val p = turn(root, at(near, 0), at(near, 1) + at(near, 5), at(near, 2), 1f)
        val view = FloatArray(16).also { Matrix.invertM(it, 0, world, 0) }
        val seen = turn(projection, turn(view, p[0], p[1], p[2], 1f))
        tap((seen[0] / seen[3] + 1) / 2 * width, (1 - seen[1] / seen[3]) / 2 * height)
    }

    private fun turn(matrix: FloatArray, x: Float, y: Float, z: Float, w: Float) =
        turn(matrix, floatArrayOf(x, y, z, w)).copyOf(3)
    private fun turn(matrix: FloatArray, v: FloatArray): FloatArray {
        val all = if (v.size == 4) v else v + 1f
        return FloatArray(4).also { Matrix.multiplyMV(it, 0, matrix, 0, all, 0) }
    }

    private companion object {
        val WALL = floatArrayOf(0.91f, 0.89f, 0.92f, 1f)
    }
}
