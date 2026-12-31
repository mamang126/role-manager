# Cómo contribuir a Role Manager

Gracias por tu interés. Antes de empezar, lee [AGENTS.md](AGENTS.md) y la documentación de [docs/](docs/).

## Idioma

- El código, los identificadores, los nombres de ficheros y los mensajes de commit van en **inglés**.
- La interfaz de usuario y la documentación van en **español**. Los textos visibles van en los ficheros de traducción, no en los componentes.

## Herramientas

El proyecto usa **Bun** (1.5 o posterior) para todo: instalar dependencias, ejecutar scripts, tests, tipos, lint y formato. No uses npm, pnpm, yarn, Jest, Vitest, ESLint, Prettier ni Biome.

## Flujo de trabajo

1. Trabaja sobre la tarea de la fase actual en [docs/](docs/) y no adelantes fases posteriores.
2. Haz un commit por cada funcionalidad o corrección, con un mensaje claro en inglés.
3. Antes de proponer cambios, ejecuta los tests, el chequeo de tipos, el lint y el formato.
4. Registra las decisiones nuevas en [docs/decisiones.md](docs/decisiones.md) en lugar de reabrir las ya aceptadas sin consultarlo.

El propietario y sus agentes suben a `main` y despliegan según [AGENTS.md](AGENTS.md#publicar-y-desplegar). Si contribuyes desde fuera, abre una pull request.

## Licencia

Al contribuir aceptas que tu aportación se distribuya bajo la licencia [MIT](LICENSE) del proyecto.
