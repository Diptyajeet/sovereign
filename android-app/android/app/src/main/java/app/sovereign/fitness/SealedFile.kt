package app.sovereign.fitness

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption

/** The unencrypted file that version 1.0.0 kept. */
interface PlainFile {
    /** Null when there is none. */
    fun read(): String?
    fun delete()
}

/**
 * One encrypted file, and the one-time move from the plain file before it.
 *
 * The plain file goes only after the encrypted copy has been read back from storage and matches. If the phone
 * stops at any point, at least one complete copy is left and the next start carries on.
 */
class SealedFile(private val file: File, private val plain: PlainFile, private val newVault: () -> Vault) {
    private val vault = newVault()
    private val part = File(file.path + ".part")

    /** Null on first use. Throws [Unreadable] when nothing can be opened, or another error worth trying again. */
    @Synchronized fun load(): String? {
        val sealed = try { if (file.exists()) vault.open(file.readBytes()) else null } catch (e: Unreadable) {
            // Only an unfinished move leaves both files, and then the plain one is complete.
            plain.read() ?: throw e
            vault.forget(); null
        }
        if (sealed != null) { plain.delete(); return sealed }
        val old = plain.read() ?: return null
        // A full phone or a Keystore problem must not stop the app. The plain file stays and the next save tries again.
        try { move(old) } catch (e: Exception) { }
        return old
    }

    @Synchronized fun save(text: String) = move(text)

    /** For erasing or restoring after the old data could not be opened. */
    @Synchronized fun replace(text: String) {
        try { save(text) } catch (e: IOException) { throw e } catch (e: Exception) { vault.renew(); save(text) }
    }

    private fun move(text: String) {
        val had = plain.read()
        write(vault.seal(text))
        if (had == null) return
        // A new vault has nothing in memory, so this proves the phone can open the file after a restart.
        if (newVault().open(file.readBytes()) != text) throw IOException("The encrypted copy does not match")
        plain.delete()
    }

    /** The new file is complete on storage before it takes the old one's name. */
    private fun write(bytes: ByteArray) {
        FileOutputStream(part).use { it.write(bytes); it.fd.sync() }
        Files.move(part.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        try { FileChannel.open(file.parentFile!!.toPath(), StandardOpenOption.READ).use { it.force(true) } } catch (e: IOException) { /* Not every system can do this. */ }
    }
}
