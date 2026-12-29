package app.mendpace.sessionawake

import android.app.Activity
import android.content.Context
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.DialogFragment
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentManager
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Alerts take their background from the activity's theme. When Settings > Appearance differs from the phone's setting, newer
 * Androids (seen on 16 and 17) put that theme back on the phone's setting near the end of launch, which gives dark buttons on
 * a dark box. There is no event for it, so the app's theme is applied again just before each alert opens, the way AppCompat
 * does when the setting is switched. Expo finds this class by its name.
 */
class PopupThemePackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(
      object : ReactActivityLifecycleListener {
        override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
          (activity as? AppCompatActivity)?.supportFragmentManager?.registerFragmentLifecycleCallbacks(
            object : FragmentManager.FragmentLifecycleCallbacks() {
              override fun onFragmentPreCreated(fm: FragmentManager, f: Fragment, savedInstanceState: Bundle?) {
                if (f !is DialogFragment) return
                val theme = activity.resources.getIdentifier("AppTheme", "style", activity.packageName)
                if (theme != 0) activity.theme.applyStyle(theme, true)
              }
            },
            false,
          )
        }
      }
    )
}
