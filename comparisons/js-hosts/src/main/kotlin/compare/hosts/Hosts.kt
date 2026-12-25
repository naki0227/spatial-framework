package compare.hosts

import android.annotation.SuppressLint
import android.content.Context
import androidx.concurrent.futures.await
import androidx.core.content.ContextCompat
import androidx.javascriptengine.JavaScriptIsolate
import androidx.javascriptengine.JavaScriptSandbox
import androidx.javascriptengine.Message
import androidx.javascriptengine.MessagePort
import com.dokar.quickjs.QuickJs
import com.dokar.quickjs.binding.function
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject

/** JSへ文字列を送り、JSからの文字列を受け取る。アプリとアダプターの間と同じ形。 */
interface Host {
    fun send(text: String)

    fun close()
}

/** 受け取った文字列を、そのまま返す */
private const val ECHO = "globalThis.hostReceive = (text) => hostPost(text);"

/** 今のアプリと同じく、main threadで動かす。 */
suspend fun quickJs(scope: CoroutineScope, script: String, onPost: (String) -> Unit): Host {
    val js = QuickJs.create(Dispatchers.Main)
    js.function("hostPost") { args ->
        scope.launch { onPost(args[0] as String) }
        Unit
    }
    js.function("hostReport") { _ -> Unit }
    js.evaluate<Any?>("$script;$ECHO;0")
    return object : Host {
        override fun send(text: String) {
            scope.launch { js.evaluate<Any?>("hostReceive(${JSONObject.quote(text)});0") }
        }

        override fun close() = js.close()
    }
}

/** 端末のWebViewに入っているV8を、別プロセスで動かす。 */
@SuppressLint("RequiresFeature") // 使う前に呼び出し側で確かめている
suspend fun webViewV8(
    context: Context,
    sandbox: JavaScriptSandbox,
    script: String,
    onPost: (String) -> Unit,
): Host {
    val isolate: JavaScriptIsolate = sandbox.createIsolate()
    val port: MessagePort =
        isolate.createMessageChannel("host", ContextCompat.getMainExecutor(context)) {
            onPost(it.string)
        }
    isolate
        .evaluateJavaScriptAsync(
            """(async () => {
              const port = await android.getNamedPort("host");
              globalThis.hostPost = (text) => port.postMessage(text);
              globalThis.hostReport = () => {};
              port.onmessage = (event) => hostReceive(event.data);
              $script;
              $ECHO
              return "ready";
            })()"""
        )
        .await()
    return object : Host {
        override fun send(text: String) = port.postMessage(Message.createStringMessage(text))

        override fun close() = isolate.close()
    }
}
