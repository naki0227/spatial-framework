package compare.boxcarry

import android.os.Looper
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.testing.MovableComponentTester
import androidx.xr.scenecore.testing.SceneCoreTestRule
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class C2Test {
    @get:Rule val rule = SceneCoreTestRule()

    @Test
    fun `持ち上げて傾けても、机の面の上を動く`() {
        val activity = Robolectric.buildActivity(BoxCarryActivity::class.java).setup().get()
        val main = shadowOf(Looper.getMainLooper())
        main.idle()
        val box = activity.box
        val hand: MovableComponentTester =
            rule.createTester(box.getComponentsOfType(MovableComponent::class.java).single())
        val ray = Ray(Vector3.Zero, Vector3.Forward)
        val lifted = Pose(Vector3(0.25f, 1.6f, -0.6f), Quaternion.fromEulerAngles(0f, 0f, 40f))
        hand.triggerOnMoveStart(ray, box.getPose(), Vector3.One, box.parent!!)
        hand.triggerOnMoveUpdate(ray, lifted, Vector3.One)
        hand.triggerOnMoveEnd(ray, lifted, Vector3.One)
        main.idle()
        assertEquals(CarryState.PLACED, activity.state)
        assertEquals(Vector3(0.25f, 0.9f, -0.6f), box.getPose().translation)
        assertEquals(1f, box.getPose().rotation.w, 1e-5f)
    }
}
