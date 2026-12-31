# Ejecución con agentes

Cómo ejecutar las tareas de `fase-N.md` gastando poco. El propietario usa la suscripción de Claude de 20 $, así que la cuota es la principal limitación.

## Modelos

| Alias    | Úsalo para                                                                                                     | Precio API, entrada / salida |
| -------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `haiku`  | **Por defecto.** Tareas acotadas con criterios comprobables: CRUD, interfaz, importación, tests, documentación | 0,10 $ / 0,50 $              |
| `sonnet` | Diseño, seguridad, lógica con muchos casos y revisar planes                                                    | 2 $ / 10 $                   |
| `opus`   | Solo lo crítico: donde un error filtra secretos u obliga a rehacer otras fases                                 | 4 $ / 20 $                   |
| `fable`  | Nunca, salvo permiso del propietario                                                                           | 8 $ / 40 $                   |

Precios por millón de tokens, Haiku 5.5, Sonnet 5.5, Opus 5.5 y Fable 5.2, consultados el 29-12-2026. La suscripción no se cobra así y no sabemos cuánta cuota descuenta cada modelo; sirven solo para comparar.

La asignación es una estimación, no está medida en este proyecto. Al cerrar cada fase se ajusta con lo observado.

## Forma de trabajo por defecto

**Una sesión nueva por tarea, sin coordinador ni subagentes.** Cada agente adicional vuelve a leer el contexto, y eso gasta cuota.

1. Abre la sesión con el modelo que indica la tarea, por ejemplo `claude --model haiku`.
2. Pega:

   > Lee AGENTS.md y haz únicamente la tarea F1-2 de docs/fase-1.md. Comprueba cada punto de «Hecho cuando» ejecutándolo, márcala y crea el commit.

3. Al terminar, cierra o usa `/clear` antes de la siguiente.

## Ahorrar cuota

- Lee solo la tarea y las secciones que enlaza, no toda la carpeta `docs/`.
- Con `haiku`, mantén la conversación por debajo de 100 000 tokens: por encima, su precio de API se multiplica por cinco.
- Ejecuta primero los tests del paquete afectado, y la batería completa una sola vez al final.
- Limita la salida de los comandos: interesa el error, no el registro entero.
- Los tests, los tipos y el lint son la revisión principal, y no gastan cuota.
- Si se agota la cuota a mitad, anota en la tarea qué falta y haz un commit en una rama. No dejes trabajo a medias en `main`.

## Formato de las tareas

- **Modelo:** alias recomendado.
- **Depende de:** tareas que deben estar marcadas antes.
- **Revisión:** otro modelo revisa el cambio antes de darlo por bueno. Está solo en diez tareas de permisos, datos privados o contenido difícil de comprobar.
- **Propietario:** hace falta su intervención.

Para revisar, abre una sesión nueva con el modelo indicado:

> Revisa el último commit, de la tarea F1-5 de docs/fase-1.md. No modifiques nada. Busca fallos reales de permisos, fugas de datos, validación y casos límite; ignora el estilo. Da cada fallo con fichero, línea y un ejemplo que lo provoque.

## Si algo falla

1. Primer fallo: el mismo modelo lo reintenta con el error exacto.
2. Segundo fallo: sesión nueva con el modelo superior y un resumen de lo intentado. No insistas con el barato: repetir también gasta.
3. Si `opus` también falla, se para y se pregunta al propietario.

Nunca se da por buena una tarea relajando su criterio, borrando un test o desactivando una regla.

Si `haiku` falla en dos tareas parecidas, sube a `sonnet` las que queden de ese tipo y anótalo aquí.

## Al abrir una fase

La primera tarea de las fases 1 a 6 contrasta el plan con el código real. Se hace con `sonnet` y prepara el terreno para `haiku`:

- añade a cada tarea las rutas concretas y un ejemplo existente que imitar;
- divide las tareas que no quepan en una sesión corta;
- confirma o cambia el modelo de cada una.

Es donde más compensa gastar: un plan preciso evita repetir tareas.

## Subagentes, solo si sobra cuota

Una sesión `sonnet` puede coordinar y lanzar un subagente por tarea con el modelo indicado, aunque sea más caro que el suyo; `fable` queda excluido. El coordinador ejecuta él mismo las comprobaciones, marca la tarea y crea el commit. Al acabar, sube y despliega según [AGENTS.md](../AGENTS.md#publicar-y-desplegar).

Por defecto, una tarea cada vez. En paralelo solo si no dependen entre sí ni tocan los mismos paquetes, cada una en su worktree, y nunca las que cambian la base de datos, `packages/protocol` o el contrato `game-system`.

## Observado en la fase 0

- `haiku` en F0-3 y F0-4 dejó fallos de formato y de tipos, corregidos por el subagente con el lint y los tipos. Son baratos de detectar con las comprobaciones.
- `haiku` en F0-8 dejó textos visibles incorrectos en producción. El «Hecho cuando» no cubre la calidad del texto: revisarlo es parte de cualquier tarea de interfaz.
- `sonnet` en F0-2, F0-5, F0-6 y F0-7 salió sin correcciones.
- No se cambia ningún modelo: los dos fallos de `haiku` son de tareas distintas (protocolo y base de datos), no de tipo parecido. Si en la fase 1 vuelven a hacer falta correcciones en tareas de interfaz, esas pasan a `sonnet`.

## Observado en la fase 1

- Se hizo toda la fase en una sola sesión, sin subagentes, por orden de dependencia. Funciona para una fase de este tamaño, pero el contexto crece: habría que partirla si se repite.
- Fallos propios que cazaron las comprobaciones, no la lectura: aserciones asíncronas sin `await` (lo detectó el lint), una prueba que pasaba por un parámetro por defecto (se vio al leer el resultado) y una barra invertida mal escapada en un test de redirecciones.
- Las rutas con permisos se probaron siempre con tres actores: con acceso, sin permiso dentro de la sala (403) y ajeno a la sala (404).

## Observado en la fase 2

- Otra vez toda la fase en una sola sesión y sin subagentes. El contexto se llenó dos veces (la importación del glosario y las reglas fue lo más largo) y hubo que retomar desde un resumen. Para una fase con tanta extracción conviene partirla en dos sesiones: contenido (F2-5 a F2-10) e interfaz (F2-11 a F2-16).
- Las tareas de importación (F2-5 a F2-9) no eran de `haiku`: cada una exigió decisiones sobre la maquetación del PDF (columnas, tablas, cabeceras partidas) y varias rondas de revisión. Asignarlas a `sonnet` con revisión, como las de F2-7 y F2-9, habría sido más honesto.
- Lo que cazó fallos reales fue comparar con el PDF por una vía distinta de la del importador (`check-rules.ts`, `audit.ts`, `audit-numbers.ts`), no releer la salida. Una de esas comprobaciones era más débil de lo que parecía (una expresión regular con un carácter de retroceso en lugar de `\b`): se vio por un aviso del linter. Hay que probar cada auditoría con errores introducidos a propósito y con valores que existan en filas vecinas.
- Los errores de escape en scripts de Python lanzados con `heredoc` se repitieron (`\n`, `\b`, `\d`). Para código con barras invertidas, mejor escribir el fichero con la herramienta de edición.
- Los tests E2E comparten una base de datos y el primer usuario es administrador: un test nuevo que registra cuentas puede romper los anteriores. `z-manual.e2e.ts` se ejecuta después a propósito y entra con la cuenta de `rooms.e2e.ts`; el formulario de entrada también tiene límite de intentos, así que inicia sesión una sola vez.

## Observado en la fase 3

- Toda la fase en una sola sesión y sin subagentes, con al menos un resumen de contexto por el camino. Las revisiones por otro modelo de F3-5 y F3-13 quedaron sin hacer.
- Escribir los casos de referencia antes que el motor, y en un commit anterior, funcionó como red, pero no es una revisión independiente si los escribe el mismo agente.
- Mirar capturas cazó lo que los tests no veían en los dados 3D: el contexto WebGL perdido al desmontar el lienzo hacía pasar a 2D desde la segunda tirada, con todos los tests en verde.


## Observado en la fase 4

- Varias tareas asignadas a `haiku` (F4-8, F4-9) se hicieron con `sonnet` por la interfaz y los textos, como ya pasó en la fase 0. Para tareas de interfaz conviene asignar `sonnet` desde el plan.
- Las revisiones de solo lectura por otro modelo encontraron fallos reales (imágenes y emparejamiento).
