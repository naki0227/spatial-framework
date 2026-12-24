package compare.boxcarry

import android.os.Looper
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.InputEvent
import androidx.xr.scenecore.InteractableComponent
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.testing.InteractableComponentTester
import androidx.xr.scenecore.testing.MovableComponentTester
import androidx.xr.scenecore.testing.SceneCoreTestRule
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** SceneCoreの公式フェイクで状態遷移を確かめる。実機の入力・表示・操作感は確かめられない。 */
@RunWith(RobolectricTestRunner::class)
class BoxCarryActivityTest {
    @get:Rule val rule = SceneCoreTestRule()

    private val controller = Robolectric.buildActivity(BoxCarryActivity::class.java)
    private val activity
        get() = controller.get()

    private val ray = Ray(Vector3.Zero, Vector3.Forward)

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    @Before
    fun open() {
        controller.setup()
        idle()
        assertEquals(CarryState.IDLE, activity.state)
    }

    private fun mover(): MovableComponentTester =
        rule.createTester(activity.box.getComponentsOfType(MovableComponent::class.java).single())

    private fun input(): InteractableComponentTester =
        rule.createTester(activity.box.getComponentsOfType(InteractableComponent::class.java).single())

    private fun MovableComponentTester.start() {
        triggerOnMoveStart(ray, activity.box.getPose(), Vector3.One, activity.box.parent!!)
        idle()
        assertEquals(CarryState.HELD, activity.state)
    }

    private fun MovableComponentTester.moveTo(x: Float, y: Float) {
        triggerOnMoveUpdate(ray, Pose(Vector3(x, y, -0.6f)), Vector3.One)
        idle()
    }

    private fun MovableComponentTester.end(x: Float, y: Float) {
        triggerOnMoveEnd(ray, Pose(Vector3(x, y, -0.6f)), Vector3.One)
        idle()
    }

    private fun assertHome() {
        assertEquals(CarryState.IDLE, activity.state)
        assertEquals(-0.25f, activity.box.getPose().translation.x, 1e-5f)
        assertEquals(0.9f, activity.box.getPose().translation.y, 1e-5f)
    }

    @Test
    fun `運んで目標で離すとplaced、外ならdropped`() {
        val hand = mover()
        hand.start()
        hand.moveTo(0.25f, 0.9f)
        hand.end(0.25f, 0.9f)
        assertEquals(CarryState.PLACED, activity.state)
        hand.start()
        hand.moveTo(0.6f, 0.9f)
        hand.end(0.6f, 0.9f)
        assertEquals(CarryState.DROPPED, activity.state)
    }

    @Test
    fun `pauseすると元へ戻り、もう一度掴める`() {
        val hand = mover()
        hand.start()
        hand.moveTo(0.1f, 0.9f)
        controller.pause()
        idle()
        assertHome()
        controller.resume()
        val again = mover()
        again.start()
        again.moveTo(0.25f, 0.9f)
        again.end(0.25f, 0.9f)
        assertEquals(CarryState.PLACED, activity.state)
    }

    @Test
    fun `入力が取り消されると元へ戻る`() {
        val hand = mover()
        hand.start()
        hand.moveTo(0.1f, 0.9f)
        input().triggerOnInputEvent(
            InputEvent(
                InputEvent.Source.HANDS,
                InputEvent.Pointer.RIGHT,
                0L,
                Vector3.Zero,
                Vector3.Forward,
                InputEvent.Action.CANCEL,
            )
        )
        idle()
        assertHome()
    }

    @Test
    fun `掴んだまま画面が破棄されても落ちない`() {
        mover().start()
        controller.pause().stop().destroy()
        idle()
        assertEquals(CarryState.IDLE, activity.state)
    }
}
