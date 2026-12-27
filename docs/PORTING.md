# Mobile port

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

Keep the contents of `app/` together. They use standard HTML, ES modules, CSS, SVG and canvas. The UI supports pointer events and compact layouts. The Windows build maps them to a local secure origin via WebView2. No Windows assemblies are needed by the shared code.

## Capacitor entry point

A starter adapter is included in `app/mobile.js`. It accepts a [Capacitor Community Bluetooth LE client](https://github.com/capacitor-community/bluetooth-le). A future Android or iOS build can bundle this entry module in place of the direct main.js script reference.

```js
import { BleClient } from '@capacitor-community/bluetooth-le'
import { App } from '@capacitor/app'
import { MobileTransport } from './mobile.js'

const transport = new MobileTransport(BleClient)
globalThis.droidTransport = transport
await App.addListener('appStateChange', ({ isActive }) => {
  if (!isActive) void transport.suspend()
})
await import('./main.js')
```

Bundle locally with Capacitor and a compatible plugin version. Follow the plugin setup for Android Bluetooth scan and connect permissions and iOS Bluetooth usage descriptions. Add camera permission and the appropriate usage description if enabling Explore. Use native device IDs as opaque identifiers. The app does not require the address to be a MAC address.

The adapter includes Sphero v1, Sphero v2 and Droid Depot connection profiles, service property checks, notification conversion, serialized writes, 20-byte chunks, scan expiry and stop packets. A native host should implement an independent deadline for braking, plus background and termination handlers, before mobile release. Timers inside a suspended webview cannot provide that guarantee. Test permission denial, Bluetooth-off, backgrounding, disconnects, orientation changes and each firmware model on actual devices.

## Transport contract

The controller calls an asynchronous `call(op, args)` method. Incoming events are passed to `transport.event(event)` in receive order.

| Operation | Action |
|---|---|
| scan / endScan | Discover supported local names and stop scanning |
| connect | Open the supplied id and perform the model-specific GATT setup |
| write | Deliver packet bytes in order, retain optional fallback packets for duration milliseconds or 850 by default, release fallback after a successful clear |
| close | Brake if needed, unsubscribe and release the device |

Events include found with id, name and rssi, scanEnd with optional reason, rx with id and byte array, lost with id and reason, timeout with id, and blur. The two codecs reassemble fragmented notifications and validate checksums. The adapter does not generate steering commands.

The Windows UI works without a mobile dependency. The mobile contract is tested using a mock client. Android Studio and Xcode projects, device builds and app signing are future work.
