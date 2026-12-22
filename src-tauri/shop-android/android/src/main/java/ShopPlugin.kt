package app.printstudio.shop

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import dev.oliphaunt.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

@InvokeArg
class Statement {
    lateinit var sql: String
    var value: String? = null
}

@TauriPlugin
class ShopPlugin(private val activity: Activity) : Plugin(activity) {
    private val work = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    companion object {
        // PostgreSQL stays with the process, which can outlive this screen.
        @Volatile private var db: OliphauntDatabase? = null
    }

    private fun answer(invoke: Invoke, action: suspend (Statement) -> String?) {
        work.launch {
            try {
                val result = action(invoke.parseArgs(Statement::class.java))
                invoke.resolve(JSObject().apply { put("answer", result) })
            } catch (error: PostgresException) {
                invoke.reject(error.postgresError.message, error.postgresError.sqlstate ?: "")
            } catch (error: Exception) {
                invoke.reject(error.message ?: error.toString(), "")
            }
        }
    }

    private fun opened() = db ?: throw IllegalStateException("The database is not open")

    @Command
    fun open(invoke: Invoke) = answer(invoke) { s ->
        if (db == null) {
            val folder = activity.applicationContext.filesDir.resolve(s.sql)
            db = Oliphaunt.open(activity.applicationContext, OliphauntConfig(storage = DatabaseStorage.Directory(folder)))
        }
        null
    }

    @Command
    fun run(invoke: Invoke) = answer(invoke) { s ->
        opened().exec(s.sql)
        null
    }

    @Command
    fun ask(invoke: Invoke) = answer(invoke) { s ->
        opened().query(s.sql, parameters = listOf(QueryParam.text(s.value ?: ""))).rows[0].text("answer")
    }

    @Command
    fun close(invoke: Invoke) = answer(invoke) {
        db?.close()
        db = null
        null
    }
}
