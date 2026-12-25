package io.github.naki0227.spatial.scenecore

import android.os.Looper
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class ReachFullSpaceTest {
    private val asked = mutableListOf<String>()
    private var focused = true
    private var entered: () -> Boolean = { false }

    private fun start() =
        CoroutineScope(Dispatchers.Main).launch {
            reachFullSpace({ entered() }, { focused }, { asked += "full" }, { asked += "home" })
        }

    private fun pass(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(ms, TimeUnit.MILLISECONDS)

    @Test
    fun `求め直しても入れない時は、いったんホームへ戻してから入り直す`() {
        entered = { asked.takeLast(2) == listOf("home", "full") }
        val job = start()
        pass(STUCK_MS - 1_000)
        assertEquals(listOf("full"), asked)
        pass(HOME_MS + 2_000)
        assertEquals(listOf("full", "home", "full"), asked)
        assertEquals(true, job.isCompleted)
    }

    @Test
    fun `焦点がない間は何も求めず、待ち時間にも数えない`() {
        focused = false
        val job = start()
        pass(60_000)
        assertEquals(emptyList<String>(), asked)
        focused = true
        pass(1_000)
        assertEquals(listOf("full"), asked)
        job.cancel()
    }

    @Test
    fun `もう入っていれば、何も求めない`() {
        entered = { true }
        start()
        pass(1_000)
        assertEquals(emptyList<String>(), asked)
    }
}
