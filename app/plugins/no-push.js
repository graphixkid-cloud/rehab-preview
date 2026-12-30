// Reminders are scheduled on the phone (local notifications), so the app needs no push entitlement.
// expo-notifications adds aps-environment by default; leaving it would add Push Notifications to the App ID.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutPush(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    return c;
  });
};
