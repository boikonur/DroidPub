# R2-D2 and R2-Q5 board identification

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

[Functional diagram](R2-D2-hardware.svg) · [STM32 signal map](R2-signal-map.svg) · [Firmware evidence](R2-firmware-report.md)

![Radio and motion boards, their connectors and the probable serial link](R2-D2-hardware.svg)

## What the photos establish

The photographs show one board pair. The PCB numbers below identify the photographed hardware. They do not establish which droid supplied either board, especially after a swap. The board value `3` returned over Bluetooth is a separate identifier. Reference designators such as U2 start again on each board.

| Board | Chip and marking | Package | Flash | RAM |
|---|---|---|---|---|
| Radio and power · `001950-D` | U1 · Nordic **nRF52832** · `N52832` / `QFAAB0` | QFN48 | 512 KiB | 64 KiB |
| Motion · `002111-E` | U2 · ST **STM32F373CCT6** · `STM32` / `F373CCT6` | LQFP48 | 256 KiB | 32 KiB |

Nordic's [revision matrix](https://docs.nordicsemi.com/r/bundle/comp_matrix_nrf52832/page/comp/nrf52832/ic_revision_overview.html) maps `QF` to the package and `AA` to the larger memory option. The visible `B0` fits production revision 1. The [nRF52832](https://www.nordicsemi.com/Products/nRF52832) uses a 64 MHz Cortex-M4 with an FPU. The [STM32F373 datasheet](https://www.st.com/resource/en/datasheet/stm32f373cc.pdf) specifies a Cortex-M4 with an FPU rated up to 72 MHz. The board's actual ST clock setting has not been measured.

## The probable UART link

The motor board has a connector marked **J2 BLE**. Both boards have separate `TX` and `RX` test pads. Both ST applications configure USART1 at 115200 baud on PA9 and PA10 with alternate function 7. These are pins 30 and 31 of the photographed LQFP48. See the [serial setup and firmware offsets](R2-firmware-report.md#st-serial-interface-and-motion).

Together these observations support a serial link between the two processors. The photographs do not show continuity from the pads to the chips or which radio connector mates with J2. The presence of a harness in J6 alone does not establish its destination. The [ST parser](R2-code-architecture.md#serial-link-and-command-routing) shows how the application frames packets. Wire order, signal levels and actual traffic still need measurement.

## Motion path

| Connector on 002111-E | Likely function | Supporting labels on reverse |
|---|---|---|
| J1 LEFT | Left track | `LO1`, `LO2`, `ENL1`, `ENL2` |
| J5 RIGHT | Right track | `RO1`, `RO2`, `ENR1`, `ENR2` |
| J3 HEAD | Dome rotation and position | `HO1`, `HO2`, `HPOT` |
| J4 SHDR | Shoulder tilt and center foot | `SO1`, `SO2`, `SPOT` |

These are label groups, not a connector pinout. The [R2-D2 teardown](https://www.eeworldonline.com/teardown-inside-spheros-r2-d2-toy/) reports track encoders and two position potentiometers. A cam couples shoulder tilt to the center foot. Earlier annotations identify U1 and U4 as TI DRV8833 drivers. The [TI datasheet](https://www.ti.com/lit/ds/symlink/drv8833.pdf) describes two H-bridges per driver. The new photos do not resolve their chip markings independently.

## Power and audio

On `001950-D`, the antenna is marked `ANT1`. The reverse has `VBAT`, `VUSB`, `VDD` and `GND` pads. An earlier installed view shows the battery harness entering J4. The yellow lead's role is unknown.

| Radio board labels | What they tell us |
|---|---|
| `HOLO`, `WHITE`, `R1/G1/B1`, `R2/G2/B2` | Separate light-related labels support a distinction between the dome motor and lighting. They do not identify the cause of the projector flash. |
| `CS`, `SCLK`, `MOSI`, `MISO` | Consistent with SPI. The eight-pin U2 is a candidate for external storage. Its exact part number, bus destination and contents remain unverified. |
| `SWDIO`, `SWCLK` | Both boards have these debug labels. The markings give no information about read access. |

The teardown reports Winbond flash and an audio amplifier on the radio board. It proposes that the flash holds sound clips. The photos cannot confirm that assignment. In the earlier comparison the same direct request for clip 1950 finished on R2-D2 and cut off on R2-Q5. The comparison does not locate the fault or establish that a swapped motor board caused it. These findings do not justify a firmware write.

## Best next evidence

1. A view of both ends of the J2 cable in place would identify the radio-side connector.
2. A sharp, obliquely lit view of **U2 on 001950-D** would help identify the eight-pin device. **U2 on 002111-E** is the STM32.
3. A passive timing comparison of a complete and interrupted clip could distinguish a second command from a failure during playback. No bus capture has established this yet.

## STM32 peripheral mapping

The [signal map](R2-signal-map.svg) shows the four timer pairs and two analog inputs present in both firmware builds. The [code paths](R2-code-architecture.md#four-motors-and-two-position-inputs) assign TIM3 to the left track, TIM12 to the right track, TIM19 to the dome and TIM15 to the shoulder. The dome reads PB1 and the shoulder reads PB0. A continuity check would connect those firmware assignments to the physical `HPOT` and `SPOT` pads.

## Battery state on Q5

The archived Q5 ST 7.1.87 image references OneOrTwoCells/Slave/battery.c at file offset 0x1DACC. At 0x14C7A it requests device 19 command 23. The reply handler at 0x14C44 sets a flag on 3, leaves it unchanged on 2 and clears it on other values. Code at 0x14D08 labels 1, 2 and 3 as OK, LOW and CRITICAL. A separate query at 0x14CD2 uses command 4. These are firmware file offsets, not flash addresses.

Droid Pub reads command 3 in hundredths of a volt, command 4 for power state and command 23 for the separate warning. The 3.65 float at 0x2B17C is loaded at 0x2B048 into a configuration field. Its purpose remains unconfirmed. Neither a voltage cutoff nor a white LED pattern was established. The archived Nordic app was not readable as plain code.

[Motor restriction and voltage warning](R2-battery-flow.svg) · [Animations and audio](R2-animation-flow.svg)

[Internal photos from the R201 FCC filing](https://fccid.io/SXOR201/Internal-Photos/Internal-Photos-3480106)
