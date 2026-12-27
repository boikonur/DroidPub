# Supported controls and testing

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

| Model | BLE | Features |
|---|---|---|
| R2-D2 | D2- · v2 | Dome, legs, onboard reactions and sounds, front and rear LEDs, logic and projector |
| R2-Q5 | Q5- · v2 | R2 controls with its own audio and reaction labels |
| BB-8 | BB- · v1 | Steering, aim LED, body light, host-side turn and light reactions |
| BB-9E | GB- · v2 | Steering, aiming, body and head lights, onboard animation IDs |
| Droid Depot wheeled | DD- · Disney | Relative drive, differential turns, dome nudges and centering, light commands and sound banks |
| Droid Depot rolling | DD- · Disney | Relative roll, rotation, sound banks and volume |

Depot units use a vendor GATT service and return no Sphero-style heading data. Connect the DD device, then choose R / C (wheels) or BB (rolling ball) in the separate dialog. Cancel disconnects that device. Disconnect and reconnect to change it. R-series motor addressing is used for wheeled units. C-series compatibility is provisional. The ball profile uses the two separate rotation and translation commands. These units do not take part in Sphero autonomous modes.

The Windows app detected, connected to, woke and read the status of an R2-D2 and R2-Q5. A Galaxy’s Edge unit connected and replied to the firmware query. Its chassis was not identified. No physical movement, audio, animation or light commands were included in those live checks. Sphero BB-8 and BB-9E, motor responses, physical sensor reports, camera and the mobile integration still require device testing. Firmware may reject individual API commands. Tests simulate one-byte BLE notifications. Keep device logs and downloaded firmware outside the public checkout.

The app implements original routines and alternatives for the discontinued film and exploration experiences. See the quick start for operational differences. Do not rely on Bluetooth as physical protection against runaway motion.

[Quick start](Quick-start.txt) · [Droid Depot guide](DROID-DEPOT.md) · [Firmware checks](FIRMWARE.md)
