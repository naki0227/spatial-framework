package compare.boxcarry

import android.os.Looper
import androidx.xr.runtime.math.Matrix4
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.InputEvent
import androidx.xr.scenecore.InputEvent.Action
import androidx.xr.scenecore.InputEvent.Pointer
import androidx.xr.scenecore.InteractableComponent
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.testing.InteractableComponentTester
import androidx.xr.scenecore.testing.SceneCoreTestRule
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** 手の光線の始点を動かして注入する。視線とピンチのような、始点が重なる入力の実際の値は分からない。 */
@RunWith(RobolectricTestRunner::class)
class C3Test {
    @get:Rule val rule = SceneCoreTestRule()

    private val activity = Robolectric.buildActivity(BoxCarryActivity::class.java)
    private val box
        get() = activity.get().box

    private lateinit var input: InteractableComponentTester

    @Before
    fun open() {
        activity.setup()
        shadowOf(Looper.getMainLooper()).idle()
        input = rule.createTester(box.getComponentsOfType(InteractableComponent::class.java).single())
    }

    private fun send(pointer: Pointer, action: Action, x: Float) {
        val hit = InputEvent.HitInfo(box, Vector3(x, 0f, -1f), Matrix4.Identity)
        input.triggerOnInputEvent(
            InputEvent(
                InputEvent.Source.HANDS,
                pointer,
                0L,
                Vector3(x, 0f, 0f),
                Vector3.Forward,
                action,
                listOf(hit),
            )
        )
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun movables() = box.getComponentsOfType(MovableComponent::class.java).size

    private fun stretch() {
        send(Pointer.LEFT, Action.DOWN, -0.05f)
        send(Pointer.RIGHT, Action.DOWN, 0.05f)
        assertEquals(CarryState.HELD, activity.get().state)
        assertEquals(0, movables())
        send(Pointer.RIGHT, Action.MOVE, 0.15f)
        assertEquals(2f, box.getScale(), 1e-3f)
    }

    @Test
    fun `両手の距離で大きさが変わり、片手を離すと終わる`() {
        stretch()
        send(Pointer.RIGHT, Action.UP, 0.15f)
        assertEquals(CarryState.DROPPED, activity.get().state)
        assertEquals(1, movables())
        send(Pointer.LEFT, Action.MOVE, 0.5f)
        send(Pointer.LEFT, Action.UP, 0.5f)
        assertEquals(2f, box.getScale(), 1e-3f)
        stretchAgain()
    }

    private fun stretchAgain() {
        send(Pointer.LEFT, Action.DOWN, -0.05f)
        send(Pointer.RIGHT, Action.DOWN, 0.05f)
        send(Pointer.LEFT, Action.MOVE, 0f)
        assertEquals(1f, box.getScale(), 1e-3f)
    }

    @Test
    fun `拡縮の途中で取り消されると、大きさも元へ戻る`() {
        stretch()
        send(Pointer.LEFT, Action.CANCEL, -0.05f)
        assertEquals(CarryState.IDLE, activity.get().state)
        assertEquals(1f, box.getScale(), 1e-3f)
        assertEquals(1, movables())
    }
}
