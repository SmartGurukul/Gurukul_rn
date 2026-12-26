const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainActivity, withMainApplication } = require('expo/config-plugins');

/**
 * Android 12+ has a "Bold text" accessibility setting (Configuration.fontWeightAdjustment). It makes
 * every glyph heavier after React Native has measured the text, so a bold label no longer fits the
 * box it was measured for and its end is cut off ("Nursery" shows as "Nurser", "Grade 1" as "Grade").
 *
 * This plugin makes the app's own contexts report no font weight adjustment, so text is measured and
 * drawn at the same weight. The app's type is already bold where it should be; the phone setting no
 * longer changes it. The Application context is covered too, because React Native measures text with
 * it while views draw with the Activity context.
 */
const MARKER = 'withoutFontWeightAdjustment';

function helperSource(packageName) {
  return `package ${packageName}

import android.content.Context
import android.content.res.Configuration
import android.os.Build

/**
 * Returns [base] with Android's "Bold text" font weight adjustment turned off (Android 12+), so text
 * is drawn at the weight React Native measured it with. Added by plugins/withFixedFontWeight.js.
 *
 * The override holds only this one field, so every other setting (dark mode, language, font size)
 * still follows the phone.
 */
internal fun ${MARKER}(base: Context): Context {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return base
  val override = Configuration().apply { fontWeightAdjustment = 0 }
  return base.createConfigurationContext(override)
}
`;
}

function addAttachBaseContext(contents, className) {
  if (contents.includes(MARKER)) return contents;
  let out = contents;
  if (!/^import android\.content\.Context$/m.test(out)) {
    out = out.replace(/^(package [^\n]+\n)/, '$1\nimport android.content.Context\n');
  }
  const classLine = new RegExp(`(class ${className}\\s*:[^{]*\\{\\n)`);
  if (!classLine.test(out)) {
    throw new Error(`withFixedFontWeight: could not find class ${className}`);
  }
  return out.replace(
    classLine,
    `$1  // Ignore Android's "Bold text" setting so labels are not cut off (plugins/withFixedFontWeight.js).
  override fun attachBaseContext(base: Context) {
    super.attachBaseContext(${MARKER}(base))
  }

`,
  );
}

module.exports = function withFixedFontWeight(config) {
  config = withDangerousMod(config, [
    'android',
    (config) => {
      const packageName = config.android?.package;
      if (!packageName) throw new Error('withFixedFontWeight: android.package is not set');
      const dir = path.join(
        config.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...packageName.split('.'),
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'FontWeightAdjustment.kt'), helperSource(packageName));
      return config;
    },
  ]);
  config = withMainApplication(config, (config) => {
    if (config.modResults.language !== 'kt') {
      throw new Error('withFixedFontWeight: MainApplication must be Kotlin');
    }
    config.modResults.contents = addAttachBaseContext(config.modResults.contents, 'MainApplication');
    return config;
  });
  config = withMainActivity(config, (config) => {
    if (config.modResults.language !== 'kt') {
      throw new Error('withFixedFontWeight: MainActivity must be Kotlin');
    }
    config.modResults.contents = addAttachBaseContext(config.modResults.contents, 'MainActivity');
    return config;
  });
  return config;
};

module.exports.addAttachBaseContext = addAttachBaseContext;
module.exports.helperSource = helperSource;
