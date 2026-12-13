import { lazy, Suspense } from "react";
import { Layout } from "./components/Layout";
import { Notice } from "./components/ui";
import { NETWORK_NAME } from "./lib/chain";
import { PublicDashboard } from "./pages/PublicDashboard";
import { isRolePage } from "./state/access";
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
  const { data, loadError, wallet, rolesLoading, access, connect } = useApp();
  const [, section, param] = route.split("/");

  let page;
  if (loadError && !data) {
    page = (
      <Notice tone="danger">
        <strong>Cannot read the blockchain.</strong> Check the {NETWORK_NAME} deployment profile and RPC configuration.
        <br />
        <span className="small">{loadError}</span>
      </Notice>
    );
  } else if (!data) {
    page = <div className="loading">Reading contract state from the blockchain…</div>;
  } else if (isRolePage(section) && rolesLoading) {
    page = <div className="loading">Checking the roles of this account…</div>;
  } else if (isRolePage(section) && !access[section]) {
    page = wallet.address ? (
      <Notice tone="warning">
        <strong>This page is not available for the connected account.</strong> Choose a page from the menu, or switch to
        another account in your wallet.
      </Notice>
    ) : (
      <Notice>
        Connect your wallet to open this page.{" "}
        <button className="link-btn" onClick={connect}>
          Connect wallet →
        </button>
      </Notice>
    );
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
