package io.github.naki0227.spatial.scenecore

import android.graphics.Color
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.runtime.math.Vector4
import androidx.xr.scenecore.AlphaMode
import androidx.xr.scenecore.Entity
import androidx.xr.scenecore.EntityMoveListener
import androidx.xr.scenecore.GltfModel
import androidx.xr.scenecore.GltfModelEntity
import androidx.xr.scenecore.InputEvent
import androidx.xr.scenecore.InteractableComponent
import androidx.xr.scenecore.KhronosPbrMaterial
import androidx.xr.scenecore.MeshEntity
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.SpatialCapability
import androidx.xr.scenecore.scene
import java.nio.file.Paths
import java.util.function.Consumer
import kotlin.coroutines.resume
import kotlin.math.pow
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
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
 * @param post JSへ送る文字列の受け取り手。その場でJSを実行し、[receive] を呼び返してもよい。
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

    /** Activityの状態から決まる見え方と、最後に知らせた見え方。 */
    private var activity = "interactive"
    private var shown = "interactive"
    private val capabilities = Consumer<Set<SpatialCapability>> { refresh() }

    init {
        owner.lifecycle.addObserver(this)
    }

    /** 固有SDKの実体。動かすとCoreの記録とずれるため、見た目の追加に使う。 */
    fun entity(id: String): Entity? = bodies[id]?.entity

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
                if (message.getString("id") == presentation) close(detach = true)
                reply(message)
            }
            else -> error("unknown message: $type")
        }
    }

    override fun onResume(owner: LifecycleOwner) = activityIs("interactive")

    override fun onPause(owner: LifecycleOwner) = activityIs("visible")

    override fun onStop(owner: LifecycleOwner) = activityIs("hidden")

    // 物体はSessionが破棄するので、触らない
    override fun onDestroy(owner: LifecycleOwner) = close(detach = false)

    private fun activityIs(state: String) {
        activity = state
        refresh()
    }

    /** 見え方が変わったら知らせる。pauseやHome Spaceへの移動では、SceneCoreは掴みの終了を知らせない。 */
    private fun refresh() {
        if (root == null) return
        val now = if (granted()) activity else "hidden"
        if (now == shown) return
        shown = now
        if (now != "interactive") bodies.values.toList().forEach(Body::interrupt)
        presentation(now)
    }

    private fun granted() = SpatialCapability.SPATIAL_3D_CONTENT in session.scene.spatialCapabilities

    private fun capability(key: String) = if (key == "bounded") "unsupported" else "available"

    /** 開けなければ理由を返す。 */
    private suspend fun open(id: String, kind: String): String? {
        if (kind != "immersive") return "$kind is not supported"
        if (presentation != null) return "close the current presentation first"
        presentation = id
        if (!reachFullSpace()) {
            presentation = null
            return "Full Space was not granted. The activity needs focus."
        }
        root = Entity.create(session, id, origin, session.scene.activitySpace)
        shown = "interactive"
        session.scene.addSpatialCapabilitiesChangedListener(capabilities)
        refresh()
        return null
    }

    /** 前面にいない間の要求は黙って無視されるので、前面にいる間だけ求めて、時間を数える。 */
    private suspend fun reachFullSpace(): Boolean {
        while (true) {
            owner.lifecycle.currentStateFlow.first { it == Lifecycle.State.RESUMED }
            if (waitFor(FULL_SPACE_TIMEOUT_MS, ::granted) { enterFullSpace() }) return true
            if (owner.lifecycle.currentState == Lifecycle.State.RESUMED) return false
        }
    }

    private suspend fun enterFullSpace() = suspendCancellableCoroutine { waiting ->
        val scene = session.scene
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

    private fun close(detach: Boolean) {
        val id = presentation ?: return
        val leaving = bodies.values.toList()
        bodies.clear()
        presentation = null
        if (detach) {
            session.scene.removeSpatialCapabilitiesChangedListener(capabilities)
            root?.parent = null
        }
        root = null
        leaving.forEach { it.destroy(detach) }
        presentation("closed", id)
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
            "destroy" -> bodies.remove(id)?.destroy(detach = true)
        }
    }

    /** 1つの物体。見た目の読み込みは非同期なので、望む状態を先に持ち、読み込めた時に反映する。 */
    private inner class Body(private val id: String, command: JSONObject) {
        var entity: Entity? = null
            private set

        private var pose = command.getJSONObject("pose").toPose()
        private var scale = command.getDouble("scale").toFloat()
        private var color = command.getJSONObject("visual").optString("color")
        private var mode: String? = null
        private var spec = GrabSpec(keepRotation = false, constraint = null)
        private var movable: MovableComponent? = null
        private var touch: InteractableComponent? = null
        private var material: KhronosPbrMaterial? = null
        private var start: Pose? = null
        private var hands: HandGrab? = null
        private val reach = mutableMapOf<InputEvent.Pointer, Float>()
        private var handover: Job? = null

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
            val loaded =
                if (visual.getString("kind") == "box") {
                    val paint = KhronosPbrMaterial.create(session, AlphaMode.OPAQUE)
                    material = paint
                    // 既定は金属。周囲の映り込みでなく、指定した色が見えるようにする
                    paint.setMetallicFactor(0f)
                    paint.setRoughnessFactor(1f)
                    paint(color)
                    val mesh = boxMesh(session, visual.getJSONArray("size").toVector3())
                    MeshEntity.create(session, mesh, listOf(paint), pose = pose, parent = root)
                } else {
                    val model = GltfModel.create(session, Paths.get(visual.getString("uri")))
                    GltfModelEntity.create(session, model, pose, root)
                }
            loaded.setScale(scale)
            entity = loaded
            attach()
        }

        fun place(command: JSONObject) {
            // JSが離したと思って動かしても、その間に再び掴まれていることがある
            if (start != null) return report("PLACE_WHILE_HELD", "Grabbed again before place arrived.")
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
            if (start != null) return report("GRABBABLE_WHILE_HELD", "Grabbed again before the change.")
            mode = if (command.isNull("use")) null else command.getString("use")
            spec = command.getJSONObject("spec").toGrabSpec()
            attach()
        }

        /** 掴みを付け直す。SceneCore側に残った「移動中」の状態も捨てられる。 */
        private fun attach() {
            val target = entity ?: return
            touch?.let(target::removeComponent)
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
                }
            // 移動イベントは入力の取消を捨てるため、入力も直接見る。当たり判定を消し合わないよう後に付ける
            touch = mode?.let { InteractableComponent.create(session, ::onInput) }
            for (component in listOfNotNull(movable, touch)) {
                check(target.addComponent(component)) { "could not attach $component" }
            }
        }

        private fun onInput(event: InputEvent) {
            if (mode == "app-computed") onHand(event)
            else if (event.action == InputEvent.Action.CANCEL) interrupt()
        }

        private fun onHand(event: InputEvent) {
            val hand = event.pointerType
            when (event.action) {
                InputEvent.Action.DOWN -> {
                    val hit = event.hitInfoList.firstOrNull()?.hitPosition
                    val aim = hit ?: origin.transformPoint(pose.translation)
                    reach[hand] = Vector3.distance(event.origin, aim)
                    handover?.cancel()
                    val held = hands ?: HandGrab(spec, pose, scale).also { hands = it }
                    held.down(hand, event.point())
                    if (start == null) {
                        start = pose
                        emit("grab.began")
                    }
                }
                InputEvent.Action.MOVE -> {
                    val held = hands?.takeIf { hand in it } ?: return
                    held.move(hand, event.point())
                    pose = held.pose
                    scale = held.scale
                    entity?.setPose(pose)
                    entity?.setScale(scale)
                    emit("grab.updated") { withPlace() }
                }
                InputEvent.Action.UP -> letGo(hand) { finish("released") }
                InputEvent.Action.CANCEL ->
                    letGo(hand) {
                        // 視線とピンチでは、片手と両手が切り替わる時にも取消が届き、別の入力が続く
                        if (event.source == InputEvent.Source.GAZE_AND_GESTURE) {
                            handover = scope.launch {
                                delay(HANDOVER_MS)
                                finish("cancelled")
                            }
                        } else {
                            finish("cancelled")
                        }
                    }
            }
        }

        private fun letGo(hand: InputEvent.Pointer, whenLast: () -> Unit) {
            val held = hands?.takeIf { hand in it } ?: return
            held.up(hand)
            if (held.isEmpty) whenLast()
        }

        /** 光線の上の、掴んだ時と同じ距離にある点。親の座標で返す。 */
        private fun InputEvent.point(): Vector3 {
            val far = reach.getValue(pointerType)
            return this@SceneCoreAdapter.origin.inverse.transformPoint(this.origin + direction.toNormalized() * far)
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
                    // 2つ目の手が触れても始まりが届く。同じ掴みの続きとし、最初に離れた時に終える
                    if (start != null) return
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
            hands = null
            handover?.cancel()
            emit("grab.finished") { withPlace().put("reason", reason) }
        }

        fun destroy(detach: Boolean) {
            loading.cancel()
            finish("cancelled")
            if (detach) entity?.parent = null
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

    private fun presentation(state: String, id: String? = presentation) {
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
        private const val FULL_SPACE_TIMEOUT_MS = 10_000L

        /** 視線とピンチの片手と両手が切り替わるのを待つ時間。実機では未確認。 */
        private const val HANDOVER_MS = 200L

        /**
         * JSの `BridgeAdapter` に渡す情報。
         * 箱とglTFの標準移動は回転を変えない（1.0.1の実装の読解。実機では未確認）。
         */
        const val INFO =
            """{"name":"scenecore","strategies":{"bounded":[],"immersive":[
            {"id":"os-managed","rotate":"locked","scale":"locked","constrain":[],"native":["affordance"]},
            {"id":"os-proposed","rotate":"locked","scale":"locked","constrain":["plane","axis"],"native":["affordance"]},
            {"id":"app-computed","rotate":"locked","scale":"selectable","constrain":["plane","axis"],"native":[]}
            ]}}"""
    }
}

private fun JSONArray.objects() = (0 until length()).map(::getJSONObject)

/** #rrggbb（sRGB）を、材質が使うリニアの値へ直す。 */
private fun linear(hex: String): Vector4 {
    val color = Color.parseColor(hex)
    fun channel(value: Int): Float {
        val c = value / 255f
        return if (c <= 0.04045f) c / 12.92f else ((c + 0.055f) / 1.055f).pow(2.4f)
    }
    return Vector4(channel(Color.red(color)), channel(Color.green(color)), channel(Color.blue(color)), 1f)
}

/**
 * 通知を待ち、時間が切れたら今の状態で決める。
 * main threadが混んでいると、変化の通知より先に時間切れが処理されることがある。
 */
internal suspend fun waitFor(
    timeoutMs: Long,
    ready: () -> Boolean,
    notified: suspend () -> Unit,
): Boolean = withTimeoutOrNull(timeoutMs) { notified() } != null || ready()
