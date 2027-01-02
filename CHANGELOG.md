# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Releases are automated with [release-please](https://github.com/googleapis/release-please)
from [Conventional Commits](https://www.conventionalcommits.org/).

## [0.1.1](https://github.com/liboxapp/libox/compare/v0.1.0...v0.1.1) (2027-01-02)


### Features

* **api:** leer de la base el catálogo y cada sorteo por su dirección ([ee98128](https://github.com/liboxapp/libox/commit/ee981287300526b99871b8bcb7648dfc24f00958))
* **api:** leer el sorteo, su valoración y los de un organizador ([e686a58](https://github.com/liboxapp/libox/commit/e686a58fff5cb38233792b5b86cd124d01f648ac))
* **api:** leer la compra, los boletos y lo que falta por aceptar ([3451b66](https://github.com/liboxapp/libox/commit/3451b663d09368e24145806aa6f62ce8a6367e89))
* **api:** preparar la ruta pública de los sorteos a la venta ([1bece37](https://github.com/liboxapp/libox/commit/1bece37b0fc1853f93cb4cc9d809be221e760566))
* **app:** componentes de progreso, cuenta regresiva y tarjeta de rifa ([66bb827](https://github.com/liboxapp/libox/commit/66bb82767b6a159b932f6ca85c1a26ab716e9139))
* **app:** datos mock de 12 rifas en 5 categorías con estados variados ([5476f11](https://github.com/liboxapp/libox/commit/5476f1143e4dc1acfb39ec3d1404fb65548856b7))
* **app:** design tokens derivados del VIES, tipografías y layout base ([8527c3e](https://github.com/liboxapp/libox/commit/8527c3ea1f133721585bd885113ae5fd85a83b5b))
* **app:** detalle de rifa con selector de tickets, estado finalizado y 404 ([0c304ae](https://github.com/liboxapp/libox/commit/0c304ae180ca0726d4b389521344ab7ecb1be0e0))
* **app:** formato de moneda es-PE desde céntimos con TDD ([0cc70e4](https://github.com/liboxapp/libox/commit/0cc70e433ba7f282d4166595087a56edd9eb326d))
* **app:** header y footer del sitio con lockup y disclaimer legal placeholder ([25585fe](https://github.com/liboxapp/libox/commit/25585fe548f0351167b267e655b647dcc8a9e1b3))
* **app:** home con hero, sellos de confianza y catálogo filtrable ([2aeee45](https://github.com/liboxapp/libox/commit/2aeee451225352a3b5660e347d1d3046e22b998a))
* **app:** logo provisional según el VIES e ilustraciones de premios por categoría ([d12a4f2](https://github.com/liboxapp/libox/commit/d12a4f2cb305f160147ea9e357f5015ec33eae00))
* **app:** tipos y lógica pura del dominio de rifas con TDD ([6cbbb51](https://github.com/liboxapp/libox/commit/6cbbb51e2345f2db319fd8fc92a08fd52bf164d9))
* **auth:** crear, confirmar y borrar identidades en el proveedor ([d2cf677](https://github.com/liboxapp/libox/commit/d2cf677f8d47f50d9018a6cb33b2130b61df9224))
* **auth:** guardar en la base las cuentas del proveedor simulado ([b8605cf](https://github.com/liboxapp/libox/commit/b8605cf94b676ab2076bbbc5ff9eee771c0f7b19))
* **backend:** abrir el entorno de pruebas detrás de una clave ([ed7dbe5](https://github.com/liboxapp/libox/commit/ed7dbe5ccd0d49a376d23eb298e3c5f453400101))
* **backend:** añadir un proveedor de acceso simulado para local ([1e16bea](https://github.com/liboxapp/libox/commit/1e16bea9cc713b73cdae0328260d26d5937e385e))
* **backend:** cifrar los datos personales y calcular sus huellas ([f026883](https://github.com/liboxapp/libox/commit/f026883dd98a968785ede337cbccf132e6ea3bea))
* **backend:** comprobar quién está detrás de cada petición ([4b37ab3](https://github.com/liboxapp/libox/commit/4b37ab35b125bdc0a7ff4556da8025a0583ca864))
* **backend:** dar la cola de revisión del personal ([83bf3ce](https://github.com/liboxapp/libox/commit/83bf3ce60c162d453c996fdf248811352ba11ebc))
* **backend:** exigir una sesión en cada ruta privada ([f84bb2f](https://github.com/liboxapp/libox/commit/f84bb2f4f39dfce0884d68aafa6a4bb91acb1efe))
* **backend:** guardar el nombre comercial del organizador en su campo ([66bc1b1](https://github.com/liboxapp/libox/commit/66bc1b14533fd2c9bd4dc5e013db0cab7bf3804e))
* **backend:** guardar las sesiones en la base ([85c1b20](https://github.com/liboxapp/libox/commit/85c1b20f26a30418dc53c130ebdfebbf95c90670))
* **backoffice:** añadir las pantallas de alta, expediente y activación de un organizador ([1a0228d](https://github.com/liboxapp/libox/commit/1a0228d9237cf07335357b18f1567f6d553b3bbc))
* **backoffice:** exponer por HTTP el alta, el KYB y la activación de un organizador ([38c62e7](https://github.com/liboxapp/libox/commit/38c62e74a329f02a67626a0defb0ccc7d740fa15))
* **backoffice:** llevar un organizador de alta a «Activo» contra la base real ([c008e98](https://github.com/liboxapp/libox/commit/c008e98d3598bfd5b443d21148eeae61fd767ffb))
* comprobar un cobro abierto antes de cobrarlo ([3611581](https://github.com/liboxapp/libox/commit/36115812471005810fb2f75286eb8542db82dabe))
* **deploy:** añadir la imagen y la receta de Render ([25c8e09](https://github.com/liboxapp/libox/commit/25c8e09efc23dbea71c12cb551f35c9f4a68944c))
* **harness:** activa la auditoría compartida de Libox ([53f360f](https://github.com/liboxapp/libox/commit/53f360f011ca48d6a964c5be7c18c19bff5660f0))
* **harness:** dejar que el agente integre sus PR con pruebas ([0743aac](https://github.com/liboxapp/libox/commit/0743aac5a2e41d8f11ad367f4a9b73500f16f9b5))
* **harness:** impedir que un agente integre o apruebe un PR (guard B5) ([7cacf74](https://github.com/liboxapp/libox/commit/7cacf740e0f5ccfa3f8af0a72739bbdcbfdd0859))
* **httpapi:** abrir las rutas para crear cuenta y confirmar el correo ([2e1f4ad](https://github.com/liboxapp/libox/commit/2e1f4adb97f5f60c254bf669f1bb339b6a7a5d11))
* **infra:** consolidar candidato C1 y validar contratos y SQL ([1bcee98](https://github.com/liboxapp/libox/commit/1bcee98c35a4a91ecd9b8925ed099004d57fd98d))
* **infra:** integrar decisiones aprobadas de C1 ([d7c88b6](https://github.com/liboxapp/libox/commit/d7c88b632126859b55fccaf6c4df19de2cf87261))
* **infra:** levantar en local la base de MVP1 con su semilla ([6b7ecc4](https://github.com/liboxapp/libox/commit/6b7ecc4a003d0f8dccc23dd4b0273999f2718e7c))
* **local:** cargar en Supabase la base de pruebas ([19bc654](https://github.com/liboxapp/libox/commit/19bc65475b8ce44c2ff6a235f0d1d67ef32eb64c))
* **local:** crear y confirmar cuentas en el acceso simulado ([b2b69e5](https://github.com/liboxapp/libox/commit/b2b69e5b0d015d6106785babc77b02ef3e89fb86))
* **local:** sembrar el mercado abierto y el personal de un sorteo ([16029f0](https://github.com/liboxapp/libox/commit/16029f0c395134faaa6961d447eec6041ae65175))
* **os-ia:** agentes Libox en Opus — redactor de docs, auditor de corpus y revisor de PR ([b0dbed4](https://github.com/liboxapp/libox/commit/b0dbed4f0eabdbdc17be69823d0e71e9921bda6d))
* **os-ia:** estado del OS al inicio de sesión (rama, freeze ASS-002, verify_corpus) ([dc2a1f8](https://github.com/liboxapp/libox/commit/dc2a1f85094e3872c5e8e64ee28ba48aa6a6c9ad))
* **os-ia:** guard de Bash — co-autoría, push a main, CD-10 y correo de la org ([8e7cc02](https://github.com/liboxapp/libox/commit/8e7cc02ce8576d83cd3410a47079afd62edc0668))
* **os-ia:** guard de edición — canon in-place, scaffold congelado y naming legacy ([4955b34](https://github.com/liboxapp/libox/commit/4955b34e18c4390600c0aba90fc678746cb13320))
* **os-ia:** skills Libox — versionar doc del canon, registrar hallazgo, outline-sync y PR ([ac615dc](https://github.com/liboxapp/libox/commit/ac615dcbdd07a8f18f86d49b3d0b61c819fb753d))
* **sandbox:** dar a la web la dirección de quien llama ([a9f57bc](https://github.com/liboxapp/libox/commit/a9f57bcc352e5ae68181a09beb0319a1e5664687))
* **signup:** crear cuentas en la base y poder entrar con ellas ([5be7abe](https://github.com/liboxapp/libox/commit/5be7abe34534065853c6335eb2fca9463189705b))
* **signup:** dar de alta a una persona y confirmar su correo ([1372335](https://github.com/liboxapp/libox/commit/137233581a84abedc400d92ae9d4f05859635aba))
* **sorteos:** llevar un sorteo hasta el primer boleto pagado ([b38a995](https://github.com/liboxapp/libox/commit/b38a99551d4a6d113b2d445541be22df021c4646))
* **web:** avisar de que la página siguiente está en camino ([bab8806](https://github.com/liboxapp/libox/commit/bab88061e94cb5a978f3ee44f1838f59824294d1))
* **web:** crear un sorteo desde la ficha del organizador ([ddfbfd2](https://github.com/liboxapp/libox/commit/ddfbfd23e71e2441f965a845c18cb94bb81f62c4))
* **web:** decir el premio antes de pagar ([0fee18b](https://github.com/liboxapp/libox/commit/0fee18b92790ee739071825c40ace5b573ecf7f7))
* **web:** decir quién organiza cada sorteo ([8acd30e](https://github.com/liboxapp/libox/commit/8acd30e19a11399fec6299ce1f04c38a9ac9b2df))
* **web:** enseñar al personal los sorteos por revisar ([406e373](https://github.com/liboxapp/libox/commit/406e37300b9c432dd64db2758b91f1a8980301e2))
* **web:** enseñar cómo va la venta a quien gestiona el sorteo ([cd1e16c](https://github.com/liboxapp/libox/commit/cd1e16cf6618796b9046a39a17d8288ab6d3fc61))
* **web:** enseñar sorteos reales en la portada y en su página pública ([7042673](https://github.com/liboxapp/libox/commit/704267387bc0fea7a428bf8ca62f290e48ab60df))
* **web:** ingresar con una cuenta en vez de elegir quién actúa ([137cc21](https://github.com/liboxapp/libox/commit/137cc21d2315980e83c4cd3d1b943a7eec075300))
* **web:** pedir los datos de una cuenta nueva y su código ([135e70c](https://github.com/liboxapp/libox/commit/135e70c5948b664d44aafb0616c8a75aac4f1c06))
* **web:** reconocer el entorno de pruebas ([1173f13](https://github.com/liboxapp/libox/commit/1173f13c78d86e2266210a601e01ecdb7d44e78c))
* **web:** recorrer el sorteo en pantalla hasta el primer boleto pagado ([7d857ad](https://github.com/liboxapp/libox/commit/7d857ad9dc71d90aa7ccc1906620771f97acc349))
* **web:** seguir los tokens de L4 en todas las pantallas ([023fd2c](https://github.com/liboxapp/libox/commit/023fd2cb15f97706482f8d6556434650da35b528))
* **web:** seguir un sorteo sin depender de la pestaña ([a20b596](https://github.com/liboxapp/libox/commit/a20b5961744c76967a16d582d18edb830b804820))
* **web:** seguir una compra desde la base y ver los boletos ([7ba5c84](https://github.com/liboxapp/libox/commit/7ba5c842252da57b6fd6b0d060e88fc4eef139f3))


### Bug Fixes

* **api:** seguir la segunda versión de las lecturas ([3a758dd](https://github.com/liboxapp/libox/commit/3a758dd5def36e8ff2cbe76ba2c1f459ee50b1ac))
* **app:** alinea el gradiente del isotipo con el arte congelado del VIES ([7134222](https://github.com/liboxapp/libox/commit/71342220c136fbbae1c174dc5b97b0cf18ca480d))
* **app:** anuncia el subtotal como región viva en el selector de tickets ([a058764](https://github.com/liboxapp/libox/commit/a0587645d202fafbc58b05160e726b4dd825291e))
* **app:** aplica Manrope e Instrument Sans y sube los objetivos táctiles a 44 px ([1a4deaa](https://github.com/liboxapp/libox/commit/1a4deaa3c0042dba2cc8e173f2fb1375eb28f153))
* **app:** pulido post-review — countdown accesible, escape NBSP y comentarios exactos ([6b6e972](https://github.com/liboxapp/libox/commit/6b6e97221daadf8541b71742e463ff40bbda821c))
* **app:** restaura el cableado de la fuente sans tras el init de shadcn ([f90c764](https://github.com/liboxapp/libox/commit/f90c7643c8c6dbcf8a904615c207b76705887688))
* **audit:** aislar snapshots y conservar informes para A4 ([d1b492f](https://github.com/liboxapp/libox/commit/d1b492f62daee15e79b8de18143dac9198c440c8))
* **auth:** tardar lo mismo al entrar con un correo que no existe ([90bbcba](https://github.com/liboxapp/libox/commit/90bbcbada20e5a6dafa452d75d55b9af3d07d176))
* **backend:** cerrar una sesión solo con la identidad de su dueño ([80905ec](https://github.com/liboxapp/libox/commit/80905ec3472d6cd66ec23f055a7c8013b5664746))
* **backend:** no dar por terminada una sesión que el proveedor no dio por terminada ([5ce20ec](https://github.com/liboxapp/libox/commit/5ce20ecd134b7c4b702772f779a96524bdbda929))
* **backend:** no dejar abierta una sesión reutilizada si la base va lenta ([39dfa14](https://github.com/liboxapp/libox/commit/39dfa1496efc68a9451e2c02520333cdacf26143))
* **backend:** responder a quien se autoexcluyó con el código del contrato ([0772e9d](https://github.com/liboxapp/libox/commit/0772e9dcfab99afe5959d83472082ecd803e5f84))
* **backoffice:** atender solo a localhost y probar lo que la base debe conservar ([ed713b3](https://github.com/liboxapp/libox/commit/ed713b3547c93b50716c77b60f5037126d76dbd7))
* **backoffice:** decir la verdad a quien no puede presentar el expediente ([402756c](https://github.com/liboxapp/libox/commit/402756cf3645a66e790329eb0dcab47795906f34))
* **backoffice:** rechazar nombres comerciales con caracteres invisibles ([cc1d1a4](https://github.com/liboxapp/libox/commit/cc1d1a4a92397cd9d3809ad5c62cca81dd9f06fc))
* **backoffice:** recuperar la ficha al volver a quien sí puede verla ([a504dde](https://github.com/liboxapp/libox/commit/a504dde91ebd31c3feb08ee4328ebc93fb75c36e))
* **ci:** fix plan links and relax markdownlint rules for green CI ([dd68834](https://github.com/liboxapp/libox/commit/dd688348727ba158add0cc65f4a73ef3230b5c28))
* **ci:** point outline-sync at liboxapp instance and guard map coverage ([bdf7d1a](https://github.com/liboxapp/libox/commit/bdf7d1ab6412a8d5bccf19eb0a08bae15b7fa68e))
* **ci:** reevalúa la política al cambiar la base del PR ([57baede](https://github.com/liboxapp/libox/commit/57baeded6b6fae27de2375fce7378e515dd4a4bc))
* **docs:** repara los enlaces relativos tras la mudanza a docs/archive ([b54f27d](https://github.com/liboxapp/libox/commit/b54f27da47ece9190644da80927b7e494e385c3a))
* **docs:** rewrap criteria sentence that markdownlint parsed as a list ([3063f62](https://github.com/liboxapp/libox/commit/3063f62fcad55dd4fdc125926f416e8887c27efa))
* **harness:** cerrar el fallo abierto de guard_bash ante un error de análisis ([74b99cd](https://github.com/liboxapp/libox/commit/74b99cde9c95b0b56844302a75f39eea812cbe01))
* **harness:** decir en los mensajes de E2 y E4 lo que de verdad funciona ([5066106](https://github.com/liboxapp/libox/commit/5066106f99f410b2336cdc36deb1c57a36d5a24d))
* **harness:** endurecer guards de rutas y comandos para A3 ([f1122e6](https://github.com/liboxapp/libox/commit/f1122e6bdb2a87ef0853b20a4321e7af7cfe0ffa))
* **harness:** extender E4 a .github, team_digest y las reglas hookify ([aef7b9f](https://github.com/liboxapp/libox/commit/aef7b9f77d92f7bf8b6246365207a32186591fea))
* **harness:** fijar dependencias y acotar entradas externas en A5 ([d9de06c](https://github.com/liboxapp/libox/commit/d9de06c3567d16b3b7b05019e08d550c8c6d7566))
* **harness:** informar la rama de la sesión en el estado de inicio ([c1bcce9](https://github.com/liboxapp/libox/commit/c1bcce9d6ce55e227efe7071689e4b800eef850f))
* **harness:** retirar «TypeScript ratificado» del mensaje de E2 ([10d597d](https://github.com/liboxapp/libox/commit/10d597de11bad2ba3a97d392b9c0061aa21c41fd))
* **infra:** alinear atestación y requisitos sensibles de C1 ([c762b6d](https://github.com/liboxapp/libox/commit/c762b6dacc8662223792af6cb2f04211bbbc97a5))
* **infra:** no borrar la base de otra ejecución que arranque durante la espera ([552e4e7](https://github.com/liboxapp/libox/commit/552e4e7412fa50d2b0818a55cf2838f9fa4c54c4))
* **infra:** no dejar contenedores vivos ni pisar otra ejecución ([5645675](https://github.com/liboxapp/libox/commit/5645675cc4971b1768727adf90b7727ccb09356b))
* **infra:** no dejar la base ni los procesos vivos al cerrar la vista previa ([4025adf](https://github.com/liboxapp/libox/commit/4025adf31130ff958cc1590f21816eeb815c02ee))
* **infra:** servir la web compilada en make local ([8f23a70](https://github.com/liboxapp/libox/commit/8f23a707e96b3e0100de7dd624a5f0306e431dc2))
* **local:** abrir el mercado también la última noche del mes ([51dc0ea](https://github.com/liboxapp/libox/commit/51dc0eab114e8e171de0a273f025a14af27e5afe))
* **local:** no borrar la base de otra ejecución al limpiar ([d0b618b](https://github.com/liboxapp/libox/commit/d0b618bb4c4c0327c0836acff6b26975b99ecb20))
* **local:** pedir la contraseña con la dirección que hoy enseña Supabase ([9bd14a1](https://github.com/liboxapp/libox/commit/9bd14a1bd167fb317c65bfeb1463b3650dba7d32))
* **local:** usar los nombres que hoy enseña Supabase al crear el proyecto ([274a263](https://github.com/liboxapp/libox/commit/274a263811ed8e99f2a12015ceefbd51b4f5d888))
* **os-ia:** el guard E1 también protege artefactos versionados con guion (-V&lt;n&gt;) ([f2e1249](https://github.com/liboxapp/libox/commit/f2e124904d5bc88ddda2147686d83ab9124666da))
* **os-ia:** el guard E3 bloquea con allowlist — la decisión "ask" no protege en modo auto ([191e409](https://github.com/liboxapp/libox/commit/191e409b5e2e8629659f0f52840f7dd80944a675))
* **os-ia:** el guard permite el commit si verify_corpus.py no puede ejecutarse ([66d9722](https://github.com/liboxapp/libox/commit/66d97222b2c128682cff504abb34e69dab6d4d31))
* **os-ia:** registrar-hallazgo no manda editar el canon — el backlog de cambio vive en el doc 20 ([42b4fd6](https://github.com/liboxapp/libox/commit/42b4fd64c56cecdf70850329166a8fbbc12df1bb))
* **outline:** correct plan path in sync map and collection name in script ([aa7d03c](https://github.com/liboxapp/libox/commit/aa7d03c2368bd6300245c95afdf5c90d97b1e9e2))
* **sandbox:** apagarse sin error aunque quede una conexión en silencio ([9360ffd](https://github.com/liboxapp/libox/commit/9360ffd788355d0c8058a608b060f62485eec083))
* **sandbox:** dar tiempo al servicio para terminar las altas al pararse ([7d4cd56](https://github.com/liboxapp/libox/commit/7d4cd5664b4f21fe3ec285cf1ca6663ab5f31674))
* **signup:** decir cuánto falta para pedir otro código ([4bc8de2](https://github.com/liboxapp/libox/commit/4bc8de2a0833c22d93cc181aad71d551646731d5))
* **signup:** no borrar la identidad si la base no llegó a contestar ([8496794](https://github.com/liboxapp/libox/commit/84967947891a8201788184e6990d0d4d7878bed5))
* **signup:** no borrar nunca la identidad de un alta completada ([6a90920](https://github.com/liboxapp/libox/commit/6a90920ddeee4c84b6ba7876ea68a8b3c0eca8f1))
* **signup:** no dar por deshecho lo que se perdió en el intermediario de la base ([e988fed](https://github.com/liboxapp/libox/commit/e988fed36e264e4075c11e79338385b0044b47c6))
* **signup:** poner un plazo a la comprobación de un código ([5af91b5](https://github.com/liboxapp/libox/commit/5af91b5f100d435d45ceaa16c9ba77ccd27edea7))
* **signup:** que cada alta deshaga solo su propio intento ([5248c4b](https://github.com/liboxapp/libox/commit/5248c4bfb6a9f0d5759144a3c3971456d1b8e453))
* **signup:** repetir el paso que la base no pudo dar, sin borrar nada ([6862e6b](https://github.com/liboxapp/libox/commit/6862e6ba203e31d5006d1c12a98cf30c781b0abd))
* **signup:** repetir también Deshacer y recuperar una prueba ([38c3baf](https://github.com/liboxapp/libox/commit/38c3baff69ccd7d30021a16e0229b56a5a9f6945))
* **signup:** seguir el quinto borrador del contrato de la base ([ea50a76](https://github.com/liboxapp/libox/commit/ea50a7648b8d4311aa3e37aeb4b432abcc382336))
* **sorteos:** cerrar lo que vio la revisión del servicio ([c5ef0ed](https://github.com/liboxapp/libox/commit/c5ef0edd09bfb9fab9af465fd3cb8dd660b4559a))
* **sorteos:** dejar rastro de todo aviso de cobro que no se entiende ([0c21098](https://github.com/liboxapp/libox/commit/0c2109874275a2d0e0ec4b05ceb9c39915e9c912))
* **web:** apagar el modo local también en Render ([9d062c1](https://github.com/liboxapp/libox/commit/9d062c100e8d73ecbb442c3e0d8a5ca1bc84e64b))
* **web:** callar la hora de cierre en pausa y no esperar por el enlace ([8b45070](https://github.com/liboxapp/libox/commit/8b45070cb4dc27efad60d8692a70197f5907d037))
* **web:** cargar de nuevo los sorteos desde la página de error ([7e5f039](https://github.com/liboxapp/libox/commit/7e5f039af1d6a67ef46ad466e895ef9269529752))
* **web:** cerrar los detalles de la segunda revisión del cobro ([755f70a](https://github.com/liboxapp/libox/commit/755f70a7f4e3bf30d4067a376222785e167cd403))
* **web:** cerrar los detalles de la segunda revisión del ingreso ([6975430](https://github.com/liboxapp/libox/commit/697543027a7a499159ac5c83685091d9da051f9b))
* **web:** comparar las bases con las que se empezó a escribir ([c9290c4](https://github.com/liboxapp/libox/commit/c9290c44269b572f144d9f823c8685a865dea6d6))
* **web:** conservar lo escrito al crear la cuenta y decir qué revisar ([5c32c3f](https://github.com/liboxapp/libox/commit/5c32c3fe2fbaac6e3c6285caa11a12f4e6ba056e))
* **web:** conservar lo escrito cuando la sesión vence a medio formulario ([89c51b2](https://github.com/liboxapp/libox/commit/89c51b268937b50aae4943d908c31928c53b6082))
* **web:** conservar lo escrito cuando se pierde la respuesta ([31caf6b](https://github.com/liboxapp/libox/commit/31caf6ba3d5d2d54b70bfecaa50c314fac2dba68))
* **web:** dar salida a la página de error general ([4dec359](https://github.com/liboxapp/libox/commit/4dec359fc749e3eca5c9bc4f7cee729fb898fdaf))
* **web:** decir cada error junto a su campo, y todos a la vez ([cdaa9bd](https://github.com/liboxapp/libox/commit/cdaa9bd284c35c1a8de5a5af1a32735f1dfd1190))
* **web:** decir de cada compra lo que pasó con ella ([b23c4f0](https://github.com/liboxapp/libox/commit/b23c4f076ab890760eff058c4f27b947aafde53c))
* **web:** decir en cada sorteo solo lo que todavía es cierto ([6b169ee](https://github.com/liboxapp/libox/commit/6b169ee0575575382d5ec4bc7227438ea3fbaa5f))
* **web:** decir en español que una página falló ([70683b8](https://github.com/liboxapp/libox/commit/70683b818e0df245f81d415d37cab10537f320ea))
* **web:** decir lo mismo de la venta en gestión y en compra ([7c7e7e1](https://github.com/liboxapp/libox/commit/7c7e7e171cabf364c2661946624c5815a8954d22))
* **web:** decir que no se cobró nada cuando la base rechaza el cobro ([c769937](https://github.com/liboxapp/libox/commit/c76993712917e39c9737edb01ef2bcdbb904591f))
* **web:** decir qué premio se revisa a quien lo revisa ([2f88164](https://github.com/liboxapp/libox/commit/2f881644bc3fea889707fad05dc39e827b5fec19))
* **web:** distinguir el filtro elegido sin tocar su foco ([d68ce4c](https://github.com/liboxapp/libox/commit/d68ce4c93fc01f251a08adec511648f3d8e9922a))
* **web:** enseñar cada paso del organizador solo a quien le toca ([363b21d](https://github.com/liboxapp/libox/commit/363b21d7162d00947bf26c9094d0c1bdf41a08b1))
* **web:** enseñar en la portada y en cada sorteo quién ha ingresado ([70fab1d](https://github.com/liboxapp/libox/commit/70fab1dc16bd8b351e7c3195341a996a79068b7a))
* **web:** mandar el alta a un titular y cerrar lo que vio la revisión ([645514c](https://github.com/liboxapp/libox/commit/645514cd2b2abf5b110762ecc964a1e8ed5d6677))
* **web:** mantener en duda lo que un reenvío no aclara ([0195e68](https://github.com/liboxapp/libox/commit/0195e68e302e90becd2665776b292a77efb0ac0f))
* **web:** no actuar desde una pestaña que muestra a otra persona ([af111fc](https://github.com/liboxapp/libox/commit/af111fc406bbdb1215c92c4202ee00c29bc45c05))
* **web:** no contradecirse cuando la venta para ([03a7ceb](https://github.com/liboxapp/libox/commit/03a7cebdedb2e113f81a4e431f13352aaa8fd984))
* **web:** no dar por hecho un paso distinto del enviado ([3f670a8](https://github.com/liboxapp/libox/commit/3f670a8cfa7cd21792182fc016ef87fd7a1aaf33))
* **web:** no decir que se revirtió un cobro que se ganó ([f6f308b](https://github.com/liboxapp/libox/commit/f6f308bd09c33457252814b0576825e9bfd062df))
* **web:** no dejar crear un sorteo que nadie podrá aprobar ([4d67c7b](https://github.com/liboxapp/libox/commit/4d67c7be39ad0d38f1f0958399db06a6580843f9))
* **web:** no enviar bases que la página no enseñó ([3a6f8af](https://github.com/liboxapp/libox/commit/3a6f8af0e6145f6305da49d835f4969b08c231d8))
* **web:** no esperar más boletos de un sorteo que los vendió todos ([4b4e79e](https://github.com/liboxapp/libox/commit/4b4e79ef1eaad2f893b875e5abbd86d1a8458579))
* **web:** no llamar suspendido a un mercado que aún no abrió ([8f2f98a](https://github.com/liboxapp/libox/commit/8f2f98af42534775500fc3f6873b8c2adcc0b7cd))
* **web:** no mandar a comprar donde ya no se vende ([6bfb466](https://github.com/liboxapp/libox/commit/6bfb46617848918e17ad4eebe352a2fe305470b5))
* **web:** no mezclar dos compras del mismo sorteo ([4dcbe7c](https://github.com/liboxapp/libox/commit/4dcbe7c85dfa215585c1e7a9a61ff7040c0963c1))
* **web:** no nombrar el celular cuando el código no llega ([0d0cc33](https://github.com/liboxapp/libox/commit/0d0cc33444bdd294fb90890974a949b780917774))
* **web:** no ofrecer un cobro cuya reserva venció ([5a033a3](https://github.com/liboxapp/libox/commit/5a033a3f7bd3279f47629e1544c91bae0c545e93))
* **web:** no ofrecer un pago que no daría boletos ([a04d1a3](https://github.com/liboxapp/libox/commit/a04d1a34e847f0e4553a69cb0270d712ff13a7fc))
* **web:** no pedir otro correo a quien solo tiene que repetir el alta ([6c6b2a6](https://github.com/liboxapp/libox/commit/6c6b2a6145e42013d7a56c0cd301e46bd71de657))
* **web:** no perder lo enviado cuando falta la respuesta ([6e42239](https://github.com/liboxapp/libox/commit/6e422394f0c715edc78620f55c4db613ddddca66))
* **web:** no pisar bases guardadas en otra pestaña ([f3f1d87](https://github.com/liboxapp/libox/commit/f3f1d87a06a12cbd7d84ede28f8c57f02ff40a87))
* **web:** no prometer en las cuentas de un sorteo lo que no se sabe ([9b4f885](https://github.com/liboxapp/libox/commit/9b4f885882c1d5a4c0b6a935e1a951d770297981))
* **web:** preguntar a la base si un pago daría boletos ([32804a4](https://github.com/liboxapp/libox/commit/32804a4c1e5dad2dcee5fb0e07526b13df83029f))
* **web:** que la letra ampliada no saque la página de la pantalla ([3512b39](https://github.com/liboxapp/libox/commit/3512b39703878c89aba9b5cfb6028fb48cf11796))
* **web:** reconocer en crear cuenta a quien ya ha ingresado ([71bdb0a](https://github.com/liboxapp/libox/commit/71bdb0aea9cced09a3d5a0f22013da216fe20cac))
* **web:** saber de qué compra es cada respuesta al reservar ([aba8e4c](https://github.com/liboxapp/libox/commit/aba8e4cf7693d012567f1f18507117440465699e))
* **web:** salir de la página de error cuando falla la portada ([887dd87](https://github.com/liboxapp/libox/commit/887dd87a381119595f8344d9962aec74eaefc95a))
* **web:** vigilar de verdad los tokens y pulir los estilos ([faaca66](https://github.com/liboxapp/libox/commit/faaca667c4fa81a8a0f5218f26000d8af1485f19))

## [Unreleased]

## [0.1.0] - 2026-06-06

Hito: wiki de planificación y decisiones de producto cerradas (etapa pre-código).

### Added

- Wiki del proyecto en `docs/` con índice (`docs/README.md`).
- PRD del socio Libox v11 en `docs/prd/`.
- Plan vivo de producto y arquitectura (`docs/plans/libox-plan.md`) con Anexo Z (bitácora de decisiones).
- Glosario de términos (`docs/glosario.md`).
- Documento de trabajo de compliance Perú (`docs/compliance-peru.md`).
- Registros de decisión (ADRs):
  - Z.1 Custodia del dinero — Modelo C (escrow conceptual).
  - Z.2 Elección de PSP — Mercado Pago primario, split en la fuente, Culqi 2º rail.
  - Z.3 Tipo de organizador — cualquiera con RUC activo (natural o jurídica).
  - Z.4 Tipos de sorteo MVP-1 — motor configurable de 1 ganador (T1–T4 presets).
  - Z.5 T8 LIVE — diferido a MVP-3.
  - Z.6 Stack tecnológico — Next.js para todo.
  - Z.7 Versionamiento — semver + Conventional Commits + release-please.
- Vault de Obsidian (`.obsidian/app.json`) con links en markdown estándar.
- Infraestructura de versionamiento: Conventional Commits, CHANGELOG, CI de docs, release-please.

[Unreleased]: https://github.com/liboxapp/libox/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/liboxapp/libox/releases/tag/v0.1.0
