# Releasing a version

How a change reaches TestFlight, and the Xcode Cloud setup.


Two apps live side by side on the phone: Lingo Dev (orange, run from Xcode on the Mac) for trying things, and AlwaysOnLingo (violet, from TestFlight) for daily use. They are allowed to differ: the violet app changes only on a release, the orange one only when Run from Xcode.

Changing and releasing are separate. Merging to main changes nothing on the phone; a release does, and it needs no Mac:

1. A change reaches main through a pull request (from the phone, or a push from the Mac).
2. When ready, Mannu taps Run workflow on the `Release` workflow in GitHub Actions (works in the GitHub app), with an optional title. It creates the next tag `release_<N>` on main and a GitHub release. A tag can also be made by hand in Releases, Draft a new release; any tag beginning with `release` works.
3. Xcode Cloud (workflow Release, start condition: tags beginning with `release`) archives the app, sets the build number by itself and sends the build to the internal TestFlight group. It emails when done, in about 5 to 10 minutes.
4. Update in the TestFlight app and check Settings > App version in the violet app.

Rules:
- Everything merged to main is meant to be released. Half done work stays on a branch.
- Build numbers come from Xcode Cloud (App Store Connect > Xcode Cloud > Settings > Build Number); `CURRENT_PROJECT_VERSION` in the project matters only for a manual Archive. Raise the version (`MARKETING_VERSION`, for example 1.0 to 1.1) only for a meaningful change.
- The tag number and the build number are independent (`release_4` built 1.0 (3)).
- Claude cannot create tags from the cloud (only `claude/` branches can be pushed), so a release always needs Mannu's tap.
- Manual fallback from the Mac: Any iOS Device, Product > Archive, Distribute App > App Store Connect, after raising the build number above the latest one.
- App Store Connect: app AlwaysOnLingo, bundle id `com.mannukremer.AlwaysOnLingo`, team Emanuel Kremer (`AJ5U5AXC75`), internal testing group Mannu with automatic distribution. Xcode Cloud reads only the AlwaysOnLingo repository. A TestFlight build expires after 90 days; a new build restarts the count.
- The App Store page stays a draft (Prepare for Submission) until a deliberate decision to publish.
- Xcode Cloud settings live in App Store Connect (Xcode Cloud > AlwaysOnLingo > Workflows), not in the repo. Two workflows:
  - `Release`: start on tags beginning with `release`; Archive iOS, scheme AlwaysOnLingo, App Store Connect distribution; post actions TestFlight Internal Testing (group Mannu) and Notify. Environment: the secret variable `PACKS_API_KEY` (the value of `packs-api-key` in Secret Manager), which `ci_scripts/ci_pre_xcodebuild.sh` writes into the app.
  - `Check`: start on every pull request (any source, any target, any file), auto cancel on new pushes; Build iOS, scheme AlwaysOnLingo; no TestFlight. Its result shows as a check in the pull request. Merge only when it is green.
- Xcode Cloud has 25 free compute hours a month (see Usage). A check build takes about 5 minutes.
