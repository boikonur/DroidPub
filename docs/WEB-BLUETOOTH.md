# Web Bluetooth

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

**Galaxy’s Edge in a browser.** Connect a Depot droid for location sounds and tours, or two for a conversation. If the browser supplies manufacturer data through advertisement events, Droid Pub can also show the chip and faction. Missing data does not prevent connecting. Broadcasting location or droid beacons requires the Windows app.

[Launch Droid Pub](https://boikonur.github.io/DroidPub/) in a regular Chrome or Edge tab on Windows or Chrome on Android. iPhone Safari does not support Web Bluetooth. Direct Bluetooth requires a browser that exposes the Web Bluetooth API. No installation, BLE relay or GitHub login is needed.

1. Place the droid on clear, level flooring and unplug the charging cable. Wake the droid and close any other connected app, including Droid Pub for Windows. Turn off the handheld remote for Droid Depot.
2. Open **Connect**, then **Choose droid**. Select one droid in the browser picker and allow the connection. Canceling the picker sends no commands.
3. Check the name in Droid Pub and press **Connect**. Connecting can trigger startup behavior. Check the battery reading and use low speed first.
4. Connect the DD device, then choose R / C (wheels) or BB (rolling ball) in the separate dialog. Cancel disconnects that device. Disconnect and reconnect to change it. For Sphero, set forward before driving. Repeat the picker for each additional droid. Each family’s All tile appears when two or more of its droids are connected and configured.
5. Release the controls to brake. Stop before changing tabs, switching apps or locking the screen. Use **Devices → Disconnect** when finished.

A supported browser still needs OS Bluetooth permissions and an available BLE adapter. If selection fails, check site permissions and close other apps using the droid. An unnamed device can be hard to identify. Grant access only to devices you recognize.

## Limits

The web adapter uses direct GATT, requests only the services required by the supported profiles and keeps device handles in memory. The browser manages saved permissions. The Windows host retains its native transport. Firmware readouts are available in the browser. Package download and verification use the Windows app.

Commands are serialized per droid. Releasing controls and losing focus request a stop. A JavaScript timer attempts fallback brake packets when motion updates cease. Browser suspension, radio loss, closing the tab or a stalled GATT write can prevent delivery. This is not an independent hardware watchdog. Supervise motion and stay away from stairs and edges.

## Development

Serve the app directory at localhost, for example with `python -m http.server 8080 --bind 127.0.0.1 --directory app`. Open http://localhost:8080/ on that computer. Remote devices require HTTPS. Run `npm test` for protocol tests and simulated Web Bluetooth GATT tests. Physical browser connections still require device verification.

## Deployment

[Validate and deploy](https://github.com/boikonur/DroidPub/actions/workflows/pages.yml) runs on pull requests and pushes to main. It checks JavaScript, simulated Bluetooth and the interface in desktop and phone-sized Chrome windows. A successful main build publishes only the app directory. Pull requests cannot deploy. You can also run the workflow manually on main.

To reproduce the checks locally, use Node 22 and installed Chrome. Run `npm ci --ignore-scripts`, `npm test` and `npm run test:browser`. The browser test uses a loopback server and a simulated chooser. It does not pair with a droid.
