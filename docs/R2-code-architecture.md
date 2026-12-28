# How the Sphero R2 droids work

[All guides](README.md) · [Board identification](R2-D2-architecture.md) · [Signal map](R2-signal-map.svg) · [Firmware evidence](R2-firmware-report.md) · [Animation directory](R2-animation-index.csv)

The STM32 runs a motion controller, a command processor and a small animation engine. It can change stance, steer the dome and play a sequence using its own clock. A phone or PC can request a whole reaction by number. The ST application then coordinates the movements and sends requests for effects and sound.

This reconstruction covers the archived **R2-D2 7.1.86** and **R2-Q5 7.1.87** ST applications. The photographs identify the other processor as an nRF52832. We can describe traffic the ST side expects from its peer. The radio application's internal implementation remains open.

![Execution path from serial input to motor outputs](R2-execution.svg)

[Startup](#startup-and-scheduling) · [Serial link](#serial-link-and-command-routing) · [Drive](#what-happens-when-you-drive) · [Motors](#four-motors-and-two-position-inputs) · [Waddle](#stance-and-waddle) · [Animations](#how-a-reaction-runs) · [Settings](#settings-and-model-differences) · [Evidence](#how-the-reconstruction-was-checked)

## Startup and scheduling

The application vector table begins at `0x08004000`. Its first words give the initial stack pointer `0x20006268` and reset vector `0x08004C31`. The low bit marks Thumb execution. The code addresses below use the even instruction address. All addresses on this page refer to MCU memory. The older evidence tables also use offsets into the downloaded package.

1. Reset at `08004C30` calls system initialization and branches to the runtime at `08004188`. Startup restores 3,828 initialized bytes at the bottom of RAM and zeros the next 21,364 bytes. The first free address after these two ranges agrees with the initial stack pointer.
2. The runtime goes through the small branch stub at `08004190` to `080046AE`. Initialization at `0800423E` binds configuration, serial queues, motors, sensors and the animation directory. Near its end it requests battery warning, power status and position calibration.
3. The clock field holds 72,000,000. The program divides it by 1,000 and sets the SysTick reload to 71,999. This yields a nominal 1 ms interrupt. A seven-word record supplies the scheduler callbacks and divisors.
4. The interrupt updates counters and sets pending flags. The foreground code clears each flag before calling the corresponding routine. A busy loop can merge several ticks into one service call. Elapsed time and the number of service calls can therefore differ.

| Work | Q5 entry | D2 entry | What it does |
|---|---|---|---|
| Scheduler descriptor | `0801BED4` | `0801BECC` | Five Thumb pointers and divisors 1,000 and 10 |
| Scheduler loop | `0800F124` | `0800F118` | Runs the foreground step and checks three flags |
| SysTick | `0800F164` | `0800F158` | Calls `080047B4` and advances the pending flags |
| Foreground | `08004708` | same | Pumps queues, processes sensor samples when enabled and tracks loop time |
| Fast service | `0800485A` | same | Drive timer, shoulder, head, serial service and animation playback |
| Slow service | `080048B4` | same | Nominally once per second, refreshes power status and applies motor guards |
| Rare service | `080048B2` | same | Every tenth slow tick. The installed callback immediately returns |

The timing mechanisms differ. Animation uses the millisecond count at `20000134`. The shoulder and PID controllers use floating-point seconds derived from cycle counts. The drive timeout counts visits to the fast service.

## Serial link and command routing

The serial code supports the UART hypothesis. The startup path binds the endpoint at `200031F8` to the protocol state at `20000024`. Its initial selector is 1. This matters because the binary contains two parsers. The selected one recognizes `8D` for start, `D8` for end and `AB` for escaping. The transmitter applies the matching byte substitutions and a one-byte complemented sum. This is separate from the `FF` and `FE` markers inside stored animation records.

| Stage | Q5 | D2 | Evidence |
|---|---|---|---|
| USART1 setup | `0800E26C` | `0800E260` | PA9 and PA10, alternate function 7, 115200 baud |
| Receive IRQ | `0800E3F2` | `0800E3E6` | Receives one byte and routes it to the endpoint |
| Queue pump | `0800CC54` | `0800CC48` | Drains queued input in blocks of up to 64 bytes |
| Parser binding | `08008BFC` | `08008BF0` | Selector 1 installs the block parser at Q5 `08008A06` |
| Byte parser | `080087FC` | `080087F0` | Decodes framing, header fields, data and check byte |
| Packet routing | `080087CE` | `080087C2` | Internal classes 0 through 2 go to commands. Class 3 goes to reply handling |
| Command lookup | `080090A0` | `08009094` | Searches registered device tables and their command rows |
| Command dispatch | `08009152` | `08009146` | Checks eligibility and size, then calls the selected handler |
| Reply delivery | `08008FA4` | `08008F98` | Looks up pending callbacks by sequence or forwards the response |
| TX serializer | `08008CC8` | `08008CBC` | Constructs the selected serial format |
| TX queue | `0800E20A` | `0800E1FE` | Feeds DMA1 channel 4 in blocks of up to 16 bytes |

The two boards have pads marked TX and RX. The motion board's J2 is marked BLE. Together with the code this strongly supports a serial link. Its exact pin order, electrical levels and traffic during operation have yet to be measured.

The device registry at `20001D9C` can hold 64 pointers. Each device descriptor carries an ID, a row pointer and a count. Each 12-byte command row holds the command byte at +0, expected length at +2, function pointer at +4 and flags at +8. Flag mask 2 allows varying lengths. A handler result of `0x101` suppresses the ordinary immediate reply. The recovered tables contain **75 command rows and 130 diagnostic entries per build**. Several labels have multiple entries. Table membership alone does not establish Bluetooth availability.

## What happens when you drive

Device and command numbers here are decimal. A drive request, **22 / 7**, reaches Q5 `0800C34C` or D2 `0800C340`. It contains speed, a big-endian heading and flags. Headings must be below 360 and flags must fit the low three bits.

* The handler checks a shoulder readiness byte at `20000338`. If clear, it requests zero speed at the previous heading and asks for stance 1. In that branch the requested speed is discarded. The return is 8 if the stance request succeeds, otherwise 4.
* Once ready, the handler divides the speed byte by 255. The downstream function applies direction and scaling. Its reverse path limits the magnitude to 0.5. A configuration field can scale normal speed. The initialization code substitutes 75 percent for an invalid value.
* The same path arms a 3,000-count timer. When the remaining count is **below 1,000 before decrement**, the fast service clears three drive targets. At zero, an active mode is cleared and both tracks receive zero. A second counter can also stop the tracks. This explains why a single heading request and a sustained stream behave differently.
* The independent-track handler **22 / 8** expands each unsigned speed byte with `(v << 4) | (v >> 4)`. It applies direction bits, accounts for configured polarity and divides by 4,095. This takes a separate path from heading control.

### Feedback and steering

The foreground step consumes a pending sample only when motion processing is enabled. Otherwise the disabled branch stops the tracks. At Q5 `08013A56`, a three-axis sample enters the processing path. `0801534C` works with inertial data and includes diagnostic output for pitch, roll, yaw, a 3 by 3 matrix and acceleration. The exact sensor part and the full orientation filter remain open.

TIM5 and TIM2 interrupts share `08010E1C` on Q5. They use separate state blocks at `20005014` and `20005034`. The routine timestamps an event, uses timer direction and an inversion flag to sign the interval, records changes in direction and resets an age counter. The foreground estimator at `08010D6C` uses `260 / signed_interval` under stable direction. At age 25 it saves its estimate, then scales that value by `25 / age`. The estimate decays if new events stop arriving. Age counts estimator calls. This particular estimator does not establish physical units.

**The encoder order is recoverable.** TIM5 updates the left count at `200008E6`. TIM2 updates the right count at `200008E4`. The two interrupt routines and the left/right labels in the `penc` diagnostic agree in both builds. A zero-payload device 24 command 9 table entry at Q5 `08007A92` or D2 `08007A8E` appends these as two 16-bit big-endian values, left first. Whether the Nordic peer exposes that handler over BLE remains untested.

**Distance per count.** A separate routine at Q5 `08019084` or D2 `08019078` uses the configurable field `200053E2`, described by the `denc` diagnostic as micrometres per encoder tick. If zero, the code substitutes **277 µm per count**. At that value, 1,000 counts represent 27.7 cm of nominal track travel. Slip and installed calibration can change the observed distance.

Every tenth invocation this routine computes elapsed seconds from the cycle counter, takes differences of the two counters, and treats changes above 500 as possible rollover. It stores a mean magnitude at `20000EAC` and signed left and right speeds at `20000EB0` and `20000EB4`. The signed mean is multiplied by 100 and resolved into two components in Q5 `080192BA` or D2 `080192AE`. These components are consistent with centimetres per second. Opposite track directions can give a near-zero signed mean while both tracks move.

## Four motors and two position inputs

![Motor roles, timer channels and feedback inputs](R2-signal-map.svg)

The Q5 setup routine at `08007F46` constructs two 36-byte groups of timer compare-register pointers. The binder at `0800645C` copies them to RAM. The motor dispatcher at `080064DC` selects a pair from one of those groups. Separate left and right diagnostic messages identify the track order. The dome and shoulder control routines directly select channels 2 and 3. D2 has the same chain at addresses four bytes earlier.

| Channel | Role | RAM pair | Timer and outputs | Position input |
|---|---|---|---|---|
| 0 | Left track | `2000184C` | TIM3 CH1/2, PB4/PB5 | TIM5, left count |
| 1 | Right track | `20001828` | TIM12 CH2/1, PA5/PA4 | TIM2, right count |
| 2 | Dome | `20001854` | TIM19 CH3/4, PA2/PA3 | PB1, ADC input 9 |
| 3 | Shoulder | `20001830` | TIM15 CH1/2, PB14/PB15 | PB0, ADC input 8 |

The signed motor request becomes a direction and a magnitude. The selected output mode clamps the magnitude to 4,095 and writes `(4095, 4095 - magnitude)`. Reversing the direction swaps the two values. Zero demand produces equal values. This describes the timer registers. It leaves the driver's electrical state and harness routing to physical verification.

**Power limits act at two levels.** The 19 / 23 reply sets the critical latch on 3, preserves it on 2 and clears it on other values. This latch suppresses channels 0 through 2. A separate 19 / 4 reply suppresses the two tracks for states 0, 1 or 255. The shoulder has its own check before it starts a normal move. That path requires a warning value of 1. Exemption from one motor gate does not guarantee movement.

### Calibration and PID control

The ST application asks its peer for calibration using **23 / 25**. The reply routine at `080041CA` consumes four big-endian floating-point values, updates the dome and shoulder endpoints, then sends 17 / 16 with a one-byte value of 1.

| Axis | Restored low / high | RAM low / high | Q5 update | D2 update |
|---|---|---|---|---|
| Dome | 410 / 3716 | `200001E8` / `200001E4` | `08005B84` | `08005B80` |
| Shoulder | 646 / 3252 | `200002F0` / `200002EC` | `08006F54` | `08006F50` |

The restored numbers are defaults. A reply can replace them. The firmware normalizes each ADC reading as `clamp((raw - high) / (low - high), 0, 1)`. The high endpoint corresponds to zero. A dome command, **23 / 15**, accepts finite angles from −160° to +180°. It stores the requested angle and a wrapped difference relative to a heading field.

The PID routine is at Q5 `0800A33C` and D2 `0800A330`. It computes the target error and elapsed seconds, smooths a derivative term, integrates when the time parameter is at least 0.005 and clips the scaled sum to ±1. The first sample resets derivative and integral history. A later nonpositive time step returns the previous output. A same-sign check uses a strict previous magnitude **greater than** 1, so ordinary clipped output at exactly 1 will not trigger that check. The dome path calls this routine twice with the same controller pointer. The reason is unclear.

## Stance and waddle

**23 / 13** accepts values 0 through 3. The ST controller holds a phase and a separate waddle flag. Value 0 samples the present position, 1 and 2 use the two configured stance targets, and 3 starts the repeating motion.

1. Q5 `08006C2C` sets the waddle flag before trying phase 3. It schedules a deadline in seconds.
2. `08006F54` alternates between internal phases 3 and 4 when that deadline passes. The next deadline is calculated from the current time. The reported state remains 3 while waddle is active.
3. Requests 0, 1 or 2 clear the waddle flag before selecting their target. A track stop does not clear this flag. The repeating motion can therefore continue without a stream of drive commands. Loss of a Bluetooth link alone has no explicit test in this loop.
4. The normal shoulder path at `08006AEA` checks power and cooldown before it enables the controller. It sets an output deadline four seconds ahead. A failed phase request and a cleared waddle flag are separate outcomes.

**A likely stall check.** Roughly every 10 ms, `08006DF4` multiplies the normalized shoulder reading by 338.7. A value below 60 sets the drive readiness flag. In the interval above 60 and below 210, with positive controller output and movement enabled, the firmware tracks ten raw samples. If the range is below two counts, the code can request stance 1 and starts a four-second cooldown. Another setting can suppress the stance request. The thresholds and branches are visible in both builds. The interpretation as a response to a stalled mechanism is inferred.

## How a reaction runs

A **23 / 5** request reads a two-byte slot number. Values 0 through 55 set a pending flag. The bank registered at startup gives each slot a pointer and a length. The parser reads `FF`, a big-endian time in milliseconds and a sequence of typed events. `FE` ends a record at a valid boundary. The parser has space for 100 frame times.

The playback routine at Q5 `0800EA50` or D2 `0800EA44` scans for the **last frame whose time is at or before elapsed time**. It passes the selected frame index and its timestamp to the playback callbacks. If the service runs late, it can skip intermediate indices. A stop request or elapsed time greater than the computed duration calls the callbacks in cleanup mode. The normal completion path reports the animation ID with 23 / 17.

| Opcode, hex | Bytes with opcode | Q5 parse / play | D2 parse / play | Effect seen in code |
|---|---:|---|---|---|
| 07 | 4 | `0800BC54` / `0800BBD0` | `0800BC48` / `0800BBC4` | Stores a clip ID and option. Consumes the pending flag once and sends 26 / 7 with the ID and a zero option. |
| 0D | 2 | `080071A4` / `08007134` | `080071A0` / `08007130` | Stance byte passed to the stance controller |
| 0E | 7 | `08005EFC` / `08005D70` | `08005EF8` / `08005D6C` | Floating-point dome target and time span. The normalized value maps to `340 × x − 160` degrees. |
| 0F | 11 | `0800B940` / `0800B856` | `0800B934` / `0800B84A` | Forwards eight bytes and a 16-bit field inside 23 / 26. The destination effect is unresolved. |
| 11 | 7 | `0800B2D2` / `0800B020` | `0800B2C6` / `0800B014` | Floating-point heading change and time span. The controller wraps angular differences around ±180°. |
| 13 | 4 | `0800B66A` / `0800B474` | `0800B65E` / `0800B468` | Signed speed and time span. The drive path scales the interpolated value by 1/127. |

### A worked example, Q5 Alarm

Slot 7 demonstrates why the droid can react autonomously. The table shows selected encoded events. A position is a target, and the timing refers to the stored sequence. Neither is a measured physical result.

| Nominal time | Request |
|---|---|
| 0 ms | Request clip 2100, target the dome at about −29.63° over 250 ms, and queue a forwarded effect |
| 41 ms | Request stance 3, which starts waddle |
| 291 ms | Move the dome target to about −6.87° over 125 ms |
| 708 ms | Apply a signed speed target of −7/127 over 83 ms |
| 1,166 ms | Return the target speed to zero |
| 1,250 ms | Change it to +10/127 over 41 ms |

In the 0F playback branch, two elapsed-time tests require more than 2,000 and 80 ticks respectively. A pending effect can therefore be gated. Its byte pattern alone cannot identify individual lamps. In the 07 branch we can trace a request to the serial endpoint. The location of the actual audio data remains open.

## Settings and model differences

The settings code at Q5 `080143D2` and D2 `080143C6` selects a 1,024-byte block. It first checks `0803F800`, then `08003800`. Each check compares a value calculated over the first 1,020 bytes with the final word. The backup branch can restore the primary copy. If neither validates, the firmware constructs defaults and attempts to save them. These operations are described from code only.

The active copy starts at `20005140`. Migration at `08004FBE` branches on a version field and contains a path to version `0x88`. Distinct assignments in both builds show why hard-coding one motion profile for every droid would be misleading.

| RAM field | Default constructor at `08004D52` | Values in migration branches |
|---|---:|---:|
| Waddle interval, `200053C8` | 0.60 s | 0.45 s |
| Stance 1 / 2 targets, `200053CC` and `200053D0` | 0 / 234.88 | 3 / 230 |
| Waddle phases 3 / 4, `200053D4` and `200053D8` | 275 / 335 | 296 / 323 |

The numbers are internal setpoints. Migration paths depend on the previous settings version. Neither column reports the contents of a particular droid. Calibration replies are a separate source of variation.

Both applications have the same recovered command and diagnostic table sizes, scheduler layout and motor bindings. Their animation content differs substantially. The [directory](R2-animation-index.csv) identifies which slot bodies repeat, including several Q5 slots that share the Laugh sequence.

## How the reconstruction was checked

The [package inventory](Droid-firmware-sources.csv) provides source versions and hashes. Both ST packages are 237,568 bytes. They store 2 KiB blocks in a different order from application memory. The working layout uses a vector-table anchor, matching code across builds, relative calls, literal pointers and consecutive animation records. The scatter tables at Q5 `0802285C` and D2 `080231D4` provide an independent check on the reconstructed addresses. Adjacent animation records and the 112 existing body hashes agree. Hashes check consistency with the inventory. They do not prove that the bytes installed on any individual unit are identical.

| Offline result | R2-D2 | R2-Q5 |
|---|---:|---:|
| ST application | 7.1.86 | 7.1.87 |
| Function entries in final listing | 899 | 899 |
| Instructions checked against package bytes | 29,628 | 29,630 |
| Direct call graph edges recovered | 1,390 | 1,390 |
| Animation slots | 56 | 56 |
| Frames / events | 1,756 / 2,146 | 1,580 / 2,022 |

Ghidra produced pseudo-C for each indexed entry. A second decoder, Capstone, agreed on the length of every listed instruction. Function totals include small branch stubs, library routines and default interrupt handlers. The scheduler entry and its backward branch were merged into a single loop after inspecting the instructions. Decompiler types, floating-point argument recovery, indirect calls and switch boundaries still require caution. Matching bytes cannot establish complete code coverage.

**Remaining gaps.** The current evidence cannot establish the exact Nordic application logic, BLE stack, audio storage and decoding, lamp assignments, battery voltage thresholds, full inertial filter, actual installed settings or bootloader behavior. A passive time-correlated measurement of the board link would test the message routing and timing. Physical continuity checks would associate the labelled pads with connector pins. The analysis used archived files only and sent no commands to a droid.

### Reference material

The [STM32F373xx datasheet](https://www.st.com/resource/en/datasheet/stm32f373cc.pdf) supplies the alternate functions and pin numbering. The [ST device header](https://github.com/STMicroelectronics/cmsis-device-f3/blob/master/Include/stm32f373xc.h) supplies the peripheral and interrupt names. Motor roles, timing, message paths and example events come from the firmware analysis. The [board notes](R2-D2-architecture.md) and [package report](R2-firmware-report.md) distinguish the physical evidence from software observations.
