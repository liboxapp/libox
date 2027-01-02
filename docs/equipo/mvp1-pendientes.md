---
title: MVP1 — qué quedó fuera
status: borrador
tags: [mvp1, pendientes]
updated: 2027-01-01
description: Lo que MVP1 no hace todavía, qué le falta a cada cosa y de quién depende.
---

# MVP1: qué quedó fuera

MVP1 funciona con datos ficticios, en tu máquina ([cómo probarlo](mvp1-local.md)) o en internet con una clave
([entorno de pruebas](entorno-de-pruebas.md)). Esto falta para que lo use alguien de verdad.

| Qué falta | Qué necesita | De quién depende |
|---|---|---|
| **Identidad de una cuenta nueva.** Quien crea su cuenta entra, pero no puede verificar su identidad, así que no compra ni da de alta un organizador: la base no deja al servicio anotar su documento. Las de la semilla ya lo traen (BUG-044) | Una operación que lo anote y suba el nivel de la cuenta | Diego: base |
| **Compras a medias.** El personal no tiene una lista de las de todos los sorteos | Quién la mira y una consulta nueva | Diego |
| **Sorteos que no salen de la cola.** Los que valen algo muy distinto de los precios encontrados se quedan en valoración, entre los primeros. También los de más de S/ 1.000, que la web ya no deja crear y el servicio sí | Una operación que los saque de ahí | Diego: base |
| **Nombre legal del organizador.** El alta solo pide el comercial, que es el público. Como el legal no puede quedar vacío, recibe el mismo texto, y la base lo fija al presentar el expediente | Pedirlo en el alta, o antes de presentar el expediente | Diego |
| **Expediente rechazado o vencido.** El servicio deja al titular presentar otro, pero la ficha no le enseña el botón ni le dice qué hacer. Hoy la aplicación no tiene cómo rechazar uno | Enseñar otra vez «Presentar expediente» cuando se pueda rechazar | Diego |
| **Cambiar el nombre comercial.** Se escribe en el alta y ninguna ruta lo cambia. Con el organizador activo, la base tampoco deja a la aplicación, por dos permisos de lectura que faltan y no por una regla; suspendido, sí, y sin dejar rastro del cambio | Si queda fijo al activar o hace falta una operación | Diego |
| **Nombres comerciales repetidos.** Dos organizadores pueden llamarse igual, o uno llamarse «Libox», y ese nombre es público | Qué nombres no se admiten y quién lo mira | Diego y Adrián |
| **Organizador suspendido.** No puede publicar, pero lo que ya publicó se sigue vendiendo: la base no mira al organizador al reservar ni al cobrar. Hoy solo lo suspende el sistema, si vence su expediente | Qué pasa con sus sorteos publicados | Adrián |
| **Textos legales.** Los términos, la política de privacidad, el reglamento, la declaración jurada y la plantilla de las bases son de ensayo: se aceptan sin leer un texto `[LEGAL→ABOGADO]` | El texto de cada uno y dónde guardarlo | El abogado y Diego |
| **Cobro.** El aviso del proveedor lo hace una ruta local | Contrato con el proveedor, su webhook autenticado y dos operaciones que la base no tiene: anotar el cobro que el proveedor rechaza y anotar una devolución | Diego |
| **Dinero sin boleto.** Si entra un cobro con el mercado suspendido, consta el dinero y no se emite boleto. Queda como error en el registro del servicio, y quien compró lo ve en la página de su compra, sin el motivo | Quién lo mira y cómo se devuelve | Diego y Adrián |
| **Coste del envío.** Lo paga quien gana, y la página dice que no se informa cuánto cuesta. El PRD (RN-18) pide enseñar el rango por zona antes de comprar | Que crear o publicar el sorteo guarde los rangos | Diego: base |
| **Probabilidad.** El PRD (PU-03) la pide junto al precio y los boletos. La página da los vendidos y el total, sin calcularla | Cómo se expresa mientras se siguen vendiendo | Adrián |
| **Premios de más de S/ 1.000.** La base los rechaza al aprobarlos, y la web, al crear el sorteo | Las bandas siguientes de valoración | Diego: módulo de valoración |
| **Verificación de identidad.** El resultado se elige en la pantalla | Proveedor contratado y su integración | Diego y el proveedor |
| **Inicio de sesión de verdad.** Ya se entra con correo, contraseña y, el personal, un código, pero contra un proveedor simulado | Un proyecto de Supabase con sus claves, y repetir las pruebas contra él | Diego |
| **Cuentas congeladas, restringidas o bloqueadas por minoría de edad.** Pueden entrar, aunque el diseño aprobado decía que no: el PRD (RN-151) dice que congelar no impide reclamar premios, recibir reembolsos ni disponer del saldo. Lo prohibido lo rechaza cada operación | Dejarlo así o cerrarles el paso | Diego; la minoría de edad, además, `[LEGAL→ABOGADO]` |
| **Cuentas.** Se crean y se confirman con un código, pero el correo no sale. Nadie puede recuperar la contraseña, dar de alta el segundo paso ni cerrar sus otras sesiones | Las pantallas y rutas de cada cosa, y quien envíe los correos | Diego |
| **Celular sin confirmar.** El PRD (§2.2) pide confirmar también el celular. Hasta entonces, quien confirma su correo puede ocupar un número ajeno | Quien envíe los SMS, y su pantalla | Diego |
| **Abrir el alta al público.** Hoy solo admite correos inventados `@libox.test`, y ningún límite mira desde dónde se pide | Un límite por origen, inscribir el banco de datos personales `[LEGAL→ABOGADO]` y quitar esa condición | Diego y el abogado |
| **Cifrado.** El correo, el celular y la fecha de nacimiento de una cuenta nueva se cifran con claves que están en el repositorio. Los demás campos cifrados llevan un byte de prueba | Un KMS y quién guarda las claves | Diego |
| **Idempotencia.** Dos envíos del expediente a la vez pueden dejar dos expedientes | Código de una zona sin generación asistida | Diego, a mano |
| **Contrato V22.** Seis huecos en el [organizador](../superpowers/specs/2026-12-26-mvp1-organizador-design.md#huecos-del-contrato-v22) y cuatro en el [sorteo](../superpowers/specs/2026-12-26-mvp1-sorteo-design.md#huecos-del-contrato-v22) | Una versión nueva del contrato | Diego y Adrián |
| **Esquema.** La base se arma con carpetas que no están en el repositorio, así que esto solo arranca donde estén | Integrar el esquema como migraciones | Diego: D1 |
| **Despliegue.** El [entorno de pruebas](entorno-de-pruebas.md) no cuenta: lleva acceso, cobro e identidad simulados | Lo anterior, y subir Next.js (abajo) | Diego |
| **Tablas que se parten por fechas.** Doce guardan lo de cada mes en su parte, y ningún programa crea las siguientes: a los tres meses de cargar la base, rechazan lo nuevo | Un trabajo que las cree | Diego |

- **Hora de cierre.** Lo público y «Mis boletos» la enseñan con las pausas del sorteo sumadas, y durante una pausa la
  callan. No se ha visto con una pausa de verdad: ninguna operación de MVP1 pausa un sorteo. El tiempo con el mercado suspendido no se suma.
- **Lista del organizador.** Da el estado que tiene el sorteo, sin mirar el mercado ni la hora de cierre con las
  pausas: con el mercado suspendido dice «A la venta», y la página del sorteo, «Sin venta ahora». La consulta 2 no
  trae esos dos datos.
- **Mercado suspendido.** La portada sale vacía y no dice por qué; la página de cada sorteo sí. La página de compra
  no ofrece un pago que no daría boletos.
- **Cobros que entran sin boletos.** La base ensaya la compra antes de abrir el cobro: si no daría boletos, no lo
  abre. Un cobro que ya estaba abierto se comprueba otra vez antes de cobrarlo. La base lo dio por verificado el
  31/12/2026, a falta de que Diego lo confirme. No ensaya los asientos ni la emisión: si fallaran, la aprobación
  falla entera y no anota el cobro. El dinero todavía puede entrar sin boletos en dos casos, y la página lo dice y
  pide no pagar otra vez:
  - Algo cambia entre abrir el cobro y aprobarlo: el mercado, el sorteo, la persona, o la reserva, que vence con la
    venta ya cerrada. Con un proveedor real hará falta un margen antes de ese vencimiento.
  - La misma persona abre dos cobros a la vez, y los dos juntos pasan de un límite. Cada comprobación cuenta lo ya
    pagado, no lo que está por cobrarse. Lo decide Diego.
- **Un cobro abierto cuya reserva venció.** Antes se podía pagar, con la venta abierta, y daba boletos si cabían.
  Ahora la base lo rechaza y ninguna operación de MVP1 lo cierra. La página lo explica. Mientras siga abierto, esa
  persona no puede reservar otros boletos en el mismo sorteo: si el cobro viejo entrara tarde, tendría las dos
  compras. Si puede reservar otra vez lo decide Diego.
- **Renovar la sesión.** Dos cosas se apoyan en cómo se comporta Supabase, y en local solo las hace el simulado: que
  acepte el testigo anterior al vigente, y que con dos renovaciones a la vez responda un conflicto, que no cierra la
  sesión. Se comprueban con el proyecto de verdad.
- **Autoexclusión sin fecha de fin.** A quien se autoexcluyó se le dice qué puede hacer todavía, pero no hasta
  cuándo dura, como pide L3 V27 §8.2: la aplicación no puede leer esa tabla y falta una consulta de la base (Diego).
  Si su cobro ya había entrado, la pantalla solo dice que no hubo boletos. Reclamar premios y disponer del saldo no
  tienen pantalla todavía. Ninguna operación de MVP1 deja hoy a nadie autoexcluido.
- **La base de las sesiones.** Sus tres operaciones, abrir, comprobar y cerrar, constan verificadas el 31/12/2026, a
  falta de que Diego las confirme.
- **El alta, sin límite por origen.** La base cuenta por correo y por celular: un envío por minuto y cinco por hora.
  Alguien puede gastar los de un correo ajeno y retrasar a su dueño, y cada rechazo de un menor escribe un evento de riesgo.
- **El minuto entre dos códigos** cuenta desde que empieza el alta, así que entre los dos envíos pasa algo menos. Hay
  que comprobar con Supabase que su propio mínimo no rechace el segundo.
- **Altas a medias.** Sin tareas programadas, la que se corta se limpia cuando alguien repite ese correo. Si la base
  no puede dar uno de los pasos que siguen a la respuesta, se repite una vez y después se deja como está. Si el servicio
  se para mientras termina una, queda un aviso en el registro.
- **Correo o celular que ya tiene cuenta.** Quien lo escribe ve lo mismo que los demás y su código no vale. A su titular
  no se le avisa: no hay envío de correos. Si la base falla al anotarlo, la respuesta es un error y no la de
  siempre. Es raro, y Diego tiene que decidir si se queda así.
- **El suelo de un segundo** iguala lo que tardan las tres respuestas del alta. Se espera cinco segundos como
  mucho a que el proveedor diga si un código vale, y su fallo da la misma respuesta. Si tarda entre uno y cinco, se
  nota: con Supabase hay que medirlo. Si el código vale, cerrar la sesión que abre el proveedor puede sumar otros cinco.
- **Identidades que no se pueden borrar.** El alta se deshace igual, y la siguiente con ese correo vuelve a intentarlo.
  La base solo recuerda las 20 últimas: con más altas seguidas sin poder borrar, ese correo se quedaría sin poder usarse.
- **Saber si un celular tiene cuenta.** El resultado de un alta puede dejarlo ver. Se resuelve al confirmar el celular por
  SMS, y hay que resolverlo antes de abrir al público.
- **Nombre de una cuenta nueva.** No se pide, y la cabecera dice «Tu cuenta».
- **Sesiones por inactividad.** La base cierra la del personal a los 15 minutos y las demás a los 30. Lo prueba la
  batería de la base, que mueve el reloj; aquí se prueba que el cierre queda guardado aunque se responda que no.
- **Cerrar la sesión en el proveedor.** Cuando la base da una por cerrada, el servicio se lo pide una vez. L3 §7.3
  pide además reintentarlo con una tarea programada, y todavía no hay tareas programadas. Con la sesión cerrada en
  la base no se entra, aunque la del proveedor siga abierta. Al salir con el testigo de acceso ya vencido, el
  proveedor no lo acepta y su sesión sigue: queda un aviso en el registro, y se cierra si alguien intenta renovarla.
- **Reutilización sin testigo de acceso.** Si alguien presenta un testigo de renovación ya usado y no manda además el
  de acceso, nada dice de qué sesión es: el proveedor corta la suya, pero la de la base sigue abierta hasta que venza
  y no queda evento de riesgo, solo un aviso en el registro. La web manda siempre los dos.
- **Reutilización con el testigo de acceso de otra persona.** El proveedor no dice de qué sesión era el testigo ya
  usado, así que se cierra la del testigo de acceso que llega con él. Quien tenga uno firmado de otra persona puede
  dejarle un evento de riesgo que no es suyo. Echarla ya podía: para salir basta ese testigo.
- **Personal con varios subroles.** Actúa con el primero que da la base, por orden alfabético: si hacía falta otro,
  la base lo rechaza. En la semilla nadie tiene dos.
- **Salir con el servicio caído** borra la sesión de este navegador, pero no avisa de que en el servicio sigue
  abierta hasta que venza.
- **Los tres sellos de la portada** afirman cosas que hoy no se comprueban: la prueba criptográfica de cada
  sorteo, el RUC activo y las pasarelas reguladas. El texto es de Adrián `[LEGAL→ABOGADO]`.
- **Un corte de conexión al salir o al cambiar de cuenta** cambia la página por la de error. Si la conexión no ha
  vuelto, sus botones acaban en la de error del navegador. Los formularios del ingreso, el alta, la ficha, el sorteo y la
  compra aguantan el corte sin salir de la página y conservan lo escrito, menos la contraseña y el código.
  Si en otra pestaña entró otra persona, la página pasa a ser la suya y el formulario empieza vacío.
  Si la conexión vuelve y se corta otra vez mientras la página se vuelve a leer, sale la de error del navegador.

## Antes de desplegar: subir Next.js

La 16.3.0, que ya estaba en `main`, tiene avisos críticos y altos en `npm audit` (26/12/2026). Los
críticos afectan a funciones que `src/` no usa, como `next/og` y `use cache`, o al optimizador de
imágenes, que no se ha comprobado. Uno alto sí toca a MVP1: con GHSA-p3m5-59mp-jv5r, una petición
preparada puede bloquear el servidor si la aplicación tiene Server Actions, y MVP1 añade las
primeras. En local solo escucha en tu máquina, y en el entorno de pruebas nada llega a Next.js sin la clave. Los avisos llegan hasta la 16.4.4; la última
publicada es la 16.5.3.

## Lo que las pruebas no cubren

- La página de compra y la pública con la venta en pausa, agotada, terminada o cancelada, y con una reserva
  vencida: ninguna prueba lleva la base ahí. Lo que enseñan se prueba con datos preparados.
- Dos reservas vivas a la vez: la página evita la segunda, y lo que enseñaría se prueba con datos preparados.
  Si dos pestañas envían en el mismo instante, la base hace las dos.
- Boletos anulados o devueltos en «Mis boletos», y más de 1.000: ninguna operación de hoy los deja así.
- Un aviso de cobro sobre un pago devuelto, cancelado o en disputa: ninguna operación de hoy lleva un pago
  a esos estados. Lo que queda en el registro se prueba con el rechazo simulado.
- Una arista apagada de verdad: ninguna prueba apaga aristas. El registro del defecto se prueba con
  el rechazo simulado.
- Un titular retirado, o un miembro que no es titular: la base no deja al servicio crear el caso, y las
  pruebas no escriben como dueño. Se podrá probar cuando exista la operación que retira miembros.
