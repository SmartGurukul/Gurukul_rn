// The Expo config plugin that stops Android's "Bold text" setting from clipping labels.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { addAttachBaseContext, helperSource } = require('../../plugins/withFixedFontWeight');

const APPLICATION = `package com.gurukul.rn

import android.app.Application
import android.content.res.Configuration

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
  }
}
`;

const ACTIVITY = `package com.gurukul.rn

import android.os.Bundle

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;

describe('withFixedFontWeight', () => {
  it.each([
    ['MainApplication', APPLICATION],
    ['MainActivity', ACTIVITY],
  ])('wraps the base context of %s once', (className, source) => {
    const out = addAttachBaseContext(source, className);
    expect(out).toContain('import android.content.Context');
    expect(out).toContain('super.attachBaseContext(withoutFontWeightAdjustment(base))');
    // The override goes inside the class, right after its opening line.
    expect(out.indexOf('override fun attachBaseContext')).toBeGreaterThan(out.indexOf(`class ${className}`));
    // Running prebuild again must not add it twice.
    expect(addAttachBaseContext(out, className)).toBe(out);
  });

  it('fails loudly when the class is not found', () => {
    expect(() => addAttachBaseContext('package x\n', 'MainActivity')).toThrow(/MainActivity/);
  });

  it('only overrides the font weight adjustment, on Android 12 and later', () => {
    const src = helperSource('com.gurukul.rn');
    expect(src).toMatch(/^package com\.gurukul\.rn/);
    expect(src).toContain('Build.VERSION_CODES.S');
    expect(src).toContain('Configuration().apply { fontWeightAdjustment = 0 }');
  });
});
