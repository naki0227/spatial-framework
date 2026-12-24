package compare.boxcarry

import android.os.Bundle
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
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
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.scene
import java.nio.file.Paths
import kotlin.math.abs
import kotlinx.coroutines.launch

// ActivitySpaceの原点は床ではなくOSが決める。床の上・利用者の位置と見なす点を仮に置く
private val ORIGIN = Pose(Vector3(0f, -1.2f, 1.5f))
private val HOME = Vector3(-0.25f, 0.9f, -0.6f)
private val GOAL = Vector3(0.25f, 0.803f, -0.6f)
private val TABLE = Vector3(0f, 0.78f, -0.6f)

/** 色はリニアで渡す。 */
enum class CarryState(val color: Vector4) {
    IDLE(Vector4(0.745f, 0.254f, 0.045f, 1f)), // #e08a3c
    HELD(Vector4(0.888f, 0.533f, 0.076f, 1f)), // #f2c14e
    PLACED(Vector4(0.050f, 0.381f, 0.147f, 1f)), // #3fa66b
    DROPPED(Vector4(0.745f, 0.254f, 0.045f, 1f)), // #e08a3c
}

class BoxCarryActivity : ComponentActivity() {
    internal lateinit var box: GltfModelEntity
        private set

    internal var state = CarryState.IDLE
        private set

    private lateinit var session: Session
    private lateinit var status: TextView
    private lateinit var material: KhronosPbrMaterial
    private var movable: MovableComponent? = null
    private var startPose = Pose(HOME)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        status = TextView(this)
        setContentView(status)
        lifecycleScope.launch {
            val result = Session.create(this@BoxCarryActivity, lifecycleOwner = this@BoxCarryActivity)
            if (result is SessionCreateSuccess) {
                session = result.session
                buildScene()
            } else {
                status.text = "この端末では開けません: ${result::class.simpleName}"
            }
        }
    }

    // pauseになっても、SceneCoreは掴みの終了を知らせない
    override fun onPause() {
        super.onPause()
        cancel()
    }

    private suspend fun buildScene() {
        val root = Entity.create(session, "box-carry", ORIGIN, session.scene.activitySpace)
        addModel("table.glb", TABLE, root)
        addModel("goal.glb", GOAL, root)
        box = addModel("box.glb", HOME, root)
        material = KhronosPbrMaterial.create(session, AlphaMode.OPAQUE)
        // 既定は1で、金属になる
        material.setMetallicFactor(0f)
        box.nodes.forEach { it.setMaterialOverride(material) }
        attachMovable()
        // MovableComponentは入力の取消を知らせないので、生の入力から受け取る
        box.addComponent(
            InteractableComponent.create(session) {
                if (it.action == InputEvent.Action.CANCEL) cancel()
            }
        )
        become(CarryState.IDLE)
    }

    private suspend fun addModel(file: String, position: Vector3, root: Entity) =
        GltfModelEntity.create(session, GltfModel.create(session, Paths.get(file)), Pose(position), root)

    /** OS標準の移動を付ける。付け直すと、SceneCoreに残った「移動中」の状態も消える。 */
    private fun attachMovable() {
        movable?.let(box::removeComponent)
        // 奥行きで大きさが変わる既定を止める
        val next = MovableComponent.createSystemMovable(session, scaleInZ = false)
        next.addMoveListener(moves)
        box.addComponent(next)
        movable = next
    }

    private val moves =
        object : EntityMoveListener {
            override fun onMoveStart(
                entity: Entity,
                initialInputRay: Ray,
                initialPose: Pose,
                initialScale: Float,
                initialParent: Entity,
            ) = grab()

            override fun onMoveEnd(
                entity: Entity,
                finalInputRay: Ray,
                finalPose: Pose,
                finalScale: Float,
                updatedParent: Entity?,
            ) = release()
        }

    private fun grab() {
        // 2つ目の手で掴んでも、もう一度届く
        if (state == CarryState.HELD) return
        startPose = box.getPose()
        become(CarryState.HELD)
    }

    private fun release() {
        if (state != CarryState.HELD) return
        val p = box.getPose().translation
        val onGoal = abs(p.x - GOAL.x) < 0.1f && abs(p.z - GOAL.z) < 0.1f && abs(p.y - HOME.y) < 0.1f
        become(if (onGoal) CarryState.PLACED else CarryState.DROPPED)
    }

    private fun cancel() {
        if (state != CarryState.HELD) return
        attachMovable()
        box.setPose(startPose)
        become(CarryState.IDLE)
    }

    private fun become(next: CarryState) {
        state = next
        material.setBaseColorFactor(next.color)
        status.text = next.name.lowercase()
    }
}
