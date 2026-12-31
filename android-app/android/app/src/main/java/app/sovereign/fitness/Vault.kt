package app.sovereign.fitness

import java.io.ByteArrayOutputStream
import java.security.GeneralSecurityException
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Locks and unlocks small keys. On a phone this is Android Keystore, whose own key can never be read out. */
interface KeyGuard {
    fun wrap(key: ByteArray): ByteArray
    /** @throws Unreadable when the guard's key is gone. Any other failure may pass, so it can be tried again. */
    fun unwrap(wrapped: ByteArray): ByteArray
    /** Throws away the guard's key and makes a new one. Everything locked with the old one is lost. */
    fun renew()
}

/** The data can never be opened: its key is gone, or it was changed or damaged. */
class Unreadable(message: String, cause: Throwable? = null) : Exception(message, cause)

/**
 * Encrypts one kind of record with AES-256-GCM.
 *
 * Each record carries its own data key, locked by the Keystore. The Keystore is slow on some phones, so it is
 * used once and the data key then stays in memory. Plain Kotlin with no Android code, so it can be tested directly.
 *
 * Layout: "SOV1", wrapped key length, wrapped key, 12-byte nonce, encrypted text with its 16-byte check.
 */
class Vault(private val name: String, private val guard: KeyGuard) {
    private class DataKey(val key: SecretKeySpec, val wrapped: ByteArray)
    private var current: DataKey? = null

    @Synchronized fun seal(text: String): ByteArray {
        val k = current ?: newKey().also { current = it }
        val nonce = ByteArray(NONCE).also(random::nextBytes)
        val body = cipher(Cipher.ENCRYPT_MODE, k.key, nonce).doFinal(text.toByteArray(Charsets.UTF_8))
        return ByteArrayOutputStream().apply { write(MAGIC); write(k.wrapped.size); write(k.wrapped); write(nonce); write(body) }.toByteArray()
    }

    @Synchronized fun open(record: ByteArray): String {
        val at = MAGIC.size + 1
        if (record.size < at || !record.copyOf(MAGIC.size).contentEquals(MAGIC)) throw Unreadable("Not an encrypted record")
        val keyEnd = at + (record[MAGIC.size].toInt() and 0xff)
        if (record.size < keyEnd + NONCE + 16) throw Unreadable("The record is cut short")
        val wrapped = record.copyOfRange(at, keyEnd)
        val k = current?.takeIf { it.wrapped.contentEquals(wrapped) } ?: unlock(wrapped)
        val text = try {
            cipher(Cipher.DECRYPT_MODE, k.key, record.copyOfRange(keyEnd, keyEnd + NONCE)).doFinal(record, keyEnd + NONCE, record.size - keyEnd - NONCE)
        } catch (e: AEADBadTagException) { throw Unreadable("The record was changed or damaged", e) }
        current = k
        return String(text, Charsets.UTF_8)
    }

    /** Starts again with new keys, for when the old ones are lost and the person chose to erase or restore. */
    @Synchronized fun renew() { guard.renew(); current = null }
    /** Makes the next record use a new data key. */
    @Synchronized fun forget() { current = null }

    private fun unlock(wrapped: ByteArray): DataKey {
        val raw = guard.unwrap(wrapped)
        if (raw.size != 32) throw Unreadable("The key was changed or damaged")
        return DataKey(SecretKeySpec(raw, "AES"), wrapped)
    }
    private fun newKey(): DataKey { val raw = ByteArray(32).also(random::nextBytes); return DataKey(SecretKeySpec(raw, "AES"), guard.wrap(raw)) }
    // The name is part of the check, so one record cannot be passed off as another.
    private fun cipher(mode: Int, key: SecretKeySpec, nonce: ByteArray) =
        Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, key, GCMParameterSpec(128, nonce)); updateAAD(name.toByteArray(Charsets.UTF_8)) }

    companion object {
        private val MAGIC = "SOV1".toByteArray(Charsets.US_ASCII)
        private const val NONCE = 12
        private val random = SecureRandom()
        /** Tries again a few times, because Android's Keystore can fail for a moment. */
        fun <T> patiently(times: Int = 3, waitMs: Long = 120, job: () -> T): T {
            for (i in 1 until times) try { return job() } catch (e: GeneralSecurityException) { Thread.sleep(waitMs * i) } catch (e: RuntimeException) { Thread.sleep(waitMs * i) }
            return job()
        }
    }
}
