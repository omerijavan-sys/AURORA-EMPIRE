import { StorePage } from "@/components/StorePage";

export default async function Page({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return <StorePage username={decodeURIComponent(username).replace(/^@/, "").toLowerCase()} />;
}
