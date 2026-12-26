package io.github.naki0227.spatial.scenecore

import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import androidx.xr.runtime.math.FloatSize3d
import androidx.xr.runtime.math.Matrix4
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Quaternion
import androidx.xr.runtime.math.Ray
import androidx.xr.runtime.math.Vector3
import androidx.xr.scenecore.Entity
import androidx.xr.scenecore.InputEvent
import androidx.xr.scenecore.InteractableComponent
import androidx.xr.scenecore.MovableComponent
import androidx.xr.scenecore.scene
import androidx.xr.scenecore.testing.InteractableComponentTester
import androidx.xr.scenecore.testing.MovableComponentTester
import androidx.xr.scenecore.testing.SceneCoreTestRule
import com.dokar.quickjs.QuickJs
import com.dokar.quickjs.binding.function
import java.io.File
import java.time.Duration
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/**
 * Webと同じ `box-carry.ts` を、JSエンジンからSceneCoreの公式フェイクへつないで動かす。
 * 公開APIの使い方と契約の検査であり、実機の入力・表示・操作感の証明ではない。
 */
@RunWith(RobolectricTestRunner::class)
class BoxCarryTest {
    @get:Rule val rule = SceneCoreTestRule()

    private val controller = Robolectric.buildActivity(ComponentActivity::class.java)
    private val js = QuickJs.create(Dispatchers.Unconfined)
    private val toNative = ArrayDeque<String>()
    private val toScript = ArrayDeque<String>()
    private val states = mutableListOf<String>()
    private val diagnostics = mutableListOf<String>()
    private lateinit var adapter: SceneCoreAdapter
    private lateinit var session: Session
    private var post: (String) -> Unit = toScript::addLast

    @Before
    fun setUp() {
        controller.setup()
        val activity = controller.get()
        val created = runBlocking { Session.create(activity, lifecycleOwner = activity) }
        val origin = Pose(Vector3(0f, -1.2f, 1.5f), Quaternion.Identity)
        session = (created as SessionCreateSuccess).session
        adapter = SceneCoreAdapter(session, activity, origin) { post(it) }
    }

    @After fun tearDown() = js.close()

    private fun start(rule: String) {
        js.function("hostPost") { toNative.addLast(it[0] as String) }
        js.function("hostReport") {
            (if (it[0] == "state") states else diagnostics).add(it[1] as String)
        }
        run(File(System.getProperty("spatial.script")!!).readText())
        run("start(${SceneCoreAdapter.INFO}, '$rule')")
        settle()
    }

    private fun run(code: String) = runBlocking { js.evaluate<Any?>("$code;0") }

    /** 両側の文字列とmain looperの仕事がなくなるまで進める。 */
    private fun settle() {
        do {
            shadowOf(Looper.getMainLooper()).idle()
            while (toNative.isNotEmpty()) adapter.receive(toNative.removeFirst())
            while (toScript.isNotEmpty()) run("hostReceive(${JSONObject.quote(toScript.removeFirst())})")
            shadowOf(Looper.getMainLooper()).idle()
        } while (toNative.isNotEmpty() || toScript.isNotEmpty())
    }

    // 台・目標・箱の順に作られる
    private val box: Entity
        get() = checkNotNull(adapter.entity("e3"))

    private fun hand(): MovableComponentTester =
        rule.createTester(box.getComponentsOfType(MovableComponent::class.java).single())

    private val ray = Ray(Vector3.Zero, Vector3.Forward)

    private fun at(x: Float, y: Float) = Pose(Vector3(x, y, -0.6f), Quaternion.Identity)

    private fun MovableComponentTester.grab() {
        triggerOnMoveStart(ray, box.getPose(), Vector3.One, checkNotNull(box.parent))
        settle()
    }

    private fun MovableComponentTester.release(pose: Pose) {
        triggerOnMoveUpdate(ray, pose, Vector3.One)
        triggerOnMoveEnd(ray, pose, Vector3.One)
        settle()
    }

    @Test
    fun `標準の移動で運び、目標で離すとplaced、外ならdropped`() {
        start("free")
        hand().run {
            assertTrue(isSystemMovable)
            assertEquals(false, isScaleInZ)
            grab()
            release(at(0.25f, 0.9f))
            grab()
            release(at(0.6f, 0.9f))
        }
        assertEquals(listOf("idle", "held", "placed", "held", "dropped"), states)
        assertEquals(emptyList<String>(), diagnostics)
    }

    @Test
    fun `机の面だけの規則では、OSの提案を面へ直して書き戻す`() {
        start("table")
        hand().run {
            assertEquals(false, isSystemMovable)
            grab()
            release(at(0.25f, 1.6f))
        }
        assertEquals(0.9f, box.getPose().translation.y, 1e-5f)
        assertEquals("placed", states.last())
    }

    /** 手の光線を、箱のある奥行きの面に向けて注入する。xは箱の座標、奥行きは変えない。 */
    private fun point(pointer: InputEvent.Pointer, action: InputEvent.Action, x: Float, gaze: Boolean = false) {
        val touch = box.getComponentsOfType(InteractableComponent::class.java).single()
        val eye = Vector3(x, 0f, 2f)
        rule.createTester<InteractableComponentTester>(touch)
            .triggerOnInputEvent(
                InputEvent(
                    if (gaze) InputEvent.Source.GAZE_AND_GESTURE else InputEvent.Source.HANDS,
                    pointer,
                    0L,
                    eye,
                    Vector3.Forward,
                    action,
                    listOf(InputEvent.HitInfo(box, eye + Vector3.Forward, Matrix4.Identity)),
                )
            )
        settle()
    }

    private val left = InputEvent.Pointer.LEFT
    private val right = InputEvent.Pointer.RIGHT
    private val down = InputEvent.Action.DOWN
    private val move = InputEvent.Action.MOVE
    private val up = InputEvent.Action.UP

    @Test
    fun `両手で広げながら運べて、片手が残る間は続く`() {
        start("resize")
        assertEquals(listOf("GRAB_NATIVE_LOST"), diagnostics.map { it.substringBefore(":") })
        assertEquals(0, box.getComponentsOfType(MovableComponent::class.java).size)
        point(left, down, -0.30f)
        point(right, down, -0.20f)
        point(right, move, -0.10f)
        assertEquals(2f, box.getScale(), 1e-3f)
        assertEquals(-0.25f, box.getPose().translation.x, 1e-3f)
        point(left, up, -0.30f)
        assertEquals(listOf("idle", "held"), states)
        point(right, move, 0.40f)
        assertEquals(2f, box.getScale(), 1e-3f)
        assertEquals(0.25f, box.getPose().translation.x, 1e-3f)
        point(right, up, 0.40f)
        assertEquals("placed", states.last())
    }

    @Test
    fun `拡縮の途中で取り消されると、大きさも元へ戻る`() {
        start("resize")
        point(left, down, -0.30f)
        point(right, down, -0.20f)
        point(right, move, -0.10f)
        point(left, InputEvent.Action.CANCEL, -0.30f)
        assertEquals("held", states.last())
        point(right, InputEvent.Action.CANCEL, -0.10f)
        assertEquals("idle", states.last())
        assertEquals(1f, box.getScale(), 1e-3f)
    }

    @Test
    fun `視線とピンチが片手から両手へ切り替わっても、掴みは途切れない`() {
        start("resize")
        val cancel = InputEvent.Action.CANCEL
        point(InputEvent.Pointer.DEFAULT, down, -0.25f, gaze = true)
        point(InputEvent.Pointer.DEFAULT, cancel, -0.25f, gaze = true)
        point(left, down, -0.25f, gaze = true)
        point(right, down, -0.25f, gaze = true)
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1))
        settle()
        assertEquals(listOf("idle", "held"), states)
        point(left, cancel, -0.25f, gaze = true)
        point(right, cancel, -0.25f, gaze = true)
        assertEquals("held", states.last())
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1))
        settle()
        assertEquals("idle", states.last())
    }

    @Test
    fun `運んでいる途中でpauseすると中断になり、元の場所へ戻って再び掴める`() {
        start("free")
        hand().run {
            grab()
            triggerOnMoveUpdate(ray, at(0.1f, 1f), Vector3.One)
        }
        controller.pause()
        settle()
        assertEquals(listOf("idle", "held", "idle"), states)
        assertEquals(-0.25f, box.getPose().translation.x, 1e-5f)
        controller.resume()
        hand().run {
            grab()
            release(at(0.25f, 0.9f))
        }
        assertEquals("placed", states.last())
    }

    @Test
    fun `入力が取り消されたら中断になり、再び掴める`() {
        start("free")
        hand().grab()
        val touch = box.getComponentsOfType(InteractableComponent::class.java).single()
        rule.createTester<InteractableComponentTester>(touch).triggerOnInputEvent(cancel())
        settle()
        assertEquals(listOf("idle", "held", "idle"), states)
        hand().run {
            grab()
            release(at(0.25f, 0.9f))
        }
        assertEquals("placed", states.last())
    }

    private fun cancel() =
        InputEvent(
            source = InputEvent.Source.CONTROLLER,
            pointerType = InputEvent.Pointer.RIGHT,
            timestamp = 0,
            origin = Vector3.Zero,
            direction = Vector3.Forward,
            action = InputEvent.Action.CANCEL,
        )

    @Test
    fun `Home Spaceへ移ると、中断と非表示を伝える`() {
        start("free")
        hand().grab()
        post = { json ->
            sent += json
            toScript.addLast(json)
        }
        session.scene.requestHomeSpace()
        settle()
        assertEquals(listOf("idle", "held", "idle"), states)
        session.scene.requestFullSpace()
        settle()
        val seen = sent.map { JSONObject(it).getJSONArray("events").getJSONObject(0).optString("state") }
        assertEquals(listOf("", "hidden", "interactive"), seen)
    }

    private val sent = mutableListOf<String>()

    @Test
    fun `イベントを受けた側がその場で物体を消しても、落ちない`() {
        start("free")
        hand().grab()
        post = { json ->
            if ("grab.finished" in json) {
                adapter.receive("""{"type":"apply","commands":[{"op":"destroy","id":"e3"}]}""")
            }
        }
        controller.pause()
        assertEquals(null, adapter.entity("e3"))
    }

    @Test
    fun `掴み直しと入れ違いに届いた移動は適用せず、知らせる`() {
        start("free")
        hand().grab()
        val pose = """{"p":[9,9,9],"q":[0,0,0,1]}"""
        adapter.receive("""{"type":"apply","commands":[{"op":"place","id":"e3","pose":$pose,"scale":1}]}""")
        settle()
        assertEquals(-0.25f, box.getPose().translation.x, 1e-5f)
        assertEquals(1, diagnostics.count { it.startsWith("PLACE_WHILE_HELD") })
    }

    @Test
    fun `運んでいる途中でdestroyしても、終了を伝えて落ちない`() {
        start("free")
        hand().grab()
        controller.pause().stop().destroy()
        settle()
        assertEquals(listOf("idle", "held", "idle", "closed"), states)
        assertEquals(emptyList<String>(), diagnostics)
    }

    @Test
    fun `裏に回っている間は開かずに待ち、前へ戻ると開く`() {
        controller.pause()
        start("free")
        assertEquals(emptyList<String>(), states)
        controller.resume()
        shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS)
        settle()
        assertEquals(listOf("idle"), states)
        assertEquals(emptyList<String>(), diagnostics)
    }

    /** 起動直後のOSは、前面に出してから焦点を渡すまで、何十秒もかかることがある。 */
    @Test
    fun `前面にいても焦点がない間は開かずに待ち、焦点が来ると開く`() {
        session.scene.requestHomeSpace()
        controller.windowFocusChanged(false)
        start("free")
        shadowOf(Looper.getMainLooper()).idleFor(30, TimeUnit.SECONDS)
        assertEquals(emptyList<String>(), states)
        assertEquals(emptyList<String>(), diagnostics)
        controller.windowFocusChanged(true)
        shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS)
        settle()
        assertEquals(listOf("idle"), states)
    }

    /** OSの起動直後は、3Dを出せると言いながら小さい枠に閉じ込めたままで、何も映らないことがある（実験09）。 */
    @Test
    fun `3Dを出せると言われても、広い空間に入るまでは開かない`() {
        controller.windowFocusChanged(false)
        rule.activitySpaceTester.triggerOnBoundsChanged(FloatSize3d(0.889f, 0.556f, 0.12f))
        start("free")
        shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS)
        settle()
        assertEquals(emptyList<String>(), states)
        controller.windowFocusChanged(true)
        shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS)
        settle()
        assertEquals(listOf("idle"), states)
    }

    @Test
    fun `開けないときは、待たせたままにせず理由を返す`() {
        start("free")
        adapter.receive("""{"type":"open","call":99,"id":"p9","kind":"immersive"}""")
        shadowOf(Looper.getMainLooper()).idle()
        val answer = JSONObject(toScript.removeLast())
        assertEquals("failed", answer.getString("type"))
        assertEquals("close the current presentation first", answer.getString("reason"))
    }
}
