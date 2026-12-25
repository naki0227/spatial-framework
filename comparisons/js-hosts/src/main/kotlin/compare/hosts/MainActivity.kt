package compare.hosts

import android.os.Bundle
import android.util.Log
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.concurrent.futures.await
import androidx.javascriptengine.JavaScriptSandbox
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 同じJSを2つのエンジンで動かし、起動と往復の時間をログに出す。 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycleScope.launch {
            delay(3_000) // 画面の準備と重ならないようにする
            try {
                measure()
            } catch (error: Exception) {
                log("失敗: $error")
            }
            log("終わり")
        }
    }

    private suspend fun measure() {
        val script = assets.open("app.js").bufferedReader().use { it.readText() }
        log("script ${script.length} 文字、WebView ${WebView.getCurrentWebViewPackage()?.versionName}")
        trial("quickjs", script) { onPost -> quickJs(lifecycleScope, script, onPost) }

        val supported = JavaScriptSandbox.isSupported()
        log("webview-v8 使えるか: $supported")
        if (!supported) return
        val before = System.nanoTime()
        val sandbox = JavaScriptSandbox.createConnectedInstanceAsync(this).await()
        log("webview-v8 別プロセスの起動 ${since(before)} ms")
        val ports = sandbox.isFeatureSupported(JavaScriptSandbox.JS_FEATURE_MESSAGE_PORTS)
        log("webview-v8 文字列の往復の口: $ports")
        if (ports) trial("webview-v8", script) { onPost -> webViewV8(this, sandbox, script, onPost) }
        sandbox.close()
    }

    private suspend fun trial(name: String, script: String, open: suspend ((String) -> Unit) -> Host) {
        check(script.isNotEmpty())
        val starts = mutableListOf<Double>()
        val trips = mutableListOf<Double>()
        repeat(STARTS) {
            var answer = CompletableDeferred<String>()
            val began = System.nanoTime()
            val host = open { answer.complete(it) }
            starts += since(began)
            repeat(TRIPS) {
                answer = CompletableDeferred()
                val sent = System.nanoTime()
                host.send(MESSAGE)
                check(answer.await() == MESSAGE)
                trips += since(sent)
            }
            host.close()
        }
        log("$name 起動 ${summary(starts)}")
        log("$name 往復 ${summary(trips)}")
    }

    private fun since(began: Long) = (System.nanoTime() - began) / 1e6

    private fun summary(values: List<Double>): String {
        val sorted = values.sorted()
        fun at(rate: Double) = "%.2f".format(sorted[((sorted.size - 1) * rate).toInt()])
        return "中央 ${at(0.5)} ms、95% ${at(0.95)} ms、最大 ${at(1.0)} ms（${sorted.size}回）"
    }

    private fun log(text: String) = Log.i("JsHosts", text)

    private companion object {
        const val STARTS = 10
        const val TRIPS = 100

        /** 掴んで動かした時に届くものと同じ形 */
        const val MESSAGE =
            """{"type":"events","events":[{"type":"grab.updated","id":"e3","pose":{"p":[0.1,0.9,-0.6],"q":[0,0,0,1]},"scale":1}]}"""
    }
}
