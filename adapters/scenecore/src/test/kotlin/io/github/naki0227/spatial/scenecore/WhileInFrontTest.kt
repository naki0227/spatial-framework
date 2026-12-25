package io.github.naki0227.spatial.scenecore

import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WhileInFrontTest {
    @Test
    fun `前面にいる間に時間が切れたら、nullを返す`() = runBlocking {
        assertNull(whileInFront({ true }, 200) { awaitCancellation() })
    }

    @Test
    fun `前面にいない間は、時間切れにならない`() = runBlocking {
        assertEquals("後から来た", whileInFront({ false }, 200) { delay(600).let { "後から来た" } })
    }

    @Test
    fun `終わったら、時間を待たずに返す`() = runBlocking {
        assertEquals(1, withTimeoutOrNull(5_000) { whileInFront({ true }, 60_000) { 1 } })
    }
}
