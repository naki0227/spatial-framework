package io.github.naki0227.spatial.boxcarry

import com.dokar.quickjs.QuickJs
import com.dokar.quickjs.binding.function
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * アプリのJSをmain threadで動かし、文字列だけをやり取りする。
 *
 * 渡されたものは順に1つずつ実行する。JSの実行中に届いたイベントで、JSへ再び入らないため。
 */
class ScriptHost(
    private val scope: CoroutineScope,
    onPost: (String) -> Unit,
    onReport: (kind: String, text: String) -> Unit,
) {
    private val queue = Channel<String>(Channel.UNLIMITED)

    init {
        scope.launch {
            val js = QuickJs.create(Dispatchers.Main)
            try {
                js.function("hostPost") { args ->
                    // JSの実行が終わってから、アダプターへ渡す
                    scope.launch { onPost(args[0] as String) }
                    // 戻り値はJSへ渡るので、Jobを返さない
                    Unit
                }
                js.function("hostReport") { args -> onReport(args[0] as String, args[1] as String) }
                for (code in queue) js.evaluate<Any?>("$code;0")
            } finally {
                js.close()
            }
        }
    }

    fun run(code: String) {
        queue.trySend(code)
    }

    /** アダプターからの文字列をJSへ渡す。 */
    fun receive(json: String) = run("hostReceive(${JSONObject.quote(json)})")
}
