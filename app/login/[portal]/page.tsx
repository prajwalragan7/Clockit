import { redirect } from "next/navigation";

// Old per-role URLs now open the single login page with that role pre-selected.
export default async function PortalRedirect({ params }: { params: Promise<{ portal: string }> }) {
  const { portal } = await params;
  redirect(`/login?role=${encodeURIComponent(portal)}`);
}
