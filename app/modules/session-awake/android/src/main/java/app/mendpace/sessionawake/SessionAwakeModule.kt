package app.mendpace.sessionawake

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Longest the CPU is kept on without another start(). The app calls start() again for every exercise.
private const val WAKE_LIMIT_MS = 45 * 60 * 1000L

/**
 * Keeps a session counting out loud while the phone is locked or another app is open. Android needs three things for it:
 * a foreground service (or the app is frozen), a wake lock (or the CPU sleeps between two spoken lines), and a running
 * headless task (or React Native stops every JS timer as soon as the screen is off).
 * The count and the voice also need wait(): JS timers run on screen frames, and Samsung stops those for an app that isn't
 * in front, whatever else is running.
 */
class SessionAwakeModule : Module() {
  private var taskId: Int? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val clock = Handler(Looper.getMainLooper())

  private val reactContext: ReactContext
    get() = appContext.reactContext as? ReactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SessionAwake")

    AsyncFunction("start") { title: String, text: String ->
      val context = reactContext
      holdCpu(context)
      if (taskId == null) {
        // Only from the foreground: Android refuses to start a foreground service from the background.
        val intent = Intent(context, SessionAwakeService::class.java)
          .putExtra(SessionAwakeService.TITLE, title)
          .putExtra(SessionAwakeService.TEXT, text)
        ContextCompat.startForegroundService(context, intent)
        taskId = HeadlessJsTaskContext.getInstance(context)
          .startTask(HeadlessJsTaskConfig("MendPaceSession", Arguments.createMap(), 0, true))
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") {
      release()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("wait") { ms: Double, promise: Promise ->
      clock.postDelayed({ promise.resolve(null) }, ms.toLong())
    }

    // React Native colors the phone's Back/Home bar once, from the phone's setting, so it misses the choice in the app.
    AsyncFunction("setDarkButtonBar") { dark: Boolean ->
      val window = appContext.currentActivity?.window ?: return@AsyncFunction
      WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !dark
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        // Older Androids don't tint the bar themselves.
        @Suppress("DEPRECATION")
        window.navigationBarColor = if (dark) Color.argb(0x80, 0x1b, 0x1b, 0x1b) else Color.argb(0xe6, 0xff, 0xff, 0xff)
      }
    }.runOnQueue(Queues.MAIN)

    // Alerts take their background from the activity's theme. When the app starts with another Appearance than the phone's,
    // newer Androids leave that theme on the phone's setting: dark box, dark buttons. This is what AppCompat does on a switch.
    AsyncFunction("refreshTheme") {
      val act = appContext.currentActivity
      if (act == null) {
        android.util.Log.i("QATHEME", "no activity")
      } else {
        probe(act, "before")
        val theme = act.resources.getIdentifier("AppTheme", "style", act.packageName)
        android.util.Log.i("QATHEME", "id=$theme")
        if (theme != 0) act.theme.applyStyle(theme, true)
        probe(act, "after")
        clock.postDelayed({ probe(act, "10s later") }, 10_000)
      }
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      clock.removeCallbacksAndMessages(null)
      wakeLock?.takeIf { it.isHeld }?.release()
      appContext.reactContext?.let { it.stopService(Intent(it, SessionAwakeService::class.java)) }
    }
  }

  private fun probe(act: android.app.Activity, at: String) {
    fun night(c: Context) = c.resources.configuration.uiMode and 0x30
    fun Context.attr(name: String): android.util.TypedValue {
      val v = android.util.TypedValue()
      val id = resources.getIdentifier(name, "attr", act.packageName)
      theme.resolveAttribute(id, v, true)
      return v
    }
    fun Context.all() = listOf("isLightTheme", "colorBackgroundFloating", "colorAccent", "alertDialogTheme").joinToString {
      val v = attr(it)
      it + "=" + Integer.toHexString(v.data) + "/" + (if (v.resourceId != 0) runCatching { resources.getResourceName(v.resourceId) }.getOrNull() else "")
    }
    fun pixel(d: android.graphics.drawable.Drawable?): String {
      if (d == null) return "null"
      val b = android.graphics.Bitmap.createBitmap(200, 200, android.graphics.Bitmap.Config.ARGB_8888)
      d.setBounds(0, 0, 200, 200)
      d.draw(android.graphics.Canvas(b))
      return d.javaClass.simpleName + " " + Integer.toHexString(b.getPixel(100, 100))
    }
    val dialog = androidx.appcompat.app.AlertDialog.Builder(act).setMessage("x").create()
    val dc = dialog.context
    val bg = dc.obtainStyledAttributes(intArrayOf(android.R.attr.windowBackground))
    val delegateMode = androidx.appcompat.app.AppCompatDelegate.getDefaultNightMode()
    val lines = listOf(
      "activity=" + act.javaClass.simpleName + "@" + System.identityHashCode(act) + " mode=" + delegateMode + " night act=" + night(act) + " base=" + night(act.baseContext) + " app=" + night(act.applicationContext) + " dialog=" + night(dc),
      "act " + act.all(),
      "act stack " + act.theme.toString(),
      "dlg " + dc.javaClass.name + " " + dc.all(),
      "dlg stack " + dc.theme.toString(),
      "dlg windowBackground id=" + (bg.getResourceId(0, 0).let { if (it != 0) act.resources.getResourceName(it) else "0" }) + " drawn=" + pixel(bg.getDrawable(0)),
    )
    bg.recycle()
    for (l in lines) android.util.Log.i("QATHEME", at + ": " + l)
  }

  private fun holdCpu(context: Context) {
    val lock = wakeLock ?: (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MendPace:session")
      .apply { setReferenceCounted(false) }
      .also { wakeLock = it }
    lock.acquire(WAKE_LIMIT_MS)
  }

  private fun release() {
    wakeLock?.takeIf { it.isHeld }?.release()
    val context = reactContext
    context.stopService(Intent(context, SessionAwakeService::class.java))
    taskId?.let { HeadlessJsTaskContext.getInstance(context).finishTask(it) }
    taskId = null
  }
}
