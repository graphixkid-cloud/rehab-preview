// Android draws dialogs (Alert) in the theme's accent, which is teal unless set. Same greens as src/theme.ts.
const { withAndroidColors, withAndroidColorsNight, withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

const color = (value) => (config) => {
  config.modResults = AndroidConfig.Colors.assignColorValue(config.modResults, { name: 'accent', value });
  return config;
};

module.exports = function withAndroidAccent(config) {
  config = withAndroidColors(config, color('#3C6351'));
  config = withAndroidColorsNight(config, color('#A9CDB9'));
  return withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'colorAccent',
      value: '@color/accent',
    });
    return c;
  });
};
