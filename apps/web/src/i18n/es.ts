export const es = {
  app: { title: "Role Manager" },
  home: {
    title: "Role Manager",
    subtitle: "Tu mesa de rol, en persona.",
    statusHeading: "Estado del sistema",
  },
  status: {
    api: "API",
    ws: "WebSocket",
    connected: "Conectado",
    connecting: "Conectando…",
    reconnecting: "Reconectando…",
    failed: "Sin conexión",
    checking: "Comprobando…",
    ok: "Funciona",
    error: "No responde",
  },
  auth: {
    name: "Nombre",
    email: "Correo electrónico",
    password: "Contraseña (mínimo 8 caracteres)",
    login: {
      title: "Entrar",
      submit: "Entrar",
      error: "Correo o contraseña incorrectos.",
      done: "Has entrado.",
      switch: "¿No tienes cuenta? Regístrate",
    },
    register: {
      title: "Crear cuenta",
      submit: "Registrarme",
      error: "No se ha podido crear la cuenta. Revisa los datos.",
      done: "Cuenta creada. Ya has entrado.",
      switch: "¿Ya tienes cuenta? Entra",
    },
  },
  theme: {
    toLight: "Tema claro",
    toDark: "Tema oscuro",
  },
} as const;
