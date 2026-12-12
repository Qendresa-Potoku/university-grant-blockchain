import { lazy, Suspense } from "react";
import { Layout } from "./components/Layout";
import { Notice } from "./components/ui";
import { RPC_URL } from "./lib/chain";
import { PublicDashboard } from "./pages/PublicDashboard";
import { useApp } from "./state/AppContext";
import { useRoute } from "./state/router";

const AdminPage = lazy(() => import("./pages/AdminPage").then(({ AdminPage: page }) => ({ default: page })));
const ApplicantPage = lazy(() => import("./pages/ApplicantPage").then(({ ApplicantPage: page }) => ({ default: page })));
const ApplicationDetailsPage = lazy(() =>
  import("./pages/ApplicationDetailsPage").then(({ ApplicationDetailsPage: page }) => ({ default: page })),
);
const AuditLogPage = lazy(() => import("./pages/AuditLogPage").then(({ AuditLogPage: page }) => ({ default: page })));
const EvaluatorPage = lazy(() => import("./pages/EvaluatorPage").then(({ EvaluatorPage: page }) => ({ default: page })));
const GrantDetailsPage = lazy(() =>
  import("./pages/GrantDetailsPage").then(({ GrantDetailsPage: page }) => ({ default: page })),
);

export function App() {
  const route = useRoute();
  const { data, loadError } = useApp();
  const [, section, param] = route.split("/");

  let page;
  if (loadError && !data) {
    page = (
      <Notice tone="danger">
        <strong>Cannot read the blockchain.</strong> Is the local node running at <code>{RPC_URL}</code> and were the
        contracts deployed with the seed script? <br />
        <span className="small">{loadError}</span>
      </Notice>
    );
  } else if (!data) {
    page = <div className="loading">Reading contract state from the blockchain…</div>;
  } else if (section === "admin") page = <AdminPage />;
  else if (section === "applicant") page = <ApplicantPage />;
  else if (section === "evaluator") page = <EvaluatorPage />;
  else if (section === "audit") page = <AuditLogPage />;
  else if (section === "application") page = <ApplicationDetailsPage id={Number(param)} />;
  else if (section === "grant") page = <GrantDetailsPage id={Number(param)} />;
  else page = <PublicDashboard />;

  return (
    <Layout route={route}>
      <Suspense fallback={<div className="loading">Loading page…</div>}>{page}</Suspense>
    </Layout>
  );
}
