package compare.room

import android.os.Looper
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.MovableComponent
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

/** SceneCoreの公式フェイクで確かめる。実機の入力・表示・操作感は確かめられない。 */
@RunWith(RobolectricTestRunner::class)
class RoomActivityTest {
    @get:Rule val rule = SceneCoreTestRule()

    private val controller = Robolectric.buildActivity(RoomActivity::class.java)
    private val activity
        get() = controller.get()

    private val ray = Ray(Vector3.Zero, Vector3.Forward)

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    @Before
    fun open() {
        controller.setup()
        idle()
        assertEquals(4, activity.furniture.size)
    }

    private fun grab(id: Int): MovableComponentTester {
        val model = activity.furniture.getValue(id).model
        val hand: MovableComponentTester =
            rule.createTester(model.getComponentsOfType(MovableComponent::class.java).single())
        hand.triggerOnMoveStart(ray, model.getPose(), Vector3.One, model.parent!!)
        idle()
        return hand
    }

    private fun drag(id: Int, x: Float, z: Float) {
        val hand = grab(id)
        hand.triggerOnMoveUpdate(ray, Pose(Vector3(x, 1.2f, z)), Vector3.One)
        idle()
        assertEquals(0.9f, activity.furniture.getValue(id).position.y, 1e-5f)
        hand.triggerOnMoveEnd(ray, Pose(Vector3(x, 1.2f, z)), Vector3.One)
        idle()
    }

    private fun cell(id: Int) = activity.items.first { it.id == id }.let { it.col to it.row }

    @Test
    fun `マスに揃い、重なる所には置けない`() {
        drag(3, 0.012f, -0.34f)
        assertEquals(9 to 10, cell(3))
        drag(3, 0.05f, -0.6f)
        assertEquals(9 to 10, cell(3))
        assertEquals("そこには置けません", activity.message.text.toString())
    }

    @Test
    fun `元に戻し、やり直す`() {
        drag(3, 0.012f, -0.34f)
        activity.undo.performClick()
        assertEquals(17 to 0, cell(3))
        assertEquals(0.4f, activity.furniture.getValue(3).position.x, 1e-5f)
        activity.redo.performClick()
        assertEquals(9 to 10, cell(3))
        assertEquals(false, activity.redo.isEnabled)
    }

    @Test
    fun `足して回して片づけ、すべて元に戻せる`() {
        activity.catalog.getChildAt(3).performClick()
        idle()
        assertEquals(6 to 0, cell(4))
        assertEquals(5, activity.furniture.size)
        activity.turn.performClick()
        assertEquals(true, activity.items.last().turned)
        activity.remove.performClick()
        assertEquals(4, activity.furniture.size)
        repeat(3) { activity.undo.performClick() }
        idle()
        assertEquals(INITIAL, activity.items)
        assertEquals(4, activity.furniture.size)
    }

    @Test
    fun `足した直後に取り消しても、物が残らない`() {
        activity.catalog.getChildAt(0).performClick()
        activity.undo.performClick()
        activity.redo.performClick()
        idle()
        assertEquals(5, activity.furniture.size)
        val root = activity.furniture.getValue(0).model.parent!!
        assertEquals(6, root.children.size)
    }

    @Test
    fun `画面が作り直されても、配置が残る`() {
        drag(3, 0.012f, -0.34f)
        controller.recreate()
        idle()
        assertEquals(9 to 10, cell(3))
        assertEquals(4, activity.furniture.size)
    }

    @Test
    fun `壊れた保存内容は使わない`() {
        val lamp = Item(0, Kind.LAMP, 0, 0)
        assertEquals(INITIAL, restore(INITIAL.save()))
        assertEquals(emptyList<Item>(), restore(emptyList<Item>().save()))
        val broken =
            listOf(listOf(lamp.copy(col = 19)), listOf(lamp, lamp.copy(id = 1, col = 1)), listOf(lamp, lamp))
        for (items in broken) assertEquals(null, restore(items.save()))
        for (text in listOf("{", "{}", null)) assertEquals(null, restore(text))
    }

    @Test
    fun `pauseすると元へ戻る`() {
        grab(3).triggerOnMoveUpdate(ray, Pose(Vector3(0f, 1f, -0.34f)), Vector3.One)
        idle()
        controller.pause()
        idle()
        assertEquals(0.4f, activity.furniture.getValue(3).position.x, 1e-5f)
        assertEquals(17 to 0, cell(3))
    }
}
