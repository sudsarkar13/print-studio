package app.printstudio.shop

import android.app.Activity
import android.app.ActivityManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

@InvokeArg
class Package {
    lateinit var file: String
    /** Whether Android may ask the person to confirm. */
    var ask: Boolean = false
}

/** Hands a downloaded version to Android's installer. Without the person's permission it cannot. */
@TauriPlugin
class UpdatePlugin(private val activity: Activity) : Plugin(activity) {
    private val work = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    @Volatile private var leftAt: Long? = null

    /**
     * Whether this phone lets an app update itself without asking each time. Android does from version 12,
     * but Xiaomi's refuses ("Permission denied") unless the person confirmed it on Android's own screen.
     */
    private val quiet = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !Build.MANUFACTURER.equals("Xiaomi", ignoreCase = true)

    @Deprecated("Tauri's newer one needs a library this kit does not use")
    override fun onStop() { leftAt = SystemClock.elapsedRealtime() }
    @Deprecated("Tauri's newer one needs a library this kit does not use")
    override fun onResume() { leftAt = null }

    /** Out of sight for a minute, and not because a photo or file is being chosen on top of it. */
    private fun away(): Boolean {
        val since = leftAt ?: return false
        if (SystemClock.elapsedRealtime() - since < 60_000) return false
        val tasks = activity.getSystemService(ActivityManager::class.java).appTasks
        return tasks.all { it.taskInfo.topActivity?.let { top -> top.className == activity.javaClass.name } ?: true }
    }

    @Command
    fun look(invoke: Invoke) {
        invoke.resolve(JSObject().apply {
            put("allowed", activity.packageManager.canRequestPackageInstalls())
            put("metered", activity.getSystemService(ConnectivityManager::class.java).isActiveNetworkMetered)
            put("away", away())
            put("quiet", quiet)
        })
    }

    /** Opens the phone's own switch for this. Only the person can turn it on. */
    @Command
    fun allow(invoke: Invoke) {
        try {
            activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")))
            invoke.resolve(JSObject())
        } catch (error: Exception) {
            invoke.reject(error.message ?: error.toString())
        }
    }

    /** Android closes the app when this succeeds, so an answer means it asked or failed. */
    @Command
    fun install(invoke: Invoke) {
        work.launch {
            val installer = activity.packageManager.packageInstaller
            try {
                val args = invoke.parseArgs(Package::class.java)
                installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
                val file = File(args.file)
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                params.setAppPackageName(activity.packageName)
                params.setSize(file.length())
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    params.setRequireUserAction(
                        if (quiet) PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED else PackageInstaller.SessionParams.USER_ACTION_REQUIRED,
                    )
                }
                val id = installer.createSession(params)
                InstallResult.waiting = { status, message, confirm ->
                    when {
                        status == PackageInstaller.STATUS_SUCCESS -> invoke.resolve(JSObject())
                        status != PackageInstaller.STATUS_PENDING_USER_ACTION -> invoke.reject(message ?: "installer status $status")
                        args.ask && confirm != null -> {
                            activity.startActivity(confirm)
                            invoke.resolve(JSObject())
                        }
                        else -> {
                            runCatching { installer.abandonSession(id) }
                            invoke.reject("Android wants to ask first", "ask")
                        }
                    }
                }
                // Android adds its answer to this intent, so it has to be changeable.
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
                val result = PendingIntent.getBroadcast(activity, id, Intent(activity, InstallResult::class.java), flags)
                installer.openSession(id).use { session ->
                    session.openWrite("app", 0, file.length()).use { out ->
                        file.inputStream().use { it.copyTo(out, 1 shl 16) }
                        session.fsync(out)
                    }
                    session.commit(result.intentSender)
                }
            } catch (error: Exception) {
                InstallResult.waiting = null
                invoke.reject(error.message ?: error.toString())
            }
        }
    }
}

class InstallResult : BroadcastReceiver() {
    companion object {
        @Volatile var waiting: ((status: Int, message: String?, confirm: Intent?) -> Unit)? = null
    }

    override fun onReceive(context: Context, intent: Intent) {
        val tell = waiting ?: return
        waiting = null
        @Suppress("DEPRECATION")
        tell(
            intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE),
            intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE),
            intent.getParcelableExtra(Intent.EXTRA_INTENT),
        )
    }
}
