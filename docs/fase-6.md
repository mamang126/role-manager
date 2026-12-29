# Fase 6: Campañas

Requisitos: PE-8, PE-9, PV-5, PV-6, US-5 y NF-1. Cómo ejecutar las tareas: [ejecucion.md](ejecucion.md).

**Resultado:** una campaña puede durar meses sin herramientas externas. Versión 1.0.

Hay cuatro bloques independientes: niveles (F6-2 a F6-5), contenido propio (F6-6 y F6-7), herramientas de campaña (F6-8 a F6-12) y PostgreSQL (F6-13 y F6-14). Se pueden reordenar.

### [ ] F6-1 Revisar el plan

**Modelo:** sonnet · **Depende de:** fase 5 · **Propietario:** ordena los bloques

- Contrasta este documento con el código y con lo aprendido jugando.

**Hecho cuando:** el plan está corregido y ordenado.

### [ ] F6-2 Importar niveles 2 a 20

**Modelo:** haiku · **Depende de:** F6-1 · **Revisión:** sonnet

- Tablas de progresión, rasgos, subclases del SRD y dotes que falten.

**Hecho cuando:** cada tabla de clase coincide fila a fila con el PDF.

### [ ] F6-3 Importar conjuros de nivel 2 a 9

**Modelo:** haiku · **Depende de:** F6-1

- Mismo patrón y mismas comprobaciones que F2-8.

**Hecho cuando:** las listas de cada clase cuadran en ambos sentidos y se ha comparado el 10 % con el PDF.

### [ ] F6-4 Motor hasta nivel 20

**Modelo:** sonnet · **Depende de:** F6-2, F6-3

- Primero, casos de referencia hechos a mano en los niveles 5, 11 y 20 de cada clase, como en F3-3. Después, el motor.
- Decide y documenta si se admite multiclase; por defecto, no.

**Hecho cuando:** pasan los casos nuevos y los de nivel 1.

### [ ] F6-5 Subida de nivel asistida

**Modelo:** haiku · **Depende de:** F6-4

- Muestra qué se gana, guía las elecciones con recomendaciones y permite deshacer. Actualiza la ayuda de turno.

**Hecho cuando:** un test sube a cada clase de 1 a 20 con un personaje válido en cada nivel.

### [ ] F6-6 Modelo de contenido propio

**Modelo:** sonnet · **Depende de:** F6-1 · **Revisión:** sonnet

- Objetos, conjuros y enemigos creados por el máster, limitados a su sala, con los mismos esquemas que el contenido oficial y sin ejecutar código.
- Borrar algo en uso no rompe ninguna hoja.

**Hecho cuando:** el motor y el manual funcionan igual con ambos orígenes, y otra sala no ve ese contenido.

### [ ] F6-7 Interfaz de contenido propio

**Modelo:** haiku · **Depende de:** F6-6

- Crear desde cero o partiendo de una entrada existente. Se distingue siempre del contenido oficial.

**Hecho cuando:** un objeto propio se crea, se entrega a un personaje y se tira desde su hoja.

### [ ] F6-8 Notas y diario

**Modelo:** haiku · **Depende de:** F6-1 · **Revisión:** sonnet

- Notas privadas del máster, enlazables a escenas y enemigos, y diario compartido de la sala. Buscables.

**Hecho cuando:** un test comprueba que las notas privadas no aparecen para un jugador, tampoco en la búsqueda.

### [ ] F6-9 Exportar a JSON

**Modelo:** haiku · **Depende de:** F6-5

- Personaje completo con versión de esquema y sistema, documentado.

**Hecho cuando:** el fichero valida contra el esquema y no incluye datos internos de otros usuarios.

### [ ] F6-10 Exportar a PDF

**Modelo:** haiku · **Depende de:** F6-5

- Hoja propia lista para imprimir en A4, sin copiar el diseño de la oficial. Incluye la atribución. Funciona sin Internet.

**Hecho cuando:** se han revisado a la vista un personaje sencillo y un lanzador de conjuros de nivel 20, con tildes y sin textos cortados.

### [ ] F6-11 Correo SMTP opcional

**Modelo:** haiku · **Depende de:** F6-1

- Recuperar contraseña e invitar por correo, con botón de prueba. Sin configurarlo, todo sigue funcionando como antes.

**Hecho cuando:** los tests cubren servidor caído y ausencia de configuración, y las credenciales no aparecen en los registros.

### [ ] F6-12 Aventura de ejemplo

**Modelo:** sonnet · **Depende de:** F6-8 · **Propietario:** la aprueba y la dirige

- Deseable. Aventura original para una tarde y nivel 1, con consejos para un máster novato, escenas y enemigos del SRD ya preparados.
- Mapas propios o con licencia compatible anotada.

**Hecho cuando:** se añade a una sala con un botón y el propietario la ha aprobado.

### [ ] F6-13 PostgreSQL: esquema y adaptador

**Modelo:** opus · **Depende de:** F6-5, F6-6, F6-8

- Segundo esquema, migraciones y repositorios. `DATABASE_URL` elige el motor. Búsqueda equivalente a FTS5, sin tildes.
- Revisa transacciones, simultaneidad y Better Auth con el otro proveedor.

**Hecho cuando:** los mismos tests de repositorio pasan contra ambos motores, sin versiones especiales.

### [ ] F6-14 PostgreSQL: integración y despliegue

**Modelo:** haiku · **Depende de:** F6-13

- CI contra ambos motores, incluidas las pruebas de extremo a extremo. Variante de `docker compose`, copias y documentación.
- Migrar datos de una instalación SQLite a PostgreSQL queda fuera, y la guía lo dice.
- Actualiza en `AGENTS.md` la regla sobre base de datos: desde ahora, todo cambio va a ambos esquemas.

**Hecho cuando:** CI pasa con ambos motores y una instalación nueva con PostgreSQL arranca siguiendo la guía.

### [ ] F6-15 Versión 1.0

**Modelo:** opus · **Depende de:** F6-7, F6-9, F6-10, F6-11, F6-14 · **Propietario:** autoriza la publicación

- Revisión de seguridad y accesibilidad, prueba de actualización desde la 0.1 con datos reales copiados e historial de cambios.

**Hecho cuando:** se cumplen los criterios de la fase 6 del [roadmap](roadmap.md).

## Notas y pendientes

Nada todavía.
