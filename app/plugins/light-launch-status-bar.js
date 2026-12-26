// White clock and battery from the app's first frame. Until the first screen is up, iOS asks the root view controller,
// which would turn them black on the green launch screen in light mode. After that each screen decides (statusBarStyle).
const { withAppDelegate } = require('expo/config-plugins');

const ANCHOR = '  // Extension point for config-plugins\n';
const HOOK = `${ANCHOR}
  override func createRootViewController() -> UIViewController {
    LaunchViewController()
  }
`;
const CLASS = `
class LaunchViewController: ExpoRootViewController {
  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
}
`;

module.exports = (config) =>
  withAppDelegate(config, (config) => {
    const { contents } = config.modResults;
    if (contents.includes('LaunchViewController')) return config;
    if (!contents.includes(ANCHOR)) throw new Error('light-launch-status-bar: AppDelegate.swift has changed, update this plugin');
    config.modResults.contents = contents.replace(ANCHOR, HOOK) + CLASS;
    return config;
  });
