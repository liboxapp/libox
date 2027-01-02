---
title: MVP1 en local — levantarlo y probarlo
status: borrador
tags: [mvp1, desarrollo, pruebas]
updated: 2027-01-01
description: Cómo levantar MVP1 en tu máquina, qué pulsar desde el alta de un organizador hasta el primer boleto pagado, qué órdenes lo prueban y qué es simulado.
---

# MVP1 en local

Un organizador se da de alta, lo activan, prepara su primer sorteo, se publica y alguien compra un
boleto, todo desde la pantalla. Diseños:
[organizador](../superpowers/specs/2026-12-26-mvp1-organizador-design.md),
[sorteo](../superpowers/specs/2026-12-26-mvp1-sorteo-design.md),
[pantallas del sorteo](../superpowers/specs/2026-12-27-mvp1-pantallas-sorteo-design.md),
[cola del personal](../superpowers/specs/2026-12-28-mvp1-cola-personal-design.md),
[inicio de sesión](../superpowers/specs/2026-12-30-mvp1-inicio-sesion-design.md),
[crear cuenta](../superpowers/specs/2027-01-01-mvp1-crear-cuenta-design.md), y lecturas
[del sorteo](../superpowers/specs/2026-12-27-mvp1-lecturas-sorteo-design.md) y
[de la compra](../superpowers/specs/2026-12-27-mvp1-lecturas-compra-design.md).

## Qué hace falta

- Docker en marcha, Go 1.26 o posterior, Node y Python 3.
- La carpeta `Cowork station` con el esquema, que **no está en el repositorio**. La ruta
  es la del Mac de Diego (`local/stack.py`); en otro, dila con `LIBOX_MET` y `LIBOX_REV12`.
- La primera vez, las dependencias y el navegador de las pruebas:

```bash
npm ci
```

```bash
npx playwright install chromium
```

## Verlo

```bash
make local
```

Abre `http://localhost:3000/organizadores`. Te pide ingresar: pulsa una de las «Cuentas de ensayo», que
rellena el correo y la contraseña, y luego «Ingresar». Al personal le pide además un código; «Usar el código
de ensayo» lo rellena. Para cambiar de persona, «Salir», arriba a la derecha. Todas las pestañas comparten la
sesión: si sales en una, o entras con otra cuenta, las demás no hacen nada, te lo dicen y guardan lo escrito.

1. **Rosa Quispe · Titular:** pulsa «Dar de alta un organizador», registra la verificación con
   «Pasa», escribe el nombre comercial, pulsa «Dar de alta» y después «Presentar expediente». Desde ahí,
   la ficha dice a quién le toca y tiene el botón «Entrar con otra cuenta».
2. **Carmen Salas · Cumplimiento:** escribe el motivo, de al menos 10 caracteres, y pulsa
   «Aprobar expediente».
3. **Jorge Paredes · Riesgo:** lo mismo con «Activar organizador». El estado pasa a «Activo». También puede
   Inés Cárdenas, la superadministradora.
4. **Rosa, otra vez:** en la ficha aparece «Crear sorteo». Rellena el premio, el título, lo que quiere
   recibir y el precio del boleto. Al crearlo se abre su página, con las cuentas y los pasos que faltan.
   Escribe las bases, acepta la declaración jurada y envía el sorteo a revisión.
5. **Lo que sigue lo hacen otros.** En cada paso la página dice a quién le toca y tiene un botón, «Entrar
   con otra cuenta», que después te devuelve al sorteo: Patricia añade el precio de dos comercios, aprueba el valor y lo pasa a
   Legal; Hugo da por pasada la revisión, y Nadia publica. Los tres tienen además «Sorteos por revisar», en la
   lista de organizadores, con lo que espera su paso. Inés Cárdenas, superadministradora, ve todos y no resuelve ninguno.
6. **Elena Rojas · Compradora:** desde la página del sorteo, «Ver la página pública» y «Comprar boletos».
   Entra como Elena, registra la verificación, acepta el documento que falta, reserva y paga. El cobro es simulado. Al acabar ves tus números, y en «Mis
   boletos», los de todos tus sorteos.

**Una cuenta tuya:** en «Ingresar», pulsa «Crear cuenta». Inventa un correo que termine en `@libox.test` y un celular de
9 números que empiece por 9, distinto en cada cuenta. El código no llega a ningún sitio: lo rellena «Usar el código de ensayo».
Con ella entras y ves tus boletos, pero todavía no puedes comprar ni dar de alta un organizador ([por qué](mvp1-pendientes.md)).

Para no quedarte a medias, busca precios parecidos al valor declarado. Con un premio de más de S/ 1,000, la
web no deja crear el sorteo.
El sorteo se retoma desde la ficha de su organizador, y la compra, desde su dirección, aunque cierres la
pestaña. Una vez publicado, cualquiera lo encuentra en la portada, y de ahí llega a su página y a la compra.

«Sorteos Huamán» ya viene con el expediente presentado, para empezar en el paso 2. Ctrl-C lo para
todo y **borra la base**: cada arranque empieza de cero.

## Probarlo

| Orden | Qué comprueba |
|---|---|
| `make e2e` | El recorrido en el navegador contra la base real, y los rechazos. Usa su propia base |
| `make e2e ARGS=raffle-screen.spec.ts` | Las pantallas del sorteo, también con respuestas perdidas y con el mercado suspendido |
| `make e2e ARGS=raffle.spec.ts` | El sorteo por el servicio, del borrador al boleto pagado, y sus tres rechazos |
| `make e2e ARGS=session.spec.ts` | Ingresar, el código del personal, salir, y lo que pasa cuando la sesión vence |
| `make e2e ARGS=account.spec.ts` | Crear una cuenta, confirmarla y entrar; menores, correo ya usado, y quién se queda un correo repetido |
| `make e2e ARGS=sign-up.spec.ts` | El alta del organizador y la aprobación del expediente cuando se corta la red |
| `make e2e ARGS="-g Risk"` | Solo las pruebas cuyo título contiene «Risk» |
| `make check` | El arranque local, el servicio Go con la base, y la web: build, tipos, lint y pruebas |

`make local` y `make e2e` pueden correr a la vez. Dos `make e2e` no: el segundo se niega.
`make check` y `make e2e` van uno detrás del otro, porque compilan la web en la misma carpeta.

## El camino del sorteo

Las trece rutas de los pasos están en el diseño del sorteo, y las que leen, en los de lecturas; `e2e/raffle.spec.ts` recorre los
pasos en orden y sirve de ejemplo. Además de los de arriba, tienen cuenta Julia Ccori y Tomás Vega (titulares), Patricia
Rivas (Valoración), Hugo Salinas (Legal), Nadia Flores (Moderación), Inés Cárdenas (superadministradora) y Elena Rojas (compradora).

`local/seed_market.sql` abre el mercado con lo mínimo: premios nuevos, ventas de uno a 30 días,
comisión del nivel de entrada y tarjeta de crédito como único medio de pago.

## Qué es simulado

- **El proveedor de acceso:** un programa del repositorio (`backend/cmd/localauth`) responde como Supabase Auth,
  con las cuentas de `local/fixtures.json`, que tienen una contraseña a la vista, y las que se creen, que guarda en la
  base con su contraseña resumida. No envía correos. Igual que el servicio, solo arranca en local o en el [entorno de pruebas](entorno-de-pruebas.md), y solo escucha en su máquina.
- **La verificación de identidad:** el resultado se elige en la pantalla.
- **El cobro:** no hay proveedor. Una ruta local lo abre, otra lo comprueba si ya estaba abierto y otra hace de
  aviso de que se cobró.
- **Los documentos legales:** son textos de ensayo, también la plantilla de las bases. `[LEGAL→ABOGADO]`
- **El cifrado:** lo que escribe una cuenta nueva se cifra con claves de ensayo que están en el repositorio, y las demás
  columnas cifradas guardan un byte de prueba. No pongas datos de personas reales.

Lo que falta para usarlo de verdad está en [qué quedó fuera](mvp1-pendientes.md).

## Si no arranca

- **«el puerto … está ocupado»:** otro programa usa el 3000, el 8080, el 8090 o el 55417.
- **«ya hay una ejecución abierta»:** hay otro `make local` en marcha; ciérralo con Ctrl-C.
- **«no existe LIBOX_MET» o «LIBOX_REV12»:** pon en esa variable la ruta de la carpeta.
