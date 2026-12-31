// Changing the phone's font size or display size makes Android start the screen again, which threw away a session that was
// going on. Listed here, the change goes to the app instead, and React Native redraws at the new size.
// React Native 0.88 only redoes the layout when the window's size changes too (RootShadowNode.cpp: clone() doesn't look at the
// font size), so after a font change most text kept its old size, and after a display size change some words were cut off. The code added to MainActivity makes the window one pixel
// shorter for one frame, and tells the screens the new font size right away instead of the next time the app is opened.
const { withAndroidManifest, withMainActivity, AndroidConfig } = require('expo/config-plugins');

const ANCHOR = 'class MainActivity : ReactActivity() {\n';
const CODE = `${ANCHOR}  private var lastFontScale = 0f
  private var lastDensity = 0

  override fun onStart() {
    super.onStart()
    if (lastDensity != 0) return
    lastFontScale = resources.configuration.fontScale
    lastDensity = resources.configuration.densityDpi
  }

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    if (lastFontScale == newConfig.fontScale && lastDensity == newConfig.densityDpi) return
    lastFontScale = newConfig.fontScale
    lastDensity = newConfig.densityDpi
    val content = findViewById<android.view.View>(android.R.id.content) ?: return
    content.setPadding(0, 0, 0, 1)
    androidx.core.view.OneShotPreDrawListener.add(content) {
      content.post { content.setPadding(0, 0, 0, 0) }
    }
    val deviceInfo = reactHost?.currentReactContext?.getNativeModule("DeviceInfo")
    (deviceInfo as? com.facebook.react.bridge.LifecycleEventListener)?.onHostResume()
  }

`;

module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    const { $ } = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    $['android:configChanges'] = [...new Set([...($['android:configChanges'] ?? '').split('|').filter(Boolean), 'fontScale', 'density'])].join('|');
    return c;
  });
  return withMainActivity(config, (c) => {
    const { contents } = c.modResults;
    if (contents.includes('lastFontScale')) return c;
    if (!contents.includes(ANCHOR)) throw new Error('keep-screen-on-size-change: MainActivity.kt has changed, update this plugin');
    c.modResults.contents = contents.replace(ANCHOR, CODE);
    return c;
  });
};
