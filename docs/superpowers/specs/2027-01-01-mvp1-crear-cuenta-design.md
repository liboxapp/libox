---
title: MVP1 — crear cuenta y confirmar el correo
status: aprobado
tags: [libox, mvp1, cuentas, datos-personales, cifrado, go, nextjs, diseno]
updated: 2027-01-01
description: Diseño corto del alta de una persona - correo, teléfono, fecha de nacimiento y contraseña, código para confirmar el correo y datos personales cifrados.
---

# MVP1: crear cuenta y confirmar el correo

Diseño de la sesión de código, aprobado por Diego el 01/01/2027
([registro](c1-l3-v8/decisiones-2027-01-01.md)). Sigue el orden que fijó el
[diseño del ingreso](2026-12-30-mvp1-inicio-sesion-design.md). L3, PRD y OpenAPI son los del
paquete rev12 (L3 V27, PRD V28, OpenAPI V22), fuera del repositorio.

## Para qué

Hoy las cuentas vienen de la semilla: nadie puede crear la suya. Con esto, una persona se
registra, confirma su correo con un código e ingresa.

## Qué entra

- Página `/crear-cuenta`, con enlace desde `/ingresar`, y página del código.
- Rutas `POST /auth/register` y `POST /auth/verify-contact` del contrato V22, y una para
  pedir otro código, que el contrato no tiene.
- Correo, teléfono y fecha de nacimiento cifrados, con huella para buscar repetidos.
- Rechazo del menor de edad, con su evento de riesgo (RN-119).

**Fuera, para después:** confirmar el teléfono por SMS, recuperar y cambiar la contraseña,
registrar el segundo factor, Supabase y AWS reales, y las cuentas del personal (RN-06-quaterdecies).

## Lo que ya está decidido

Son decisiones de Diego del 14/12, en la L3. Este diseño las sigue:

- **Claves.** Viven en AWS KMS. En `dev`, los proveedores son simulados (§0.3).
- **Cifrado.** AES-256-GCM, atado a la tabla, la columna y la fila; huella HMAC con una clave
  por dato (§0.4).
- **Respuesta.** Siempre la misma, exista o no la cuenta, y nunca antes de un segundo (§8.2).
- **Orden.** Se anota el intento, se crea la identidad en el proveedor y, en una sola
  transacción, la cuenta con sus aceptaciones. Si algo falla en medio, se deshace.
- **Código.** Vale 10 minutos y 5 intentos; otro, a los 60 segundos y hasta 5 por hora (§7.3).

## Quien registra un correo que no es suyo

La L3 (§7.3, DA-G122) dice que, si el correo ya tiene un alta sin confirmar, se reenvía el
código «coincidan o no los demás datos». Eso deja un hueco: alguien registra el correo de Ana
con su propia contraseña; Ana se registra después, recibe el código y lo escribe; la cuenta
queda confirmada con la contraseña del otro, que puede entrar.

| Forma | A favor | En contra |
|---|---|---|
| A. Como dice la L3: manda la primera alta | No cambia el canon | Deja el hueco |
| **B. Manda la última alta** (elegida) | Quien confirma entra siempre con la contraseña que escribió; un correo sin confirmar no queda ocupado | Cambia DA-G122; la base cierra la cuenta sustituida |
| C. La cuenta no existe hasta confirmar | No deja cuentas a medias | Cambia más: el orden del alta, el caso UC-139 y la tabla de intentos, que guardaría datos personales |

Con B, mientras el correo no se confirme, un alta nueva con ese correo o ese teléfono sustituye
a la anterior, y cada código vale solo con el `challenge_id` de su alta. Una cuenta sin confirmar
no puede ingresar, así que al cerrarla no se pierde nada. Con el correo ya confirmado, rige lo de
la L3: no se toca nada y se responde igual.

## Piezas

```text
navegador ──▶ Next ──▶ servicio Go ──▶ base (intento, cuenta, aceptaciones)
                          │  └──▶ claves (simuladas en local; AWS KMS después)
                          └──▶ proveedor (simulado en local; Supabase después)
```

- **`backend/internal/pii`**: cifra, descifra y calcula huellas, con la biblioteca estándar de
  Go. Las claves llegan por una interfaz. La de local usa claves de ensayo, a la vista en el
  repositorio, y solo arranca en local y en el entorno de pruebas.
- **`backend/internal/auth`**: crea la identidad sin mandar correo, pide el código cuando la
  cuenta ya está guardada y borra la identidad si el alta no termina.
- **Proveedor simulado**: gana crear, borrar, mandar código y comprobarlo. No envía correos: el
  código es el de ensayo, y la página lo dice. Guarda las cuentas nuevas en una tabla suya, en el
  esquema `local_auth` de la semilla, con la contraseña resumida: en memoria se perderían cada vez
  que el entorno de pruebas se duerme. No van en `local_owner`, que se quita antes de copiar la base a
  Supabase.
- **Semilla**: las cuentas de ensayo pasan a llevar huellas hechas con la misma clave, para que
  un correo repetido se note, y se añade una política de privacidad de ensayo.
- **Datos inventados**: con el proveedor simulado solo se admiten correos `@libox.test`, para que
  nadie deje un correo de verdad en el entorno de pruebas. La página lo avisa.

## Las pantallas

```text
Crea tu cuenta                           Confirma tu correo
Correo               [____________]      Te enviamos un código de 6 dígitos.
Celular         +51  [____________]      Código  [______]
Fecha de nacimiento  [__/__/____]        [ Confirmar ]
Contraseña           [____________]      Enviar otro código
  12 caracteres como mínimo
[ ] Acepto los términos de uso           ¿No te llega? Mira el correo no deseado.
[ ] Acepto la política de privacidad     Si ya tenías cuenta, ingresa.
[ Crear cuenta ]
```

- El código correcto lleva a `/ingresar`, con «Tu correo está confirmado. Ingresa».
- Un código malo, vencido, agotado o de un alta sustituida da el mismo mensaje.
- A un menor se le dice «Debes ser mayor de edad para usar Libox». La edad mínima sale de la
  configuración del mercado, no del código.
- Quien cerró la página sin confirmar vuelve a crear la cuenta con el mismo correo. `/ingresar`
  lo explica a todos por igual, sin decir si esa cuenta existe.

## Lo que hay que pedir a la base

Los nombres son orientativos. Los límites y la ejecución única son suyos; el servicio solo llama.

| Operación | Qué hace |
|---|---|
| Leer requisitos | Edad mínima, zona horaria y documentos vigentes que exige registrarse |
| Empezar | Con las huellas, abre el intento y dice si se crea, se sustituye o no se hace nada; aplica los 60 segundos y los 5 por hora |
| Anotar la identidad | Guarda la del proveedor en el intento |
| Completar | Cuenta, dispositivo, aceptaciones y auditoría en una transacción; cierra la sustituida, o las dos si el correo y el teléfono eran de altas distintas |
| Deshacer | Marca el intento como compensado |
| Usar un intento de código | Cuenta hasta 5 y mira los 10 minutos; devuelve el correo cifrado |
| Confirmar | Marca el correo como confirmado y lo audita |
| Pedir otro código | Comprueba los límites y devuelve el correo cifrado. Si el alta no existe, el servicio responde igual |
| Anotar un rechazo | Evento de riesgo por menor de edad, o por correo o teléfono repetido |

El contador de intentos va en la base porque Supabase no lo lleva: en su código público, leído
el 01/01/2027, la comprobación del código mira si coincide y si venció, no cuántas veces se probó.

## Cómo se prueba

- **Go, sin base:** cifrar y descifrar; un valor movido a otra fila o columna no se abre; huella
  igual con mayúsculas y espacios; ninguna línea del registro lleva correo, teléfono ni fecha.
- **Go, con base:** alta nueva, repetida, sustituida, dos a la vez, fallo en cada paso, y el
  caso de Ana: el código de un alta no confirma otra.
- **De punta a punta:** crear, confirmar e ingresar; menor de edad; correo ya usado; código malo.
- **Tiempo:** 100 altas nuevas y 100 repetidas, con medianas a 50 ms como mucho (§8.2).

## Límites

- **El teléfono queda sin confirmar.** El PRD (§2.2) pide los dos contactos confirmados. En el
  entorno de pruebas se sigue sin él; antes de abrir al público hace falta el SMS. Hasta
  entonces, quien confirme su correo puede ocupar un teléfono ajeno.
- **El resultado de un alta puede dejar ver si un celular tiene cuenta,** aunque la respuesta sea la
  misma. Se resuelve cuando el celular se confirme por SMS y sea entonces cuando se mire si se repite.
- Alguien puede gastar los 5 envíos por hora de un correo ajeno y retrasar a su dueño.
- Sin tareas programadas, un alta a medias se limpia cuando alguien repite ese correo.
- No se avisa al titular de que otra persona intentó registrarse con su correo: no hay envío.
- La base cambia, así que Diego tendrá que volver a cargar la del entorno de pruebas.
- Los textos legales siguen siendo de ensayo `[LEGAL→ABOGADO]`. El PRD pide además inscribir el
  banco de datos personales antes de abrir el registro al público.
- Para usar Supabase y AWS de verdad faltan sus cuentas, una biblioteca para KMS y la tabla de
  claves de datos. Con Supabase hay que comprobar que pedir el código funciona con una identidad
  creada sin correo.
