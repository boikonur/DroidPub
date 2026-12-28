# R2 firmware investigation | Revision 6

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

[Code architecture](R2-code-architecture.md) · [Execution diagram](R2-execution.svg) · [Hardware](R2-D2-hardware.svg) · [ST signals](R2-signal-map.svg) · [Battery and motion](R2-battery-flow.svg) · [Animation and audio](R2-animation-flow.svg)

## What matters for the Q5 unit

The ST application has a motor restriction that can persist when the voltage warning improves from Critical to Low. That is a plausible explanation for the stop. The displayed 3.66 V cannot tell us whether the flag was set. We have no simultaneous warning capture or verified mapping from white projector flashes to battery state.

The Q5 animation bank also contains likely sound parameters absent from Droid Pub's short Q5 list. This makes clip selection worth checking before attributing truncated audio to a swapped board. No evidence here justifies a reflash.

## What was obtained

The four application packages were fetched from the URLs in the archived Sphero CMS manifests. All four passed size, manifest MD5 and SHA-256 comparison against the archived copies. This checks file consistency. It cannot verify the installed bytes, manufacturer signatures or latest release status.

| Unit | Nordic app | Nordic boot | ST app | ST boot | Board |
|---|---|---|---|---|---|
| R2-Q5 | 7.0.102 | 4.1.19 | 7.1.87 | 4.0.20 | 3 |
| R2-D2 | 7.0.101 | 4.1.18 | 7.1.86 | 4.0.20 | 3 |

Versions above come from earlier BLE readings. The downloaded app versions agree with those readings. Earlier measurements cannot establish the origin of a donor PCB. These packages contain neither a full device dump nor a separately verified speaker asset backup.

[Download URLs and checksums](Droid-firmware-sources.csv) · [Nordic package inventory](R2-nordic-members.csv)

### Nordic communications and power board

Both ZIPs passed their archive integrity checks. Each holds a 14-byte crc.dat and an app.bin of 167,720 bytes for Q5 or 168,080 bytes for D2. Both app members measure about 7.991 bits per byte. I could not identify a readable Cortex-M application in those members. Entropy alone cannot establish the packaging method. The battery thresholds, white LED logic, audio decoder and storage layout remain unresolved.

The [photographed radio board](R2-D2-architecture.md#what-the-photos-establish) identifies U1 as an **nRF52832-QFAA**. This gives us the processor family and memory capacity. It leaves the installed Bluetooth stack version and application start address open. The photos do not establish a hardware match for every droid.

A read-only comparison using the [nrf5x-tools identification logic](https://github.com/DigitalSecurity/nrf5x-tools/blob/master/nrfident.py) found no match among the 53 distinct SoftDevice signatures in the database checked. Neither app contains the fallback SDK path string. Application updates can omit the Bluetooth stack, so a failed match does not contradict the chip marking.

Both 14-byte files fit the shape of a [legacy Nordic DFU init packet](https://docs.nordicsemi.com/r/bundle/nrf5_sdk_v11.0.0/page/structdfu_init_packet_t.html). Under this interpretation, each has one SoftDevice entry, `0xFFFE`, a wildcard. This does not identify a stack version or guarantee cross-model compatibility. The [Nordic CRC16 calculation](https://docs.nordicsemi.com/r/bundle/nrf5_sdk_v11.0.0/page/group_crc_compute.html) over each entire archived `app.bin` gives the following results.

| Image | Final two metadata bytes, little-endian | Calculated CRC16 |
|---|---|---|
| R2-D2 7.0.101 | `0x7B0C` | `0xFB59` |
| R2-Q5 7.0.102 | `0xFCAA` | `0xA354` |

The mismatch rules out this particular interpretation of the checksum and byte range. The archive checks above are separate. These results establish neither corruption nor encryption.

The primary BLE interface accepts system, power, drive, animation and audio requests. Earlier version reads used hexadecimal 11/17 and 11/24 for secondary information with asynchronous replies on 11/18 and 11/25. The ST application itself requests power data. This supports a split-controller design. It does not identify the physical ADC measuring the cell or which processor controls the white LED.

### ST serial interface and motion

Both 237,568-byte ST packages contain Thumb code and a reference to the STM32F373 processor library. All offsets below index the downloaded file unless labeled as MCU addresses. The file is divided into blocks whose order differs from MCU address order. A single global offset gives incorrect branch targets.

* Q5 0x262CC–0x26304 and D2 0x262C0–0x262F8 configure GPIOA with masks 0x200 and 0x400, pin numbers 9 and 10 and alternate function 7. PA9 is USART1 TX and PA10 is RX, pins 30 and 31 on LQFP48. The PB6/PB7 alternative in the earlier notes does not match this setup. See [ST pin and alternate function tables](https://www.st.com/resource/en/datasheet/stm32f373cc.pdf).
* The Q5 code at 0x2630E forms 0x40013828 from the USART1 base plus 0x28 and configures DMA at 0x40020044. The serial setup loads 0x1C200, or 115200 baud. The motor PCB marks J2 as BLE. Both PCBs expose TX and RX pads. The exact route, connector pins, levels and framing still need verification.
* The [motor and feedback paths](R2-code-architecture.md#four-motors-and-two-position-inputs) identify all four timers and both analog channels. The same application processes inertial data and encoder events, runs position controllers and alternates shoulder targets for waddle.

## How a battery warning can stop motion

![Battery status and motor control](R2-battery-flow.svg)

The three queries below use decimal numbers. See the [power API definitions](https://spherov2.readthedocs.io/en/latest/_modules/spherov2/commands/power.html).

| Device / command | Meaning | Evidence |
|---|---|---|
| 19 / 3 | Big-endian hundredths of a volt | 0x016E is 366, displayed as 3.66 V |
| 19 / 4 | Power status including charging | Q5 request 0x14CD2, callback 0x14C9E |
| 19 / 23 | Voltage warning, independent enumeration | Q5 request 0x14C7A, callback 0x14C44 |

At Q5 0x14D08, diagnostic labels identify 1 as OK, 2 as Low and 3 as Critical. The handler sets RAM byte 0x20000610 for 3, preserves it for 2 and clears it otherwise. Treating command 23 as command 4 would mislabel Critical as Good.

**Motor gate, high confidence.** The Q5 callback pointer 0x08009445 anchors the code containing the two flag getters. Placing the Q5 motor routine at MCU 0x080064DC maps two separate pairs of relative calls to these getters. D2 has the same pattern with small build offsets. The reconstructed application layout now also agrees with the startup tables, call targets and all 56 animation records in each build. It excludes the bootloader.

| Operation | Q5 file | D2 file |
|---|---|---|
| Motor dispatch | 0x24CDC | 0x24CD8 |
| Test critical flag | 0x24CF4 | 0x24CF0 |
| Test second power flag | 0x24D02 | 0x24CFE |
| Explicit zero requests to channels 1, 0, 2 | 0x24D7C | 0x24D78 |

The first flag forces requested magnitude to zero on logical channels 0, 1 and 2. Channel 3 is exempt from this particular check. A separate flag, set by power states 0, 1 or 255, suppresses 0 and 1. Channel 0 drives the left track and 1 drives the right. Channel 2 controls the dome and 3 controls the shoulder. The numeric constant 3.65 at Q5 0x2B17C is loaded at 0x2B048 into a configuration field. It has not been tied to the warning calculation.

**Droid Pub 1.6.3.** Hover over status to compare the latest voltage, power state and warning. Driving requests a warning when the queue is free, at most once per three seconds. Release schedules a refresh after 300 ms if the robot remains idle. A Critical reply while driving requests a stop. A brief dip may still be missed. If the symptom recurs, record all three fields before disconnecting. A later OK reading cannot exclude an earlier transient.

## Animation directory and possible audio cues

![Animation and sound comparison](R2-animation-flow.svg)

[All 112 records with file offsets, candidate parameters and body hashes](R2-animation-index.csv)

Both images populate 56 entries at RAM 0x20001A3C. The registration helper checks a limit of 0x38. Each 12-byte entry stores a pointer at +0, byte count at +4, ordinal at +6 and an unresolved flag at +8. The registration loops begin at Q5 0x2BBA6 and D2 0x2BBA2. Their argument lengths add to 21,381 and 23,811 bytes respectively.

For each record, the inventory matches its address modulo 2048 and a unique two-byte slot number followed by FF 00 00. Every page assignment agrees with other records on the same page. Each record ends in FE. Adjacent pointers agree with all preceding lengths. Labels come from the original Android CMS RobotAnimatorAnimationDefinitions.csv. Unnamed slots remain blank.

* Q5 slots 20, 23, 28, 29, 30 and 55 duplicate slot 15, Laugh, after removing the two-byte ID. D2 slot 20 is Spin. Q5 slots 1 and 2 also share a body. These comparisons use complete records across page boundaries.
* The first candidate command 07 after the header or a two-byte 0D prefix carries a big-endian value followed by 00. All 52 detected D2 values occur in the D2 catalog. D2 slot 55 is just 10 bytes and contains 07 0B 9A 00, matching Motor 2970. The evidence supports interpreting these as audio references. The full command language remains unverified.
* The equivalent check finds 53 Q5 occurrences including duplicates. Eight also occur in the D2 list. None occur among the 11 Q5 values in app/catalog.js. Q5 Alarm contains 2100 and Laugh contains 3307. The ST playback routine sends device 26 command 7 with these IDs. This does not verify the matching audio assets on the radio board. The list may simply cover a different bank.
* Earlier tests showed D2 finished 1950 while Q5 cut off. An acknowledgement confirms command acceptance only. A useful next comparison is whether a native Q5 reaction also cuts off with a good battery. A complete native sound would favor checking direct clip selection. A truncated native sound would warrant investigating the shared playback path and power. No reaction was triggered for this analysis.

### ST frame parser and dispatch

Both ST builds contain the same sequence of checks. File offsets differ by 12 bytes in this region. A frame starts with `FF` and a two-byte, high-byte-first value. The parser compares each command byte with entries in a handler list, then calls the matching handler indirectly. It checks for `FE` at a boundary. Searching for individual marker bytes would also find ordinary data inside a command.

| Parser step | D2 file | Q5 file |
|---|---|---|
| Check start marker | `0x343E8` | `0x343F4` |
| Shift high byte and combine low byte | `0x343FA`, `0x3441E` | `0x34406`, `0x3442A` |
| Match handler ID and call through function pointer | `0x3444A`, `0x3445E` | `0x34456`, `0x3446A` |
| Check end marker | `0x344B2` | `0x344BE` |

An offline check walked all 56 records in each build, including repeated bodies. It used the following inferred lengths in bytes, including the command byte.

| Command (hex) | 07 | 0D | 0E | 0F | 11 | 13 |
|---|---|---|---|---|---|---|
| Length | 4 | 2 | 7 | 11 | 7 | 4 |
| R2-D2 occurrences | 136 | 173 | 568 | 1194 | 25 | 50 |
| R2-Q5 occurrences | 85 | 175 | 716 | 938 | 7 | 101 |

Every record starts at zero, has nondecreasing frame values and ends exactly at its declared boundary. The totals are 1,756 frames for D2 (maximum 71 in one record) and 1,580 for Q5 (maximum 80). The [six handler pairs](R2-code-architecture.md#how-a-reaction-runs) use the nominal millisecond tick. Five roles can be identified. The final destination of effect 0F remains open. The counts for `07` include later commands within a record, so they exceed the leading-cue counts above. They do not measure actual speaker playback.

## Inventory scope

The tables describe the package versions listed above. Firmware images, raw device logs and disassembly are excluded. The candidate cue parameters describe software behavior and do not contain recorded audio.
