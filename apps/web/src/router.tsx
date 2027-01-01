import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
} from "@tanstack/react-router";
import { AdminPage } from "./features/admin/AdminPage";
import { AuthForm } from "./features/auth/AuthForm";
import { ResetPassword } from "./features/auth/ResetPassword";
import { meQuery } from "./features/auth/session";
import { CharacterPage } from "./features/characters/CharacterSheet";
import { CharactersList } from "./features/characters/CharactersList";
import { WizardPage } from "./features/characters/Wizard";
import {
  ManualEntryPage,
  ManualGuidePage,
  ManualHome,
  ManualLayout,
  ManualList,
  ManualSearchPage,
} from "./features/manual/ManualPages";
import { PairPage } from "./features/displays/PairPage";
import { ScreenGuidePage } from "./features/displays/ScreenGuidePage";
import { LegalPage } from "./features/legal/LegalPage";
import { InvitePage } from "./features/rooms/InvitePage";
import { NewRoom } from "./features/rooms/NewRoom";
import { RoomPage } from "./features/rooms/RoomPage";
import { RoomsList } from "./features/rooms/RoomsList";
import { AppShell } from "./features/shell/AppShell";
import { queryClient } from "./lib/queryClient";
import { Home } from "./routes/Home";

const rootRoute = createRootRoute({ component: AppShell });
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Home,
});

// Screen of the table (F4-12 finishes it). No session: the screen has its own credential (F4-11).
const displayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/display",
  component: lazyRouteComponent(() => import("./features/board/DisplayPage")),
});

const legalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/licencias",
  component: LegalPage,
});

// How to set up a tablet or a TV as the screen (F4-12). Open without signing in.
const screenGuideRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ayuda/pantalla",
  component: ScreenGuidePage,
});

const optional = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : undefined;

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (s: Record<string, unknown>) => ({
    redirect: optional(s.redirect),
  }),
  component: function Login() {
    const { redirect } = loginRoute.useSearch();
    return <AuthForm mode="login" redirect={redirect} />;
  },
});
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  validateSearch: (s: Record<string, unknown>) => ({
    invitation: optional(s.invitation),
  }),
  component: function Register() {
    const { invitation } = registerRoute.useSearch();
    return <AuthForm mode="register" invitation={invitation} />;
  },
});
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset/$token",
  component: function Reset() {
    return <ResetPassword token={resetRoute.useParams().token} />;
  },
});
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite/$token",
  component: function Invite() {
    return <InvitePage token={inviteRoute.useParams().token} />;
  },
});

// Everything below needs a session. Without one, go to sign-in and come back afterwards.
const authedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authed",
  beforeLoad: async ({ location }) => {
    const me = await queryClient.ensureQueryData(meQuery);
    if (!me) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
});
const adminRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/admin",
  component: AdminPage,
});
const pairRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/pair",
  // The router reads `?code=123456` as a number: bring it back to text.
  validateSearch: (s: Record<string, unknown>) => ({
    code: optional(typeof s.code === "number" ? String(s.code) : s.code),
  }),
  component: function Pair() {
    return <PairPage initialCode={pairRoute.useSearch().code} />;
  },
});
const roomsRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/rooms",
  component: RoomsList,
});
const newRoomRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/rooms/new",
  component: NewRoom,
});
const roomRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/rooms/$roomId",
  // `?tab=preparar` is the game master's second tab; anything else is the first.
  validateSearch: (s: Record<string, unknown>): { tab?: "preparar" } =>
    s.tab === "preparar" ? { tab: "preparar" } : {},
  component: function Room() {
    return (
      <RoomPage
        roomId={roomRoute.useParams().roomId}
        tab={roomRoute.useSearch().tab}
      />
    );
  },
});

// The board loads Konva, so it is a separate chunk: the rest of the web does not pay for it.
const BoardPageLazy = lazyRouteComponent(
  () => import("./features/board/BoardPage"),
  "BoardPage",
);
const boardRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/rooms/$roomId/board",
  component: function RoomBoard() {
    return <BoardPageLazy roomId={boardRoute.useParams().roomId} />;
  },
});

const charactersRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/characters",
  component: CharactersList,
});
const wizardRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/characters/$id/edit",
  component: function CharacterWizard() {
    return <WizardPage id={wizardRoute.useParams().id} />;
  },
});

const characterRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/characters/$id",
  component: function Character() {
    return <CharacterPage id={characterRoute.useParams().id} />;
  },
});

const manualRoute = createRoute({
  getParentRoute: () => authedRoute,
  path: "/manual",
  component: function Manual() {
    return <ManualLayout />;
  },
});
const manualHomeRoute = createRoute({
  getParentRoute: () => manualRoute,
  path: "/",
  component: ManualHome,
});
const manualSearchRoute = createRoute({
  getParentRoute: () => manualRoute,
  path: "/buscar",
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s.q === "string" ? s.q : "",
  }),
  component: function ManualSearch() {
    return <ManualSearchPage q={manualSearchRoute.useSearch().q} />;
  },
});
const manualGuideRoute = createRoute({
  getParentRoute: () => manualRoute,
  path: "/guia",
  component: ManualGuidePage,
});
const manualListRoute = createRoute({
  getParentRoute: () => manualRoute,
  path: "/$type",
  validateSearch: (s: Record<string, unknown>) => ({
    level: typeof s.level === "number" ? s.level : undefined,
    class: optional(s.class),
    category: optional(s.category),
    kind: optional(s.kind),
  }),
  component: function ManualListPage() {
    const navigate = manualListRoute.useNavigate();
    return (
      <ManualList
        type={manualListRoute.useParams().type}
        search={manualListRoute.useSearch()}
        onFilter={(next) => void navigate({ search: next, replace: true })}
      />
    );
  },
});
const manualEntryRoute = createRoute({
  getParentRoute: () => manualRoute,
  path: "/$type/$id",
  component: function ManualEntry() {
    const { type, id } = manualEntryRoute.useParams();
    return <ManualEntryPage type={type} id={id} />;
  },
});

// Lab pages (F0-8) exist only in development. In the production build this branch is
// constant-false, so Vite drops the routes, the dynamic imports and Konva with them.
const labRoutes = import.meta.env.DEV
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/lab/dice",
        component: lazyRouteComponent(() => import("./features/lab/DiceLab")),
      }),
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
    resetRoute,
    inviteRoute,
    legalRoute,
    screenGuideRoute,
    displayRoute,
    authedRoute.addChildren([
      adminRoute,
      pairRoute,
      roomsRoute,
      newRoomRoute,
      roomRoute,
      boardRoute,
      charactersRoute,
      wizardRoute,
      characterRoute,
      manualRoute.addChildren([
        manualHomeRoute,
        manualSearchRoute,
        manualGuideRoute,
        manualListRoute,
        manualEntryRoute,
      ]),
    ]),
    ...labRoutes,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
