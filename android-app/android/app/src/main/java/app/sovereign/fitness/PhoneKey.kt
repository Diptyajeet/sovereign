package app.sovereign.fitness

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The app's key in Android Keystore. It cannot be copied out of the phone, not even to a new phone.
 * It does not ask for a fingerprint, because steps are saved while the phone is locked in a pocket.
 */
object PhoneKey : KeyGuard {
    private const val ALIAS = "sovereign"
    private const val NONCE = 12
    private fun store() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private fun find() = store().getKey(ALIAS, null) as SecretKey?

    @Synchronized private fun findOrMake(): SecretKey = find() ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
        init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        generateKey()
    }

    override fun wrap(key: ByteArray): ByteArray = Vault.patiently {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, findOrMake())
        c.iv + c.doFinal(key)
    }
    override fun unwrap(wrapped: ByteArray): ByteArray = Vault.patiently {
        if (wrapped.size <= NONCE) throw Unreadable("The key is cut short")
        val key = find() ?: throw Unreadable("The phone no longer has the key")
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, wrapped, 0, NONCE))
        try { c.doFinal(wrapped, NONCE, wrapped.size - NONCE) } catch (e: AEADBadTagException) { throw Unreadable("The phone's key does not fit", e) }
    }
    @Synchronized override fun renew() { store().deleteEntry(ALIAS); findOrMake() }
}
