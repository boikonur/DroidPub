# Sources and acknowledgments

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

- [Sphero legacy product history](https://sphero.com/pages/legacy-products) and [original play modes](https://static6.arrow.com/aropdfconversion/bef5dc7a952e57a2a7d715a77c6474597382a798/pgurl_676415927057985.pdf) informed the feature inventory.
- [SpheroV2](https://github.com/artificial-intelligence-class/spherov2.py) 0.12.1 provided device identifiers, command semantics and the sound and animation tables. See [MIT notice](SpheroV2-license.txt).
- [R2 animation table](https://gist.github.com/ivesdebruycker/a31fcfd24d0cb554bf715a9d82c8be95) and [BB-8 protocol](https://github.com/Alexei-Simons/bb8-app/blob/main/docs/PROTOCOL.md) document model differences. Dance and Panic are original timed sequences.
- Depot command references include [Droid Toolbox](https://github.com/ruthsarian/Droid-Toolbox/blob/main/Droid-Toolbox.ino), [Droid Depot motor and sound commands](https://github.com/russdill/droid_depot/blob/d4c8c5123d965551c5170611ad83e5a4d26a2016/droid_cmd.py), [drive packets](https://github.com/rileytb/droid-depot-bt/blob/901f17025593ab8d8e9a085d82113aede515fa23/droid-instructions.js) and [pyDroidDepot](https://github.com/thetestgame/pyDroidDepot). The transport verifies the service and characteristic UUIDs before sending initialization bytes.
- [Windows GATT client](https://learn.microsoft.com/en-us/windows/apps/develop/devices-sensors/gatt-client) and [WebView2 content hosting](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/working-with-local-content) describe the host APIs. Microsoft notices are included in each Windows build.
- Original Droid Pub code is MIT licensed. Third-party notices and trademarks remain with their respective owners. The project is unaffiliated with Sphero, Disney and Lucasfilm.

## Artwork and sound

The Windows startup chart uses [FT Aurebesh](https://github.com/ChewKeanHo/visuals-fonts-ft-aurebesh/releases/tag/v1.0.0) by Rodrigo Fuenzalida, distributed by Chew Kean Ho under the [SIL Open Font License](FT-Aurebesh-OFL.txt). The embedded resource is the original variable TTF encoded as Base64. No system font installation is required.

Cinema supports your own timed cues and a short example. BB-8 actions are approximations. See [sources and limits](Sources.txt).

### Sphero interface artwork

The [archived Android app](https://archive.org/download/sphero-android-apks/Sphero%20Android%20Apks.zip/) includes 86 sprites in its 1.7.2 CMS drive/emotes atlas. Droid Pub uses 18 reaction icons per Sphero model. Stand reuses Draw Drive R2 and Tripod reuses Aim to Drive R2-D2. Waddle, Dance and Panic use custom artwork.

Open **Help → Browse Sphero icons** to search the [interface collection](../app/icons) and [reaction artwork](../app/emotes). The library includes 194 graphics across nine categories. Its feature ideas describe possible additions. Selecting a category or searching does not send a command.

The shared Android expansion assets contain Drive, Patrol, Draw and Drive, Watch and autonomous mode icons. The AR selector contains droid renders and scene thumbnails. No dedicated Waddle sprite was identified by name in these sets. Five transparent HUD exports were omitted. The catalog excludes general interface backgrounds, masks, movie posters and model files.

[Artwork credits](../ARTWORK.md) · [Droid Toolbox license](Droid-Toolbox-license.txt) · [SpheroV2 license](SpheroV2-license.txt)
