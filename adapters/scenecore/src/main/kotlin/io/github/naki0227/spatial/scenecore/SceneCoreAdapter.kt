package io.github.naki0227.spatial.scenecore

import android.graphics.Color
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector4
import androidx.xr.scenecore.AlphaMode
import androidx.xr.scenecore.Entity
import androidx.xr.scenecore.EntityMoveListener
import androidx.xr.scenecore.GltfModel
import androidx.xr.scenecore.GltfModelEntity
import androidx.xr.scenecore.KhronosPbrMaterial
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.SpatialCapability
import androidx.xr.scenecore.scene
import java.nio.file.Paths
import java.util.function.Consumer
import kotlin.coroutines.resume
import kotlin.math.pow
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject

/**
 * CoreのコマンドをSceneCoreの操作へ、SceneCoreのイベントをCoreのイベントへ変換する。
 * すべてmain threadで使う。
 *
 * SceneCoreは掴みの終了を必ずしも知らせない（component除去・pause・dispose・入力の取消）。
 * そのため、終わりをこのクラスが補い、`began` に対して必ず1つの `finished` を返す。
 *
 * @param origin Presentationの原点（床の上・利用者の位置）を、ActivitySpaceで表した姿勢。
 *   ActivitySpaceの原点は床ではなく、OSが決める距離に置かれる。
 * @param post JSへ送る文字列の受け取り手。
 */
class SceneCoreAdapter(
    private val session: Session,
    private val owner: LifecycleOwner,
    private val origin: Pose,
    private val post: (String) -> Unit,
) : DefaultLifecycleObserver {
    private val scope = owner.lifecycleScope
    private val bodies = mutableMapOf<String, Body>()
    private var presentation: String? = null
    private var root: Entity? = null

    init {
        owner.lifecycle.addObserver(this)
    }

    /** 固有SDKの実体。動かすとCoreの記録とずれるため、見た目の追加に使う。 */
    fun entity(id: String): GltfModelEntity? = bodies[id]?.entity

    /** JSから届いた文字列を渡す。 */
    fun receive(json: String) {
        val message = JSONObject(json)
        when (val type = message.getString("type")) {
            "apply" -> message.getJSONArray("commands").objects().forEach(::apply)
            "capability" ->
                reply(message, JSONObject().put("status", capability(message.getString("key"))))
            "open" ->
                scope.launch {
                    val failure = open(message.getString("id"), message.getString("kind"))
                    if (failure == null) reply(message) else fail(message, failure)
                }
            "close" -> {
                if (message.getString("id") == presentation) close()
                reply(message)
            }
            else -> error("unknown message: $type")
        }
    }

    override fun onResume(owner: LifecycleOwner) = presentation("interactive")

    override fun onPause(owner: LifecycleOwner) {
        // pauseしてもSceneCoreは終了を知らせない
        bodies.values.forEach(Body::interrupt)
        presentation("visible")
    }

    override fun onStop(owner: LifecycleOwner) = presentation("hidden")

    override fun onDestroy(owner: LifecycleOwner) = close()

    private fun capability(key: String) = if (key == "bounded") "unsupported" else "available"

    /** 開けなければ理由を返す。 */
    private suspend fun open(id: String, kind: String): String? {
        if (kind != "immersive") return "$kind is not supported"
        if (presentation != null) return "close the current presentation first"
        // フォーカスがないと要求は黙って無視されるので、能力の変化を待って確かめる
        withTimeoutOrNull(FULL_SPACE_TIMEOUT_MS) { enterFullSpace() }
            ?: return "Full Space was not granted. The activity needs focus."
        root = Entity.create(session, id, origin, session.scene.activitySpace)
        presentation = id
        return null
    }

    private suspend fun enterFullSpace() = suspendCancellableCoroutine { waiting ->
        val scene = session.scene
        fun granted() = SpatialCapability.SPATIAL_3D_CONTENT in scene.spatialCapabilities
        val listener =
            object : Consumer<Set<SpatialCapability>> {
                override fun accept(now: Set<SpatialCapability>) {
                    if (!granted() || !waiting.isActive) return
                    scene.removeSpatialCapabilitiesChangedListener(this)
                    waiting.resume(Unit)
                }
            }
        scene.addSpatialCapabilitiesChangedListener(listener)
        waiting.invokeOnCancellation { scene.removeSpatialCapabilitiesChangedListener(listener) }
        scene.requestFullSpace()
        listener.accept(emptySet())
    }

    private fun close() {
        if (presentation == null) return
        bodies.values.forEach(Body::destroy)
        bodies.clear()
        presentation("closed")
        presentation = null
        root?.detach()
        root = null
    }

    private fun apply(command: JSONObject) {
        val id = command.getString("id")
        if (command.getString("op") == "create") {
            bodies[id] = Body(id, command)
            return
        }
        val body = bodies[id] ?: return
        when (command.getString("op")) {
            "place" -> body.place(command)
            "color" -> body.paint(command.getString("color"))
            "grab" -> body.grab(command)
            "destroy" -> bodies.remove(id)?.destroy()
        }
    }

    /** 1つの物体。見た目の読み込みは非同期なので、望む状態を先に持ち、読み込めた時に反映する。 */
    private inner class Body(private val id: String, command: JSONObject) {
        var entity: GltfModelEntity? = null
            private set

        private var pose = command.getJSONObject("pose").toPose()
        private var scale = command.getDouble("scale").toFloat()
        private var color: String? = command.getJSONObject("visual").optString("color").ifEmpty { null }
        private var mode: String? = null
        private var spec = GrabSpec(keepRotation = false, constraint = null)
        private var movable: MovableComponent? = null
        private var material: KhronosPbrMaterial? = null
        private var start: Pose? = null

        private val loading = scope.launch {
            try {
                load(command.getJSONObject("visual"))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                report("ASSET_FAILED", error.message ?: error.toString())
            }
        }

        private suspend fun load(visual: JSONObject) {
            val model =
                if (visual.getString("kind") == "box") {
                    val size = visual.getJSONArray("size")
                    GltfModel.create(session, boxGlb(size.toVector3()), "box:$size")
                } else {
                    GltfModel.create(session, Paths.get(visual.getString("uri")))
                }
            if (color != null) material = KhronosPbrMaterial.create(session, AlphaMode.OPAQUE)
            val loaded = GltfModelEntity.create(session, model, pose, root)
            loaded.setScale(scale)
            entity = loaded
            material?.let { material -> loaded.nodes.forEach { it.setMaterialOverride(material) } }
            color?.let(::paint)
            attach()
        }

        fun place(command: JSONObject) {
            pose = command.getJSONObject("pose").toPose()
            scale = command.getDouble("scale").toFloat()
            entity?.setPose(pose)
            entity?.setScale(scale)
        }

        fun paint(value: String) {
            color = value
            material?.setBaseColorFactor(linear(value))
        }

        fun grab(command: JSONObject) {
            interrupt()
            mode = if (command.isNull("use")) null else command.getString("use")
            spec = command.getJSONObject("spec").toGrabSpec()
            attach()
        }

        /** 掴みを付け直す。SceneCore側に残った「移動中」の状態も捨てられる。 */
        private fun attach() {
            val target = entity ?: return
            movable?.let(target::removeComponent)
            movable =
                when (mode) {
                    "os-managed" ->
                        // 奥行きで大きさが変わる既定を止め、実寸を保つ
                        MovableComponent.createSystemMovable(session, scaleInZ = false).also {
                            it.addMoveListener(moves)
                        }
                    "os-proposed" ->
                        MovableComponent.createCustomMovable(session, false, null, moves)
                    else -> null
                }?.also { check(target.addComponent(it)) { "could not attach MovableComponent" } }
        }

        private val moves =
            object : EntityMoveListener {
                override fun onMoveStart(
                    entity: Entity,
                    initialInputRay: Ray,
                    initialPose: Pose,
                    initialScale: Float,
                    initialParent: Entity,
                ) {
                    // 前の終了が届かないまま次が始まった
                    finish("unknown")
                    start = pose
                    emit("grab.began")
                }

                override fun onMoveUpdate(
                    entity: Entity,
                    currentInputRay: Ray,
                    currentPose: Pose,
                    currentScale: Float,
                ) {
                    if (follow(currentPose)) emit("grab.updated") { withPlace() }
                }

                override fun onMoveEnd(
                    entity: Entity,
                    finalInputRay: Ray,
                    finalPose: Pose,
                    finalScale: Float,
                    updatedParent: Entity?,
                ) {
                    // SceneCoreは、離したのか取り消されたのかを区別しない
                    if (follow(finalPose)) finish("unknown")
                }
            }

        private fun follow(proposed: Pose): Boolean {
            val from = start ?: return false
            if (mode == "os-proposed") {
                pose = constrainPose(from, proposed, spec)
                entity?.setPose(pose)
            } else {
                pose = proposed
            }
            return true
        }

        /** 掴みの途中なら中断として終わらせ、OS側の移動も止める。 */
        fun interrupt() {
            if (start == null) return
            finish("cancelled")
            attach()
        }

        private fun finish(reason: String) {
            if (start == null) return
            start = null
            emit("grab.finished") { withPlace().put("reason", reason) }
        }

        fun destroy() {
            loading.cancel()
            finish("cancelled")
            entity?.detach()
            entity = null
            material?.close()
            material = null
        }

        private fun JSONObject.withPlace() = put("pose", pose.toJson()).put("scale", scale.toDouble())

        private fun emit(type: String, fill: JSONObject.() -> JSONObject = { this }) =
            events(JSONObject().put("type", type).put("id", id).fill())

        private fun report(code: String, message: String) =
            events(
                JSONObject()
                    .put("type", "diagnostic")
                    .put(
                        "diagnostic",
                        JSONObject()
                            .put("code", code)
                            .put("severity", "error")
                            .put("message", message)
                            .put("target", id),
                    )
            )
    }

    private fun presentation(state: String) {
        val id = presentation ?: return
        events(JSONObject().put("type", "presentation").put("id", id).put("state", state))
    }

    private fun events(event: JSONObject) =
        send(JSONObject().put("type", "events").put("events", JSONArray().put(event)))

    private fun reply(request: JSONObject, value: JSONObject? = null) =
        send(JSONObject().put("type", "reply").put("call", request.getInt("call")).put("value", value))

    private fun fail(request: JSONObject, reason: String) =
        send(JSONObject().put("type", "failed").put("call", request.getInt("call")).put("reason", reason))

    private fun send(message: JSONObject) = post(message.toString())

    companion object {
        private const val FULL_SPACE_TIMEOUT_MS = 5_000L

        /**
         * JSの `BridgeAdapter` に渡す情報。
         * glTFの標準移動は回転を変えない（1.0.1の実装の読解。実機では未確認）。
         */
        const val INFO =
            """{"name":"scenecore","strategies":{"bounded":[],"immersive":[
            {"id":"os-managed","rotate":"locked","scale":"locked","constrain":[],"native":["affordance"]},
            {"id":"os-proposed","rotate":"locked","scale":"locked","constrain":["plane","axis"],"native":["affordance"]}
            ]}}"""
    }
}

/** 親から外す。以後の回収はSceneCoreに任せる。画面の終了時は、既に破棄されていることがある。 */
private fun Entity.detach() {
    if (!isDisposed) parent = null
}

private fun JSONArray.objects() = (0 until length()).map(::getJSONObject)

/** CSSの16進の色（sRGB）を、材質が使うリニアの値へ直す。 */
private fun linear(css: String): Vector4 {
    val hex = if (css.length == 4) css.drop(1).map { "$it$it" }.joinToString("", "#") else css
    val color = Color.parseColor(hex)
    fun channel(value: Int): Float {
        val c = value / 255f
        return if (c <= 0.04045f) c / 12.92f else ((c + 0.055f) / 1.055f).pow(2.4f)
    }
    return Vector4(channel(Color.red(color)), channel(Color.green(color)), channel(Color.blue(color)), 1f)
}
