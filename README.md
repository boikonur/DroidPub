# 🍺 Droid Pub

Droid Pub is a Bluetooth remote for custom **Droid Depot** droids from Galaxy’s Edge and **legacy Sphero** Star Wars droids.

**[Open Droid Pub](https://boikonur.github.io/DroidPub/)** · [Connect in a browser](docs/WEB-BLUETOOTH.md) · [Windows setup](docs/WINDOWS.md) · [All documentation](docs/README.md)

[![Validate and deploy](https://github.com/boikonur/DroidPub/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/boikonur/DroidPub/actions/workflows/pages.yml)

![Droid Pub’s Drive tab with R2-Q5 selected, showing the driving pad, dome and stance controls, and reactions](docs/DroidPub-drive.png)

## Connect your droid

Open the app in Chrome or Edge on Windows, or Chrome on Android. The iPhone adapter is still a prototype.

Wake your droid, close other connected apps and select **Connect**. Start at low speed on a clear floor.

- For **Droid Depot**, turn off the handheld remote before connecting. After connecting, choose **R/C** for wheels or **BB** for a rolling body. Try a location sound or let two droids answer each other. C-series support is experimental.
- For **Sphero**, pick **R2-D2**, **R2-Q5**, **BB-8** or **BB-9E**. Set forward, then try a reaction, draw a route or start a patrol.

Connect two or more droids from the same family to reveal its **All** button. **Stop all** covers both families.

Select **BB-8** or **BB-9E** and open **Sounds** to import your own BB-sounds.json and play recordings on your phone or computer. **View all** lets you browse by category. You can try the sounds without connecting a droid.

## New in 1.9.0

- Select an individual R2-D2 or R2-Q5 to open **Sensors** for live readings and a 3D view.
- Open **Studio** for timed Trophy Mode, saved sequences, independent track controls, stance and diagnostics. Keep the droid on a clear, level surface.
- Check firmware files locally and review pending updates without flashing the droid.
- In **Cinema**, select Episodes I–VIII or Rogue One and sync the droid with your own video.

[Download Droid Pub 1.9.2 for Windows x64](https://github.com/boikonur/DroidPub/releases/download/v1.9.2/DroidPub-1.9.2-Windows-x64.zip)

## Find a guide

| I want to… | Start here |
| --- | --- |
| Connect and drive | [Quick start](docs/Quick-start.txt) · [Bluetooth help](docs/WEB-BLUETOOTH.md) · [Supported controls](docs/COMPATIBILITY.md) |
| Explore Galaxy’s Edge | [Locations, tours, conversations and beacons](docs/DROID-DEPOT.md) |
| Understand my R2 | [Hardware diagrams](docs/R2-D2-architecture.md) · [Battery and audio research](docs/R2-firmware-report.md) · [Animation index](docs/R2-animation-index.csv) |
| Check firmware | [Version checks](docs/FIRMWARE.md) · [Release sources](docs/Droid-firmware-sources.md) |
| Browse the original artwork | [Sphero icon library](docs/REFERENCES.md#sphero-interface-artwork) · **Help → Browse Sphero icons** in the app |
| Build or contribute | [Windows build and tests](docs/WINDOWS.md) · [Android and iPhone port](docs/PORTING.md) · [History](HISTORY.md) |

Droid Pub is an independent fan project. Thanks to **The Forgettable Mister Ruthsarian** for [Droid Toolbox](https://github.com/ruthsarian/Droid-Toolbox), which inspired the Galaxy’s Edge features.

[MIT code license](LICENSE) · [Artwork credits](ARTWORK.md) · [Sources and acknowledgments](docs/REFERENCES.md)
