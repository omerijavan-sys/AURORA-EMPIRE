import type { Metadata } from "next";
import Link from "next/link";
import { FloatingHearts } from "@/components/art";
import { SendForm } from "@/components/send-form";
import { context } from "@/lib/server/context";
import { profile } from "@/lib/server/service";
import type { Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ handle: string }> };

async function find(handle: string): Promise<Profile | null | "unavailable"> {
  try {
    return await profile(context(), handle);
  } catch (error) {
    console.error(error);
    return "unavailable";
  }
}

/** This is the preview people see when the link is pasted into a chat. */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = await find((await params).handle);
  if (!found || found === "unavailable") return { title: "Send a secret note", robots: { index: false } };
  const title = `Send ${found.handle} an anonymous crush confession 👻`;
  const description = "No login, no name needed. For fun only, 18+, be kind.";
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, images: [{ url: "/og.png", width: 1200, height: 630 }] },
  };
}

export default async function Page({ params }: Params) {
  const { handle } = await params;
  const found = await find(handle);
  if (found === "unavailable") {
    return (
      <div className="panel space-y-3 text-center">
        <h1 className="title">Can't open this link right now</h1>
        <p className="text-mist">The server is having trouble. Try again in a moment.</p>
      </div>
    );
  }
  if (!found) {
    return (
      <div className="panel space-y-3 text-center">
        <h1 className="title">Nobody has this link</h1>
        <p className="text-mist">Check the spelling, or take a name for yourself.</p>
        <Link href="/" prefetch={false} className="btn-pink w-full">
          Get my own crush link
        </Link>
      </div>
    );
  }
  return (
    <>
      <FloatingHearts />
      <SendForm handle={found.handle} paused={found.paused} />
    </>
  );
}
