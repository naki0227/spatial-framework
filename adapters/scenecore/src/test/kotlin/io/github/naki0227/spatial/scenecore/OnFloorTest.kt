package io.github.naki0227.spatial.scenecore

import android.app.Application
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import androidx.xr.arcore.PlaneLabel
import androidx.xr.arcore.PlaneType
import androidx.xr.arcore.testing.ArCoreTestRule
import androidx.xr.arcore.testing.TestPlane
import androidx.xr.runtime.PlaneTrackingMode
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.FloatSize2d
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.testing.SceneCoreTestRule
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** 面を探す設定の切り替え。画面の一時停止と重なっても、固まらないことを見る。 */
@RunWith(RobolectricTestRunner::class)
class OnFloorTest {
    @get:Rule(order = 0) val perception = ArCoreTestRule()
    @get:Rule(order = 1) val scene = SceneCoreTestRule()

    private val controller = Robolectric.buildActivity(ComponentActivity::class.java).setup().windowFocusChanged(true)
    private val activity = controller.get()
    private lateinit var session: Session
    private val table =
        TestPlane(PlaneType.HORIZONTAL_UPWARD_FACING, PlaneLabel.TABLE).apply {
            extents = FloatSize2d(1f, 1f)
        }

    private fun open() {
        shadowOf(RuntimeEnvironment.getApplication() as Application).grantPermissions(FLOOR_PERMISSION)
        val created = runBlocking { Session.create(activity, lifecycleOwner = activity) }
        session = (created as SessionCreateSuccess).session
    }

    private fun search(): Deferred<Pose?> =
        activity.lifecycleScope.async { onFloor(session, Vector3.Zero, timeoutMs = 2_000) }

    /** 端末の更新は別のスレッドで進み続ける。メインスレッドが15秒戻らなければ、固まったとみなして起こす。 */
    private fun whileUpdating(block: () -> Unit) {
        val main = Thread.currentThread()
        val running = AtomicBoolean(true)
        val updates =
            thread {
                val start = System.nanoTime()
                var x = 0f
                while (running.get()) {
                    x += 0.001f
                    table.centerPose = Pose(Vector3(x, 0.7f, 0f))
                    Thread.sleep(300)
                    if (System.nanoTime() - start > 15_000_000_000) return@thread main.interrupt()
                }
            }
        try {
            block()
        } finally {
            running.set(false)
            updates.join()
        }
    }

    private fun idle(times: Int) =
        repeat(times) {
            shadowOf(Looper.getMainLooper()).idleFor(100, TimeUnit.MILLISECONDS)
            Thread.sleep(10)
        }

    @Test
    fun `見つからなければnullを返し、設定を戻す`() = whileUpdating {
        perception.addTrackables(table)
        open()
        val found = search()
        idle(60)
        assertTrue(found.isCompleted)
        assertEquals(null, runBlocking { found.await() })
        assertEquals(PlaneTrackingMode.DISABLED, session.config.planeTracking)
    }

    @Test
    fun `裏に回っている間は、探す時間に数えない`() = whileUpdating {
        perception.addTrackables(table)
        open()
        val found = search()
        idle(5)
        controller.pause()
        idle(60)
        assertFalse(found.isCompleted)
        controller.resume()
        idle(60)
        assertTrue(found.isCompleted)
    }

    @Test
    fun `前面にいても焦点がない間は、探す時間に数えない`() = whileUpdating {
        perception.addTrackables(table)
        open()
        controller.windowFocusChanged(false)
        val found = search()
        idle(60)
        assertFalse(found.isCompleted)
        controller.windowFocusChanged(true)
        idle(60)
        assertTrue(found.isCompleted)
    }

    /** 端末の更新が止まると、設定の切り替えは終わらない。画面まで止めてはいけない。 */
    @Test
    fun `設定の切り替えが終わらなくても、固まらずにnullを返す`() {
        perception.addTrackables(table)
        open()
        val main = Thread.currentThread()
        val watchdog = thread { runCatching { Thread.sleep(15_000) }.onSuccess { main.interrupt() } }
        val found = search()
        idle(60)
        watchdog.interrupt()
        assertTrue(found.isCompleted)
        assertEquals(null, runBlocking { found.await() })
    }
}
