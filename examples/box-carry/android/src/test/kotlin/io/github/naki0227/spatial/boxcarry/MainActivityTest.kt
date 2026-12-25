package io.github.naki0227.spatial.boxcarry

import android.os.Looper
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.testing.MovableComponentTester
import androidx.xr.scenecore.testing.SceneCoreTestRule
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** 掴みの細かい契約はアダプターのテストで見る。ここではアプリの配線だけを見る。 */
@RunWith(RobolectricTestRunner::class)
class MainActivityTest {
    @get:Rule val rule = SceneCoreTestRule()

    private val controller = Robolectric.buildActivity(MainActivity::class.java)
    private val activity
        get() = controller.get()

    /** JSの一部はmain threadの外で進むので、表示が変わるまで待つ。 */
    private fun expectStatus(text: String) {
        val deadline = System.nanoTime() + 10_000_000_000
        while (activity.status.text.toString() != text && System.nanoTime() < deadline) {
            shadowOf(Looper.getMainLooper()).idleFor(20, TimeUnit.MILLISECONDS)
            Thread.sleep(10)
        }
        assertEquals(text, activity.status.text.toString())
    }

    @Test
    fun `起動すると箱が置かれ、目標まで運べる`() {
        controller.setup()
        expectStatus("idle")
        val box = checkNotNull(activity.adapter.entity("e3"))
        val hand: MovableComponentTester =
            rule.createTester(box.getComponentsOfType(MovableComponent::class.java).single())
        val ray = Ray(Vector3.Zero, Vector3.Forward)
        hand.triggerOnMoveStart(ray, box.getPose(), Vector3.One, checkNotNull(box.parent))
        expectStatus("held")
        hand.triggerOnMoveEnd(ray, Pose(Vector3(0.25f, 0.9f, -0.6f), Quaternion.Identity), Vector3.One)
        expectStatus("placed")
        controller.pause().stop().destroy()
        shadowOf(Looper.getMainLooper()).idle()
    }
}
