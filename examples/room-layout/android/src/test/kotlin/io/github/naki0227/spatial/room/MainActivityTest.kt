package io.github.naki0227.spatial.room

import android.content.pm.PackageManager
import android.os.Looper
import android.widget.Button
import android.widget.TextView
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.testing.MovableComponentTester
import androidx.xr.scenecore.testing.SceneCoreTestRule
import io.github.naki0227.spatial.scenecore.FLOOR_PERMISSION
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** 並べ方の規則はTypeScriptのテストで見る。ここではアプリの配線だけを見る。 */
@RunWith(RobolectricTestRunner::class)
class MainActivityTest {
    @get:Rule val rule = SceneCoreTestRule()

    private val controller = Robolectric.buildActivity(MainActivity::class.java)
    private val activity
        get() = controller.get()

    private fun button(id: String) = activity.panel.findViewWithTag<Button>(id)

    private fun message() = activity.panel.getChildAt(1) as TextView

    private fun items(): List<JSONObject> =
        activity.state.optJSONArray("items")?.let { all -> List(all.length(), all::getJSONObject) }
            ?: emptyList()

    /** JSの一部はmain threadの外で進むので、条件を満たすまで待つ。 */
    private fun await(what: String, condition: () -> Boolean) {
        val deadline = System.nanoTime() + 10_000_000_000
        while (!condition() && System.nanoTime() < deadline) {
            shadowOf(Looper.getMainLooper()).idleFor(20, TimeUnit.MILLISECONDS)
            Thread.sleep(10)
        }
        assertTrue("$what: ${activity.state}", condition())
    }

    /** 床を探す許可を断る。断られても、アプリは開く。 */
    @Suppress("DEPRECATION") // Robolectricでは、答えをこの口から渡すしかない
    private fun answerFloor() {
        await("許可を求める") { shadowOf(activity).lastRequestedPermission != null }
        val asked = shadowOf(activity).lastRequestedPermission
        assertEquals(listOf(FLOOR_PERMISSION), asked.requestedPermissions.toList())
        activity.onRequestPermissionsResult(
            asked.requestCode,
            asked.requestedPermissions,
            intArrayOf(PackageManager.PERMISSION_DENIED),
        )
    }

    private fun drag(entity: String, x: Float, z: Float) {
        val body = checkNotNull(activity.adapter.entity(entity))
        val hand: MovableComponentTester =
            rule.createTester(body.getComponentsOfType(MovableComponent::class.java).single())
        val ray = Ray(Vector3.Zero, Vector3.Forward)
        hand.triggerOnMoveStart(ray, body.getPose(), Vector3.One, checkNotNull(body.parent))
        hand.triggerOnMoveUpdate(ray, Pose(Vector3(x, 1.2f, z)), Vector3.One)
        hand.triggerOnMoveEnd(ray, Pose(Vector3(x, 1.2f, z)), Vector3.One)
    }

    @Test
    fun `家具を動かすとマスに揃い、重なる所には置けない`() {
        controller.setup()
        answerFloor()
        await("開く") { items().size == 4 }
        drag("e5", 0.012f, -0.34f)
        await("揃う") { items()[3].getInt("col") == 9 && items()[3].getInt("row") == 10 }
        val lamp = checkNotNull(activity.adapter.entity("e5"))
        await("位置が戻る") { lamp.getPose().translation.x in -0.001f..0.001f }
        assertEquals(0.9f, lamp.getPose().translation.y, 1e-4f)
        drag("e5", 0.05f, -0.6f)
        await("断る") { message().text == "そこには置けません" }
        assertEquals(9, items()[3].getInt("col"))
        button("undo").performClick()
        await("元に戻す") { items()[3].getInt("col") == 17 && button("redo").isEnabled }
        button("lamp").performClick()
        await("足す") { items().size == 5 && activity.adapter.entity("e6") != null }
        button("turn").performClick()
        await("回す") { items()[4].getBoolean("turned") }
        button("remove").performClick()
        await("片づける") { items().size == 4 && activity.adapter.entity("e6") == null }
        controller.pause().stop().destroy()
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun `画面が作り直されても、配置が残る`() {
        controller.setup()
        answerFloor()
        await("開く") { items().size == 4 }
        drag("e5", 0.012f, -0.34f)
        await("揃う") { items()[3].getInt("col") == 9 }
        val before = activity
        controller.recreate()
        answerFloor()
        await("戻る") { activity !== before && items().size == 4 }
        assertEquals(9, items()[3].getInt("col"))
        controller.pause().stop().destroy()
        shadowOf(Looper.getMainLooper()).idle()
    }
}
