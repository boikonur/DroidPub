# R2-D2 board identification

[Droid Pub](../README.md) · [All guides](README.md) · [Open app](https://boikonur.github.io/DroidPub/)

[Functional diagram](R2-D2-hardware.svg)

The reference photos are excluded from this source distribution. Their board revisions have not been independently matched to the D2 unit. The app read 7.0.101 on the primary processor and 7.1.86 on the secondary. The [archive](Droid-firmware-sources.md) assigns those versions to Nordic and ST respectively.

## Motion path

The first photo shows U2 marked STM32 F373C… in a 48-lead package. The suffix is ambiguous. The [STM32F373 datasheet](https://www.st.com/resource/en/datasheet/stm32f373rb.pdf) documents PWM timers and analog inputs suitable for motor control and position sensing. The exact GPIO mapping, clock rate and control algorithm remain unknown.

The annotation identifies U1 and U4 as TI DRV8833. The [driver datasheet](https://www.ti.com/lit/ds/symlink/drv8833.pdf) describes two H-bridges per chip. Two chips can drive four independent brushed motors. Position or speed control would require feedback outside those bridges. The [published teardown](https://www.eeworldonline.com/teardown-inside-spheros-r2-d2-toy/) reports magnetic encoders in the tracks and potentiometers for dome and stance. The stance motor also deploys the center foot through a cam.

J3 HEAD makes the STM board the leading candidate for dome rotation. Dome lighting is separate. The photo does not identify which processor drives the LEDs. J2 is a candidate for the multiwire inter-board harness based on its location and wire colors. The opposite endpoint and signal assignments remain unverified. Both ST application images contain USART1 configuration consistent with 115200 baud. Routing to J2 remains unverified. See [the firmware report](R2-firmware-report.md).

## Power and audio

Photo 2 shows the battery harness entering J4 on the power board. The yellow lead could carry temperature or identification information. Its purpose cannot be assigned from color. The teardown places the radio, speaker amplifier and charging circuit together. Its suggestion that external flash stores audio remains speculative.

## Best next evidence

1. A face-on macro of the radio board showing the Nordic marking, antenna, memory and amplifier.
2. Both ends of the multicolor harness in the same frame, including connector labels and pin-one indicators.
3. The reverse side of the motor board and an unobstructed view of the right-hand connectors to identify the stance harness.

The [FCC filing](https://fccid.io/SXOR201/Internal-Photos/Internal-Photos-3480106) lists internal photos for R201. The circuit and block diagrams are listed as metadata only. This map does not establish a wiring pinout or programming interface.


## STM32 peripheral mapping

[Signal map and file offsets](R2-signal-map.svg) · [ST pin and alternate function tables](https://www.st.com/resource/en/datasheet/stm32f373rb.pdf)

The D2 and Q5 images agree on four timer pairs and two analog inputs. The 115200 baud USART1 setup supports the UART hypothesis. The connector pins, peer and motor assignments still need physical verification. The Q5 layout is inferred from the matching tables and has not been traced. A matching peripheral layout cannot establish that swapping boards caused the sound cutoff.

## Battery state on Q5

The archived Q5 ST 7.1.87 image references OneOrTwoCells/Slave/battery.c at file offset 0x1DACC. At 0x14C7A it requests device 19 command 23. The reply handler at 0x14C44 sets a flag on 3, leaves it unchanged on 2 and clears it on other values. Code at 0x14D08 labels 1, 2 and 3 as OK, LOW and CRITICAL. A separate query at 0x14CD2 uses command 4. These are firmware file offsets, not flash addresses.

Droid Pub reads command 3 in hundredths of a volt, command 4 for power state and command 23 for the separate warning. The 3.65 float at 0x2B17C is loaded at 0x2B048 into a configuration field. Its purpose remains unconfirmed. Neither a voltage cutoff nor a white LED pattern was established. The archived Nordic app was not readable as plain code.

## Revision 4 findings

[Full firmware investigation](R2-firmware-report.md) · [Motor restriction and voltage warning](R2-battery-flow.svg) · [Animations and audio](R2-animation-flow.svg)

Both ST builds select PA9 TX and PA10 RX on alternate function 7. The physical connector routing remains unresolved. The separate Critical flag suppresses three logical motor outputs. No white LED fault pattern has been identified.
