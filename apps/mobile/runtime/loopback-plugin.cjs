// Generated Android manifest permits HTTP only for the local development service.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
module.exports = function loopback(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application[0].$;
    application['android:networkSecurityConfig'] = '@xml/udm_network_security';
    delete application['android:usesCleartextTraffic'];
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const directory = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, 'udm_network_security.xml'),
        '<?xml version="1.0" encoding="utf-8"?><network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config></network-security-config>',
      );
      return mod;
    },
  ]);
};
