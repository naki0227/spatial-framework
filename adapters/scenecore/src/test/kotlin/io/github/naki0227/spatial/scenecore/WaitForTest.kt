package io.github.naki0227.spatial.scenecore

import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class WaitForTest {
    @Test
    fun `通知より先に時間が切れても、条件を満たしていれば成功にする`() = runBlocking {
        assertEquals(true, waitFor(10, { true }) { awaitCancellation() })
    }

    @Test
    fun `条件を満たさないまま時間が切れたら失敗にする`() = runBlocking {
        assertEquals(false, waitFor(10, { false }) { awaitCancellation() })
    }
}
