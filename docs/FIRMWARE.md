# Checking Sphero firmware

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

Connect a Sphero and reopen the device list to see firmware, bootloader and hardware details. See [protocol and sources](Firmware.txt) and [historical BB-8 index](BB8-archive.csv).

## Firmware panel and downloads

**Droid Pub does not flash your droid.** The Windows downloader accepts seven known filenames, checks SHA-256 and saves files in `%LOCALAPPDATA%\DroidDeck\Firmware`. For supported devices, check Sphero Edu on a phone for an available update. See [release sources](Droid-firmware-sources.md) for what the checksums establish.

The Firmware panel reads both processor versions on supported v2 droids. It sends the secondary request on `0x11/0x17` and receives the version on `0x11/0x18`. BB-8 uses its original v1 query.

## Research and data

[R2 findings](R2-firmware-report.md) · [Checksums and downloads](Droid-firmware-sources.csv) · [Nordic package inventory](R2-nordic-members.csv)
