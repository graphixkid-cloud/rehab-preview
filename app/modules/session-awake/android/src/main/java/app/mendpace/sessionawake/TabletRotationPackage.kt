package app.mendpace.sessionawake

import android.app.Activity
import android.content.Context
import android.content.pm.ActivityInfo
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * app.json keeps the app upright, which is right for phones. On a tablet held sideways that leaves black bars, so tablets
 * may turn, as on iPad. (From Android 16 the system ignores the lock on tablets anyway.) Expo finds this class by its name.
 */
class TabletRotationPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(
      object : ReactActivityLifecycleListener {
        override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
          if (activity.resources.configuration.smallestScreenWidthDp >= 600) {
            activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
          }
        }
      }
    )
}
