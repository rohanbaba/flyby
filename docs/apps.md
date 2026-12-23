# Building the phone apps

Both apps share the interface in `web/`. After any change there, run
`npm run sync` in `app/`: it builds the interface and copies it into both.

## On your own iPhone

Needs a Mac with Xcode. A free Apple ID is enough. Apps signed with one stop
opening after 7 days: press Run again to renew.

1. Run `npm install` and `npm run sync` in `app/`, then open
   `app/ios/App/App.xcodeproj` in Xcode.
2. Xcode, Settings, Accounts: add your Apple ID.
3. Click **App** at the top of the file list, then **Signing & Capabilities**,
   and choose your name under **Team**. If the bundle identifier is taken, add
   something to its end.
4. Connect the iPhone with a cable, unlock it and tap **Trust**.
5. Choose the iPhone at the top of the window and press Run (the triangle).
6. The first time, the iPhone asks for two things:
   - Settings, Privacy & Security, **Developer Mode**: on, then restart.
   - Settings, General, VPN & Device Management: trust your Apple ID.

## TestFlight and the App Store

Needs the Apple Developer Program. In Xcode choose **Any iOS Device**, then
Product, Archive, Distribute App.

## Android

Needs Java 21 and the Android SDK. To try it on a phone:

```bash
cd app && npm run sync && cd android && ./gradlew assembleDebug
```

The app is then at `app/android/app/build/outputs/apk/debug/app-debug.apk`.

### Google Play

Google Play takes one signed file, an `.aab`. Signing needs a key, made once.
Keep it and its password safe, and never put them in git.

1. Make the key. It asks for a password and a name:

   ```bash
   keytool -genkeypair -v -keystore app/android/flyby.jks -alias flyby -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Create `app/android/keystore.properties` (git ignores it and the key):

   ```
   storeFile=flyby.jks
   storePassword=...
   keyAlias=flyby
   keyPassword=...
   ```

3. In `app/android`, run `./gradlew bundleRelease`. The file is
   `app/build/outputs/bundle/release/app-release.aab`.

## Versions

The version is in the main `package.json`, for the website and both apps.
`npm run sync` passes it on.

## Permissions

The Android app has no internet permission, so nothing can leave the phone.
Something that needs the internet later (an account, payments) must add it back
in `AndroidManifest.xml`, together with a new privacy policy.

## Store pages

`app/store/listing.md` has every text and answer the stores ask for.
`node app/store/build.mjs` makes the pictures in `output/store/`.
