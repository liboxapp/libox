---
title: Decisiones del 1 de enero — sin correo confirmado, manda la última alta
status: vigente
tags: [decisiones, mvp1, cuentas, autenticacion, seguridad]
updated: 2027-01-01
description: Diego aprueba el diseño del alta de cuenta de MVP1 y cambia la decisión DA-G122 del 14/12 sobre qué pasa cuando se repite un alta sin confirmar.
---

# Decisiones del 1 de enero de 2027

Origen: Diego pidió empezar «crear cuenta y confirmar el correo» y aprobó su
[diseño](../2027-01-01-mvp1-crear-cuenta-design.md) en la sesión de código.

## Decisión de Diego

| Qué decidió | Con qué palabras | Efecto |
|---|---|---|
| Mientras el correo no esté confirmado, un alta nueva sustituye a la anterior | «Sí, apruébalo», a «¿Apruebas el diseño de crear cuenta, con la regla de que manda la última alta?» | Sustituye a parte de la decisión técnica del 14/12 (DA-G122, L3 V27 §7.3) |

## Qué cambia y qué no

- **Cambia** el alta repetida sobre un correo sin confirmar: antes se reenviaba el código de la
  primera, «coincidan o no los demás datos»; ahora la cuenta anterior se cierra y vale la nueva, con
  su contraseña, su teléfono y sus aceptaciones.
- **Cambia** lo mismo con el teléfono: el de una cuenta sin confirmar no queda ocupado.
- **Se añade** que cada código vale solo para el alta que lo pidió.
- **No cambia** el correo ya confirmado: no se toca nada y la respuesta es la misma (RN-201).
- **No cambia** el orden del alta (DA-G121) ni los límites del código (DA-G15 y DA-G42).

## Por qué

Con la regla anterior, quien registrara antes un correo ajeno dejaba puesta su contraseña. El dueño
del correo recibía el código, lo escribía y confirmaba una cuenta en la que el otro podía entrar.

## Pendiente

L3 V27 sigue diciendo lo del 14/12. La próxima emisión tiene que recoger este cambio.
