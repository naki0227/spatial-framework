package io.github.naki0227.spatial.dust

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import org.json.JSONArray

/** 共通のコードが作った音の波を鳴らす。 */
internal class Speaker {
    private val tracks = HashMap<String, AudioTrack>()

    suspend fun load(wave: suspend (name: String, combo: Int) -> JSONArray) {
        val all = listOf("hit", "miss", "arrive", "end").map { it to 0 } + (1..HIGHEST).map { "take" to it }
        for ((name, combo) in all) {
            val numbers = wave(name, combo)
            val samples = ShortArray(numbers.length()) { numbers.getInt(it).toShort() }
            val track =
                AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(RATE)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build()
                    )
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(samples.size * Short.SIZE_BYTES)
                    .build()
            track.write(samples, 0, samples.size)
            tracks["$name$combo"] = track
        }
    }

    fun play(name: String, combo: Int) {
        val track = tracks["$name${combo.coerceAtMost(HIGHEST)}"] ?: return
        if (track.playState == AudioTrack.PLAYSTATE_PLAYING) track.stop()
        // 鳴り終わった波を、頭へ戻す
        track.reloadStaticData()
        track.play()
    }

    fun close() = tracks.values.forEach(AudioTrack::release)

    private companion object {
        const val RATE = 44100
        /** これより先は、同じ高さの音 */
        const val HIGHEST = 6
    }
}
