package app.sovereign.fitness

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.security.GeneralSecurityException
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class SealedFileTest {
    /** Stands in for Android Keystore. */
    private class Guard : KeyGuard {
        var key: Byte? = 7; var busy = false; var uses = 0
        private fun ready(): Int { uses++; if (busy) throw GeneralSecurityException("busy"); return (key ?: throw Unreadable("gone")).toInt() }
        override fun wrap(key: ByteArray): ByteArray { if (this.key == null && !busy) this.key = 7; val k = ready(); return byteArrayOf(k.toByte()) + key.map { (it.toInt() xor k).toByte() } }
        override fun unwrap(wrapped: ByteArray): ByteArray { val k = ready(); if (wrapped[0].toInt() != k) throw Unreadable("other key"); return wrapped.drop(1).map { (it.toInt() xor k).toByte() }.toByteArray() }
        override fun renew() { key = ((key ?: 7) + 1).toByte(); busy = false }
    }
    private class Plain(var text: String?) : PlainFile { override fun read() = text; override fun delete() { text = null } }

    private val guard = Guard()
    private lateinit var file: File
    private val diary = """{"version":1,"profile":{"name":"Asha","note":"नमस্তে"}}"""
    private fun vault() = Vault("diary", guard)
    private fun open(plain: Plain = Plain(null)) = SealedFile(file, plain) { vault() }

    @Before fun place() { file = File(Files.createTempDirectory("sealed").toFile(), "sovereign.sealed") }

    @Test fun `what is saved comes back, and cannot be read in the file`() {
        assertNull(open().load())
        open().save(diary)
        assertEquals(diary, open().load())
        assertFalse(String(file.readBytes(), Charsets.ISO_8859_1).contains("Asha"))
        assertArrayEquals(arrayOf("sovereign.sealed"), file.parentFile!!.list())
    }
    @Test fun `the same text never looks the same twice`() {
        val v = vault(); assertFalse(v.seal("a").contentEquals(v.seal("a")))
    }
    @Test fun `the slow key is used once while the app runs`() {
        val f = open(); repeat(20) { f.save("$diary$it") }
        assertEquals(1, guard.uses)
    }
    @Test fun `the plain file from version 1 is encrypted and then removed`() {
        val plain = Plain(diary)
        assertEquals(diary, open(plain).load())
        assertNull(plain.text)
        assertEquals(diary, open().load())
    }
    @Test fun `a stop at any point of the move loses nothing`() {
        // 1. Before the encrypted copy has its name: a leftover part file is ignored.
        File(file.path + ".part").writeBytes(byteArrayOf(1, 2, 3))
        var plain = Plain(diary); assertEquals(diary, open(plain).load()); assertNull(plain.text)
        // 2. After the copy, before the plain file is removed.
        plain = Plain(diary); assertEquals(diary, open(plain).load()); assertNull(plain.text)
        // 3. The encrypted copy was cut short on storage at every possible length.
        val whole = file.readBytes()
        for (n in whole.indices) {
            file.writeBytes(whole.copyOf(n)); plain = Plain(diary)
            assertEquals(diary, open(plain).load()); assertNull(plain.text); assertEquals(diary, open().load())
        }
    }
    @Test fun `the plain file stays while the phone cannot encrypt, and later saves finish the move`() {
        guard.busy = true
        val plain = Plain(diary); val f = open(plain)
        assertEquals(diary, f.load()); assertEquals(diary, plain.text); assertFalse(file.exists())
        assertThrows(GeneralSecurityException::class.java) { f.save("new") }
        assertEquals(diary, plain.text)
        guard.busy = false; f.save("new")
        assertNull(plain.text); assertEquals("new", open().load())
    }
    @Test fun `a busy key is not mistaken for a lost one`() {
        open().save(diary); guard.busy = true
        assertThrows(GeneralSecurityException::class.java) { open().load() }
        guard.busy = false; assertEquals(diary, open().load())
    }
    @Test fun `a lost key is reported, and erasing or restoring then works`() {
        open().save(diary); guard.renew()
        val f = open(); assertThrows(Unreadable::class.java) { f.load() }
        f.replace("fresh"); assertEquals("fresh", open().load())
        guard.key = null; val g = open(); assertThrows(Unreadable::class.java) { g.load() }
        g.replace("again"); assertEquals("again", open().load())
    }
    @Test fun `a changed byte anywhere is noticed`() {
        open().save(diary); val whole = file.readBytes()
        for (i in whole.indices) {
            file.writeBytes(whole.copyOf().also { it[i] = (it[i].toInt() xor 1).toByte() })
            assertThrows("byte $i", Unreadable::class.java) { open().load() }
        }
    }
    @Test fun `one record cannot stand in for another`() {
        assertThrows(Unreadable::class.java) { vault().open(Vault("steps", guard).seal("{}")) }
    }
    @Test fun `short failures are tried again`() {
        var n = 0
        assertEquals(3, Vault.patiently(waitMs = 1) { if (++n < 3) throw GeneralSecurityException(); n })
        n = 0; assertThrows(Unreadable::class.java) { Vault.patiently(waitMs = 1) { n++; throw Unreadable("gone") } }
        assertEquals(1, n)
    }
    @Test fun `a full phone keeps the last saved copy`() {
        val f = open(); f.save(diary)
        File(file.path + ".part").mkdir() // the new copy cannot be written
        assertThrows(IOException::class.java) { f.save("new") }
        assertEquals(diary, open().load())
    }
}
