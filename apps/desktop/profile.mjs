import path from 'node:path'

// Electron keeps one lock per profile, and a launch that cannot take it hands
// over to the running app. Installed builds and the npx launcher share the
// OpenDevv profile, so a second launch focuses the open window. A development
// run from a checkout uses its own profile, so it never hands over to an
// installed copy. An explicit --user-data-dir, as the desktop tests pass,
// always wins.

/** The profile folder for a development run, or undefined to keep Electron's. */
export function devProfile({ installed, customProfile, appData }) {
  return installed || customProfile ? undefined : path.join(appData, 'OpenDevv Dev')
}

/** Explains a launch that ended because another process holds the profile. */
export function alreadyRunning({ installed, profile }) {
  return 'OpenDevv · OpenDevv is already running with the profile in ' + profile + '. Its window is now in front.' +
    (installed ? '' : '\n  Quit that copy to test this build, or start this build with --user-data-dir=<folder>.')
}
