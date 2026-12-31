// Changing the phone's font size or display size makes Android start the screen again, which threw away a session that was
// going on. Listed here, the change goes to the app instead, and React Native redraws at the new size.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const { $ } = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    $['android:configChanges'] = [...new Set([...($['android:configChanges'] ?? '').split('|').filter(Boolean), 'fontScale', 'density'])].join('|');
    return c;
  });
