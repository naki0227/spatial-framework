package compare.room

import androidx.xr.runtime.Session
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.Entity
import androidx.xr.scenecore.EntityMoveListener
import androidx.xr.scenecore.GltfModel
import androidx.xr.scenecore.GltfModelEntity
import androidx.xr.scenecore.InputEvent
import androidx.xr.scenecore.InteractableComponent
import androidx.xr.scenecore.MovableComponent
import java.nio.file.Paths

suspend fun loadModel(session: Session, file: String, position: Vector3, root: Entity) =
    GltfModelEntity.create(session, GltfModel.create(session, Paths.get(file)), Pose(position), root)

/** 床の上だけを動く家具。離したか中断したかを[onEnd]へ1回だけ伝える。 */
class Furniture(
    private val session: Session,
    internal val model: GltfModelEntity,
    private val onStart: () -> Unit,
    private val onEnd: (completed: Boolean) -> Unit,
) {
    var held = false
        private set

    private var movable: MovableComponent? = null

    val position
        get() = model.getPose().translation

    fun place(item: Item) = model.setPose(item.pose)

    init {
        attachMovable()
        // MovableComponentは入力の取消を知らせないので、生の入力から受け取る
        model.addComponent(
            InteractableComponent.create(session) {
                if (it.action == InputEvent.Action.CANCEL) cancel()
            }
        )
    }

    /** 動かすのは自前で、掴みの表示と入力はOS標準のものを使う。付け直すと、SceneCoreに残った「移動中」の状態も消える。 */
    private fun attachMovable() {
        movable?.let(model::removeComponent)
        val next = MovableComponent.createCustomMovable(session, scaleInZ = false, null, moves)
        model.addComponent(next)
        movable = next
    }

    private val moves: EntityMoveListener
        get() =
            object : EntityMoveListener {
                override fun onMoveStart(
                    entity: Entity,
                    initialInputRay: Ray,
                    initialPose: Pose,
                    initialScale: Float,
                    initialParent: Entity,
                ) {
                    held = true
                    onStart()
                }

                override fun onMoveUpdate(
                    entity: Entity,
                    currentInputRay: Ray,
                    currentPose: Pose,
                    currentScale: Float,
                ) {
                    // 取り消した後に、残りの更新が届くことがある
                    if (!held) return
                    val to = currentPose.translation
                    model.setPose(Pose(Vector3(to.x, position.y, to.z), model.getPose().rotation))
                }

                override fun onMoveEnd(
                    entity: Entity,
                    finalInputRay: Ray,
                    finalPose: Pose,
                    finalScale: Float,
                    updatedParent: Entity?,
                ) = finish(true)
            }

    fun cancel() {
        if (!held) return
        attachMovable()
        finish(false)
    }

    private fun finish(completed: Boolean) {
        if (!held) return
        held = false
        onEnd(completed)
    }
}
