import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { AuthForm } from "./features/auth/AuthForm";
import { Home } from "./routes/Home";

const rootRoute = createRootRoute({ component: Outlet });
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Home,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: () => <AuthForm mode="login" />,
});
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  component: () => <AuthForm mode="register" />,
});

// Lab pages (F0-8) exist only in development. In the production build this branch is
// constant-false, so Vite drops the routes, the dynamic imports and Konva with them.
const labRoutes = import.meta.env.DEV
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/lab/board",
        component: lazyRouteComponent(() => import("./features/lab/BoardLab")),
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/lab/display",
        component: lazyRouteComponent(
          () => import("./features/lab/DisplayLab"),
        ),
      }),
    ]
  : [];

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    loginRoute,
    registerRoute,
    ...labRoutes,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
